import * as THREE from 'three';
import { GarmentCategory, GarmentMaterialFinish } from '../../types';
import { GarmentOpaqueBounds } from '../../utils/garmentImageTint';
import { BodyPoseJoints, WorldJoint } from '../../services/poseDetection';

export interface ShowcaseRigData {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  restPositions: Float32Array;
  restNormals: Float32Array;
  uNorms: Float32Array;
  torsoTs: Float32Array;
  wLefts: Float32Array;
  wRights: Float32Array;
  restLocalXs: Float32Array;
  restLocalYs: Float32Array;
  hasSleeves: boolean;
  restLeftShoulderX: number;
  restRightShoulderX: number;
  restLeftArmAngle: number;
  restRightArmAngle: number;
  restArmLen: number;
  shoulderSpanDefault: number;
}

export interface RiggedMeshEntry {
  mesh: THREE.Mesh;
  restPositions: Float32Array;
  restNormals: Float32Array;
  meshWorldInvScale: number;
  normWidth: number;
  normHeight: number;
  hasSleeves: boolean;
}

// Pre-allocated zero-GC scratch helpers for 60fps articulation
const _rsLocal = new THREE.Vector3();
const _lsLocal = new THREE.Vector3();
const _rhLocal = new THREE.Vector3();
const _lhLocal = new THREE.Vector3();
const _reLocal = new THREE.Vector3();
const _leLocal = new THREE.Vector3();
const _rsPad = new THREE.Vector3();
const _lsPad = new THREE.Vector3();
const _rhPad = new THREE.Vector3();
const _lhPad = new THREE.Vector3();
const _topPt = new THREE.Vector3();
const _botPt = new THREE.Vector3();
const _torsoPt = new THREE.Vector3();
const _sleevePt = new THREE.Vector3();
const _armVec = new THREE.Vector3();
const _localVertex = new THREE.Vector3();
const _meshRelMatrix = new THREE.Matrix4();
const _invMeshRel = new THREE.Matrix4();
const _groupWorldMatrixInv = new THREE.Matrix4();

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function finishToSpecularStrength(finish: GarmentMaterialFinish): number {
  switch (finish) {
    case 'leather':
      return 0.34;
    case 'silk':
      return 0.24;
    case 'synthetic':
      return 0.14;
    case 'matte':
    default:
      return 0.04;
  }
}

/**
 * Custom PBR-inspired garment overlay shader:
 * - Feathers opaque silhouette edges so clothing never looks like a hard cutout sticker
 * - Carves a soft anatomical neck/chin cutout at top-center collar in Camera Live mode
 *   with an ambient collar contact shadow so neck & chin always sit cleanly in front
 * - Applies directional 3D torso wrap shading, yaw turn lighting, finish sheen, and room ambient tint
 */
