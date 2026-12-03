import * as THREE from 'three';
import { GarmentColor, GarmentMaterialFinish } from '../../types';

// Procedural Fabric Textures (Normal Map & Cloth Weave Bump)
let cachedNormalMap: THREE.CanvasTexture | null = null;
let cachedLinenTexture: THREE.CanvasTexture | null = null;

export function getFabricNormalMap(): THREE.CanvasTexture {
  if (cachedNormalMap) return cachedNormalMap;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const imgData = ctx.createImageData(512, 512);
  const data = imgData.data;

  // Generate woven twill micro-weave + organic cloth drape wrinkles
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const idx = (y * 512 + x) * 4;

      // Fine diagonal textile weave
      const twill = Math.sin((x + y) * 2.2) * 0.4 + Math.cos((x - y) * 2.2) * 0.4;
      // Soft organic drape folds
      const fold1 = Math.sin(x * 0.05 + Math.cos(y * 0.03) * 2.5) * 0.35;
      const fold2 = Math.cos(y * 0.06 + Math.sin(x * 0.04) * 2.0) * 0.25;
      const h = twill * 0.15 + fold1 + fold2;

      // Normal map encoding: R=X, G=Y, B=Z
      data[idx] = Math.min(255, Math.max(0, 128 + h * 65));
      data[idx + 1] = Math.min(255, Math.max(0, 128 + h * 65));
      data[idx + 2] = 235; // Dominant blue normal vector pointing outward
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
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

  // Subtle linen flecks and vertical tailoring basting lines
  ctx.fillStyle = '#D6CEBE';
  for (let i = 0; i < 4000; i++) {
    const rx = Math.random() * 512;
    const ry = Math.random() * 512;
    ctx.fillRect(rx, ry, Math.random() * 2 + 0.5, Math.random() * 2 + 0.5);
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
        roughness: 0.28,
        metalness: 0.06,
        clearcoat: 0.8,
        clearcoatRoughness: 0.18,
        sheen: 1.0,
        sheenColor: color.clone().offsetHSL(0, 0, 0.2),
        sheenRoughness: 0.35,
        normalMap,
        normalScale: new THREE.Vector2(0.3, 0.3),
        side: THREE.DoubleSide,
      });
    case 'leather':
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.24,
        metalness: 0.12,
        clearcoat: 0.9,
        clearcoatRoughness: 0.22,
        normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        side: THREE.DoubleSide,
      });
    case 'synthetic':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.42,
        metalness: 0.2,
        normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        side: THREE.DoubleSide,
      });
    case 'matte':
    default:
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.85,
        metalness: 0.03,
        normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        side: THREE.DoubleSide,
      });
  }
}

// Fine Sartorial Accent Materials
const hornButtonMaterial = new THREE.MeshStandardMaterial({
  color: 0x181412,
  roughness: 0.28,
  metalness: 0.2,
});

const threadMaterial = new THREE.MeshStandardMaterial({
  color: 0x8a7e72,
  roughness: 0.9,
});

const brassTrimMaterial = new THREE.MeshStandardMaterial({
  color: 0xc49a45,
  roughness: 0.25,
  metalness: 0.88,
});

const darkWoodMaterial = new THREE.MeshStandardMaterial({
  color: 0x2b1d14,
  roughness: 0.38,
  metalness: 0.05,
});

const satinSteelStandMaterial = new THREE.MeshStandardMaterial({
  color: 0x1a1a1e,
  roughness: 0.25,
  metalness: 0.85,
});

