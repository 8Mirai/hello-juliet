import * as THREE from 'three';
import { GarmentColor, GarmentMaterialFinish } from '../../types';

// Helper to configure fabric PBR material based on color & finish
export function createFabricMaterial(colorHex: string, finish: GarmentMaterialFinish): THREE.MeshStandardMaterial {
  const color = new THREE.Color(colorHex);

  switch (finish) {
    case 'silk':
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.3,
        metalness: 0.08,
        clearcoat: 0.7,
        clearcoatRoughness: 0.2,
        sheen: 1.0,
        sheenColor: color.clone().offsetHSL(0, 0, 0.15),
        sheenRoughness: 0.4,
      });
    case 'leather':
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.26,
        metalness: 0.14,
        clearcoat: 0.85,
        clearcoatRoughness: 0.25,
      });
    case 'synthetic':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.48,
        metalness: 0.22,
      });
    case 'matte':
    default:
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.88,
        metalness: 0.04,
      });
  }
}

// Accent materials that stay consistent (e.g. horn buttons, metallic buckles, stitchings)
const buttonMaterial = new THREE.MeshStandardMaterial({
  color: 0x1f1a17,
  roughness: 0.35,
  metalness: 0.2,
});

const goldAccentMaterial = new THREE.MeshStandardMaterial({
  color: 0xd4af37,
  roughness: 0.25,
  metalness: 0.85,
});

/**
 * Builds a composite 3D Atelier Tailored Blazer (8+ distinct parts)
 */
export function buildProceduralBlazer(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_blazer';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. Main Torso / Jacket Body
  const torsoGeo = new THREE.CylinderGeometry(0.42, 0.46, 0.95, 24, 4, true, -Math.PI * 0.44, Math.PI * 1.88);
  const torsoMesh = new THREE.Mesh(torsoGeo, fabricMat);
  torsoMesh.position.set(0, 0, 0);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  group.add(torsoMesh);

  // 2. Left Front Panel & Lapel
  const lapelShape = new THREE.Shape();
  lapelShape.moveTo(0, 0.48);
  lapelShape.lineTo(0.18, 0.25);
  lapelShape.lineTo(0.12, -0.05);
  lapelShape.lineTo(0, -0.38);
  lapelShape.closePath();

  const lapelExtrudeSettings = { depth: 0.02, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.01, bevelThickness: 0.01 };
  const leftLapelGeo = new THREE.ExtrudeGeometry(lapelShape, lapelExtrudeSettings);
  const leftLapel = new THREE.Mesh(leftLapelGeo, fabricMat);
  leftLapel.position.set(-0.25, 0, 0.38);
  leftLapel.rotation.y = -0.22;
  group.add(leftLapel);

  // 3. Right Front Panel & Lapel
  const rightLapel = leftLapel.clone();
  rightLapel.position.set(0.25, 0, 0.38);
  rightLapel.rotation.y = 0.22;
  rightLapel.scale.x = -1;
  group.add(rightLapel);

  // 4. Standing Collar band at neck
  const collarGeo = new THREE.TorusGeometry(0.24, 0.04, 8, 20, Math.PI * 1.2);
  const collarMesh = new THREE.Mesh(collarGeo, fabricMat);
  collarMesh.position.set(0, 0.46, -0.04);
  collarMesh.rotation.x = Math.PI * 0.55;
  collarMesh.rotation.z = -Math.PI * 0.1;
  group.add(collarMesh);

  // 5. Left Sleeve
  const sleeveGeo = new THREE.CylinderGeometry(0.16, 0.12, 0.88, 18);
  const leftSleeve = new THREE.Mesh(sleeveGeo, fabricMat);
  leftSleeve.position.set(-0.52, -0.06, 0);
  leftSleeve.rotation.z = 0.22;
  leftSleeve.rotation.x = 0.06;
  leftSleeve.castShadow = true;
  group.add(leftSleeve);

  // 6. Right Sleeve
  const rightSleeve = leftSleeve.clone();
  rightSleeve.position.set(0.52, -0.06, 0);
  rightSleeve.rotation.z = -0.22;
  group.add(rightSleeve);

  // 7. Flap Pockets (left & right)
  const pocketGeo = new THREE.BoxGeometry(0.18, 0.04, 0.04);
  const leftPocket = new THREE.Mesh(pocketGeo, fabricMat);
  leftPocket.position.set(-0.28, -0.22, 0.36);
  leftPocket.rotation.y = -0.3;
  group.add(leftPocket);

  const rightPocket = leftPocket.clone();
  rightPocket.position.set(0.28, -0.22, 0.36);
  rightPocket.rotation.y = 0.3;
  group.add(rightPocket);

  // 8. Buttons (3 horn buttons along front closure)
  const buttonGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.012, 16);
  buttonGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(buttonGeo, buttonMaterial);
    btn.position.set(0.01, -0.02 - i * 0.14, 0.44);
    group.add(btn);
  }

  // Adjust center pivot so garment floats centered
  group.position.y = 0.1;
  return group;
}

