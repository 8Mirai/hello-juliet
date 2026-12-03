import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BodyMeasurements, GarmentColor, GarmentItem } from '../../types';
import { getModelFileFromIndexedDB } from '../../services/storage';
import {
  getPoseLandmarker,
  disposePoseLandmarker,
  extractBodyPoseTransform,
  TrackingStatus,
  BodyPoseTransform,
} from '../../services/poseDetection';
import {
  buildProceduralBlazer,
  buildProceduralDress,
  buildProceduralOvershirt,
  buildProceduralTrousers,
  buildVirtualMannequin,
  updateGarmentMaterialInGroup,
} from './proceduralGarments';
import { RotateCcw, Camera, RefreshCw, Sparkles, UserCheck } from 'lucide-react';

function disposeHierarchy(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    }
  });
}

interface SmartMirror3DProps {
  garment: GarmentItem | null;
  activeColor: GarmentColor;
  measurements: BodyMeasurements;
  mode: 'virtual_studio' | 'camera_live';
  webcamStream: MediaStream | null;
  showFitLandmarks: boolean;
  viewAngle: 'front' | 'three_quarter' | 'side' | 'full';
  onSnapshotCaptured?: (dataUrl: string) => void;
  onTrackingStatusChange?: (status: TrackingStatus, confidence?: number) => void;
}