// Helper to build realistic 4-hole tailored horn button
function createTailoredButton(radius = 0.026): THREE.Group {
  const btnGroup = new THREE.Group();

  // Button body with recessed rim
  const bodyGeo = new THREE.CylinderGeometry(radius, radius * 0.95, 0.008, 24);
  bodyGeo.rotateX(Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, hornButtonMaterial);
  btnGroup.add(body);

  // Recessed inner rim
  const rimGeo = new THREE.TorusGeometry(radius * 0.72, 0.002, 6, 20);
  const rim = new THREE.Mesh(rimGeo, hornButtonMaterial);
  rim.position.z = 0.0045;
  btnGroup.add(rim);

  // Cross thread stitch in center
  const stitchGeo = new THREE.BoxGeometry(radius * 0.5, 0.0025, 0.002);
  const stitch1 = new THREE.Mesh(stitchGeo, threadMaterial);
  stitch1.position.z = 0.0048;
  stitch1.rotation.z = Math.PI / 4;
  btnGroup.add(stitch1);

  const stitch2 = stitch1.clone();
  stitch2.rotation.z = -Math.PI / 4;
  btnGroup.add(stitch2);

  return btnGroup;
}

// Helper to build curved tailored sleeve using a 3D CatmullRom spline
function createCurvedSleeve(
  side: 'left' | 'right',
  material: THREE.Material,
  length = 0.88,
  shoulderRadius = 0.17,
  cuffRadius = 0.115
): THREE.Group {
  const group = new THREE.Group();
  const dir = side === 'left' ? -1 : 1;

  // Natural ergonomic curved arm path: drops from shoulder, bends slightly forward at elbow, tapers to wrist
  const points = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(dir * 0.12, -0.22, 0.02),
    new THREE.Vector3(dir * 0.22, -0.48, 0.06), // Elbow forward bend
    new THREE.Vector3(dir * 0.28, -0.72, 0.1),
    new THREE.Vector3(dir * 0.32, -length, 0.12), // Wrist
  ];
  const curve = new THREE.CatmullRomCurve3(points);

  // Generate tapered tube along curved path
  const tubeGeo = new THREE.TubeGeometry(curve, 32, shoulderRadius, 18, false);

  // Taper radius along curve manually in vertex buffer
  const pos = tubeGeo.attributes.position;
  const radialSegments = 18;
  const tubularSegments = 32;

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const rScale = (1 - t) + t * (cuffRadius / shoulderRadius);
    const centerPoint = curve.getPoint(t);

    for (let j = 0; j <= radialSegments; j++) {
      const vIndex = i * (radialSegments + 1) + j;
      if (vIndex < pos.count) {
        let vx = pos.getX(vIndex);
        let vy = pos.getY(vIndex);
        let vz = pos.getZ(vIndex);

        // Vector from spine center to vertex
        const dx = vx - centerPoint.x;
        const dy = vy - centerPoint.y;
        const dz = vz - centerPoint.z;

        pos.setXYZ(
          vIndex,
          centerPoint.x + dx * rScale,
          centerPoint.y + dy * rScale,
          centerPoint.z + dz * rScale
        );
      }
    }
  }
  tubeGeo.computeVertexNormals();

  const sleeveMesh = new THREE.Mesh(tubeGeo, material);
  sleeveMesh.castShadow = true;
  group.add(sleeveMesh);

  // Sleeve Head Crown (Roped shoulder cap)
  const shoulderCrownGeo = new THREE.SphereGeometry(shoulderRadius * 1.05, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45);
  shoulderCrownGeo.scale(1, 0.7, 1);
  const crown = new THREE.Mesh(shoulderCrownGeo, material);
  crown.position.set(0, 0.04, 0);
  group.add(crown);

  // Tailored cuff with 3 button kissing array
  const cuffRingGeo = new THREE.TorusGeometry(cuffRadius * 1.02, 0.008, 8, 20);
  const cuffRing = new THREE.Mesh(cuffRingGeo, material);
  const endPoint = points[points.length - 1];
  cuffRing.position.copy(endPoint);
  cuffRing.rotation.x = Math.PI / 2;
  group.add(cuffRing);

  // 3 small cuff buttons
  for (let b = 0; b < 3; b++) {
    const btn = createTailoredButton(0.014);
    btn.position.set(endPoint.x + dir * 0.015, endPoint.y + 0.04 + b * 0.035, endPoint.z + 0.08);
    btn.rotation.y = dir * 0.4;
    group.add(btn);
  }

  return group;
}

