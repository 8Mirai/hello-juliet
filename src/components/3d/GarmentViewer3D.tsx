import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GarmentColor, GarmentItem } from '../../types';
import { getModelFileFromIndexedDB } from '../../services/storage';
import {
  buildProceduralBlazer,
  buildProceduralDress,
  buildProceduralOvershirt,
  buildProceduralTrousers,
  updateGarmentMaterialInGroup,
} from './proceduralGarments';
import { RotateCcw, Compass, Eye, AlertCircle, RefreshCw } from 'lucide-react';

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

interface GarmentViewer3DProps {
  garment: GarmentItem | null;
  activeColorOverride?: GarmentColor;
  customFileUrl?: string | null; // For upload preview before saving
  height?: string | number;
  showControls?: boolean;
}

export const GarmentViewer3D: React.FC<GarmentViewer3DProps> = ({
  garment,
  activeColorOverride,
  customFileUrl,
  height = '420px',
  showControls = true,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [wireframe, setWireframe] = useState<boolean>(false);

  // References to keep across re-renders
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const currentGarmentGroupRef = useRef<THREE.Group | null>(null);
  const animFrameIdRef = useRef<number>(0);
  const isSoftwareGlRef = useRef<boolean>(false);

  // Initialize Scene
  useEffect(() => {
    const container = mountRef.current;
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

    // Renderer setup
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
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftware;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Scene
    const scene = new THREE.Scene();
    scene.background = null; // Transparent so it blends with luxury card background
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(
      38,
      container.clientWidth / container.clientHeight,
      0.1,
      50
    );
    camera.position.set(0, 0.4, 2.8);
    cameraRef.current = camera;

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftware;
    controls.dampingFactor = 0.05;
    controls.minDistance = 1.0;
    controls.maxDistance = 6.0;
    controls.maxPolarAngle = Math.PI * 0.58; // Don't flip below floor
    controls.minPolarAngle = Math.PI * 0.15;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;

    // Studio Environment Reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const envRoom = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(envRoom, 0.04).texture;
    pmremGenerator.dispose();

    // Studio Lighting Rig
    // 1. Key Light (Warm directional)
    const keyLight = new THREE.DirectionalLight(0xfff8ee, 1.8);
    keyLight.position.set(2.5, 3.5, 2.5);
    keyLight.castShadow = !isSoftware;
    if (keyLight.castShadow) {
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    // 2. Fill Light (Cool diffuse)
    const hemiLight = new THREE.HemisphereLight(0xf0f4f8, 0xd4d8de, 1.2);
    hemiLight.position.set(0, 4, 0);
    scene.add(hemiLight);

    // 3. Rim Light (Backlight for edge separation)
    const rimLight = new THREE.DirectionalLight(0xe0e7ff, 1.2);
    rimLight.position.set(-2, 2, -2.5);
    scene.add(rimLight);

    // Contact Shadow Ground Disk
    const shadowGeo = new THREE.PlaneGeometry(2.2, 2.2);
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const ctx = shadowCanvas.getContext('2d');
    if (ctx) {
      const gradient = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
      gradient.addColorStop(0, 'rgba(20, 20, 25, 0.35)');
      gradient.addColorStop(0.5, 'rgba(20, 20, 25, 0.15)');
      gradient.addColorStop(1, 'rgba(20, 20, 25, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = -0.94;
    scene.add(shadowMesh);

    // On-demand render helper
    let isDisposed = false;
    const requestRender = () => {
      if (isDisposed) return;
      renderer.render(scene, camera);
    };

    controls.addEventListener('change', requestRender);

    // Initial render
    requestRender();

    // Resize Observer
    const handleResize = () => {
      if (!container || !renderer || !camera) return;
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      requestRender();
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(animFrameIdRef.current);
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Controlled auto-rotation effect when toggled
  useEffect(() => {
    if (!autoRotate) return;
    let active = true;
    let timerId = 0;

    const tick = () => {
      if (!active) return;
      if (currentGarmentGroupRef.current) {
        currentGarmentGroupRef.current.rotation.y += 0.012;
      }
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        if (controlsRef.current) controlsRef.current.update();
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
      timerId = window.setTimeout(tick, isSoftwareGlRef.current ? 80 : 33);
    };

    tick();
    return () => {
      active = false;
      clearTimeout(timerId);
    };
  }, [autoRotate]);

  // Handle Model Loading & Updating
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    let isCancelled = false;
    setLoading(true);
    setLoadError(null);

    // Cleanly dispose and remove existing garment group
    if (currentGarmentGroupRef.current) {
      scene.remove(currentGarmentGroupRef.current);
      disposeHierarchy(currentGarmentGroupRef.current);
      currentGarmentGroupRef.current = null;
    }

    const colorToApply = activeColorOverride || garment?.currentColor || {
      name: 'Midnight Navy',
      hex: '#1C2541',
      finish: 'matte',
    };

    const setupImportedScene = (model: THREE.Group) => {
      if (isCancelled) return;
      model.name = 'user_imported_garment';

      // Center & normalize scale of imported model
      const bbox = new THREE.Box3().setFromObject(model);
      const size = bbox.getSize(new THREE.Vector3());
      const center = bbox.getCenter(new THREE.Vector3());

      const maxDim = Math.max(size.x, size.y, size.z);
      const targetScale = 1.5 / (maxDim || 1);
      model.scale.setScalar(targetScale);

      // Shift center to (0, 0, 0)
      model.position.x = -center.x * targetScale;
      model.position.y = -center.y * targetScale;
      model.position.z = -center.z * targetScale;

      // Enable shadows and apply color if requested
      model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (wireframe && child.material) {
            child.material.wireframe = true;
          }
        }
      });

      const rootGroup = new THREE.Group();
      rootGroup.add(model);
      scene.add(rootGroup);
      currentGarmentGroupRef.current = rootGroup;

      // Apply initial color customization to imported model meshes
      updateGarmentMaterialInGroup(rootGroup, colorToApply);

      setLoading(false);
      if (rendererRef.current && cameraRef.current) {
        rendererRef.current.render(scene, cameraRef.current);
      }
    };

    // Case 1: Custom file URL (e.g. during upload preview)
    if (customFileUrl) {
      const loader = new GLTFLoader();
      loader.load(
        customFileUrl,
        (gltf) => {
          setupImportedScene(gltf.scene);
        },
        undefined,
        (error) => {
          if (isCancelled) return;
          console.error('Error loading 3D GLTF model:', error);
          setLoadError(
            'Unable to parse the 3D file. Ensure it is a valid .glb or .gltf model with standard meshes and textures.'
          );
          setLoading(false);
        }
      );
      return () => {
        isCancelled = true;
      };
    }

    // Case 2: Saved user-imported model from IndexedDB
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
                setupImportedScene(gltf.scene);
              },
              (err) => {
                if (isCancelled) return;
                console.error('Error parsing stored GLB buffer:', err);
                setLoadError('Failed to parse 3D garment buffer from local storage.');
                setLoading(false);
              }
            );
          } else if (garment.userModelDataUrl) {
            const loader = new GLTFLoader();
            loader.load(
              garment.userModelDataUrl,
              (gltf) => setupImportedScene(gltf.scene),
              undefined,
              () => {
                if (isCancelled) return;
                setLoadError('Model file link expired. Please re-import this garment in Tab 1.');
                setLoading(false);
              }
            );
          } else {
            setLoadError('3D model asset is not present in local storage. Please re-import in Section 01.');
            setLoading(false);
          }
        })
        .catch(() => {
          if (isCancelled) return;
          setLoadError('Could not access IndexedDB storage for this garment.');
          setLoading(false);
        });

      return () => {
        isCancelled = true;
      };
    }

    // Case 2: Procedural Sample Models
    let garmentGroup: THREE.Group;
    const modelId = garment?.sampleModelId || 'blazer';

    switch (modelId) {
      case 'overshirt':
        garmentGroup = buildProceduralOvershirt(colorToApply);
        break;
      case 'trousers':
        garmentGroup = buildProceduralTrousers(colorToApply);
        break;
      case 'dress':
        garmentGroup = buildProceduralDress(colorToApply);
        break;
      case 'blazer':
      default:
        garmentGroup = buildProceduralBlazer(colorToApply);
        break;
    }

    // Apply wireframe if active
    if (wireframe) {
      garmentGroup.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material) {
          child.material.wireframe = true;
        }
      });
    }

    scene.add(garmentGroup);
    currentGarmentGroupRef.current = garmentGroup;
    setLoading(false);
    if (rendererRef.current && cameraRef.current) {
      rendererRef.current.render(scene, cameraRef.current);
    }
  }, [garment?.id, garment?.sampleModelId, customFileUrl, wireframe]);

  // Dynamic Color update when activeColorOverride changes without reloading geometry
  useEffect(() => {
    if (currentGarmentGroupRef.current) {
      const colorToApply = activeColorOverride || garment?.currentColor;
      if (colorToApply) {
        updateGarmentMaterialInGroup(currentGarmentGroupRef.current, colorToApply);
        if (rendererRef.current && sceneRef.current && cameraRef.current) {
          rendererRef.current.render(sceneRef.current, cameraRef.current);
        }
      }
    }
  }, [activeColorOverride, garment?.currentColor]);

  // Reset Camera View Handler
  const handleResetView = useCallback(() => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(0, 0.4, 2.8);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  }, []);

  return (
    <div className="relative w-full overflow-hidden rounded-2xl bg-gradient-to-b from-[#F9F9F8] to-[#EFEFEA] border border-[#E5E5E0] shadow-sm flex flex-col justify-between">
      {/* 3D Canvas Mounting Point */}
      <div
        ref={mountRef}
        style={{ height }}
        className="w-full relative cursor-grab active:cursor-grabbing outline-none"
        aria-label="3D Garment Interactive Viewer"
      />

      {/* Loading Overlay */}
      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#F8F8F7]/80 backdrop-blur-xs z-10 transition-opacity">
          <RefreshCw className="w-7 h-7 text-stone-600 animate-spin mb-2" />
          <p className="text-xs font-medium text-stone-600 tracking-wide uppercase">
            Rendering 3D Garment...
          </p>
        </div>
      )}

      {/* Error Overlay */}
      {loadError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 bg-[#FAF9F6]/95 z-20 text-center">
          <AlertCircle className="w-9 h-9 text-amber-600 mb-3" />
          <h4 className="text-sm font-semibold text-stone-800 mb-1">3D Import Warning</h4>
          <p className="text-xs text-stone-600 max-w-sm mb-4 leading-relaxed">{loadError}</p>
          <div className="text-[11px] text-stone-500 bg-stone-100 p-2.5 rounded-lg border border-stone-200">
            Note: Standard clothing files should feature single or multi-part meshes with PBR material nodes.
          </div>
        </div>
      )}

      {/* Floating HUD Controls */}
      {showControls && !loadError && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-sm border border-stone-200/90 shadow-md text-stone-700 z-10 text-xs select-none">
          <button
            type="button"
            onClick={handleResetView}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full hover:bg-stone-100 text-stone-700 font-medium transition-colors"
            title="Reset Camera View"
            aria-label="Reset View"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset View</span>
          </button>

          <span className="w-px h-4 bg-stone-200" />

          <button
            type="button"
            onClick={() => setAutoRotate(!autoRotate)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors font-medium ${
              autoRotate ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'hover:bg-stone-100 text-stone-700'
            }`}
            title="Toggle 360° Rotation"
            aria-label="Toggle Auto-Rotate"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{autoRotate ? 'Rotating' : '360°'}</span>
          </button>

          <span className="w-px h-4 bg-stone-200" />

          <button
            type="button"
            onClick={() => setWireframe(!wireframe)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors font-medium ${
              wireframe ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'hover:bg-stone-100 text-stone-700'
            }`}
            title="Toggle Wireframe Mesh"
            aria-label="Toggle Wireframe"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{wireframe ? 'Mesh On' : 'Fabric'}</span>
          </button>
        </div>
      )}

      {/* Minimal Top Brand Badge (only in detailed viewers) */}
      {showControls && garment && (
        <div className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-white/85 backdrop-blur-xs border border-stone-200/80 shadow-xs pointer-events-none">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-stone-400">
            {garment.brand}
          </p>
          <p className="text-xs font-semibold text-stone-800 line-clamp-1">{garment.name}</p>
        </div>
      )}

      {/* Interaction Hint (only in detailed viewers) */}
      {showControls && (
        <div className="absolute top-3 right-3 text-[10px] text-stone-400 bg-white/70 backdrop-blur-xs px-2 py-1 rounded-md border border-stone-200/50 pointer-events-none hidden sm:block">
          Click & Drag to Rotate • Scroll to Zoom
        </div>
      )}
    </div>
  );
};