export const SmartMirror3D: React.FC<SmartMirror3DProps> = ({
  garment,
  activeColor,
  measurements,
  mode,
  webcamStream,
  showFitLandmarks,
  viewAngle,
  onSnapshotCaptured,
  onTrackingStatusChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const stageGroupRef = useRef<THREE.Group | null>(null);
  const podiumMeshRef = useRef<THREE.Mesh | null>(null);
  const podiumRingRef = useRef<THREE.Mesh | null>(null);
  const mannequinGroupRef = useRef<THREE.Group | null>(null);
  const garmentGroupRef = useRef<THREE.Group | null>(null);
  const landmarksGroupRef = useRef<THREE.Group | null>(null);

  // Animation and detection loop refs
  const animFrameIdRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const isSoftwareGlRef = useRef<boolean>(false);

  // Smoothed tracking transform state
  const smoothedPos = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const smoothedRot = useRef<THREE.Euler>(new THREE.Euler(0, 0, 0));
  const smoothedScale = useRef<number>(1);
  const lastDetectedTimeRef = useRef<number>(0);

  const [loading, setLoading] = useState<boolean>(true);
  const [internalTrackingStatus, setInternalTrackingStatus] = useState<TrackingStatus>('camera_off');

  const updateTrackingStatus = (status: TrackingStatus, confidence?: number) => {
    setInternalTrackingStatus(status);
    if (onTrackingStatusChange) {
      onTrackingStatusChange(status, confidence);
    }
  };

  // Sync webcam stream to video element
  useEffect(() => {
    if (videoRef.current) {
      if (mode === 'camera_live' && webcamStream) {
        videoRef.current.srcObject = webcamStream;
        videoRef.current.play().catch((err) => console.warn('Webcam play interrupted', err));
      } else {
        videoRef.current.srcObject = null;
      }
    }
  }, [mode, webcamStream]);

  // Setup Three.js Scene for Mirror
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Detect software WebGL
    const isSoftware = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();
    isSoftwareGlRef.current = isSoftware;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftware,
      powerPreference: 'high-performance',
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = !isSoftware;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      36,
      container.clientWidth / container.clientHeight,
      0.1,
      50
    );
    camera.position.set(0, 0.2, 3.4);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftware;
    controls.dampingFactor = 0.05;
    controls.minDistance = 1.6;
    controls.maxDistance = 6.0;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.minPolarAngle = Math.PI * 0.2;
    controls.target.set(0, -0.1, 0);
    controlsRef.current = controls;

    // PMREM Environment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const envRoom = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(envRoom, 0.04).texture;
    pmremGenerator.dispose();

    // Studio Lighting
    const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.2);
    keyLight.position.set(3, 4, 3);
    keyLight.castShadow = !isSoftware;
    if (keyLight.castShadow) {
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const fillLight = new THREE.HemisphereLight(0xffffff, 0xcdd5e0, 1.4);
    fillLight.position.set(0, 5, 0);
    scene.add(fillLight);

    const backRim = new THREE.DirectionalLight(0xdbeafe, 1.6);
    backRim.position.set(-3, 3, -3);
    scene.add(backRim);

    // Studio Stage Group
    const stage = new THREE.Group();
    stageGroupRef.current = stage;
    scene.add(stage);

    // Luxury Studio Round Podium
    const podiumGeo = new THREE.CylinderGeometry(1.2, 1.25, 0.08, 48);
    const podiumMat = new THREE.MeshStandardMaterial({
      color: 0x222328,
      roughness: 0.35,
      metalness: 0.3,
    });
    const podium = new THREE.Mesh(podiumGeo, podiumMat);
    podium.position.y = -1.48;
    podium.receiveShadow = true;
    stage.add(podium);
    podiumMeshRef.current = podium;

    // Stage brass bezel ring
    const ringGeo = new THREE.TorusGeometry(1.22, 0.015, 8, 48);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xc8a265,
      roughness: 0.3,
      metalness: 0.85,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1.44;
    stage.add(ring);
    podiumRingRef.current = ring;

    // On-demand render helper
    let disposed = false;
    const requestRender = () => {
      if (disposed) return;
      renderer.render(scene, camera);
    };

    controls.addEventListener('change', requestRender);
    requestRender();

    const handleResize = () => {
      if (!container || !renderer || !camera) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
      if (skeletonCanvasRef.current) {
        skeletonCanvasRef.current.width = container.clientWidth;
        skeletonCanvasRef.current.height = container.clientHeight;
      }
      requestRender();
    };
    const observer = new ResizeObserver(handleResize);
    observer.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(animFrameIdRef.current);
      observer.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      disposePoseLandmarker();
    };
  }, []);

  // Update View Angle Camera Preset in Virtual Studio
  useEffect(() => {
    if (mode === 'camera_live') return; // In camera live mode, keep frontal mirror view
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    switch (viewAngle) {
      case 'front':
        camera.position.set(0, 0.1, 3.2);
        controls.target.set(0, -0.05, 0);
        break;
      case 'three_quarter':
        camera.position.set(1.8, 0.15, 2.6);
        controls.target.set(0, -0.05, 0);
        break;
      case 'side':
        camera.position.set(3.0, 0.1, 0.2);
        controls.target.set(0, -0.05, 0);
        break;
      case 'full':
        camera.position.set(0, -0.15, 4.2);
        controls.target.set(0, -0.3, 0);
        break;
    }
    controls.update();
    if (rendererRef.current && sceneRef.current) {
      rendererRef.current.render(sceneRef.current, camera);
    }
  }, [viewAngle, mode]);

  // Build Mannequin and Garment
  useEffect(() => {
    const stage = stageGroupRef.current;
    if (!stage) return;

    let isCancelled = false;
    setLoading(true);

    // Clean and dispose old objects
    if (mannequinGroupRef.current) {
      stage.remove(mannequinGroupRef.current);
      disposeHierarchy(mannequinGroupRef.current);
      mannequinGroupRef.current = null;
    }
    if (garmentGroupRef.current) {
      stage.remove(garmentGroupRef.current);
      disposeHierarchy(garmentGroupRef.current);
      garmentGroupRef.current = null;
    }
    if (landmarksGroupRef.current) {
      stage.remove(landmarksGroupRef.current);
      disposeHierarchy(landmarksGroupRef.current);
      landmarksGroupRef.current = null;
    }

    // 1. Mannequin scaled to body measurements
    const mannequin = buildVirtualMannequin({
      chest: measurements.chest,
      waist: measurements.waist,
      hips: measurements.hips,
    });
    stage.add(mannequin);
    mannequinGroupRef.current = mannequin;

    // 2. Garment
    const color = activeColor;
    const modelId = garment?.sampleModelId || 'blazer';

    const setupImportedGarment = (model: THREE.Group) => {
      if (isCancelled) return;
      const bbox = new THREE.Box3().setFromObject(model);
      const size = bbox.getSize(new THREE.Vector3());
      const center = bbox.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      const targetScale = 1.35 / (maxDim || 1);
      model.scale.setScalar(targetScale);
      model.position.x = -center.x * targetScale;
      model.position.y = -center.y * targetScale + 0.1;
      model.position.z = -center.z * targetScale;

      const gGroup = new THREE.Group();
      gGroup.add(model);
      stage.add(gGroup);
      garmentGroupRef.current = gGroup;
      updateGarmentMaterialInGroup(gGroup, color);
      setLoading(false);
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };

    // If user uploaded model
    if (garment?.modelType === 'user_gltf') {
      getModelFileFromIndexedDB(garment.id)
        .then((buffer) => {
          if (isCancelled) return;
          if (buffer instanceof ArrayBuffer) {
            const loader = new GLTFLoader();
            loader.parse(
              buffer,
              '',
              (gltf) => {
                setupImportedGarment(gltf.scene);
              },
              (err) => {
                if (isCancelled) return;
                console.warn('Could not parse stored GLB, falling back:', err);
                const g = buildProceduralBlazer(color);
                stage.add(g);
                garmentGroupRef.current = g;
                setLoading(false);
              }
            );
          } else if (garment.userModelDataUrl) {
            const loader = new GLTFLoader();
            loader.load(
              garment.userModelDataUrl,
              (gltf) => setupImportedGarment(gltf.scene),
              undefined,
              () => {
                if (isCancelled) return;
                const g = buildProceduralBlazer(color);
                stage.add(g);
                garmentGroupRef.current = g;
                setLoading(false);
              }
            );
          } else {
            const g = buildProceduralBlazer(color);
            stage.add(g);
            garmentGroupRef.current = g;
            setLoading(false);
          }
        })
        .catch(() => {
          if (isCancelled) return;
          const g = buildProceduralBlazer(color);
          stage.add(g);
          garmentGroupRef.current = g;
          setLoading(false);
        });
    } else {
      let g: THREE.Group;
      switch (modelId) {
        case 'overshirt':
          g = buildProceduralOvershirt(color);
          break;
        case 'trousers':
          g = buildProceduralTrousers(color);
          break;
        case 'dress':
          g = buildProceduralDress(color);
          break;
        case 'blazer':
        default:
          g = buildProceduralBlazer(color);
          break;
      }
      stage.add(g);
      garmentGroupRef.current = g;
      setLoading(false);
    }

    // 3. Fit Landmarks (Chest, Waist, Hips guidance rings for virtual studio)
    const landmarks = new THREE.Group();
    landmarks.name = 'fit_landmarks';

    const landmarkMat = new THREE.MeshBasicMaterial({
      color: 0x4f46e5,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });

    const chestRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.48 * (measurements.chest / 98), 0.006, 6, 32),
      landmarkMat
    );
    chestRing.rotation.x = Math.PI / 2;
    chestRing.position.set(0, 0.42, 0);
    landmarks.add(chestRing);

    const waistRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.44 * (measurements.waist / 82), 0.006, 6, 32),
      landmarkMat
    );
    waistRing.rotation.x = Math.PI / 2;
    waistRing.position.set(0, 0.08, 0);
    landmarks.add(waistRing);

    const hipsRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.49 * (measurements.hips / 98), 0.006, 6, 32),
      landmarkMat
    );
    hipsRing.rotation.x = Math.PI / 2;
    hipsRing.position.set(0, -0.22, 0);
    landmarks.add(hipsRing);

    landmarks.visible = showFitLandmarks && mode === 'virtual_studio';
    stage.add(landmarks);
    landmarksGroupRef.current = landmarks;

    if (rendererRef.current && sceneRef.current && cameraRef.current) {
      rendererRef.current.render(sceneRef.current, cameraRef.current);
    }

    return () => {
      isCancelled = true;
    };
  }, [garment?.id, garment?.sampleModelId, measurements]);

  // Toggle Visibility between Virtual Studio and Camera Live
  useEffect(() => {
    const isLive = mode === 'camera_live';

    // In Camera Live: hide the mannequin body and floor podium so garment floats over user's body
    if (mannequinGroupRef.current) mannequinGroupRef.current.visible = !isLive;
    if (podiumMeshRef.current) podiumMeshRef.current.visible = !isLive;
    if (podiumRingRef.current) podiumRingRef.current.visible = !isLive;
    if (landmarksGroupRef.current) landmarksGroupRef.current.visible = !isLive && showFitLandmarks;

    if (controlsRef.current && cameraRef.current) {
      if (isLive) {
        // Lock controls to front mirror view
        controlsRef.current.enabled = false;
        cameraRef.current.position.set(0, 0, 3.2);
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      } else {
        controlsRef.current.enabled = true;
        // Reset smoothed positions
        if (garmentGroupRef.current) {
          garmentGroupRef.current.position.set(0, 0, 0);
          garmentGroupRef.current.rotation.set(0, 0, 0);
          garmentGroupRef.current.scale.set(1, 1, 1);
        }
      }
    }

    if (rendererRef.current && sceneRef.current && cameraRef.current) {
      rendererRef.current.render(sceneRef.current, cameraRef.current);
    }
  }, [mode, showFitLandmarks]);

  // Update Color dynamically
  useEffect(() => {
    if (garmentGroupRef.current) {
      updateGarmentMaterialInGroup(garmentGroupRef.current, activeColor);
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    }
  }, [activeColor]);

  // REAL-TIME MEDIAPIPE BODY DETECTION & AUTOMATIC GARMENT ALIGNMENT LOOP
  useEffect(() => {
    if (mode !== 'camera_live' || !webcamStream) {
      updateTrackingStatus('camera_off');
      return;
    }

    let isRunning = true;
    updateTrackingStatus('initializing_ai');

    // Initialize MediaPipe PoseLandmarker
    getPoseLandmarker().then((landmarker) => {
      if (!isRunning) return;

      if (!landmarker) {
        updateTrackingStatus('tracking_lost');
        return;
      }

      updateTrackingStatus('looking_for_body');

      const tick = () => {
        if (!isRunning) return;

        const video = videoRef.current;
        const camera = cameraRef.current;
        const scene = sceneRef.current;
        const renderer = rendererRef.current;
        const canvas = skeletonCanvasRef.current;

        if (video && video.readyState >= 2 && camera) {
          const currentTime = video.currentTime;

          // Only detect when new video frame has arrived
          if (currentTime !== lastVideoTimeRef.current) {
            lastVideoTimeRef.current = currentTime;

            try {
              const startTimeMs = performance.now();
              const result = landmarker.detectForVideo(video, startTimeMs);

              if (result && result.landmarks && result.landmarks.length > 0) {
                const transform = extractBodyPoseTransform(
                  result,
                  camera.aspect,
                  garment?.category || 'jackets'
                );

                if (transform) {
                  lastDetectedTimeRef.current = performance.now();
                  updateTrackingStatus('body_detected', Math.round(transform.confidence * 100));

                  // Exponential smoothing (damping) to prevent jitter
                  const lerpFactor = 0.24;
                  smoothedPos.current.x += (transform.position.x - smoothedPos.current.x) * lerpFactor;
                  smoothedPos.current.y += (transform.position.y - smoothedPos.current.y) * lerpFactor;
                  smoothedPos.current.z += (transform.position.z - smoothedPos.current.z) * lerpFactor;

                  smoothedRot.current.x += (transform.rotation.x - smoothedRot.current.x) * lerpFactor;
                  smoothedRot.current.y += (transform.rotation.y - smoothedRot.current.y) * lerpFactor;
                  smoothedRot.current.z += (transform.rotation.z - smoothedRot.current.z) * lerpFactor;

                  smoothedScale.current += (transform.scale - smoothedScale.current) * lerpFactor;

                  // Apply to 3D garment
                  if (garmentGroupRef.current) {
                    garmentGroupRef.current.position.copy(smoothedPos.current);
                    garmentGroupRef.current.rotation.copy(smoothedRot.current);
                    garmentGroupRef.current.scale.setScalar(smoothedScale.current);
                  }

                  // Draw 2D landmarks skeleton on overlay canvas
                  if (canvas && showFitLandmarks) {
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                      ctx.clearRect(0, 0, canvas.width, canvas.height);
                      const w = canvas.width;
                      const h = canvas.height;

                      ctx.strokeStyle = '#4F46E5';
                      ctx.lineWidth = 2.5;
                      ctx.fillStyle = '#818CF8';

                      // Draw skeleton bones
                      const connections = [
                        [11, 12], // Shoulders
                        [11, 13], [13, 15], // Left Arm
                        [12, 14], [14, 16], // Right Arm
                        [11, 23], [12, 24], // Torso sides
                        [23, 24], // Hips
                        [23, 25], [25, 27], // Left Leg
                        [24, 26], [26, 28], // Right Leg
                      ];

                      const lms = transform.landmarks;
                      connections.forEach(([i, j]) => {
                        const p1 = lms[i];
                        const p2 = lms[j];
                        if (p1 && p2 && p1.visibility > 0.4 && p2.visibility > 0.4) {
                          ctx.beginPath();
                          ctx.moveTo(p1.x * w, p1.y * h);
                          ctx.lineTo(p2.x * w, p2.y * h);
                          ctx.stroke();
                        }
                      });

                      // Draw joints
                      lms.forEach((p, idx) => {
                        if (p && p.visibility > 0.4 && idx >= 11 && idx <= 28) {
                          ctx.beginPath();
                          ctx.arc(p.x * w, p.y * h, 4, 0, Math.PI * 2);
                          ctx.fill();
                        }
                      });
                    }
                  } else if (canvas) {
                    const ctx = canvas.getContext('2d');
                    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                  }
                } else {
                  // Transform calculation dropped
                  if (performance.now() - lastDetectedTimeRef.current > 1200) {
                    updateTrackingStatus('tracking_lost');
                  }
                  if (canvas) {
                    const ctx = canvas.getContext('2d');
                    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                  }
                }
              } else {
                // No poses detected
                if (performance.now() - lastDetectedTimeRef.current > 1200) {
                  updateTrackingStatus('looking_for_body');
                }
                if (canvas) {
                  const ctx = canvas.getContext('2d');
                  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                }
              }
            } catch (err) {
              console.warn('Pose frame detection warning:', err);
            }
          }
        }

        // Render Three.js scene
        if (renderer && scene && camera) {
          renderer.render(scene, camera);
        }

        animFrameIdRef.current = requestAnimationFrame(tick);
      };

      animFrameIdRef.current = requestAnimationFrame(tick);
    });

    return () => {
      isRunning = false;
      cancelAnimationFrame(animFrameIdRef.current);
      if (skeletonCanvasRef.current) {
        const ctx = skeletonCanvasRef.current.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, skeletonCanvasRef.current.width, skeletonCanvasRef.current.height);
      }
    };
  }, [mode, webcamStream, showFitLandmarks, garment?.category]);

  // Composite Snapshot Capture (Webcam frame + 3D Garment)
  const captureSnapshot = useCallback(() => {
    if (!rendererRef.current) return;

    try {
      if (mode === 'camera_live' && videoRef.current) {
        // Composite video + 3D WebGL canvas
        const video = videoRef.current;
        const webglCanvas = rendererRef.current.domElement;

        const offscreen = document.createElement('canvas');
        offscreen.width = webglCanvas.width;
        offscreen.height = webglCanvas.height;
        const ctx = offscreen.getContext('2d');

        if (ctx) {
          // Draw mirrored video
          ctx.save();
          ctx.translate(offscreen.width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(video, 0, 0, offscreen.width, offscreen.height);
          ctx.restore();

          // Draw WebGL garment over video
          ctx.drawImage(webglCanvas, 0, 0);

          const compositeUrl = offscreen.toDataURL('image/jpeg', 0.88);
          if (onSnapshotCaptured) onSnapshotCaptured(compositeUrl);
        }
      } else {
        // Virtual Studio Canvas export
        const dataUrl = rendererRef.current.domElement.toDataURL('image/jpeg', 0.88);
        if (onSnapshotCaptured) onSnapshotCaptured(dataUrl);
      }
    } catch (err) {
      console.warn('Could not export composite mirror image:', err);
    }
  }, [mode, onSnapshotCaptured]);

  // Listen for trigger snapshot event
  useEffect(() => {
    const handleSnapEvent = () => captureSnapshot();
    window.addEventListener('mirrora:capture-snapshot', handleSnapEvent);
    return () => window.removeEventListener('mirrora:capture-snapshot', handleSnapEvent);
  }, [captureSnapshot]);

  return (
    <div className="relative w-full h-full min-h-[500px] flex items-center justify-center bg-[#151518] rounded-3xl overflow-hidden shadow-2xl border-4 border-stone-800">
      {/* Subtle Smart Mirror Glass Sheen / Vignette */}
      <div className="absolute inset-0 bg-radial from-transparent via-transparent to-black/60 pointer-events-none z-10" />

      {/* Camera Live Mode Video Layer */}
      {mode === 'camera_live' && (
        <div className="absolute inset-0 z-0 overflow-hidden flex items-center justify-center bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover -scale-x-100 opacity-90"
          />

          {/* 2D Pose Skeleton Overlay Canvas */}
          <canvas
            ref={skeletonCanvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
          />
        </div>
      )}

      {/* Three.js Virtual Studio & Garment Canvas */}
      <div
        ref={containerRef}
        className={`w-full h-full relative outline-none z-10 ${
          mode === 'camera_live' ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Loading Indicator */}
      {loading && mode === 'virtual_studio' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-xs z-20">
          <RefreshCw className="w-8 h-8 text-white/80 animate-spin mb-2" />
          <p className="text-xs font-mono uppercase tracking-widest text-white/70">
            Initializing Mirror Simulation...
          </p>
        </div>
      )}
    </div>
  );
};
