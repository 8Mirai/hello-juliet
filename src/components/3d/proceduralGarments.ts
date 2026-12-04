import * as THREE from 'three';
import { GarmentColor, GarmentMaterialFinish } from '../../types';

// Procedural Fabric Textures (Fine Woven Twill Normal Map & Linen Basting Texture)
let cachedNormalMap: THREE.CanvasTexture | null = null;
let cachedLinenTexture: THREE.CanvasTexture | null = null;

/**
 * Generates a crisp, realistic micro-woven herringbone/twill normal map
 * using finite-difference gradients of an interlocking warp/weft thread heightfield.
 */
export function getFabricNormalMap(): THREE.CanvasTexture {
  if (cachedNormalMap) return cachedNormalMap;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Fine 2x2 twill weave pattern + subtle yarn irregularity
      const u = (x / size) * Math.PI * 64;
      const v = (y / size) * Math.PI * 64;
      const warp = Math.sin(u) * 0.5;
      const weft = Math.sin(v) * 0.5;
      const twillPhase = ((x + y) % 8) < 4 ? 1 : -1;
      const grain = Math.sin(x * 0.37 + y * 0.71) * 0.12;
      heights[y * size + x] = (warp + weft) * 0.35 + twillPhase * 0.18 + grain;
    }
  }

  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  const strength = 2.2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + nz * nz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz * invLen) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.needsUpdate = true;
  cachedNormalMap = tex;
  return tex;
}

export function getMannequinLinenTexture(): THREE.CanvasTexture {
  if (cachedLinenTexture) return cachedLinenTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.fillStyle = '#EBE7DE';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle natural linen weave crosshatch
  ctx.fillStyle = '#DFD9CC';
  for (let i = 0; i < 512; i += 3) {
    ctx.fillRect(i, 0, 1, 512);
    ctx.fillRect(0, i, 512, 1);
  }

  // Subtle organic slub flecks
  ctx.fillStyle = '#CFC7B4';
  for (let i = 0; i < 3000; i++) {
    const rx = Math.random() * 512;
    const ry = Math.random() * 512;
    ctx.fillRect(rx, ry, Math.random() * 2 + 0.5, 1);
  }

  // Tailor center seam guidelines
  ctx.strokeStyle = '#B5A894';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.needsUpdate = true;
  cachedLinenTexture = tex;
  return tex;
}

// Fabric PBR Material Builder
export function createFabricMaterial(colorHex: string, finish: GarmentMaterialFinish): THREE.MeshStandardMaterial {
  const color = new THREE.Color(colorHex);
  const normalMap = getFabricNormalMap();

  switch (finish) {
    case 'silk':
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.30,
        metalness: 0.04,
        clearcoat: 0.35,
        clearcoatRoughness: 0.28,
        sheen: 1.0,
        sheenColor: color.clone().offsetHSL(0, -0.05, 0.25),
        sheenRoughness: 0.32,
        normalMap,
        normalScale: new THREE.Vector2(0.14, 0.14),
        side: THREE.DoubleSide,
      });
    case 'leather':
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.28,
        metalness: 0.08,
        clearcoat: 0.65,
        clearcoatRoughness: 0.25,
        normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        side: THREE.DoubleSide,
      });
    case 'synthetic':
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.45,
        metalness: 0.12,
        sheen: 0.4,
        sheenColor: color.clone().offsetHSL(0, 0, 0.15),
        sheenRoughness: 0.5,
        normalMap,
        normalScale: new THREE.Vector2(0.2, 0.2),
        side: THREE.DoubleSide,
      });
    case 'matte':
    default:
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.86,
        metalness: 0.02,
        sheen: 0.65,
        sheenColor: color.clone().offsetHSL(0, -0.08, 0.18),
        sheenRoughness: 0.72,
        normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        side: THREE.DoubleSide,
      });
  }
}

// Fine Sartorial Accent Materials
const hornButtonMaterial = new THREE.MeshStandardMaterial({
  name: 'garment_trim_accent',
  color: 0x1d1714,
  roughness: 0.26,
  metalness: 0.15,
});

const pearlButtonMaterial = new THREE.MeshPhysicalMaterial({
  name: 'garment_trim_accent',
  color: 0xf4f1ea,
  roughness: 0.18,
  metalness: 0.05,
  clearcoat: 0.8,
  iridescence: 0.5,
});

const threadMaterial = new THREE.MeshStandardMaterial({
  name: 'garment_trim_accent',
  color: 0x8a7e72,
  roughness: 0.9,
});

const brassTrimMaterial = new THREE.MeshStandardMaterial({
  name: 'garment_trim_accent',
  color: 0xc49a45,
  roughness: 0.25,
  metalness: 0.88,
});

const darkWoodMaterial = new THREE.MeshStandardMaterial({
  name: 'garment_trim_accent',
  color: 0x2b1d14,
  roughness: 0.38,
  metalness: 0.05,
});

const satinSteelStandMaterial = new THREE.MeshStandardMaterial({
  name: 'garment_trim_accent',
  color: 0x1a1a1e,
  roughness: 0.25,
  metalness: 0.85,
});

const innerLiningMaterial = new THREE.MeshStandardMaterial({
  name: 'garment_lining_accent',
  color: 0x14151a,
  roughness: 0.55,
  metalness: 0.08,
  side: THREE.DoubleSide,
});

const pocketSquareMaterial = new THREE.MeshPhysicalMaterial({
  name: 'garment_trim_accent',
  color: 0xf5f2eb,
  roughness: 0.32,
  sheen: 0.9,
  sheenColor: new THREE.Color(0xffffff),
  side: THREE.DoubleSide,
});

// Helper to build realistic 4-hole tailored horn or mother-of-pearl button
function createTailoredButton(radius = 0.022, isPearl = false): THREE.Group {
  const btnGroup = new THREE.Group();
  const mat = isPearl ? pearlButtonMaterial : hornButtonMaterial;

  const bodyGeo = new THREE.CylinderGeometry(radius, radius * 0.96, 0.006, 20);
  bodyGeo.rotateX(Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, mat);
  btnGroup.add(body);

  const rimGeo = new THREE.TorusGeometry(radius * 0.74, 0.0018, 6, 18);
  const rim = new THREE.Mesh(rimGeo, mat);
  rim.position.z = 0.0032;
  btnGroup.add(rim);

  const stitchGeo = new THREE.BoxGeometry(radius * 0.45, 0.002, 0.0015);
  const stitch1 = new THREE.Mesh(stitchGeo, threadMaterial);
  stitch1.position.z = 0.0036;
  stitch1.rotation.z = Math.PI / 4;
  btnGroup.add(stitch1);

  const stitch2 = stitch1.clone();
  stitch2.rotation.z = -Math.PI / 4;
  btnGroup.add(stitch2);

  return btnGroup;
}