/**
 * 1. ATELIER TAILORED BLAZER
 * Built with realistic curved shoulder slopes, tailored waist suppression,
 * soft rolled notch lapels, slanted flap pockets, curved quarters, and horn buttons.
 */
export function buildProceduralBlazer(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_blazer';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. Contoured Torso with Waist Suppression & Flared Quarters
  const torsoSplinePoints: THREE.Vector2[] = [
    new THREE.Vector2(0.24, 0.52), // Neckline
    new THREE.Vector2(0.44, 0.44), // Chest
    new THREE.Vector2(0.45, 0.3),  // Mid chest
    new THREE.Vector2(0.39, 0.1),  // Suppressed waist (tailored taper)
    new THREE.Vector2(0.42, -0.12), // Hip curve
    new THREE.Vector2(0.46, -0.36), // Bottom hem flare
    new THREE.Vector2(0.44, -0.42), // Hem tuck
  ];

  // Lathe open front curve (-150° to +150° leaving 60° open front for lapel closure)
  const torsoGeo = new THREE.LatheGeometry(torsoSplinePoints, 36, -Math.PI * 0.85, Math.PI * 1.7);
  torsoGeo.computeVertexNormals();
  const torso = new THREE.Mesh(torsoGeo, fabricMat);
  torso.position.set(0, 0, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  group.add(torso);

  // 2. Rolled Tailored Lapels (Notch Lapel with collar roll)
  const leftLapelShape = new THREE.Shape();
  leftLapelShape.moveTo(0, 0.54);     // High neck
  leftLapelShape.lineTo(0.12, 0.44);   // Collar top
  leftLapelShape.lineTo(0.22, 0.28);   // Upper lapel peak
  leftLapelShape.lineTo(0.16, 0.24);   // Notch indent
  leftLapelShape.lineTo(0.24, 0.18);   // Lower lapel point
  leftLapelShape.lineTo(0.16, -0.04);  // Roll point
  leftLapelShape.lineTo(0.04, -0.22);  // Button gorge
  leftLapelShape.lineTo(0, -0.38);     // Front hem curve
  leftLapelShape.closePath();

  const lapelExtrudeSettings = {
    depth: 0.016,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 2,
    bevelSize: 0.008,
    bevelThickness: 0.008,
  };

  const leftLapelGeo = new THREE.ExtrudeGeometry(leftLapelShape, lapelExtrudeSettings);
  const leftLapel = new THREE.Mesh(leftLapelGeo, fabricMat);
  leftLapel.position.set(-0.21, 0.02, 0.35);
  leftLapel.rotation.y = -0.22;
  leftLapel.rotation.z = -0.02;
  leftLapel.castShadow = true;
  group.add(leftLapel);

  // Right Lapel (Mirrored)
  const rightLapel = leftLapel.clone();
  rightLapel.position.set(0.21, 0.02, 0.35);
  rightLapel.rotation.y = 0.22;
  rightLapel.scale.x = -1;
  group.add(rightLapel);

  // 3. Ergonomic Draped Curved Sleeves
  const leftSleeve = createCurvedSleeve('left', fabricMat, 0.88, 0.17, 0.12);
  leftSleeve.position.set(-0.39, 0.40, 0);
  leftSleeve.rotation.z = 0.18;
  group.add(leftSleeve);

  const rightSleeve = createCurvedSleeve('right', fabricMat, 0.88, 0.17, 0.12);
  rightSleeve.position.set(0.39, 0.40, 0);
  rightSleeve.rotation.z = -0.18;
  group.add(rightSleeve);

  // 4. Slanted Flap Pockets
  const pocketShape = new THREE.Shape();
  pocketShape.moveTo(-0.1, -0.025);
  pocketShape.lineTo(0.1, -0.025);
  pocketShape.lineTo(0.095, 0.025);
  pocketShape.lineTo(-0.095, 0.025);
  pocketShape.closePath();

  const pocketExtrude = new THREE.ExtrudeGeometry(pocketShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.004,
    bevelThickness: 0.004,
  });

  const leftPocket = new THREE.Mesh(pocketExtrude, fabricMat);
  leftPocket.position.set(-0.28, -0.18, 0.36);
  leftPocket.rotation.y = -0.32;
  leftPocket.rotation.z = -0.08; // Sartorial slanted pocket angle
  group.add(leftPocket);

  const rightPocket = leftPocket.clone();
  rightPocket.position.set(0.28, -0.18, 0.36);
  rightPocket.rotation.y = 0.32;
  rightPocket.rotation.z = 0.08;
  rightPocket.scale.x = -1;
  group.add(rightPocket);

  // 5. Welt Breast Pocket with Silk Pocket Square
  const breastPocketGeo = new THREE.BoxGeometry(0.12, 0.02, 0.01);
  const breastPocket = new THREE.Mesh(breastPocketGeo, fabricMat);
  breastPocket.position.set(-0.21, 0.18, 0.41);
  breastPocket.rotation.y = -0.22;
  breastPocket.rotation.z = 0.06;
  group.add(breastPocket);

  // Pocket square peak
  const silkSquareGeo = new THREE.ConeGeometry(0.032, 0.045, 3);
  silkSquareGeo.rotateX(Math.PI);
  const silkSquareMat = new THREE.MeshPhysicalMaterial({
    color: 0xf5f3ee,
    roughness: 0.25,
    clearcoat: 0.6,
  });
  const pocketSquare = new THREE.Mesh(silkSquareGeo, silkSquareMat);
  pocketSquare.position.set(-0.21, 0.205, 0.415);
  pocketSquare.rotation.z = 0.2;
  group.add(pocketSquare);

  // 6. Tailored Horn Front Buttons
  for (let i = 0; i < 2; i++) {
    const btn = createTailoredButton(0.024);
    btn.position.set(0.01, -0.04 - i * 0.16, 0.44);
    group.add(btn);
  }

  group.position.y = 0.05;
  return group;
}