export function createShowcaseFabricShaderMaterial(
  texture: THREE.Texture,
  texWidth: number,
  texHeight: number,
  bounds: GarmentOpaqueBounds,
  finish: GarmentMaterialFinish,
  isLiveCamera: boolean
): THREE.ShaderMaterial {
  const neckCenterU = 0.5 + bounds.centerOffsetX;
  const neckNotchV = clamp(1.0 - bounds.neckNotchYNorm, 0.3, 0.96);
  const neckRx = clamp(bounds.widthRatio * 0.135, 0.045, 0.14);
  const neckRy = clamp(bounds.heightRatio * 0.105, 0.04, 0.12);

  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uTexelSize: { value: new THREE.Vector2(1 / Math.max(1, texWidth), 1 / Math.max(1, texHeight)) },
      uIsLiveCamera: { value: isLiveCamera ? 1.0 : 0.0 },
      uNeckCenterUV: { value: new THREE.Vector2(neckCenterU, neckNotchV) },
      uNeckSizeUV: { value: new THREE.Vector2(neckRx, neckRy) },
      uWebcamAmbient: { value: new THREE.Color(1, 1, 1) },
      uYawShade: { value: 0.0 },
      uFinishSpec: { value: finishToSpecularStrength(finish) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vPosLocal;

      void main() {
        vUv = uv;
        vPosLocal = position;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec2 uTexelSize;
      uniform float uIsLiveCamera;
      uniform vec2 uNeckCenterUV;
      uniform vec2 uNeckSizeUV;
      uniform vec3 uWebcamAmbient;
      uniform float uYawShade;
      uniform float uFinishSpec;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vPosLocal;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.015) discard;

        // Edge feathering via 4-tap neighbor alpha sampling to remove hard PNG cutout halos
        vec2 off = uTexelSize * 1.45;
        float aN = texture2D(uMap, vUv + vec2(0.0, off.y)).a;
        float aS = texture2D(uMap, vUv - vec2(0.0, off.y)).a;
        float aE = texture2D(uMap, vUv + vec2(off.x, 0.0)).a;
        float aW = texture2D(uMap, vUv - vec2(off.x, 0.0)).a;
        float minNeighbor = min(min(aN, aS), min(aE, aW));
        float featheredAlpha = smoothstep(0.04, 0.88, tex.a * 0.65 + minNeighbor * 0.35);

        float neckShadow = 1.0;

        // Soft anatomical neck & chin occlusion cutout + collar shadow in Live Camera mode
        if (uIsLiveCamera > 0.5) {
          float nx = (vUv.x - uNeckCenterUV.x) / max(0.01, uNeckSizeUV.x);
          float ny = (vUv.y - uNeckCenterUV.y) / max(0.01, uNeckSizeUV.y);

          // Upper half stays open vertically for chin & neck; lower half curves into U-neckline
          float dNeck = ny >= 0.0
            ? abs(nx)
            : length(vec2(nx, ny / 0.85));

          // Softly carve neck cutout so chin & neck sit cleanly in front of the collar
          float cutoutMask = smoothstep(0.62, 1.08, dNeck);
          featheredAlpha *= cutoutMask;

          // Soft drop shadow along the inner collar rim directly beneath neck/chin
          float rimZone = smoothstep(0.95, 1.48, dNeck);
          neckShadow = mix(0.70, 1.0, rimZone);
        }

        if (featheredAlpha < 0.015) discard;

        // 3D surface wrap lighting + subtle torso yaw directional falloff
        vec3 N = normalize(vNormalView);
        vec3 L = normalize(vec3(0.24 - uYawShade * 0.55, 0.58, 1.0));
        float ndl = clamp(dot(N, L), 0.0, 1.0);
        float wrapLight = mix(0.76, 1.08, ndl);

        // Subtle cylindrical edge wrap shading & sharp dye-tinted sheen for silk/leather/synthetic
        float viewFacing = clamp(abs(N.z), 0.0, 1.0);
        float cylindricalShade = mix(0.84, 1.0, pow(viewFacing, 0.45));
        float specFactor = pow(clamp(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), 42.0) * uFinishSpec * 0.14;
        vec3 spec = specFactor * (tex.rgb + vec3(0.22));

        // Blend studio lighting smoothly with live webcam room lighting when camera is active
        vec3 ambientAdaptation = mix(vec3(1.0), uWebcamAmbient, uIsLiveCamera * 0.52);

        vec3 litRgb = tex.rgb * wrapLight * cylindricalShade * neckShadow * ambientAdaptation + spec;

        gl_FragColor = vec4(litRgb, featheredAlpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
}

/**
 * Builds precomputed vertex weights on a 36x36 showcase plane so every frame deforms
 * with zero heap allocations. Top collar sits locked at y = 0 (shoulder midpoint).
 */
export function buildShowcaseRigData(
  mesh: THREE.Mesh,
  geometry: THREE.BufferGeometry,
  material: THREE.ShaderMaterial,
  bounds: GarmentOpaqueBounds,
  planeWidth: number,
  planeHeight: number,
  category: GarmentCategory,
  garmentName: string
): ShowcaseRigData {
  const posAttr = geometry.attributes.position;
  const uvAttr = geometry.attributes.uv;
  const normAttr = geometry.attributes.normal;
  const count = posAttr.count;

  const restPositions = new Float32Array(posAttr.array);
  const restNormals = new Float32Array(normAttr.array);
  const uNorms = new Float32Array(count);
  const torsoTs = new Float32Array(count);
  const wLefts = new Float32Array(count);
  const wRights = new Float32Array(count);
  const restLocalXs = new Float32Array(count);
  const restLocalYs = new Float32Array(count);

  const centerU = 0.5 + bounds.centerOffsetX;
  const vTop = 1 - bounds.shoulderLineYNorm;
  const vBot = 1 - bounds.maxY;
  const vSpan = Math.max(0.1, vTop - vBot);

  const torsoToHipFactor =
    category === 'dresses'
      ? 1.48
      : garmentName.toLowerCase().includes('overcoat')
      ? 1.38
      : 1.04;

  const hasSleeves = bounds.hasSleeves && category !== 'dresses';
  const torsoHalfU = bounds.torsoHalfSpanNorm * 2.0; // relative to [-1..1] uNorm

  const opaqueWidthWorld = bounds.widthRatio * planeWidth;
  const shoulderSpanDefault = hasSleeves ? opaqueWidthWorld * torsoHalfU : opaqueWidthWorld * 0.72;
  const restLeftShoulderX = -shoulderSpanDefault * 0.5;
  const restRightShoulderX = shoulderSpanDefault * 0.5;
  const restArmLen = Math.max(0.35, opaqueWidthWorld * 0.42);

  for (let i = 0; i < count; i++) {
    const u = uvAttr.getX(i);
    const v = uvAttr.getY(i);

    const uNorm = (u - centerU) / (bounds.widthRatio * 0.5 || 1);
    const vRatio = (vTop - v) / vSpan;
    const torsoT = vRatio * torsoToHipFactor;

    let wL = 0;
    let wR = 0;
    if (hasSleeves) {
      // Smooth blend across shoulder/armpit crease (no seams or tearing)
      wL = smoothstep(-(torsoHalfU * 0.85), -(torsoHalfU * 1.18), uNorm);
      wR = smoothstep(torsoHalfU * 0.85, torsoHalfU * 1.18, uNorm);
    }

    uNorms[i] = uNorm;
    torsoTs[i] = torsoT;
    wLefts[i] = wL;
    wRights[i] = wR;
    restLocalXs[i] = posAttr.getX(i) + mesh.position.x;
    restLocalYs[i] = posAttr.getY(i) + mesh.position.y;
  }

  return {
    mesh,
    geometry,
    material,
    restPositions,
    restNormals,
    uNorms,
    torsoTs,
    wLefts,
    wRights,
    restLocalXs,
    restLocalYs,
    hasSleeves,
    restLeftShoulderX,
    restRightShoulderX,
    restLeftArmAngle: bounds.armAngleLeftRad,
    restRightArmAngle: bounds.armAngleRightRad,
    restArmLen,
    shoulderSpanDefault,
  };
}

/**
 * Restores exact clean Studio Twin rest positions on a showcase garment mesh.
 */
export function restoreShowcaseRestPose(rig: ShowcaseRigData): void {
  const posAttr = rig.geometry.attributes.position;
  (posAttr.array as Float32Array).set(rig.restPositions);
  posAttr.needsUpdate = true;

  const normAttr = rig.geometry.attributes.normal;
  (normAttr.array as Float32Array).set(rig.restNormals);
  normAttr.needsUpdate = true;
}

/**
 * Deforms the showcase garment mesh in real time from 6 MediaPipe landmarks:
 * - Shoulders (11, 12) + Hips (23, 24): warp & perspective-tilt torso quad (with zero downward collar drop)
 * - Elbows (13, 14): bend & rotate left and right sleeves independently around shoulder pivots
 */
export function deformShowcaseRig(
  rig: ShowcaseRigData,
  joints: BodyPoseJoints,
  shoulderMid: THREE.Vector3,
  calScaleMultiplier: number,
  isFlipped180: boolean,
  breathSway: number
): void {
  const posAttr = rig.geometry.attributes.position;
  const {
    mesh,
    uNorms,
    torsoTs,
    wLefts,
    wRights,
    restLocalXs,
    restLocalYs,
    restPositions,
    hasSleeves,
    restLeftShoulderX,
    restRightShoulderX,
    restLeftArmAngle,
    restRightArmAngle,
    restArmLen,
  } = rig;

  const invCalScale = 1 / Math.max(0.1, calScaleMultiplier);
  const offsetX = mesh.position.x;
  const offsetY = mesh.position.y;
  const flipSign = isFlipped180 ? -1 : 1;

  // Convert smoothed world landmarks into shoulderMid-centered local coordinates
  const setLocal = (out: THREE.Vector3, j: WorldJoint) => {
    out.set(
      (j.x - shoulderMid.x) * invCalScale * flipSign,
      (j.y - shoulderMid.y) * invCalScale * flipSign,
      (j.z - shoulderMid.z) * invCalScale
    );
  };

  setLocal(_rsLocal, joints.rightShoulder);
  setLocal(_lsLocal, joints.leftShoulder);
  setLocal(_rhLocal, joints.rightHip);
  setLocal(_lhLocal, joints.leftHip);
  setLocal(_reLocal, joints.rightElbow);
  setLocal(_leLocal, joints.leftElbow);

  // Subtle tailoring fabric ease outward from anatomical joint centers
  _rsPad.set(_rsLocal.x * 1.24, _rsLocal.y * 1.24, _rsLocal.z + 0.02);
  _lsPad.set(_lsLocal.x * 1.24, _lsLocal.y * 1.24, _lsLocal.z + 0.02);
  _rhPad.set(_rhLocal.x * 1.32, _rhLocal.y, _rhLocal.z + 0.015);
  _lhPad.set(_lhLocal.x * 1.32, _lhLocal.y, _lhLocal.z + 0.015);

  const shoulderWidthWorld = Math.max(0.25, _lsLocal.distanceTo(_rsLocal));

  // Left sleeve delta rotation & scale (screen-left sleeve -> right arm 12 -> 14)
  _armVec.copy(_reLocal).sub(_rsLocal);
  const leftArmLen = Math.hypot(_armVec.x, _armVec.y);
  const liveLeftAngle = leftArmLen > 0.03 ? Math.atan2(_armVec.y, _armVec.x) : restLeftArmAngle;
  const deltaLeftAngle = clamp(normalizeAngleDelta(liveLeftAngle - restLeftArmAngle), -1.65, 1.65);
  const cosL = Math.cos(deltaLeftAngle);
  const sinL = Math.sin(deltaLeftAngle);
  const armScaleL = clamp(leftArmLen / Math.max(0.16, restArmLen * 0.65), 0.72, 1.45);
  const leftElbowDepth = _reLocal.z - _rsLocal.z;

  // Right sleeve delta rotation & scale (screen-right sleeve -> left arm 11 -> 13)
  _armVec.copy(_leLocal).sub(_lsLocal);
  const rightArmLen = Math.hypot(_armVec.x, _armVec.y);
  const liveRightAngle = rightArmLen > 0.03 ? Math.atan2(_armVec.y, _armVec.x) : restRightArmAngle;
  const deltaRightAngle = clamp(normalizeAngleDelta(liveRightAngle - restRightArmAngle), -1.65, 1.65);
  const cosR = Math.cos(deltaRightAngle);
  const sinR = Math.sin(deltaRightAngle);
  const armScaleR = clamp(rightArmLen / Math.max(0.16, restArmLen * 0.65), 0.72, 1.45);
  const rightElbowDepth = _leLocal.z - _lsLocal.z;

  const torsoHalfU = hasSleeves ? 0.5 : 0.92;
  const count = posAttr.count;

  for (let i = 0; i < count; i++) {
    const uNorm = uNorms[i];
    const torsoT = torsoTs[i];
    const wL = wLefts[i];
    const wR = wRights[i];

    // 1. Torso 4-corner perspective warp between shoulders (12, 11) and hips (24, 23)
    const s = uNorm / torsoHalfU;
    const tx = (clamp(s, -1.25, 1.25) + 1) * 0.5;
    _topPt.lerpVectors(_rsPad, _lsPad, tx);
    _botPt.lerpVectors(_rhPad, _lhPad, tx);
    _torsoPt.lerpVectors(_topPt, _botPt, torsoT);

    // Preserve soft chest wrap Z curvature + breathing cloth sway
    const wrapZ = Math.cos(clamp(s, -1, 1) * 1.42) * 0.075 * clamp(shoulderWidthWorld / 0.62, 0.6, 1.5);
    const restZOffset = restPositions[i * 3 + 2] * 0.35;
    _torsoPt.z += wrapZ + restZOffset + breathSway * Math.max(0, torsoT);

    // 2. Independent arm sleeve articulation around shoulder joints
    if (hasSleeves && wL > 0.001) {
      const dx = restLocalXs[i] - restLeftShoulderX;
      const dy = restLocalYs[i];
      const rotX = (dx * cosL - dy * sinL) * armScaleL;
      const rotY = (dx * sinL + dy * cosL) * armScaleL;
      const sleeveT = clamp(Math.hypot(dx, dy) / Math.max(0.2, restArmLen), 0, 1);
      _sleevePt.set(
        _rsPad.x + rotX,
        _rsPad.y + rotY,
        _rsPad.z + leftElbowDepth * sleeveT + 0.02
      );
      _torsoPt.lerp(_sleevePt, wL);
    } else if (hasSleeves && wR > 0.001) {
      const dx = restLocalXs[i] - restRightShoulderX;
      const dy = restLocalYs[i];
      const rotX = (dx * cosR - dy * sinR) * armScaleR;
      const rotY = (dx * sinR + dy * cosR) * armScaleR;
      const sleeveT = clamp(Math.hypot(dx, dy) / Math.max(0.2, restArmLen), 0, 1);
      _sleevePt.set(
        _lsPad.x + rotX,
        _lsPad.y + rotY,
        _lsPad.z + rightElbowDepth * sleeveT + 0.02
      );
      _torsoPt.lerp(_sleevePt, wR);
    }

    posAttr.setXYZ(i, _torsoPt.x - offsetX, _torsoPt.y - offsetY, _torsoPt.z);
  }

  posAttr.needsUpdate = true;
  rig.geometry.computeVertexNormals();
}

/**
 * Collects mesh vertex buffers for .glb / procedural 3D tops so they can also deform
 * smoothly across torso & sleeves in live webcam tracking.
 */
export function collectRiggedMeshEntries(
  rootGroup: THREE.Group,
  hasSleeves: boolean
): RiggedMeshEntry[] {
  rootGroup.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(rootGroup);
  const size = bbox.getSize(new THREE.Vector3());
  const normWidth = Math.max(0.35, size.x);
  const normHeight = Math.max(0.4, size.y);

  const entries: RiggedMeshEntry[] = [];
  rootGroup.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      const posAttr = child.geometry.attributes.position;
      if (!posAttr) return;
      if (!child.geometry.attributes.normal) {
        child.geometry.computeVertexNormals();
      }
      const normAttr = child.geometry.attributes.normal;
      const worldScale = new THREE.Vector3();
      child.getWorldScale(worldScale);

      entries.push({
        mesh: child,
        restPositions: new Float32Array(posAttr.array),
        restNormals: new Float32Array(normAttr.array),
        meshWorldInvScale: 1 / Math.max(0.01, Math.abs(worldScale.x)),
        normWidth,
        normHeight,
        hasSleeves,
      });
    }
  });
  return entries;
}