/**
 * Evaluates an anatomical human torso cross-section at a given ring & angle.
 * theta = 0 is center front (+Z), ±PI/2 are sides (±X), PI is center back (-Z).
 */
interface TorsoRing {
  y: number;
  rx: number;        // half-width (left-right)
  rz: number;        // half-depth (front-back)
  zOffset?: number;  // posture S-curve offset in Z
  chestBoost?: number; // subtle pectoral / bust projection
  spineDip?: number;   // realistic center-back spine hollow
  foldAmp?: number;    // subtle fabric gravity fold amplitude
  foldFreq?: number;
  frontGap?: number;   // half-angle opening at center front (in radians)
  hemArch?: number;    // shirt-tail arch (higher on sides)
  shoulderSlope?: number; // drops shoulders down smoothly at |sin(theta)| near 1
}

function sampleTorsoPoint(
  ring: TorsoRing,
  theta: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  // Base anatomical rounded rectangle / super-ellipse torso contour (not a stiff circle!)
  const absSin = Math.abs(sinT);
  const absCos = Math.abs(cosT);
  const superPow = 0.88; // Slight squaring at chest/back & shoulders
  const sx = Math.sign(sinT) * Math.pow(absSin, superPow);
  const cz = Math.sign(cosT) * Math.pow(absCos, superPow);

  let rModX = ring.rx;
  let rModZ = ring.rz;

  // Front pectoral / chest fullness around theta ≈ ±0.48 rad
  if (ring.chestBoost && cosT > 0) {
    const pecL = Math.exp(-Math.pow((theta - 0.52) / 0.36, 2));
    const pecR = Math.exp(-Math.pow((theta + 0.52) / 0.36, 2));
    rModZ += ring.chestBoost * (pecL + pecR);
  }

  // Natural spine depression down the center back (theta near ±PI)
  if (ring.spineDip && cosT < -0.3) {
    const spineGauss = Math.exp(-Math.pow(sinT / 0.28, 2));
    rModZ -= ring.spineDip * spineGauss;
  }

  // Gravity drape folds
  let foldR = 0;
  if (ring.foldAmp) {
    const freq = ring.foldFreq ?? 10;
    foldR = Math.sin(theta * freq + ring.y * 2.1) * ring.foldAmp;
  }

  const x = (rModX + foldR * 0.6) * sx;
  const z = (ring.zOffset ?? 0) + (rModZ + foldR) * cz;

  // Shoulder slope drop & shirt-tail hem curvature
  let y = ring.y;
  if (ring.shoulderSlope) {
    // Drops smoothly toward acromion shoulder tips (|sinT| -> 1)
    y -= ring.shoulderSlope * Math.pow(absSin, 1.8);
  }
  if (ring.hemArch) {
    // Curves upward at the side seams (|sinT| -> 1)
    y += ring.hemArch * Math.pow(absSin, 2.2);
  }

  out.set(x, y, z);
  return out;
}