/**
 * Builds a composite 3D Minimalist Linen Overshirt (7+ distinct parts)
 */
export function buildProceduralOvershirt(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_overshirt';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. Boxy Shirt Body
  const bodyGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.9, 24, 2, true);
  const bodyMesh = new THREE.Mesh(bodyGeo, fabricMat);
  bodyMesh.castShadow = true;
  group.add(bodyMesh);

  // 2. Open Camp Collar
  const collarGeo = new THREE.TorusGeometry(0.25, 0.05, 8, 20, Math.PI * 1.3);
  const collarMesh = new THREE.Mesh(collarGeo, fabricMat);
  collarMesh.position.set(0, 0.44, -0.02);
  collarMesh.rotation.x = Math.PI * 0.58;
  collarMesh.rotation.z = -Math.PI * 0.15;
  group.add(collarMesh);

  // 3. Front Button Placket Stripe
  const placketGeo = new THREE.BoxGeometry(0.06, 0.88, 0.02);
  const placketMesh = new THREE.Mesh(placketGeo, fabricMat);
  placketMesh.position.set(0, 0, 0.44);
  group.add(placketMesh);

  // 4. Left Sleeve with Cuff
  const sleeveGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.85, 18);
  const leftSleeve = new THREE.Mesh(sleeveGeo, fabricMat);
  leftSleeve.position.set(-0.54, -0.04, 0);
  leftSleeve.rotation.z = 0.24;
  group.add(leftSleeve);

  const cuffGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.08, 18);
  const leftCuff = new THREE.Mesh(cuffGeo, fabricMat);
  leftCuff.position.set(-0.64, -0.42, 0);
  leftCuff.rotation.z = 0.24;
  group.add(leftCuff);

  // 5. Right Sleeve with Cuff
  const rightSleeve = leftSleeve.clone();
  rightSleeve.position.set(0.54, -0.04, 0);
  rightSleeve.rotation.z = -0.24;
  group.add(rightSleeve);

  const rightCuff = leftCuff.clone();
  rightCuff.position.set(0.64, -0.42, 0);
  rightCuff.rotation.z = -0.24;
  group.add(rightCuff);

  // 6. Chest Patch Pocket (Minimalist)
  const pocketGeo = new THREE.BoxGeometry(0.16, 0.18, 0.015);
  const pocket = new THREE.Mesh(pocketGeo, fabricMat);
  pocket.position.set(-0.2, 0.12, 0.43);
  pocket.rotation.y = -0.15;
  group.add(pocket);

  // 7. Small Shell Buttons
  const buttonGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.01, 14);
  buttonGeo.rotateX(Math.PI / 2);
  const pearlMaterial = new THREE.MeshStandardMaterial({
    color: 0xf5f3ee,
    roughness: 0.3,
    metalness: 0.1,
  });

  for (let i = 0; i < 4; i++) {
    const btn = new THREE.Mesh(buttonGeo, pearlMaterial);
    btn.position.set(0, 0.25 - i * 0.16, 0.455);
    group.add(btn);
  }

  group.position.y = 0.08;
  return group;
}