/**
 * 2. MINIMALIST LINEN OVERSHIRT
 * Built with realistic camp collar, relaxed chest drape folds, curved shirt-tail hem,
 * pleated cuffs, chest patch pocket, and organic shell buttons.
 */
export function buildProceduralOvershirt(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_overshirt';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. Relaxed Boxy Shirt Body with natural gravity drape ripples
  const shirtPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.24, 0.48), // Neckline
    new THREE.Vector2(0.44, 0.42), // Sloping drop shoulders
    new THREE.Vector2(0.45, 0.2),  // Chest
    new THREE.Vector2(0.44, -0.05), // Relaxed straight waist
    new THREE.Vector2(0.45, -0.32), // Low hip
    new THREE.Vector2(0.43, -0.42), // Curved hem
  ];

  const shirtGeo = new THREE.LatheGeometry(shirtPoints, 36);
  // Add subtle vertical drape wave to vertices
  const pos = shirtGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    // Subtle linen vertical drape wrinkles
    const ripple = Math.sin(angle * 8 + y * 2.5) * 0.014 * (1.0 - (y + 0.42) / 0.9);
    pos.setX(i, x + Math.cos(angle) * ripple);
    pos.setZ(i, z + Math.sin(angle) * ripple);
  }
  shirtGeo.computeVertexNormals();

  const shirtBody = new THREE.Mesh(shirtGeo, fabricMat);
  shirtBody.castShadow = true;
  group.add(shirtBody);

  // 2. Open Camp Collar (Lays flat and wide over clavicles)
  const collarShape = new THREE.Shape();
  collarShape.moveTo(-0.24, 0.48);
  collarShape.lineTo(-0.16, 0.38);
  collarShape.lineTo(-0.06, 0.28);
  collarShape.lineTo(0.06, 0.28);
  collarShape.lineTo(0.16, 0.38);
  collarShape.lineTo(0.24, 0.48);
  collarShape.lineTo(0, 0.52);
  collarShape.closePath();

  const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
    depth: 0.015,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.006,
    bevelThickness: 0.006,
  });
  const collar = new THREE.Mesh(collarGeo, fabricMat);
  collar.position.set(0, 0, 0.32);
  collar.rotation.x = 0.25;
  group.add(collar);

  // 3. Front Center Button Placket
  const placketGeo = new THREE.BoxGeometry(0.065, 0.88, 0.018);
  const placket = new THREE.Mesh(placketGeo, fabricMat);
  placket.position.set(0, 0.02, 0.45);
  group.add(placket);

  // 4. Relaxed Sleeves with Cuff Pleats
  const leftSleeve = createCurvedSleeve('left', fabricMat, 0.84, 0.175, 0.13);
  leftSleeve.position.set(-0.39, 0.38, 0);
  leftSleeve.rotation.z = 0.20;
  group.add(leftSleeve);

  const rightSleeve = createCurvedSleeve('right', fabricMat, 0.84, 0.175, 0.13);
  rightSleeve.position.set(0.39, 0.38, 0);
  rightSleeve.rotation.z = -0.20;
  group.add(rightSleeve);

  // 5. Minimalist Patch Chest Pocket
  const pocketGeo = new THREE.BoxGeometry(0.15, 0.17, 0.014);
  const pocket = new THREE.Mesh(pocketGeo, fabricMat);
  pocket.position.set(-0.2, 0.14, 0.44);
  pocket.rotation.y = -0.18;
  group.add(pocket);

  // 6. Natural Iridescent Shell Buttons (4 down the front)
  for (let i = 0; i < 4; i++) {
    const btn = createTailoredButton(0.018);
    btn.position.set(0, 0.28 - i * 0.17, 0.465);
    group.add(btn);
  }

  group.position.y = 0.04;
  return group;
}