function buildContouredTorsoGeometry(
  rings: TorsoRing[],
  thetaSegments = 64,
  offsetRadial = 0
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  const numRings = rings.length;
  for (let r = 0; r < numRings; r++) {
    const ring = rings[r];
    const v = r / (numRings - 1);
    const gap = ring.frontGap ?? 0;
    const thetaStart = gap;
    const thetaSpan = Math.PI * 2 - gap * 2;

    for (let s = 0; s <= thetaSegments; s++) {
      const u = s / thetaSegments;
      const theta = thetaStart + u * thetaSpan;
      sampleTorsoPoint(ring, theta, tmp);

      if (offsetRadial !== 0) {
        const lenXZ = Math.hypot(tmp.x, tmp.z) || 1;
        tmp.x += (tmp.x / lenXZ) * offsetRadial;
        tmp.z += (tmp.z / lenXZ) * offsetRadial;
      }

      vertices.push(tmp.x, tmp.y, tmp.z);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < numRings - 1; r++) {
    for (let s = 0; s < thetaSegments; s++) {
      const a = r * (thetaSegments + 1) + s;
      const b = (r + 1) * (thetaSegments + 1) + s;
      const c = (r + 1) * (thetaSegments + 1) + (s + 1);
      const d = r * (thetaSegments + 1) + (s + 1);

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a seamless anatomical tailored sleeve that merges cleanly into the torso shoulder
 * without floating sphere caps or Roblox cylinder joints.
 */
function createTailoredSleeve(
  side: 'left' | 'right',
  fabricMat: THREE.Material,
  options: {
    shoulderX: number;
    shoulderY: number;
    length: number;
    rxTop: number;
    rzTop: number;
    rxCuff: number;
    rzCuff: number;
    outwardFlare: number;
    elbowBendZ: number;
    isShirtCuff?: boolean;
    hasButtons?: boolean;
  }
): THREE.Group {
  const group = new THREE.Group();
  const dir = side === 'left' ? -1 : 1;

  // Path starts inside the shoulder scye and sweeps naturally down and forward at elbow
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(dir * (options.shoulderX - 0.07), options.shoulderY + 0.01, -0.01),
    new THREE.Vector3(dir * (options.shoulderX + 0.025), options.shoulderY - 0.04, 0.0),
    new THREE.Vector3(dir * (options.shoulderX + options.outwardFlare * 0.45), options.shoulderY - options.length * 0.38, 0.02),
    new THREE.Vector3(dir * (options.shoulderX + options.outwardFlare * 0.72), options.shoulderY - options.length * 0.56, options.elbowBendZ),
    new THREE.Vector3(dir * (options.shoulderX + options.outwardFlare * 0.92), options.shoulderY - options.length * 0.82, options.elbowBendZ + 0.03),
    new THREE.Vector3(dir * (options.shoulderX + options.outwardFlare), options.shoulderY - options.length, options.elbowBendZ + 0.045),
  ]);

  const lenSegs = 34;
  const radSegs = 24;
  const frames = curve.computeFrenetFrames(lenSegs, false);

  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= lenSegs; i++) {
    const t = i / lenSegs;
    const pt = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    // Smooth anatomical taper + sleeve cap taper at very top (t < 0.14)
    const capTaper = t < 0.14 ? 0.82 + (t / 0.14) * 0.18 : 1.0;
    // Slight cuff gather pinch just above shirt cuff
    const cuffPinch = options.isShirtCuff && t > 0.88 && t < 0.94 ? 0.92 : 1.0;
    const rx = THREE.MathUtils.lerp(options.rxTop, options.rxCuff, Math.pow(t, 0.85)) * capTaper * cuffPinch;
    const rz = THREE.MathUtils.lerp(options.rzTop, options.rzCuff, Math.pow(t, 0.85)) * capTaper * cuffPinch;

    // Realistic horizontal elbow crease wrinkles around t = 0.48 - 0.62
    const elbowZone = Math.exp(-Math.pow((t - 0.53) / 0.08, 2));

    for (let j = 0; j <= radSegs; j++) {
      const u = j / radSegs;
      const angle = u * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const crease = elbowZone * Math.sin(t * 95) * 0.005 * (0.5 + 0.5 * Math.max(0, sinA));
      const localR1 = (rx + crease) * cosA;
      const localR2 = (rz + crease) * sinA;

      const vx = pt.x + N.x * localR1 + B.x * localR2;
      const vy = pt.y + N.y * localR1 + B.y * localR2;
      const vz = pt.z + N.z * localR1 + B.z * localR2;

      vertices.push(vx, vy, vz);
      uvs.push(u * 2, t * 3);
    }
  }

  for (let i = 0; i < lenSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * (radSegs + 1) + j;
      const b = (i + 1) * (radSegs + 1) + j;
      const c = (i + 1) * (radSegs + 1) + (j + 1);
      const d = i * (radSegs + 1) + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const sleeveGeo = new THREE.BufferGeometry();
  sleeveGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  sleeveGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  sleeveGeo.setIndex(indices);
  sleeveGeo.computeVertexNormals();

  const sleeveMesh = new THREE.Mesh(sleeveGeo, fabricMat);
  sleeveMesh.castShadow = true;
  sleeveMesh.receiveShadow = true;
  group.add(sleeveMesh);

  // Dark inner cuff lining disk recessed slightly inside the sleeve opening for realistic hollow look
  const endPt = curve.getPointAt(1.0);
  const endTangent = curve.getTangentAt(1.0);
  const cuffPlugGeo = new THREE.CircleGeometry(Math.min(options.rxCuff, options.rzCuff) * 0.94, 20);
  const cuffPlug = new THREE.Mesh(cuffPlugGeo, innerLiningMaterial);
  cuffPlug.position.copy(endPt).addScaledVector(endTangent, -0.025);
  cuffPlug.lookAt(endPt.clone().add(endTangent));
  group.add(cuffPlug);

  // Optional kissing cuff buttons on outer wrist
  if (options.hasButtons) {
    for (let b = 0; b < 3; b++) {
      const btn = createTailoredButton(0.011, false);
      const tBtn = 0.95 - b * 0.036;
      const bp = curve.getPointAt(tBtn);
      btn.position.set(bp.x + dir * (options.rxCuff * 0.95), bp.y, bp.z + 0.02);
      btn.rotation.y = dir * (Math.PI * 0.44);
      group.add(btn);
    }
  }

  return group;
}

/**
 * Helper: Creates a curved contoured pocket flap or patch pocket sitting flush against torso curvature
 */
function createContouredPatch(
  rings: TorsoRing[],
  yTop: number,
  yBot: number,
  thetaCenter: number,
  thetaHalfWidth: number,
  offsetOut: number,
  material: THREE.Material
): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  // Interpolate ring profile at a given y
  const sampleAtY = (yVal: number, theta: number): THREE.Vector3 => {
    for (let i = 0; i < rings.length - 1; i++) {
      const r0 = rings[i];
      const r1 = rings[i + 1];
      if ((yVal <= r0.y && yVal >= r1.y) || (yVal >= r0.y && yVal <= r1.y)) {
        const t = (yVal - r0.y) / (r1.y - r0.y || 1);
        const interp: TorsoRing = {
          y: yVal,
          rx: THREE.MathUtils.lerp(r0.rx, r1.rx, t),
          rz: THREE.MathUtils.lerp(r0.rz, r1.rz, t),
          zOffset: THREE.MathUtils.lerp(r0.zOffset ?? 0, r1.zOffset ?? 0, t),
          chestBoost: THREE.MathUtils.lerp(r0.chestBoost ?? 0, r1.chestBoost ?? 0, t),
          spineDip: THREE.MathUtils.lerp(r0.spineDip ?? 0, r1.spineDip ?? 0, t),
        };
        sampleTorsoPoint(interp, theta, tmp);
        const len = Math.hypot(tmp.x, tmp.z) || 1;
        tmp.x += (tmp.x / len) * offsetOut;
        tmp.z += (tmp.z / len) * offsetOut;
        return tmp.clone();
      }
    }
    sampleTorsoPoint(rings[0], theta, tmp);
    return tmp.clone();
  };

  const rows = 6;
  const cols = 10;
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const y = THREE.MathUtils.lerp(yTop, yBot, v);
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const theta = thetaCenter + (u - 0.5) * 2 * thetaHalfWidth;
      const p = sampleAtY(y, theta);
      vertices.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = (r + 1) * (cols + 1) + c;
      const d = r * (cols + 1) + (c + 1);
      const e = (r + 1) * (cols + 1) + (c + 1);
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}

/**
 * 1. ATELIER TAILORED BLAZER
 * Anatomical Italian-cut jacket with sculpted chest fullness, waist suppression,
 * contoured rolled notch lapels lying naturally on the chest, dark satin inner lining,
 * seamless set-in sleeves with kissing buttons, welt breast pocket + pocket square, and cutaway front quarters.
 */
export function buildProceduralBlazer(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_blazer';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // Torso anatomical profile from neck collar stand down to curved cutaway hem
  const torsoRings: TorsoRing[] = [
    { y: 0.51, rx: 0.142, rz: 0.128, zOffset: -0.02, frontGap: 0.36 },                            // Neck opening
    { y: 0.46, rx: 0.295, rz: 0.195, zOffset: -0.014, frontGap: 0.28, shoulderSlope: 0.055 },       // Clavicle / Yoke slope
    { y: 0.36, rx: 0.365, rz: 0.238, zOffset: -0.004, chestBoost: 0.022, spineDip: 0.018, frontGap: 0.18, shoulderSlope: 0.03 }, // Upper Chest / Armhole top
    { y: 0.23, rx: 0.372, rz: 0.248, zOffset: 0.006, chestBoost: 0.025, spineDip: 0.022, frontGap: 0.11 }, // Full Chest
    { y: 0.10, rx: 0.342, rz: 0.228, zOffset: 0.008, spineDip: 0.024, frontGap: 0.04 },            // Upper Waist taper
    { y: -0.03, rx: 0.332, rz: 0.220, zOffset: 0.005, spineDip: 0.02, frontGap: 0.0 },            // Closed Button 1 Waist
    { y: -0.18, rx: 0.362, rz: 0.238, zOffset: -0.005, spineDip: 0.016, frontGap: 0.01 },          // Button 2 Hip
    { y: -0.35, rx: 0.382, rz: 0.250, zOffset: -0.01, frontGap: 0.10 },                           // Front cutaway curve
    { y: -0.44, rx: 0.386, rz: 0.254, zOffset: -0.012, frontGap: 0.20 },                           // Bottom hem
  ];

  // Outer tailored wool shell
  const outerGeo = buildContouredTorsoGeometry(torsoRings, 64);
  const outerMesh = new THREE.Mesh(outerGeo, fabricMat);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  group.add(outerMesh);

  // Inner dark satin lining (inset 7mm inside)
  const liningGeo = buildContouredTorsoGeometry(torsoRings, 56, -0.007);
  const liningMesh = new THREE.Mesh(liningGeo, innerLiningMaterial);
  group.add(liningMesh);

  // Subtle folded collar band wrapping cleanly around the neck (y = 0.49 to 0.55)
  const collarRings: TorsoRing[] = [
    { y: 0.55, rx: 0.140, rz: 0.128, zOffset: -0.022, frontGap: 0.48 },
    { y: 0.515, rx: 0.154, rz: 0.140, zOffset: -0.020, frontGap: 0.40 },
    { y: 0.485, rx: 0.170, rz: 0.155, zOffset: -0.018, frontGap: 0.36 },
  ];
  const collarGeo = buildContouredTorsoGeometry(collarRings, 40, 0.003);
  const collarMesh = new THREE.Mesh(collarGeo, fabricMat);
  collarMesh.castShadow = true;
  group.add(collarMesh);

  // Contoured Rolled Notch Lapels lying flush over chest curvature
  const buildContouredLapel = (side: 'left' | 'right'): THREE.Mesh => {
    const dir = side === 'left' ? -1 : 1;
    const lapelProfile = [
      { y: 0.475, tInner: 0.34, tOuter: 0.54 }, // Collar gorge join
      { y: 0.395, tInner: 0.24, tOuter: 0.62 }, // Upper peak
      { y: 0.335, tInner: 0.18, tOuter: 0.50 }, // Notch indent
      { y: 0.265, tInner: 0.13, tOuter: 0.55 }, // Lower lapel point
      { y: 0.155, tInner: 0.07, tOuter: 0.32 }, // Mid roll
      { y: 0.030, tInner: 0.02, tOuter: 0.13 }, // Top button gorge
    ];

    const geo = new THREE.BufferGeometry();
    const verts: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const tmp = new THREE.Vector3();

    const getChestPoint = (yVal: number, theta: number): THREE.Vector3 => {
      for (let i = 0; i < torsoRings.length - 1; i++) {
        const r0 = torsoRings[i];
        const r1 = torsoRings[i + 1];
        if (yVal <= r0.y && yVal >= r1.y) {
          const f = (yVal - r0.y) / (r1.y - r0.y || 1);
          const interp: TorsoRing = {
            y: yVal,
            rx: THREE.MathUtils.lerp(r0.rx, r1.rx, f),
            rz: THREE.MathUtils.lerp(r0.rz, r1.rz, f),
            zOffset: THREE.MathUtils.lerp(r0.zOffset ?? 0, r1.zOffset ?? 0, f),
            chestBoost: THREE.MathUtils.lerp(r0.chestBoost ?? 0, r1.chestBoost ?? 0, f),
          };
          sampleTorsoPoint(interp, theta, tmp);
          const len = Math.hypot(tmp.x, tmp.z) || 1;
          tmp.x += (tmp.x / len) * 0.010;
          tmp.z += (tmp.z / len) * 0.012;
          return tmp.clone();
        }
      }
      sampleTorsoPoint(torsoRings[1], theta, tmp);
      return tmp.clone();
    };

    const cols = 4;
    for (let r = 0; r < lapelProfile.length; r++) {
      const row = lapelProfile[r];
      const v = r / (lapelProfile.length - 1);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const theta = dir * THREE.MathUtils.lerp(row.tInner, row.tOuter, u);
        const p = getChestPoint(row.y, theta);
        const arch = Math.sin(u * Math.PI) * 0.007;
        p.z += arch;
        verts.push(p.x, p.y, p.z);
        uvs.push(u, v);
      }
    }

    for (let r = 0; r < lapelProfile.length - 1; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = (r + 1) * (cols + 1) + c;
        const d = r * (cols + 1) + (c + 1);
        const e = (r + 1) * (cols + 1) + (c + 1);
        if (side === 'left') {
          idx.push(a, d, b);
          idx.push(b, d, e);
        } else {
          idx.push(a, b, d);
          idx.push(b, e, d);
        }
      }
    }

    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, fabricMat);
    mesh.castShadow = true;
    return mesh;
  };

  group.add(buildContouredLapel('left'));
  group.add(buildContouredLapel('right'));

  // Seamless Set-In Tailored Sleeves nestled cleanly under the shoulder slope
  const sleeveOpts = {
    shoulderX: 0.34,
    shoulderY: 0.295,
    length: 0.72,
    rxTop: 0.095,
    rzTop: 0.118,
    rxCuff: 0.082,
    rzCuff: 0.086,
    outwardFlare: 0.175,
    elbowBendZ: 0.070,
    hasButtons: true,
  };
  group.add(createTailoredSleeve('left', fabricMat, sleeveOpts));
  group.add(createTailoredSleeve('right', fabricMat, sleeveOpts));

  // Contoured Hip Flap Pockets hugging front hip curvature
  group.add(createContouredPatch(torsoRings, -0.14, -0.19, -0.64, 0.24, 0.011, fabricMat));
  group.add(createContouredPatch(torsoRings, -0.14, -0.19, 0.64, 0.24, 0.011, fabricMat));

  // Curved Welt Breast Pocket + Crisp White Silk Pocket Square
  group.add(createContouredPatch(torsoRings, 0.24, 0.215, 0.56, 0.16, 0.012, fabricMat));

  const sqShape = new THREE.Shape();
  sqShape.moveTo(-0.042, 0);
  sqShape.lineTo(-0.015, 0.032);
  sqShape.lineTo(0.01, 0.018);
  sqShape.lineTo(0.038, 0.026);
  sqShape.lineTo(0.042, 0);
  sqShape.closePath();
  const sqGeo = new THREE.ShapeGeometry(sqShape);
  const pocketSquare = new THREE.Mesh(sqGeo, pocketSquareMaterial);
  pocketSquare.position.set(0.185, 0.238, 0.238);
  pocketSquare.rotation.y = 0.46;
  pocketSquare.rotation.z = -0.05;
  group.add(pocketSquare);

  // Two Tailored Horn Front Closure Buttons
  const btnPositions = [
    { y: -0.03, z: 0.232 },
    { y: -0.18, z: 0.244 },
  ];
  btnPositions.forEach((pos) => {
    const btn = createTailoredButton(0.020, false);
    btn.position.set(0.0, pos.y, pos.z);
    group.add(btn);
  });

  group.position.y = 0.04;
  return group;
}

