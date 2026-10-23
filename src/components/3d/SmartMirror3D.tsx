import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BodyMeasurements, GarmentColor, GarmentItem } from '../../types';
import {
  buildProceduralBlazer,
  buildProceduralDress,
  buildProceduralOvershirt,
  buildProceduralTrousers,
  buildVirtualMannequin,
  updateGarmentMaterialInGroup,
} from './proceduralGarments';
import { RotateCcw, Camera, RefreshCw } from 'lucide-react';

interface SmartMirror3DProps {
  garment: GarmentItem | null;
  activeColor: GarmentColor;
  measurements: BodyMeasurements;
  mode: 'virtual_studio' | 'camera_live';
  webcamStream: MediaStream | null;
  showFitLandmarks: boolean;
  viewAngle: 'front' | 'three_quarter' | 'side' | 'full';
  onSnapshotCaptured?: (dataUrl: string) => void;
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
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const stageGroupRef = useRef<THREE.Group | null>(null);
  const mannequinGroupRef = useRef<THREE.Group | null>(null);
  const garmentGroupRef = useRef<THREE.Group | null>(null);
  const landmarksGroupRef = useRef<THREE.Group | null>(null);
  const animFrameIdRef = useRef<number>(0);

  const [loading, setLoading] = useState<boolean>(true);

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

  // Setup Three.js Scene for Virtual Studio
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
    };
  }, []);

  // Update View Angle Camera Preset
  useEffect(() => {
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
  }, [viewAngle]);

  // Build Mannequin and Garment
  useEffect(() => {
    const stage = stageGroupRef.current;
    if (!stage) return;

    setLoading(true);

    // Clean old objects
    if (mannequinGroupRef.current) stage.remove(mannequinGroupRef.current);
    if (garmentGroupRef.current) stage.remove(garmentGroupRef.current);
    if (landmarksGroupRef.current) stage.remove(landmarksGroupRef.current);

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

    // If user uploaded model
    if (garment?.modelType === 'user_gltf' && garment.userModelDataUrl) {
      const loader = new GLTFLoader();
      loader.load(
        garment.userModelDataUrl,
        (gltf) => {
          const model = gltf.scene;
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
        },
        undefined,
        () => {
          // Fallback to blazer
          const g = buildProceduralBlazer(color);
          stage.add(g);
          garmentGroupRef.current = g;
          setLoading(false);
        }
      );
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

    // 3. Fit Landmarks (Chest, Waist, Hips guidance rings)
    const landmarks = new THREE.Group();
    landmarks.name = 'fit_landmarks';

    const landmarkMat = new THREE.MeshBasicMaterial({
      color: 0x4f46e5,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });

    // Chest ring
    const chestRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.48 * (measurements.chest / 98), 0.006, 6, 32),
      landmarkMat
    );
    chestRing.rotation.x = Math.PI / 2;
    chestRing.position.set(0, 0.42, 0);
    landmarks.add(chestRing);

    // Waist ring
    const waistRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.44 * (measurements.waist / 82), 0.006, 6, 32),
      landmarkMat
    );
    waistRing.rotation.x = Math.PI / 2;
    waistRing.position.set(0, 0.08, 0);
    landmarks.add(waistRing);

    // Hips ring
    const hipsRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.49 * (measurements.hips / 98), 0.006, 6, 32),
      landmarkMat
    );
    hipsRing.rotation.x = Math.PI / 2;
    hipsRing.position.set(0, -0.22, 0);
    landmarks.add(hipsRing);

    landmarks.visible = showFitLandmarks;
    stage.add(landmarks);
    landmarksGroupRef.current = landmarks;
    if (rendererRef.current && sceneRef.current && cameraRef.current) {
      rendererRef.current.render(sceneRef.current, cameraRef.current);
    }
  }, [garment?.id, garment?.sampleModelId, measurements]);

  // Update Color dynamically
  useEffect(() => {
    if (garmentGroupRef.current) {
      updateGarmentMaterialInGroup(garmentGroupRef.current, activeColor);
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    }
  }, [activeColor]);

  // Toggle Landmark visibility
  useEffect(() => {
    if (landmarksGroupRef.current) {
      landmarksGroupRef.current.visible = showFitLandmarks;
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    }
  }, [showFitLandmarks]);

  // Trigger Snapshot
  const captureSnapshot = useCallback(() => {
    if (!rendererRef.current) return;
    try {
      const dataUrl = rendererRef.current.domElement.toDataURL('image/jpeg', 0.88);
      if (onSnapshotCaptured) {
        onSnapshotCaptured(dataUrl);
      }
    } catch (err) {
      console.warn('Could not export canvas to image:', err);
    }
  }, [onSnapshotCaptured]);

  // Expose snapshot capture handler via ref or window event if needed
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
          {/* Subtle clothing alignment guide in Camera Live mode */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="border border-indigo-400/40 rounded-full w-48 h-64 border-dashed animate-pulse flex flex-col items-center justify-between py-4 text-indigo-300 text-[11px] font-mono">
              <span>Align Face & Shoulders</span>
              <span className="text-[10px] text-stone-400">Garment Silhouette Fitted</span>
            </div>
          </div>
        </div>
      )}

      {/* Three.js Virtual Studio Canvas */}
      <div
        ref={containerRef}
        className={`w-full h-full relative cursor-grab active:cursor-grabbing outline-none ${
          mode === 'camera_live' ? 'opacity-85 pointer-events-auto' : 'opacity-100'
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