export function restore3DGarmentRestPose(entries: RiggedMeshEntry[]): void {
  for (let e = 0; e < entries.length; e++) {
    const entry = entries[e];
    const posAttr = entry.mesh.geometry.attributes.position;
    (posAttr.array as Float32Array).set(entry.restPositions);
    posAttr.needsUpdate = true;
    const normAttr = entry.mesh.geometry.attributes.normal;
    if (normAttr) {
      (normAttr.array as Float32Array).set(entry.restNormals);
      normAttr.needsUpdate = true;
    }
  }
}

/**
 * Deforms imported .glb or procedural 3D upper-body garments using 6 MediaPipe landmarks
 * (11, 12, 13, 14, 23, 24) in garmentGroup local coordinates.
 */
export function deform3DGarmentRig(
  entries: RiggedMeshEntry[],
  garmentGroup: THREE.Group,
  joints: BodyPoseJoints,
  shoulderMid: THREE.Vector3,
  calScaleMultiplier: number
): void {
  if (entries.length === 0) return;
  garmentGroup.updateMatrixWorld(true);
  _groupWorldMatrixInv.copy(garmentGroup.matrixWorld).invert();

  const invCalScale = 1 / Math.max(0.1, calScaleMultiplier);
  _rsLocal.set(
    (joints.rightShoulder.x - shoulderMid.x) * invCalScale,
    (joints.rightShoulder.y - shoulderMid.y) * invCalScale,
    joints.rightShoulder.z - shoulderMid.z
  );
  _lsLocal.set(
    (joints.leftShoulder.x - shoulderMid.x) * invCalScale,
    (joints.leftShoulder.y - shoulderMid.y) * invCalScale,
    joints.leftShoulder.z - shoulderMid.z
  );
  _rhLocal.set(
    (joints.rightHip.x - shoulderMid.x) * invCalScale,
    (joints.rightHip.y - shoulderMid.y) * invCalScale,
    joints.rightHip.z - shoulderMid.z
  );
  _lhLocal.set(
    (joints.leftHip.x - shoulderMid.x) * invCalScale,
    (joints.leftHip.y - shoulderMid.y) * invCalScale,
    joints.leftHip.z - shoulderMid.z
  );
  _reLocal.set(
    (joints.rightElbow.x - shoulderMid.x) * invCalScale,
    (joints.rightElbow.y - shoulderMid.y) * invCalScale,
    joints.rightElbow.z - shoulderMid.z
  );
  _leLocal.set(
    (joints.leftElbow.x - shoulderMid.x) * invCalScale,
    (joints.leftElbow.y - shoulderMid.y) * invCalScale,
    joints.leftElbow.z - shoulderMid.z
  );

  _rsPad.set(_rsLocal.x * 1.18, _rsLocal.y * 1.18, _rsLocal.z);
  _lsPad.set(_lsLocal.x * 1.18, _lsLocal.y * 1.18, _lsLocal.z);
  _rhPad.set(_rhLocal.x * 1.24, _rhLocal.y, _rhLocal.z);
  _lhPad.set(_lhLocal.x * 1.24, _lhLocal.y, _lhLocal.z);

  // Rest sleeve direction of standard A-pose 3D garment
  const restLeftAngle = -2.02;
  const restRightAngle = -1.12;

  _armVec.copy(_reLocal).sub(_rsLocal);
  const leftArmLen = Math.hypot(_armVec.x, _armVec.y);
  const deltaL = leftArmLen > 0.03 ? clamp(normalizeAngleDelta(Math.atan2(_armVec.y, _armVec.x) - restLeftAngle), -1.5, 1.5) : 0;
  const cosL = Math.cos(deltaL);
  const sinL = Math.sin(deltaL);

  _armVec.copy(_leLocal).sub(_lsLocal);
  const rightArmLen = Math.hypot(_armVec.x, _armVec.y);
  const deltaR = rightArmLen > 0.03 ? clamp(normalizeAngleDelta(Math.atan2(_armVec.y, _armVec.x) - restRightAngle), -1.5, 1.5) : 0;
  const cosR = Math.cos(deltaR);
  const sinR = Math.sin(deltaR);

  for (let e = 0; e < entries.length; e++) {
    const entry = entries[e];
    const { mesh, restPositions, normWidth, normHeight, hasSleeves } = entry;
    const posAttr = mesh.geometry.attributes.position;

    // Mesh local-to-garmentGroup transform (zero-GC)
    mesh.updateMatrixWorld(true);
    _meshRelMatrix.copy(mesh.matrixWorld).premultiply(_groupWorldMatrixInv);
    _invMeshRel.copy(_meshRelMatrix).invert();

    const shoulderHalfX = normWidth * 0.24;
    const armScaleL = clamp(leftArmLen / Math.max(0.2, normWidth * 0.36), 0.75, 1.38);
    const armScaleR = clamp(rightArmLen / Math.max(0.2, normWidth * 0.36), 0.75, 1.38);

    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      _localVertex.set(
        restPositions[i * 3],
        restPositions[i * 3 + 1],
        restPositions[i * 3 + 2]
      );
      // Transform rest vertex into garmentGroup collar-pivot space
      _localVertex.applyMatrix4(_meshRelMatrix);

      const uNorm = _localVertex.x / Math.max(0.2, normWidth * 0.5);
      const torsoT = clamp((-_localVertex.y) / Math.max(0.25, normHeight * 0.78), -0.18, 1.45);
      const tx = (clamp(uNorm / 0.55, -1.25, 1.25) + 1) * 0.5;

      _topPt.lerpVectors(_rsPad, _lsPad, tx);
      _botPt.lerpVectors(_rhPad, _lhPad, tx);
      _torsoPt.lerpVectors(_topPt, _botPt, torsoT);
      _torsoPt.z += _localVertex.z;

      if (hasSleeves) {
        const wL = smoothstep(-0.34, -0.52, uNorm);
        const wR = smoothstep(0.34, 0.52, uNorm);

        if (wL > 0.001) {
          const dx = _localVertex.x + shoulderHalfX;
          const dy = _localVertex.y;
          _sleevePt.set(
            _rsPad.x + (dx * cosL - dy * sinL) * armScaleL,
            _rsPad.y + (dx * sinL + dy * cosL) * armScaleL,
            _rsPad.z + _localVertex.z + (_reLocal.z - _rsLocal.z) * clamp(Math.abs(dx) / (normWidth * 0.3), 0, 1)
          );
          _torsoPt.lerp(_sleevePt, wL);
        } else if (wR > 0.001) {
          const dx = _localVertex.x - shoulderHalfX;
          const dy = _localVertex.y;
          _sleevePt.set(
            _lsPad.x + (dx * cosR - dy * sinR) * armScaleR,
            _lsPad.y + (dx * sinR + dy * cosR) * armScaleR,
            _lsPad.z + _localVertex.z + (_leLocal.z - _lsLocal.z) * clamp(Math.abs(dx) / (normWidth * 0.3), 0, 1)
          );
          _torsoPt.lerp(_sleevePt, wR);
        }
      }

      // Convert deformed garmentGroup point back to mesh local coordinates
      _torsoPt.applyMatrix4(_invMeshRel);
      posAttr.setXYZ(i, _torsoPt.x, _torsoPt.y, _torsoPt.z);
    }

    posAttr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
}