/**
 * 2. MINIMALIST LINEN OVERSHIRT
 * Relaxed camp-collar overshirt with natural vertical linen drape,
 * sculpted open collar hugging clavicles, front button placket,
 * curved shirttail hem, chest patch pocket, and barrel-cuff sleeves.
 */
export function buildProceduralOvershirt(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_overshirt';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  const shirtRings: TorsoRing[] = [
    { y: 0.50, rx: 0.145, rz: 0.130, zOffset: -0.02, frontGap: 0.26 },
    { y: 0.44, rx: 0.305, rz: 0.205, zOffset: -0.01, frontGap: 0.18, shoulderSlope: 0.052 },
    { y: 0.35, rx: 0.375, rz: 0.242, zOffset: 0.0, chestBoost: 0.016, spineDip: 0.012, frontGap: 0.06, shoulderSlope: 0.03 },
    { y: 0.18, rx: 0.372, rz: 0.240, zOffset: 0.005, foldAmp: 0.005, foldFreq: 8, spineDip: 0.012, frontGap: 0.0 },
    { y: -0.04, rx: 0.368, rz: 0.238, zOffset: 0.004, foldAmp: 0.008, foldFreq: 9, frontGap: 0.0 },
    { y: -0.26, rx: 0.382, rz: 0.248, zOffset: 0.0, foldAmp: 0.011, foldFreq: 10, frontGap: 0.0, hemArch: 0.035 },
    { y: -0.43, rx: 0.386, rz: 0.252, zOffset: -0.004, foldAmp: 0.013, foldFreq: 10, frontGap: 0.02, hemArch: 0.075 },
  ];

  // Outer washed linen body
  const shirtGeo = buildContouredTorsoGeometry(shirtRings, 64);
  const shirtMesh = new THREE.Mesh(shirtGeo, fabricMat);
  shirtMesh.castShadow = true;
  shirtMesh.receiveShadow = true;
  group.add(shirtMesh);

  // Dark inner fabric shadow inside neck & shirttail hem
  const innerGeo = buildContouredTorsoGeometry(shirtRings, 48, -0.005);
  const innerMesh = new THREE.Mesh(innerGeo, innerLiningMaterial);
  group.add(innerMesh);

  // Soft Collar Stand around back & sides of neck
  const collarStandRings: TorsoRing[] = [
    { y: 0.545, rx: 0.142, rz: 0.130, zOffset: -0.022, frontGap: 0.40 },
    { y: 0.495, rx: 0.158, rz: 0.144, zOffset: -0.020, frontGap: 0.28 },
  ];
  group.add(new THREE.Mesh(buildContouredTorsoGeometry(collarStandRings, 40, 0.003), fabricMat));

  // Folded Open Camp Collar flaps hugging collarbone contour seamlessly
  group.add(createContouredPatch(shirtRings, 0.48, 0.37, -0.44, 0.28, 0.011, fabricMat));
  group.add(createContouredPatch(shirtRings, 0.48, 0.37, 0.44, 0.28, 0.011, fabricMat));

  // Contoured Front Button Placket strip down center front
  group.add(createContouredPatch(shirtRings, 0.35, -0.41, 0.0, 0.095, 0.009, fabricMat));

  // Minimalist Patch Chest Pocket with angled bevel
  group.add(createContouredPatch(shirtRings, 0.25, 0.07, 0.55, 0.21, 0.010, fabricMat));

  // Relaxed Tailored Sleeves aligned cleanly with dropped shoulder yoke
  const sleeveOpts = {
    shoulderX: 0.35,
    shoulderY: 0.275,
    length: 0.69,
    rxTop: 0.10,
    rzTop: 0.122,
    rxCuff: 0.086,
    rzCuff: 0.086,
    outwardFlare: 0.185,
    elbowBendZ: 0.060,
    isShirtCuff: true,
    hasButtons: false,
  };
  group.add(createTailoredSleeve('left', fabricMat, sleeveOpts));
  group.add(createTailoredSleeve('right', fabricMat, sleeveOpts));

  // 5 Organic Mother-of-Pearl Front Buttons
  const tmp = new THREE.Vector3();
  const btnYs = [0.29, 0.13, -0.03, -0.19, -0.35];
  btnYs.forEach((by, idx) => {
    const r = shirtRings[Math.min(idx + 2, shirtRings.length - 1)];
    sampleTorsoPoint(r, 0, tmp);
    const btn = createTailoredButton(0.016, true);
    btn.position.set(0, by, tmp.z + 0.014);
    group.add(btn);
  });

  group.position.y = 0.05;
  return group;
}