/**
 * 3. STRUCTURED PLEATED TROUSERS
 * Built with tailored waistband, side tabs, front knife pleats,
 * crisp center crease line, gentle knee drape, and tailored cuff breaks.
 */
export function buildProceduralTrousers(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_trousers';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. High-Waisted Tailored Waistband with Curved Seat
  const waistPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.38, 0.54), // Top waistband
    new THREE.Vector2(0.39, 0.44), // Waistband seam
    new THREE.Vector2(0.41, 0.24), // High hip
    new THREE.Vector2(0.43, 0.05), // Full pelvic seat
    new THREE.Vector2(0.41, -0.08), // Crotch fork level
  ];

  const waistGeo = new THREE.LatheGeometry(waistPoints, 32);
  const waistMesh = new THREE.Mesh(waistGeo, fabricMat);
  waistMesh.castShadow = true;
  group.add(waistMesh);

  // Side Waist Adjusters with Brass Buckles
  const buckleGeo = new THREE.BoxGeometry(0.04, 0.025, 0.015);
  const leftBuckle = new THREE.Mesh(buckleGeo, brassTrimMaterial);
  leftBuckle.position.set(-0.39, 0.48, 0);
  group.add(leftBuckle);

  const rightBuckle = leftBuckle.clone();
  rightBuckle.position.set(0.39, 0.48, 0);
  group.add(rightBuckle);

  // Helper for Tailored Leg with Crisp Crease Lines & Natural Forward Knee Break
  const buildTailoredLeg = (side: 'left' | 'right'): THREE.Group => {
    const legGroup = new THREE.Group();
    const dir = side === 'left' ? -1 : 1;

    // Organic leg curve: thigh -> knee curve -> calf -> ankle hem
    const legSpline = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.28, 0.01),
      new THREE.Vector3(0, -0.56, 0.03), // Subtle forward knee break
      new THREE.Vector3(0, -0.84, 0.02),
      new THREE.Vector3(0, -1.1, 0),    // Ankle
    ]);

    const legTube = new THREE.TubeGeometry(legSpline, 32, 0.19, 18, false);

    // Taper leg toward ankle and pinch front vertex row for the knife pleat crease
    const pos = legTube.attributes.position;
    for (let i = 0; i <= 32; i++) {
      const t = i / 32;
      const taper = (1 - t * 0.38); // 38% taper at hem
      const c = legSpline.getPoint(t);

      for (let j = 0; j <= 18; j++) {
        const vIndex = i * 19 + j;
        if (vIndex < pos.count) {
          let vx = pos.getX(vIndex);
          let vy = pos.getY(vIndex);
          let vz = pos.getZ(vIndex);

          let dx = (vx - c.x) * taper;
          let dy = (vy - c.y);
          let dz = (vz - c.z) * taper;

          // Pinch front centerline outward to form a sharp crease line
          if (dz > 0.08 && Math.abs(dx) < 0.06) {
            dz *= 1.15;
          }

          pos.setXYZ(vIndex, c.x + dx, c.y + dy, c.z + dz);
        }
      }
    }
    legTube.computeVertexNormals();

    const legMesh = new THREE.Mesh(legTube, fabricMat);
    legMesh.castShadow = true;
    legGroup.add(legMesh);

    // Tailored Turn-Up Cuff at Hem
    const cuffGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.06, 20);
    const cuff = new THREE.Mesh(cuffGeo, fabricMat);
    cuff.position.set(0, -1.08, 0);
    legGroup.add(cuff);

    legGroup.position.set(dir * 0.2, -0.05, 0);
    return legGroup;
  };

  group.add(buildTailoredLeg('left'));
  group.add(buildTailoredLeg('right'));

  // Front Double Knife Pleats at Waist
  const pleatGeo = new THREE.BoxGeometry(0.015, 0.35, 0.02);
  const leftPleat = new THREE.Mesh(pleatGeo, fabricMat);
  leftPleat.position.set(-0.16, 0.28, 0.38);
  group.add(leftPleat);

  const rightPleat = leftPleat.clone();
  rightPleat.position.set(0.16, 0.28, 0.38);
  group.add(rightPleat);

  group.position.y = 0.22;
  return group;
}