/**
 * Builds a composite 3D Structured Pleated Trousers (6+ distinct parts)
 */
export function buildProceduralTrousers(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_trousers';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. Waistband with buckle detail
  const waistbandGeo = new THREE.CylinderGeometry(0.38, 0.39, 0.14, 24, 1, true);
  const waistband = new THREE.Mesh(waistbandGeo, fabricMat);
  waistband.position.set(0, 0.45, 0);
  group.add(waistband);

  // Belt Buckle / Side Adjusters
  const buckleGeo = new THREE.BoxGeometry(0.06, 0.04, 0.02);
  const leftBuckle = new THREE.Mesh(buckleGeo, goldAccentMaterial);
  leftBuckle.position.set(-0.38, 0.45, 0);
  group.add(leftBuckle);

  const rightBuckle = leftBuckle.clone();
  rightBuckle.position.set(0.38, 0.45, 0);
  group.add(rightBuckle);

  // 2. Pelvic / Seat Upper Area
  const pelvisGeo = new THREE.CylinderGeometry(0.39, 0.42, 0.34, 24, 1, true);
  const pelvis = new THREE.Mesh(pelvisGeo, fabricMat);
  pelvis.position.set(0, 0.24, 0);
  group.add(pelvis);

  // 3. Left Leg (Tapered with front crease line)
  const legGeo = new THREE.CylinderGeometry(0.2, 0.14, 1.05, 18);
  const leftLeg = new THREE.Mesh(legGeo, fabricMat);
  leftLeg.position.set(-0.19, -0.42, 0);
  leftLeg.castShadow = true;
  group.add(leftLeg);

  // Left Front Pleat line
  const pleatGeo = new THREE.BoxGeometry(0.015, 0.85, 0.02);
  const leftPleat = new THREE.Mesh(pleatGeo, fabricMat);
  leftPleat.position.set(-0.19, -0.32, 0.18);
  group.add(leftPleat);

  // 4. Right Leg
  const rightLeg = leftLeg.clone();
  rightLeg.position.set(0.19, -0.42, 0);
  group.add(rightLeg);

  const rightPleat = leftPleat.clone();
  rightPleat.position.set(0.19, -0.32, 0.18);
  group.add(rightPleat);

  // 5. Cuffs / Hem breaks at ankle
  const cuffGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.06, 18);
  const leftCuff = new THREE.Mesh(cuffGeo, fabricMat);
  leftCuff.position.set(-0.19, -0.92, 0);
  group.add(leftCuff);

  const rightCuff = leftCuff.clone();
  rightCuff.position.set(0.19, -0.92, 0);
  group.add(rightCuff);

  group.position.y = 0.25;
  return group;
}

/**
 * Builds a composite 3D Silk Wrap Midi Dress (7+ distinct parts)
 */