/**
 * 3. STRUCTURED PLEATED TROUSERS
 * Continuous bifurcated pelvic block -> tailored legs with double front knife pleats,
 * sharp vertical front creases, brass side-tab adjusters, and turned-up cuffs.
 */
export function buildProceduralTrousers(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_trousers';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. Tailored Waistband & Contoured Pelvic Block (y = 0.53 down to smooth bifurcated saddle y = 0.05)
  const waistRings: TorsoRing[] = [
    { y: 0.53, rx: 0.305, rz: 0.205, zOffset: 0.0 },                     // Top edge of waistband
    { y: 0.45, rx: 0.312, rz: 0.212, zOffset: 0.0 },                     // Waistband bottom seam
    { y: 0.32, rx: 0.342, rz: 0.228, zOffset: -0.004, foldAmp: 0.007, foldFreq: 12 }, // High hip w/ pleats
    { y: 0.18, rx: 0.352, rz: 0.224, zOffset: -0.006, foldAmp: 0.005, foldFreq: 12 }, // Seat fullness
    { y: 0.05, rx: 0.325, rz: 0.175, zOffset: -0.004 },                  // Fork saddle transition
  ];

  // Add realistic double front knife pleats + smooth figure-8 crotch saddle pinch at bottom
  const pelvicGeo = buildContouredTorsoGeometry(waistRings, 64);
  const pPos = pelvicGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    const px = pPos.getX(i);
    const py = pPos.getY(i);
    const pz = pPos.getZ(i);

    let newZ = pz;
    if (pz > 0.08 && py < 0.45 && py > 0.08) {
      const yFade = Math.sin(((py - 0.08) / 0.37) * Math.PI);
      const pleat1 = Math.exp(-Math.pow((Math.abs(px) - 0.115) / 0.018, 2));
      const pleat2 = Math.exp(-Math.pow((Math.abs(px) - 0.195) / 0.016, 2));
      newZ += (pleat1 * 0.016 + pleat2 * 0.012) * yFade;
    }

    // Pinch center front/back toward saddle near y = 0.05..0.22 so pelvis flows cleanly into two legs
    if (py < 0.24) {
      const saddleT = 1.0 - Math.max(0, (py - 0.05) / 0.19);
      const centerPinch = Math.exp(-Math.pow(px / 0.085, 2));
      newZ *= 1.0 - saddleT * centerPinch * 0.48;
    }
    pPos.setZ(i, newZ);
  }
  pelvicGeo.computeVertexNormals();
  const pelvicMesh = new THREE.Mesh(pelvicGeo, fabricMat);
  pelvicMesh.castShadow = true;
  pelvicMesh.receiveShadow = true;
  group.add(pelvicMesh);

  // Dark inner waistband lining
  const innerWaistGeo = buildContouredTorsoGeometry(waistRings.slice(0, 2), 48, -0.007);
  group.add(new THREE.Mesh(innerWaistGeo, innerLiningMaterial));

  // Side-tab waist adjusters & brushed brass D-ring buckles
  [-1, 1].forEach((dir) => {
    const tabGeo = new THREE.BoxGeometry(0.018, 0.022, 0.085);
    const tab = new THREE.Mesh(tabGeo, fabricMat);
    tab.position.set(dir * 0.304, 0.485, 0.008);
    group.add(tab);

    const buckleGeo = new THREE.BoxGeometry(0.012, 0.028, 0.016);
    const buckle = new THREE.Mesh(buckleGeo, brassTrimMaterial);
    buckle.position.set(dir * 0.308, 0.485, 0.048);
    group.add(buckle);
  });

  // 2. Sculpted Tailored Legs with Pressed Center Crease & Turned-Up Cuffs
  const buildTailoredLeg = (side: 'left' | 'right'): THREE.Group => {
    const legGroup = new THREE.Group();
    const dir = side === 'left' ? -1 : 1;

    // Leg starts smoothly inside the hip saddle (y = 0.20) so pelvic transition has zero horizontal shelf
    const legSpline = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir * 0.172, 0.20, -0.004),
      new THREE.Vector3(dir * 0.172, -0.14, 0.006),
      new THREE.Vector3(dir * 0.168, -0.48, 0.022), // Natural forward knee break
      new THREE.Vector3(dir * 0.164, -0.80, 0.014),
      new THREE.Vector3(dir * 0.162, -1.08, 0.004), // Tailored ankle break
    ]);

    const lenSegs = 36;
    const radSegs = 28;
    const frames = legSpline.computeFrenetFrames(lenSegs, false);

    const verts: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= lenSegs; i++) {
      const t = i / lenSegs;
      const pt = legSpline.getPointAt(t);
      const N = frames.normals[i];
      const B = frames.binormals[i];

      const taper = 1.0 - t * 0.36;
      const cuffBump = t > 0.93 ? 1.055 : 1.0;
      const rx = 0.176 * taper * cuffBump;
      const rz = 0.184 * taper * cuffBump;

      for (let j = 0; j <= radSegs; j++) {
        const u = j / radSegs;
        const angle = u * Math.PI * 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);

        const localX = rx * cosA;
        const localZ = rz * sinA;

        const vxBase = N.x * localX + B.x * localZ;
        const vzBase = N.z * localX + B.z * localZ;
        const alignZ = Math.abs(vzBase) / (Math.hypot(vxBase, vzBase) || 1);
        const creasePinch = Math.pow(alignZ, 8) * 0.018 * (t > 0.10 ? 1 : 0);
        const vzCreased = vzBase + Math.sign(vzBase) * creasePinch;

        verts.push(pt.x + vxBase, pt.y + N.y * localX + B.y * localZ, pt.z + vzCreased);
        uvs.push(u * 2, t * 4);
      }
    }

    for (let i = 0; i < lenSegs; i++) {
      for (let j = 0; j < radSegs; j++) {
        const a = i * (radSegs + 1) + j;
        const b = (i + 1) * (radSegs + 1) + j;
        const c = (i + 1) * (radSegs + 1) + (j + 1);
        const d = i * (radSegs + 1) + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const legGeo = new THREE.BufferGeometry();
    legGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    legGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    legGeo.setIndex(indices);
    legGeo.computeVertexNormals();

    const legMesh = new THREE.Mesh(legGeo, fabricMat);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    legGroup.add(legMesh);

    // Recessed dark ankle hem opening
    const hemPlugGeo = new THREE.CircleGeometry(0.112, 20);
    const hemPlug = new THREE.Mesh(hemPlugGeo, innerLiningMaterial);
    hemPlug.rotation.x = Math.PI / 2;
    hemPlug.position.set(dir * 0.162, -1.06, 0.004);
    legGroup.add(hemPlug);

    return legGroup;
  };

  group.add(buildTailoredLeg('left'));
  group.add(buildTailoredLeg('right'));

  group.position.y = 0.22;
  return group;
}

