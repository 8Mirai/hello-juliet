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
import { renderTintedGarmentToCanvas } from '../../utils/garmentImageTint';
import {
  ShowcaseRigData,
  RiggedMeshEntry,
  createShowcaseFabricShaderMaterial,
  buildShowcaseRigData,
  restoreShowcaseRestPose,
  deformShowcaseRig,
  collectRiggedMeshEntries,
  restore3DGarmentRestPose,
  deform3DGarmentRig,
  sampleVideoAmbientLight,
  finishToSpecularStrength,
} from './mirrorArticulation';
import { RefreshCw } from 'lucide-react';

function disposeHierarchy(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => {
            if ('map' in m && m.map) (m.map as THREE.Texture).dispose();
            m.dispose();
          });
        } else {
          if ('map' in child.material && child.material.map) {
            (child.material.map as THREE.Texture).dispose();
          }
          child.material.dispose();
        }
      }
    }
  });
}

export interface MirrorCalibration {
  verticalOffset: number;
  scaleMultiplier: number;
  flipOrientation180: boolean;
}

interface SmartMirror3DProps {
  garment: GarmentItem | null;
  activeColor: GarmentColor;
  measurements: BodyMeasurements;
  mode: 'virtual_studio' | 'camera_live';
  webcamStream: MediaStream | null;
  showFitLandmarks: boolean;
  viewAngle: 'front' | 'three_quarter' | 'side' | 'full';
  calibration?: MirrorCalibration;
  onSnapshotCaptured?: (dataUrl: string) => void;
  onTrackingStatusChange?: (status: TrackingStatus, confidence?: number) => void;
}

// Module-scope zero-GC scratch objects for 60fps loop
const _goalPos = new THREE.Vector3();
const _ambientColor = new THREE.Color(1, 1, 1);
const _smoothedAmbient = new THREE.Color(1, 1, 1);

function lerpJoint(
  current: { x: number; y: number; z: number; visibility: number },
  target: { x: number; y: number; z: number; visibility: number },
  alpha: number
) {
  current.x = THREE.MathUtils.lerp(current.x, target.x, alpha);
  current.y = THREE.MathUtils.lerp(current.y, target.y, alpha);
  current.z = THREE.MathUtils.lerp(current.z, target.z, alpha);
  current.visibility = target.visibility;
}