export function buildProceduralDress(color: GarmentColor): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment_dress';
  const fabricMat = createFabricMaterial(color.hex, color.finish);
  fabricMat.name = 'garment_fabric_primary';

  // 1. Bodice / Wrap Front Top
  const bodiceGeo = new THREE.CylinderGeometry(0.32, 0.28, 0.52, 24, 2, true);
  const bodice = new THREE.Mesh(bodiceGeo, fabricMat);
  bodice.position.set(0, 0.38, 0);
  bodice.castShadow = true;
  group.add(bodice);

  // 2. V-Neck Cross Lapels
  const vShapeLeft = new THREE.BoxGeometry(0.08, 0.42, 0.03);
  const vLeft = new THREE.Mesh(vShapeLeft, fabricMat);
  vLeft.position.set(-0.1, 0.42, 0.29);
  vLeft.rotation.z = -0.45;
  vLeft.rotation.y = -0.15;
  group.add(vLeft);

  const vRight = new THREE.Mesh(vShapeLeft, fabricMat);
  vRight.position.set(0.1, 0.42, 0.3);
  vRight.rotation.z = 0.45;
  vRight.rotation.y = 0.15;
  group.add(vRight);

  // 3. Sash Tie / Waistband with side knot
  const sashGeo = new THREE.CylinderGeometry(0.285, 0.29, 0.12, 24);
  const sash = new THREE.Mesh(sashGeo, fabricMat);
  sash.position.set(0, 0.12, 0);
  group.add(sash);

  // Sash knot ribbon
  const knotGeo = new THREE.BoxGeometry(0.08, 0.26, 0.04);
  const knot = new THREE.Mesh(knotGeo, fabricMat);
  knot.position.set(-0.28, 0.04, 0.18);
  knot.rotation.z = 0.3;
  group.add(knot);

  // 4. Flared A-Line Midi Skirt with drape geometry
  const skirtGeo = new THREE.ConeGeometry(0.68, 1.15, 24, 6, true);
  const skirt = new THREE.Mesh(skirtGeo, fabricMat);
  skirt.position.set(0, -0.5, 0);
  skirt.castShadow = true;
  group.add(skirt);

  // 5. Delicate Cap Sleeves
  const sleeveGeo = new THREE.SphereGeometry(0.14, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const leftSleeve = new THREE.Mesh(sleeveGeo, fabricMat);
  leftSleeve.position.set(-0.36, 0.52, 0);
  leftSleeve.rotation.z = 0.3;
  group.add(leftSleeve);

  const rightSleeve = leftSleeve.clone();
  rightSleeve.position.set(0.36, 0.52, 0);
  rightSleeve.rotation.z = -0.3;
  group.add(rightSleeve);

  group.position.y = 0.2;
  return group;
}

/**
 * Procedural Mannequin for Virtual Mirror Demo
 * Clean tailored form display bust
 */
export function buildVirtualMannequin(proportions?: { chest?: number; waist?: number; hips?: number }): THREE.Group {
  const mannequin = new THREE.Group();
  mannequin.name = 'virtual_mannequin';

  const chestScale = proportions?.chest ? proportions.chest / 98 : 1.0;
  const waistScale = proportions?.waist ? proportions.waist / 82 : 1.0;
  const hipScale = proportions?.hips ? proportions.hips / 98 : 1.0;

  const mannequinMaterial = new THREE.MeshStandardMaterial({
    color: 0xdedcd8,
    roughness: 0.65,
    metalness: 0.05,
  });

  const standMaterial = new THREE.MeshStandardMaterial({
    color: 0x1f2024,
    roughness: 0.25,
    metalness: 0.8,
  });

  // Neck
  const neckGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.28, 20);
  const neck = new THREE.Mesh(neckGeo, mannequinMaterial);
  neck.position.set(0, 0.72, 0);
  mannequin.add(neck);

  // Chest / Shoulders
  const chestGeo = new THREE.CylinderGeometry(0.38 * chestScale, 0.34 * waistScale, 0.52, 24);
  const chest = new THREE.Mesh(chestGeo, mannequinMaterial);
  chest.position.set(0, 0.42, 0);
  mannequin.add(chest);

  // Waist & Hips
  const hipsGeo = new THREE.CylinderGeometry(0.34 * waistScale, 0.42 * hipScale, 0.54, 24);
  const hips = new THREE.Mesh(hipsGeo, mannequinMaterial);
  hips.position.set(0, -0.08, 0);
  mannequin.add(hips);

  // Stand Pole
  const poleGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.2, 16);
  const pole = new THREE.Mesh(poleGeo, standMaterial);
  pole.position.set(0, -0.85, 0);
  mannequin.add(pole);

  // Stand Heavy Round Cast Base
  const baseGeo = new THREE.CylinderGeometry(0.42, 0.44, 0.06, 28);
  const base = new THREE.Mesh(baseGeo, standMaterial);
  base.position.set(0, -1.45, 0);
  mannequin.add(base);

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
          child.material !== buttonMaterial && child.material !== goldAccentMaterial)
      ) {
        // Retain texture map if present
        if (child.material.map) {
          newMaterial.map = child.material.map;
        }
        child.material = newMaterial;
      }
    }
  });
}