/**
 * 4. SILK WRAP MIDI DRESS
 * Sculpted surplice wrap bodice hugging bust and waist contours,
 * delicate draped bias flutter cap sleeves, wrapped waist sash & flowing ribbon knot,
 * and 14-flute cascading bias-cut midi skirt.
 */
export function buildProceduralDress(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_dress';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. Contoured Surplice Bodice (refined V-neck wrap tapering smoothly to cinched waist)
  const bodiceRings: TorsoRing[] = [
    { y: 0.48, rx: 0.165, rz: 0.128, zOffset: -0.018, frontGap: 0.24 },
    { y: 0.41, rx: 0.292, rz: 0.192, zOffset: -0.01, frontGap: 0.14, shoulderSlope: 0.045 },
    { y: 0.30, rx: 0.322, rz: 0.222, zOffset: 0.005, chestBoost: 0.032, spineDip: 0.02, frontGap: 0.0 },
    { y: 0.19, rx: 0.278, rz: 0.192, zOffset: 0.004, spineDip: 0.022, frontGap: 0.0 },
    { y: 0.10, rx: 0.262, rz: 0.184, zOffset: 0.0, frontGap: 0.0 },
  ];

  const bodiceGeo = buildContouredTorsoGeometry(bodiceRings, 56);
  const bodiceMesh = new THREE.Mesh(bodiceGeo, fabricMat);
  bodiceMesh.castShadow = true;
  bodiceMesh.receiveShadow = true;
  group.add(bodiceMesh);

  // Subtle dark inner bodice lining matching top collar rim cleanly
  const innerBodiceGeo = buildContouredTorsoGeometry(bodiceRings.slice(0, 2), 40, -0.005);
  group.add(new THREE.Mesh(innerBodiceGeo, innerLiningMaterial));

  // Overlapping Draped Crossover Surplice Panels wrapping gently across bust
  group.add(createContouredPatch(bodiceRings, 0.41, 0.12, -0.18, 0.42, 0.006, fabricMat));
  group.add(createContouredPatch(bodiceRings, 0.41, 0.12, 0.18, 0.42, 0.011, fabricMat));

  // 2. Fluid 14-Flute Bias-Cut Midi Skirt (y = 0.10 down to -1.06)
  const skirtSegY = 36;
  const skirtSegTheta = 72;
  const skirtVerts: number[] = [];
  const skirtUvs: number[] = [];
  const skirtIndices: number[] = [];

  for (let iy = 0; iy <= skirtSegY; iy++) {
    const v = iy / skirtSegY;
    const y = 0.10 - v * 1.16;

    const rx = 0.262 + Math.pow(v, 1.15) * 0.41;
    const rz = 0.184 + Math.pow(v, 1.15) * 0.39;
    const waveAmp = Math.pow(v, 1.2) * 0.055;

    for (let ix = 0; ix <= skirtSegTheta; ix++) {
      const u = ix / skirtSegTheta;
      const theta = u * Math.PI * 2;

      const flute =
        Math.sin(theta * 14 + v * 0.9) * waveAmp +
        Math.cos(theta * 7 - v * 0.5) * waveAmp * 0.35;
      const x = (rx + flute) * Math.sin(theta);
      const z = (rz + flute) * Math.cos(theta);

      skirtVerts.push(x, y, z);
      skirtUvs.push(u * 2, v * 2);
    }
  }

  for (let iy = 0; iy < skirtSegY; iy++) {
    for (let ix = 0; ix < skirtSegTheta; ix++) {
      const a = iy * (skirtSegTheta + 1) + ix;
      const b = (iy + 1) * (skirtSegTheta + 1) + ix;
      const c = (iy + 1) * (skirtSegTheta + 1) + (ix + 1);
      const d = iy * (skirtSegTheta + 1) + (ix + 1);
      skirtIndices.push(a, b, d);
      skirtIndices.push(b, c, d);
    }
  }

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtVerts, 3));
  skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skirtUvs, 2));
  skirtGeo.setIndex(skirtIndices);
  skirtGeo.computeVertexNormals();

  const skirtMesh = new THREE.Mesh(skirtGeo, fabricMat);
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  // 3. Wrapped Waist Sash Belt & Flowing Side Tie Ribbons
  const sashRings: TorsoRing[] = [
    { y: 0.135, rx: 0.274, rz: 0.194, zOffset: 0.0 },
    { y: 0.075, rx: 0.280, rz: 0.198, zOffset: 0.0 },
  ];
  group.add(new THREE.Mesh(buildContouredTorsoGeometry(sashRings, 48, 0.005), fabricMat));

  const ribbonCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.10, 0.14),
    new THREE.Vector3(-0.30, -0.08, 0.22),
    new THREE.Vector3(-0.34, -0.32, 0.28),
    new THREE.Vector3(-0.36, -0.52, 0.34),
  ]);
  const ribbonGeo1 = new THREE.TubeGeometry(ribbonCurve1, 20, 0.032, 10, false);
  ribbonGeo1.scale(1.0, 1.0, 0.35);
  const ribbon1 = new THREE.Mesh(ribbonGeo1, fabricMat);
  ribbon1.castShadow = true;
  group.add(ribbon1);

  const ribbonCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.23, 0.10, 0.14),
    new THREE.Vector3(-0.26, -0.06, 0.24),
    new THREE.Vector3(-0.28, -0.26, 0.30),
  ]);
  const ribbonGeo2 = new THREE.TubeGeometry(ribbonCurve2, 16, 0.028, 10, false);
  ribbonGeo2.scale(1.0, 1.0, 0.35);
  group.add(new THREE.Mesh(ribbonGeo2, fabricMat));

  // 4. Delicate Draped Flutter Cap Sleeves tucked smoothly under the shoulder slope
  const capSleeveOpts = {
    shoulderX: 0.245,
    shoulderY: 0.33,
    length: 0.19,
    rxTop: 0.086,
    rzTop: 0.106,
    rxCuff: 0.108,
    rzCuff: 0.122,
    outwardFlare: 0.105,
    elbowBendZ: 0.008,
    hasButtons: false,
  };
  group.add(createTailoredSleeve('left', fabricMat, capSleeveOpts));
  group.add(createTailoredSleeve('right', fabricMat, capSleeveOpts));

  group.position.y = 0.18;
  return group;
}