export const SmartMirror3D: React.FC<SmartMirror3DProps> = ({
  garment,
  activeColor,
  measurements,
  mode,
  webcamStream,
  showFitLandmarks,
  viewAngle,
  calibration = { verticalOffset: 0, scaleMultiplier: 1, flipOrientation180: false },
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
  const fillLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const podiumMeshRef = useRef<THREE.Mesh | null>(null);
  const podiumRingRef = useRef<THREE.Mesh | null>(null);
  const mannequinGroupRef = useRef<THREE.Group | null>(null);
  const garmentGroupRef = useRef<THREE.Group | null>(null);
  const orientationGroupRef = useRef<THREE.Group | null>(null);
  const landmarksGroupRef = useRef<THREE.Group | null>(null);
  const showcaseMeshRef = useRef<THREE.Mesh | null>(null);
  const showcaseTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const showcaseRigRef = useRef<ShowcaseRigData | null>(null);
  const rigged3DEntriesRef = useRef<RiggedMeshEntry[]>([]);

  // Animation and detection loop refs
  const animFrameIdRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const isSoftwareGlRef = useRef<boolean>(false);

  // Smoothed tracking transform state & live 6-landmark joint targets
  const targetPosRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const targetRotRef = useRef<THREE.Euler>(new THREE.Euler(0, 0, 0));
  const targetScaleRef = useRef<number>(1);
  const smoothedPos = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const smoothedRot = useRef<THREE.Euler>(new THREE.Euler(0, 0, 0));
  const smoothedScale = useRef<number>(1);
  const hasLiveBodyRef = useRef<boolean>(false);
  const targetJointsRef = useRef<BodyPoseTransform['joints'] | null>(null);
  const smoothedJointsRef = useRef<BodyPoseTransform['joints'] | null>(null);
  const ambientTickCounterRef = useRef<number>(0);
  const lastDetectedTimeRef = useRef<number>(0);
  const studioBaseYRef = useRef<number>(0.48);
  const calibrationRef = useRef<MirrorCalibration>(calibration);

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
    keyLightRef.current = keyLight;

    const fillLight = new THREE.HemisphereLight(0xffffff, 0xcdd5e0, 1.4);
    fillLight.position.set(0, 5, 0);
    scene.add(fillLight);
    fillLightRef.current = fillLight;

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
    showcaseMeshRef.current = null;
    showcaseRigRef.current = null;
    rigged3DEntriesRef.current = [];
    orientationGroupRef.current = null;
    if (showcaseTextureRef.current) {
      showcaseTextureRef.current.dispose();
      showcaseTextureRef.current = null;
    }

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

    const isShowcaseImage = garment?.modelType === 'image_showcase' && !!garment.imageUrl;

    // 1. Mannequin scaled to body measurements (used for 3D models only)
    const mannequin = buildVirtualMannequin({
      chest: measurements.chest,
      waist: measurements.waist,
      hips: measurements.hips,
    });
    mannequin.visible = !isShowcaseImage && mode === 'virtual_studio';
    stage.add(mannequin);
    mannequinGroupRef.current = mannequin;

    // 2. Garment
    const color = activeColor;
    const modelId = garment?.sampleModelId || 'blazer';
    const isLowerBody = garment?.category === 'trousers' || garment?.category === 'skirts';
    studioBaseYRef.current = isLowerBody ? -0.04 : 0.44;

    const applyOrientationProps = (oGroup: THREE.Group, isUserGltf: boolean) => {
      const cal = calibrationRef.current;
      oGroup.rotation.z = cal.flipOrientation180 ? Math.PI : 0;
      oGroup.scale.x = isUserGltf && mode === 'camera_live' ? -1 : 1;
    };

    const setupImportedGarment = (model: THREE.Group) => {
      if (isCancelled) return;

      // Center raw model geometry around (0, 0, 0) and normalize to human torso scale
      const bbox = new THREE.Box3().setFromObject(model);
      const size = bbox.getSize(new THREE.Vector3());
      const center = bbox.getCenter(new THREE.Vector3());
      const targetMaxHeight = isLowerBody || garment?.category === 'dresses' ? 1.35 : 1.08;
      const targetScale = Math.min(1.42 / Math.max(size.x, 0.01), targetMaxHeight / Math.max(size.y, 0.01));

      model.scale.setScalar(targetScale);
      model.position.set(-center.x * targetScale, -center.y * targetScale, -center.z * targetScale);

      const ensureDoubleSided = (root: THREE.Object3D) => {
        root.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            if (child.material) {
              if (Array.isArray(child.material)) {
                child.material.forEach((m) => {
                  m.side = THREE.DoubleSide;
                });
              } else {
                child.material.side = THREE.DoubleSide;
              }
            }
          }
        });
      };

      const normHeight = size.y * targetScale;
      const collarOffsetY = isLowerBody ? normHeight * 0.42 : normHeight * 0.36;

      // Inner orientation/pivot wrapper: collar/shoulder line sits at parent (0, 0, 0)
      const oGroup = new THREE.Group();
      oGroup.position.set(0, -collarOffsetY, 0);
      oGroup.add(model);
      applyOrientationProps(oGroup, true);
      orientationGroupRef.current = oGroup;

      // Outer pose-tracked pivot group
      const gGroup = new THREE.Group();
      gGroup.add(oGroup);
      if (mode === 'virtual_studio') {
        gGroup.position.set(0, studioBaseYRef.current + calibrationRef.current.verticalOffset, 0);
        gGroup.scale.setScalar(calibrationRef.current.scaleMultiplier);
      }
      stage.add(gGroup);
      garmentGroupRef.current = gGroup;
      updateGarmentMaterialInGroup(gGroup, color);
      // Ensure double-sided rendering after material update so webcam mirroring (scale.x = -1) never culls front faces
      ensureDoubleSided(gGroup);
      rigged3DEntriesRef.current = !isLowerBody
        ? collectRiggedMeshEntries(gGroup, garment?.category !== 'dresses')
        : [];
      setLoading(false);
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };

    if (isShowcaseImage && garment?.imageUrl) {
      renderTintedGarmentToCanvas(garment.imageUrl, color, garment.originalColor.hex)
        .then(({ canvas, bounds, aspectRatio }) => {
          if (isCancelled) return;

          const texture = new THREE.CanvasTexture(canvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.needsUpdate = true;
          showcaseTextureRef.current = texture;

          const baseHeight =
            garment.category === 'dresses'
              ? 1.56
              : garment.category === 'jackets'
              ? 1.24
              : 1.08;
          const heightFactor = mode === 'virtual_studio' ? Math.max(0.86, Math.min(1.16, measurements.height / 176)) : 1;
          const widthFactor = mode === 'virtual_studio' ? Math.max(0.86, Math.min(1.18, measurements.shoulderWidth / 46)) : 1;

          const visibleHeight = baseHeight * heightFactor;
          const planeHeight = visibleHeight / bounds.heightRatio;
          const planeWidth = planeHeight * aspectRatio * widthFactor;

          // High-resolution 36x36 articulated grid for seamless torso warp & independent sleeve bending
          const geo = new THREE.PlaneGeometry(planeWidth, planeHeight, 36, 36);
          const posAttr = geo.attributes.position;
          for (let i = 0; i < posAttr.count; i++) {
            const x = posAttr.getX(i);
            const normX = Math.max(-1, Math.min(1, x / (planeWidth * 0.5 || 1)));
            const zCurve = Math.cos(normX * (Math.PI * 0.48)) * 0.085;
            posAttr.setZ(i, zCurve);
          }
          geo.computeVertexNormals();

          const mat = createShowcaseFabricShaderMaterial(
            texture,
            canvas.width,
            canvas.height,
            bounds,
            color.finish,
            mode === 'camera_live'
          );

          const mesh = new THREE.Mesh(geo, mat);
          // Collar & Neckline Lock: anchor top collar/shoulder line directly at (0, 0, 0) with zero drop
          const shoulderUVY = 1 - bounds.shoulderLineYNorm;
          const shoulderLocalY = (shoulderUVY - 0.5) * planeHeight;
          mesh.position.x = -bounds.centerOffsetX * planeWidth;
          mesh.position.y = -shoulderLocalY;
          showcaseMeshRef.current = mesh;

          const oGroup = new THREE.Group();
          oGroup.position.set(0, 0, 0);
          oGroup.add(mesh);
          applyOrientationProps(oGroup, false);
          orientationGroupRef.current = oGroup;

          const gGroup = new THREE.Group();
          gGroup.add(oGroup);
          if (mode === 'virtual_studio') {
            gGroup.position.set(0, studioBaseYRef.current + calibrationRef.current.verticalOffset, 0);
            gGroup.scale.setScalar(calibrationRef.current.scaleMultiplier);
          }
          stage.add(gGroup);
          garmentGroupRef.current = gGroup;

          showcaseRigRef.current = buildShowcaseRigData(
            mesh,
            geo,
            mat,
            bounds,
            planeWidth,
            planeHeight,
            garment.category,
            garment.name
          );
          setLoading(false);

          if (rendererRef.current && sceneRef.current && cameraRef.current) {
            rendererRef.current.render(sceneRef.current, cameraRef.current);
          }
        })
        .catch((err) => {
          if (isCancelled) return;
          console.warn('Could not load showcase garment image:', err);
          setLoading(false);
        });
    } else if (garment?.modelType === 'user_gltf') {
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
  }, [garment?.id, garment?.modelType, garment?.imageUrl, garment?.sampleModelId, measurements]);

  // Toggle Visibility, Shader Mode, Rest Pose & Live Calibration between Virtual Studio and Camera Live
  useEffect(() => {
    calibrationRef.current = calibration;
    const isLive = mode === 'camera_live';
    const isShowcase = garment?.modelType === 'image_showcase';
    const isUserGltf = garment?.modelType === 'user_gltf';

    // In Camera Live (or when showing showcase garment photo): hide procedural mannequin body
    if (mannequinGroupRef.current) mannequinGroupRef.current.visible = !isLive && !isShowcase;
    if (podiumMeshRef.current) podiumMeshRef.current.visible = !isLive;
    if (podiumRingRef.current) podiumRingRef.current.visible = !isLive;
    if (landmarksGroupRef.current) landmarksGroupRef.current.visible = !isLive && showFitLandmarks;

    if (showcaseRigRef.current) {
      showcaseRigRef.current.material.uniforms.uIsLiveCamera.value = isLive ? 1.0 : 0.0;
      if (!isLive) {
        showcaseRigRef.current.material.uniforms.uWebcamAmbient.value.setRGB(1, 1, 1);
        showcaseRigRef.current.material.uniforms.uYawShade.value = 0.0;
        restoreShowcaseRestPose(showcaseRigRef.current);
      }
    }

    if (!isLive && rigged3DEntriesRef.current.length > 0) {
      restore3DGarmentRestPose(rigged3DEntriesRef.current);
      if (fillLightRef.current) {
        fillLightRef.current.color.setHex(0xffffff);
        fillLightRef.current.intensity = 1.4;
      }
    }

    if (orientationGroupRef.current) {
      orientationGroupRef.current.rotation.z = calibration.flipOrientation180 ? Math.PI : 0;
      orientationGroupRef.current.scale.x = isUserGltf && isLive ? -1 : 1;
    }

    if (controlsRef.current && cameraRef.current) {
      if (isLive) {
        controlsRef.current.enabled = false;
        cameraRef.current.position.set(0, 0, 3.2);
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      } else {
        controlsRef.current.enabled = true;
        if (garmentGroupRef.current) {
          const studioY = isUserGltf || isShowcase ? studioBaseYRef.current : 0;
          garmentGroupRef.current.position.set(0, studioY + calibration.verticalOffset, 0);
          garmentGroupRef.current.rotation.set(0, 0, 0);
          garmentGroupRef.current.scale.setScalar(calibration.scaleMultiplier);
        }
      }
    }

    if (rendererRef.current && sceneRef.current && cameraRef.current) {
      rendererRef.current.render(sceneRef.current, cameraRef.current);
    }
  }, [mode, showFitLandmarks, garment?.modelType, calibration]);

  // Update Color dynamically
  useEffect(() => {
    let cancelled = false;
    if (garment?.modelType === 'image_showcase' && garment.imageUrl && showcaseMeshRef.current) {
      renderTintedGarmentToCanvas(garment.imageUrl, activeColor, garment.originalColor.hex)
        .then(({ canvas }) => {
          if (cancelled || !showcaseMeshRef.current) return;
          const newTex = new THREE.CanvasTexture(canvas);
          newTex.colorSpace = THREE.SRGBColorSpace;
          newTex.needsUpdate = true;

          const mat = showcaseMeshRef.current.material as THREE.ShaderMaterial;
          const prevTex = showcaseTextureRef.current;
          mat.uniforms.uMap.value = newTex;
          mat.uniforms.uFinishSpec.value = finishToSpecularStrength(activeColor.finish);
          mat.needsUpdate = true;
          showcaseTextureRef.current = newTex;
          if (prevTex) prevTex.dispose();

          if (rendererRef.current && sceneRef.current && cameraRef.current) {
            rendererRef.current.render(sceneRef.current, cameraRef.current);
          }
        })
        .catch(() => {});
    } else if (garmentGroupRef.current) {
      updateGarmentMaterialInGroup(garmentGroupRef.current, activeColor);
      if (garment?.modelType === 'user_gltf') {
        garmentGroupRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach((m) => {
                m.side = THREE.DoubleSide;
              });
            } else {
              child.material.side = THREE.DoubleSide;
            }
          }
        });
      }
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    }
    return () => {
      cancelled = true;
    };
  }, [activeColor, garment?.modelType, garment?.imageUrl, garment?.originalColor.hex]);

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

          // Only run MediaPipe inference when a new video frame arrives
          if (currentTime !== lastVideoTimeRef.current) {
            lastVideoTimeRef.current = currentTime;

            try {
              const startTimeMs = performance.now();
              const result = landmarker.detectForVideo(video, startTimeMs);

              if (result && result.landmarks && result.landmarks.length > 0) {
                const videoAspect =
                  video.videoWidth > 0 && video.videoHeight > 0
                    ? video.videoWidth / video.videoHeight
                    : camera.aspect;
                const transform = extractBodyPoseTransform(
                  result,
                  camera.aspect,
                  garment?.category || 'jackets',
                  videoAspect
                );

                if (transform) {
                  lastDetectedTimeRef.current = performance.now();
                  hasLiveBodyRef.current = true;
                  updateTrackingStatus('body_detected', Math.round(transform.confidence * 100));

                  targetPosRef.current.set(
                    transform.position.x,
                    transform.position.y,
                    transform.position.z
                  );
                  targetRotRef.current.set(
                    transform.rotation.x,
                    transform.rotation.y,
                    transform.rotation.z
                  );
                  targetScaleRef.current = transform.scale;
                  targetJointsRef.current = transform.joints;

                  if (!smoothedJointsRef.current) {
                    smoothedJointsRef.current = structuredClone(transform.joints);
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

                      const connections = [
                        [11, 12],
                        [11, 13], [13, 15],
                        [12, 14], [14, 16],
                        [11, 23], [12, 24],
                        [23, 24],
                        [23, 25], [25, 27],
                        [24, 26], [26, 28],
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
                  if (performance.now() - lastDetectedTimeRef.current > 1200) {
                    hasLiveBodyRef.current = false;
                    updateTrackingStatus('tracking_lost');
                  }
                  if (canvas) {
                    const ctx = canvas.getContext('2d');
                    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                  }
                }
              } else {
                if (performance.now() - lastDetectedTimeRef.current > 1200) {
                  hasLiveBodyRef.current = false;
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

          // Sample webcam room lighting every 15 frames for ambient blending
          ambientTickCounterRef.current++;
          if (ambientTickCounterRef.current % 15 === 0) {
            sampleVideoAmbientLight(video, _ambientColor);
          }
          _smoothedAmbient.lerp(_ambientColor, 0.08);
        }

        // 60fps smooth jitter-free interpolation (THREE.Vector3.lerp + THREE.MathUtils.lerp factor 0.25)
        const cal = calibrationRef.current;
        const smoothFactor = 0.25;
        _goalPos.set(
          targetPosRef.current.x,
          targetPosRef.current.y + cal.verticalOffset,
          targetPosRef.current.z
        );
        const prevX = smoothedPos.current.x;
        const prevY = smoothedPos.current.y;
        smoothedPos.current.lerp(_goalPos, smoothFactor);

        const velX = smoothedPos.current.x - prevX;
        const velY = smoothedPos.current.y - prevY;
        const breathSway = Math.sin(performance.now() * 0.0022) * 0.006;

        smoothedRot.current.x = THREE.MathUtils.lerp(
          smoothedRot.current.x,
          targetRotRef.current.x + velY * 0.65 + breathSway,
          smoothFactor
        );
        smoothedRot.current.y = THREE.MathUtils.lerp(
          smoothedRot.current.y,
          targetRotRef.current.y,
          smoothFactor
        );
        smoothedRot.current.z = THREE.MathUtils.lerp(
          smoothedRot.current.z,
          targetRotRef.current.z - velX * 0.9,
          smoothFactor
        );
        smoothedScale.current = THREE.MathUtils.lerp(
          smoothedScale.current,
          targetScaleRef.current * cal.scaleMultiplier,
          smoothFactor
        );

        // Smooth all 6+ body joints at 60fps
        const tj = targetJointsRef.current;
        const sj = smoothedJointsRef.current;
        if (tj && sj) {
          lerpJoint(sj.leftShoulder, tj.leftShoulder, smoothFactor);
          lerpJoint(sj.rightShoulder, tj.rightShoulder, smoothFactor);
          lerpJoint(sj.leftElbow, tj.leftElbow, smoothFactor);
          lerpJoint(sj.rightElbow, tj.rightElbow, smoothFactor);
          lerpJoint(sj.leftHip, tj.leftHip, smoothFactor);
          lerpJoint(sj.rightHip, tj.rightHip, smoothFactor);
          lerpJoint(sj.nose, tj.nose, smoothFactor);
        }

        const isUpperBodyGarment =
          garment?.category !== 'trousers' && garment?.category !== 'skirts';
        const isArticulatingShowcase = !!(
          hasLiveBodyRef.current &&
          sj &&
          showcaseRigRef.current &&
          isUpperBodyGarment
        );
        const isArticulating3D = !!(
          hasLiveBodyRef.current &&
          sj &&
          !showcaseRigRef.current &&
          rigged3DEntriesRef.current.length > 0 &&
          garmentGroupRef.current &&
          isUpperBodyGarment
        );

        if (orientationGroupRef.current) {
          orientationGroupRef.current.rotation.z = cal.flipOrientation180 ? Math.PI : 0;
          orientationGroupRef.current.scale.x =
            garment?.modelType === 'user_gltf' ? -1 : 1;
        }

        if (showcaseRigRef.current) {
          showcaseRigRef.current.material.uniforms.uWebcamAmbient.value.copy(_smoothedAmbient);
          showcaseRigRef.current.material.uniforms.uYawShade.value = smoothedRot.current.y;
          showcaseRigRef.current.material.uniforms.uIsLiveCamera.value = 1.0;
        } else if (fillLightRef.current) {
          fillLightRef.current.color.copy(_smoothedAmbient);
          fillLightRef.current.intensity = 1.35;
        }

        if (garmentGroupRef.current) {
          if (isArticulatingShowcase && showcaseRigRef.current && sj) {
            // 6-landmark torso & sleeve deformation carries exact scale, roll, yaw & stretch
            garmentGroupRef.current.position.copy(smoothedPos.current);
            garmentGroupRef.current.rotation.set(0, 0, 0);
            garmentGroupRef.current.scale.setScalar(cal.scaleMultiplier);
            deformShowcaseRig(
              showcaseRigRef.current,
              sj,
              smoothedPos.current,
              cal.scaleMultiplier,
              cal.flipOrientation180,
              breathSway
            );
          } else if (isArticulating3D && sj) {
            garmentGroupRef.current.position.copy(smoothedPos.current);
            garmentGroupRef.current.rotation.set(0, 0, 0);
            garmentGroupRef.current.scale.setScalar(cal.scaleMultiplier);
            deform3DGarmentRig(
              rigged3DEntriesRef.current,
              garmentGroupRef.current,
              sj,
              smoothedPos.current,
              cal.scaleMultiplier
            );
          } else {
            garmentGroupRef.current.position.copy(smoothedPos.current);
            garmentGroupRef.current.rotation.copy(smoothedRot.current);
            garmentGroupRef.current.scale.setScalar(smoothedScale.current);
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
      hasLiveBodyRef.current = false;
      cancelAnimationFrame(animFrameIdRef.current);
      if (skeletonCanvasRef.current) {
        const ctx = skeletonCanvasRef.current.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, skeletonCanvasRef.current.width, skeletonCanvasRef.current.height);
      }
    };
  }, [mode, webcamStream, showFitLandmarks, garment?.category, garment?.modelType]);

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
          // Draw mirrored video with object-cover aspect preservation
          const vw = video.videoWidth || offscreen.width;
          const vh = video.videoHeight || offscreen.height;
          const videoRatio = vw / vh;
          const canvasRatio = offscreen.width / offscreen.height;
          let drawW = offscreen.width;
          let drawH = offscreen.height;
          let offsetX = 0;
          let offsetY = 0;
          if (videoRatio > canvasRatio) {
            drawW = offscreen.height * videoRatio;
            offsetX = (offscreen.width - drawW) / 2;
          } else {
            drawH = offscreen.width / videoRatio;
            offsetY = (offscreen.height - drawH) / 2;
          }

          ctx.save();
          ctx.translate(offscreen.width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(video, offsetX, offsetY, drawW, drawH);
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