let ambientCanvas: HTMLCanvasElement | null = null;
let ambientCtx: CanvasRenderingContext2D | null = null;

/**
 * Samples average brightness & color temperature of the webcam feed so the garment
 * lighting adapts naturally to the user's actual room environment.
 */
export function sampleVideoAmbientLight(
  video: HTMLVideoElement,
  outColor: THREE.Color
): void {
  try {
    if (!ambientCanvas) {
      ambientCanvas = document.createElement('canvas');
      ambientCanvas.width = 16;
      ambientCanvas.height = 12;
      ambientCtx = ambientCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!ambientCtx || video.readyState < 2) return;

    ambientCtx.drawImage(video, 0, 0, 16, 12);
    const data = ambientCtx.getImageData(0, 0, 16, 12).data;

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    const total = 16 * 12;

    for (let i = 0; i < data.length; i += 4) {
      rSum += data[i];
      gSum += data[i + 1];
      bSum += data[i + 2];
    }

    const rAvg = rSum / (total * 255);
    const gAvg = gSum / (total * 255);
    const bAvg = bSum / (total * 255);
    const lum = 0.299 * rAvg + 0.587 * gAvg + 0.114 * bAvg;

    // Normalize color cast gently and keep exposure in natural readable range [0.72, 1.18]
    const safeLum = Math.max(0.15, lum);
    const brightnessGain = clamp(0.74 + lum * 0.58, 0.72, 1.18);
    const rTint = clamp((rAvg / safeLum) * brightnessGain, 0.65, 1.25);
    const gTint = clamp((gAvg / safeLum) * brightnessGain, 0.65, 1.25);
    const bTint = clamp((bAvg / safeLum) * brightnessGain, 0.65, 1.25);

    outColor.setRGB(rTint, gTint, bTint);
  } catch {
    // Fallback cleanly if video frame unavailable
  }
}