/**
 * 5. HAUTE-COUTURE SCULPTED TAILORING MANNEQUIN
 * French Stockman dressmaker form for Virtual Studio Twin mode.
 */
export function buildVirtualMannequin(proportions?: { chest?: number; waist?: number; hips?: number }): THREE.Group {
  const mannequin = new THREE.Group();
  mannequin.name = 'virtual_mannequin';

  const chestScale = proportions?.chest ? proportions.chest / 98 : 1.0;
  const waistScale = proportions?.waist ? proportions.waist / 82 : 1.0;
  const hipScale = proportions?.hips ? proportions.hips / 98 : 1.0;

  const linenMat = new THREE.MeshStandardMaterial({
    color: 0xede9e1,
    map: getMannequinLinenTexture(),
    roughness: 0.82,
    metalness: 0.02,
  });

  // Sculpted Anatomical Dressmaker Form using same elliptical builder
  const formRings: TorsoRing[] = [
    { y: 0.62, rx: 0.095, rz: 0.095, zOffset: -0.02 },
    { y: 0.52, rx: 0.24 * chestScale, rz: 0.16 * chestScale, zOffset: -0.015, shoulderSlope: 0.04 },
    { y: 0.36, rx: 0.33 * chestScale, rz: 0.21 * chestScale, zOffset: 0.0, chestBoost: 0.022, spineDip: 0.018 },
    { y: 0.22, rx: 0.30 * chestScale, rz: 0.195 * chestScale, zOffset: 0.004, spineDip: 0.02 },
    { y: 0.08, rx: 0.255 * waistScale, rz: 0.175 * waistScale, zOffset: 0.005, spineDip: 0.022 },
    { y: -0.08, rx: 0.285 * waistScale, rz: 0.19 * waistScale, zOffset: 0.0 },
    { y: -0.26, rx: 0.35 * hipScale, rz: 0.225 * hipScale, zOffset: -0.008 },
    { y: -0.44, rx: 0.32 * hipScale, rz: 0.205 * hipScale, zOffset: -0.01 },
    { y: -0.50, rx: 0.12, rz: 0.10, zOffset: -0.01 },
  ];

  const formGeo = buildContouredTorsoGeometry(formRings, 48);
  const torsoForm = new THREE.Mesh(formGeo, linenMat);
  torsoForm.castShadow = true;
  torsoForm.receiveShadow = true;
  mannequin.add(torsoForm);

  // Vintage Dark Walnut Finial Neck Cap
  const neckCapGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.018, 0.80),
    new THREE.Vector2(0.052, 0.76),
    new THREE.Vector2(0.028, 0.71),
    new THREE.Vector2(0.072, 0.67),
    new THREE.Vector2(0.098, 0.61),
  ], 24);
  const neckFinial = new THREE.Mesh(neckCapGeo, darkWoodMaterial);
  mannequin.add(neckFinial);

  // Telescoping Satin-Black Steel Stand with Brass Adjustment Knob
  const standPoleGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.12, 18);
  const pole = new THREE.Mesh(standPoleGeo, satinSteelStandMaterial);
  pole.position.set(0, -0.92, 0);
  mannequin.add(pole);

  const collarGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.055, 20);
  const collar = new THREE.Mesh(collarGeo, brassTrimMaterial);
  collar.position.set(0, -0.68, 0);
  mannequin.add(collar);

  const baseGeo = new THREE.CylinderGeometry(0.42, 0.44, 0.048, 32);
  const base = new THREE.Mesh(baseGeo, satinSteelStandMaterial);
  base.position.set(0, -1.48, 0);
  mannequin.add(base);

  const baseRingGeo = new THREE.TorusGeometry(0.42, 0.008, 8, 32);
  const baseRing = new THREE.Mesh(baseRingGeo, brassTrimMaterial);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.set(0, -1.45, 0);
  mannequin.add(baseRing);

  return mannequin;
}

/**
 * Updates an existing 3D garment group's primary fabric materials in place
 * while leaving inner lining, horn/pearl buttons, brass hardware, and pocket square intact.
 */
export function updateGarmentMaterialInGroup(group: THREE.Group, newColor: GarmentColor): void {
  const newMaterial = createFabricMaterial(newColor.hex, newColor.finish);
  newMaterial.name = 'garment_fabric_primary';

  group.traverse((child) => {
    if (child instanceof THREE.Mesh && child.material) {
      const matName = Array.isArray(child.material)
        ? child.material[0]?.name
        : child.material.name;

      if (
        matName === 'garment_trim_accent' ||
        matName === 'garment_lining_accent' ||
        child.material === hornButtonMaterial ||
        child.material === pearlButtonMaterial ||
        child.material === threadMaterial ||
        child.material === brassTrimMaterial ||
        child.material === darkWoodMaterial ||
        child.material === satinSteelStandMaterial ||
        child.material === innerLiningMaterial ||
        child.material === pocketSquareMaterial
      ) {
        return;
      }

      if (!Array.isArray(child.material) && child.material.map) {
        newMaterial.map = child.material.map;
      }
      child.material = newMaterial;
    }
  });
}