/**
 * 4. SILK WRAP MIDI DRESS
 * Built with surplice wrap crossover neckline, gathered bust drape,
 * fluid 12-flute cascading midi skirt, belted sash knot, and flutter sleeves.
 */
export function buildProceduralDress(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_dress';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. Surplice Crossover Wrap Bodice
  const bodicePoints: THREE.Vector2[] = [
    new THREE.Vector2(0.2, 0.52),  // Delicate neck
    new THREE.Vector2(0.36, 0.42), // Sloping shoulders
    new THREE.Vector2(0.38, 0.28), // Contoured bust
    new THREE.Vector2(0.29, 0.1),  // Cinched waist
  ];
  const bodiceGeo = new THREE.LatheGeometry(bodicePoints, 32);
  const bodice = new THREE.Mesh(bodiceGeo, fabricMat);
  bodice.castShadow = true;
  group.add(bodice);

  // Surplice V-Neck Diagonal Overlap Lapels
  const vNeckLapelGeo = new THREE.BoxGeometry(0.08, 0.44, 0.02);
  const leftV = new THREE.Mesh(vNeckLapelGeo, fabricMat);
  leftV.position.set(-0.1, 0.36, 0.32);
  leftV.rotation.z = -0.48;
  leftV.rotation.y = -0.18;
  group.add(leftV);

  const rightV = new THREE.Mesh(vNeckLapelGeo, fabricMat);
  rightV.position.set(0.1, 0.36, 0.33);
  rightV.rotation.z = 0.48;
  rightV.rotation.y = 0.18;
  group.add(rightV);

  // 2. Fluid 12-Flute Cascading Midi Skirt with Realistic Undulating Drape Waves
  // We construct a custom subdivided lathe with harmonic drape wave flutes
  const skirtSegmentsY = 32;
  const skirtSegmentsTheta = 48;
  const skirtGeo = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];

  for (let iy = 0; iy <= skirtSegmentsY; iy++) {
    const v = iy / skirtSegmentsY;
    const y = 0.1 - v * 1.25; // cascades from waist (0.1) down to midi hem (-1.15)

    // Base A-line flare: narrows at waist (0.29) and flares dramatically to hem (0.75)
    const baseRadius = 0.29 + v * 0.48 + v * v * 0.12;
    // Harmonic drape fluting amplitude grows stronger toward the hem
    const waveAmp = v * 0.065;

    for (let ix = 0; ix <= skirtSegmentsTheta; ix++) {
      const u = ix / skirtSegmentsTheta;
      const theta = u * Math.PI * 2;

      // 10 natural soft cloth flutes cascading down the dress
      const flute = Math.sin(theta * 10 + v * 1.5) * waveAmp;
      const r = baseRadius + flute;

      const x = r * Math.sin(theta);
      const z = r * Math.cos(theta);

      vertices.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < skirtSegmentsY; iy++) {
    for (let ix = 0; ix < skirtSegmentsTheta; ix++) {
      const a = iy * (skirtSegmentsTheta + 1) + ix;
      const b = (iy + 1) * (skirtSegmentsTheta + 1) + ix;
      const c = (iy + 1) * (skirtSegmentsTheta + 1) + (ix + 1);
      const d = iy * (skirtSegmentsTheta + 1) + (ix + 1);

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  skirtGeo.setIndex(indices);
  skirtGeo.computeVertexNormals();

  const skirtMesh = new THREE.Mesh(skirtGeo, fabricMat);
  skirtMesh.castShadow = true;
  group.add(skirtMesh);

  // 3. Wrap Belt with Cascading Knot Ribbon
  const beltGeo = new THREE.CylinderGeometry(0.305, 0.31, 0.09, 32);
  const belt = new THREE.Mesh(beltGeo, fabricMat);
  belt.position.set(0, 0.09, 0);
  group.add(belt);

  // Sash Bow Knot at side
  const knotGeo = new THREE.SphereGeometry(0.045, 12, 12);
  knotGeo.scale(1.2, 0.8, 0.8);
  const knot = new THREE.Mesh(knotGeo, fabricMat);
  knot.position.set(-0.28, 0.08, 0.18);
  group.add(knot);

  // Flowing sash ribbons cascading down the skirt
  const sashPoints = [
    new THREE.Vector3(-0.28, 0.08, 0.18),
    new THREE.Vector3(-0.32, -0.15, 0.22),
    new THREE.Vector3(-0.34, -0.42, 0.28),
  ];
  const sashCurve = new THREE.CatmullRomCurve3(sashPoints);
  const sashTube = new THREE.TubeGeometry(sashCurve, 16, 0.035, 8, false);
  sashTube.scale(1, 0.3, 1);
  const ribbon = new THREE.Mesh(sashTube, fabricMat);
  group.add(ribbon);

  // 4. Flutter Cap Sleeves
  const sleeveGeo = new THREE.SphereGeometry(0.16, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.45);
  sleeveGeo.scale(1, 0.6, 1);
  const leftSleeve = new THREE.Mesh(sleeveGeo, fabricMat);
  leftSleeve.position.set(-0.35, 0.44, 0);
  leftSleeve.rotation.z = 0.35;
  group.add(leftSleeve);

  const rightSleeve = leftSleeve.clone();
  rightSleeve.position.set(0.35, 0.44, 0);
  rightSleeve.rotation.z = -0.35;
  group.add(rightSleeve);

  group.position.y = 0.15;
  return group;
}

/**
 * 5. HAUTE-COUTURE SCULPTED TAILORING MANNEQUIN
 * Modeled after an authentic French Stockman dressmaker's form:
 * anatomically contoured torso with linen canvas texture, vintage wooden neck finial,
 * shoulder caps, and a satin-black steel & brass telescoping studio pedestal.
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
    roughness: 0.8,
    metalness: 0.02,
  });

  // 1. Anatomically Sculpted Torso Form using a smooth tailored profile
  const formPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.12, 0.74),                    // Neck base
    new THREE.Vector2(0.24, 0.64),                    // Clavicle slope
    new THREE.Vector2(0.39 * chestScale, 0.48),       // Full chest / bust contour
    new THREE.Vector2(0.36 * chestScale, 0.32),       // Underbust
    new THREE.Vector2(0.31 * waistScale, 0.12),       // Tapered waist
    new THREE.Vector2(0.33 * waistScale, -0.06),      // High hip
    new THREE.Vector2(0.42 * hipScale, -0.28),        // Full hip contour
    new THREE.Vector2(0.38 * hipScale, -0.48),        // Thigh taper
    new THREE.Vector2(0.15, -0.52),                   // Form bottom tuck
  ];

  const formGeo = new THREE.LatheGeometry(formPoints, 36);
  // Flatten depth slightly (human torso is wider left-to-right than front-to-back)
  formGeo.scale(1.0, 1.0, 0.82);
  formGeo.computeVertexNormals();

  const torsoForm = new THREE.Mesh(formGeo, linenMat);
  torsoForm.castShadow = true;
  torsoForm.receiveShadow = true;
  mannequin.add(torsoForm);

  // 2. Vintage Dark Walnut Finial Neck Cap
  const neckCapGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.02, 0.94),
    new THREE.Vector2(0.06, 0.9),
    new THREE.Vector2(0.03, 0.84),
    new THREE.Vector2(0.08, 0.8),
    new THREE.Vector2(0.12, 0.74),
  ], 24);
  const neckFinial = new THREE.Mesh(neckCapGeo, darkWoodMaterial);
  mannequin.add(neckFinial);

  // 3. Wooden Shoulder End-Caps
  const shoulderCapGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.02, 20);
  shoulderCapGeo.rotateZ(Math.PI / 2);
  const leftCap = new THREE.Mesh(shoulderCapGeo, darkWoodMaterial);
  leftCap.position.set(-0.43 * chestScale, 0.54, 0);
  mannequin.add(leftCap);

  const rightCap = leftCap.clone();
  rightCap.position.set(0.43 * chestScale, 0.54, 0);
  mannequin.add(rightCap);

  // 4. Telescoping Satin-Black Steel Stand with Brass Adjustment Knob
  const standPoleGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.15, 18);
  const pole = new THREE.Mesh(standPoleGeo, satinSteelStandMaterial);
  pole.position.set(0, -0.92, 0);
  mannequin.add(pole);

  // Brass Height Adjustment Thumbscrew Collar
  const collarGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.06, 20);
  const collar = new THREE.Mesh(collarGeo, brassTrimMaterial);
  collar.position.set(0, -0.68, 0);
  mannequin.add(collar);

  // 5. Heavy Beveled Cast Base with Brass Inlay Ring
  const baseGeo = new THREE.CylinderGeometry(0.44, 0.46, 0.05, 32);
  const base = new THREE.Mesh(baseGeo, satinSteelStandMaterial);
  base.position.set(0, -1.48, 0);
  mannequin.add(base);

  const baseRingGeo = new THREE.TorusGeometry(0.44, 0.008, 8, 32);
  const baseRing = new THREE.Mesh(baseRingGeo, brassTrimMaterial);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.set(0, -1.45, 0);
  mannequin.add(baseRing);

  return mannequin;
}

/**
 * Updates an existing 3D garment group's materials to a new color and finish in place
 */
export function updateGarmentMaterialInGroup(group: THREE.Group, newColor: GarmentColor): void {
  const newMaterial = createFabricMaterial(newColor.hex, newColor.finish);
  newMaterial.name = 'garment_fabric_primary';

  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (
        child.material &&
        (child.material.name === 'garment_fabric_primary' ||
          (Array.isArray(child.material) && child.material.some((m) => m.name === 'garment_fabric_primary')) ||
          (child.material !== hornButtonMaterial &&
            child.material !== threadMaterial &&
            child.material !== brassTrimMaterial &&
            child.material !== darkWoodMaterial &&
            child.material !== satinSteelStandMaterial))
      ) {
        if (child.material.map) {
          newMaterial.map = child.material.map;
        }
        child.material = newMaterial;
      }
    }
  });
}
