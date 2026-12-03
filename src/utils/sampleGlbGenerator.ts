import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  buildProceduralBlazer,
  buildProceduralDress,
  buildProceduralOvershirt,
  buildProceduralTrousers,
} from '../components/3d/proceduralGarments';

export type SampleTemplateId = 'blazer' | 'overshirt' | 'trousers' | 'dress';

export interface SampleTemplateMeta {
  id: SampleTemplateId;
  name: string;
  brand: string;
  category: 'jackets' | 'shirts' | 'trousers' | 'dresses';
  filename: string;
  defaultHex: string;
  description: string;
}

export const SAMPLE_TEMPLATES: Record<SampleTemplateId, SampleTemplateMeta> = {
  blazer: {
    id: 'blazer',
    name: 'Atelier Tailored Blazer',
    brand: 'Studio Kura',
    category: 'jackets',
    filename: 'atelier-tailored-blazer.glb',
    defaultHex: '#1C2541',
    description: 'Structured single-breasted blazer with notch lapels, horn buttons, and tailored Italian wool drape.',
  },
  overshirt: {
    id: 'overshirt',
    name: 'Camp-Collar Linen Overshirt',
    brand: 'Nordique Atelier',
    category: 'shirts',
    filename: 'linen-overshirt.glb',
    defaultHex: '#6B8E7B',
    description: 'Relaxed-silhouette camp collar overshirt in washed Belgian linen with organic mother-of-pearl buttons.',
  },
  trousers: {
    id: 'trousers',
    name: 'Pleated Sartorial Trousers',
    brand: 'Veloce Sartorial',
    category: 'trousers',
    filename: 'pleated-sartorial-trousers.glb',
    defaultHex: '#333742',
    description: 'Double-pleated straight-leg trousers with side adjusters, pressed crease lines, and clean cuff breaks.',
  },
  dress: {
    id: 'dress',
    name: 'Bias-Cut Silk Midi Gown',
    brand: 'Élan Atelier',
    category: 'dresses',
    filename: 'silk-wrap-dress.glb',
    defaultHex: '#B87A84',
    description: 'Fluid bias-cut wrap dress with graceful drape, sash tie waist, and soft sheen silk twill finish.',
  },
};

/**
 * Builds a genuine, 100% valid GLTF 2.0 Binary (.glb) file for the requested garment template.
 * This runs client-side using Three.js GLTFExporter, producing real vertex, normal, and material chunks.
 */
export async function generateSampleGlbBuffer(templateId: SampleTemplateId): Promise<ArrayBuffer> {
  const meta = SAMPLE_TEMPLATES[templateId];
  const color = { name: 'Sample Tone', hex: meta.defaultHex, finish: 'matte' as const };

  let group: THREE.Group;
  switch (templateId) {
    case 'overshirt':
      group = buildProceduralOvershirt(color);
      break;
    case 'trousers':
      group = buildProceduralTrousers(color);
      break;
    case 'dress':
      group = buildProceduralDress(color);
      break;
    case 'blazer':
    default:
      group = buildProceduralBlazer(color);
      break;
  }

  // Assign clean mesh and node names
  group.name = meta.name;

  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          // If JSON returned, convert to ArrayBuffer
          const jsonStr = JSON.stringify(result);
          const encoder = new TextEncoder();
          resolve(encoder.encode(jsonStr).buffer);
        }
      },
      (error) => {
        console.error('Failed to export genuine GLB:', error);
        reject(error);
      },
      {
        binary: true,
        onlyVisible: true,
      }
    );
  });
}

/**
 * Generates a real File object for the specified template.
 */
export async function generateSampleGlbFile(templateId: SampleTemplateId): Promise<File> {
  const meta = SAMPLE_TEMPLATES[templateId];
  const buffer = await generateSampleGlbBuffer(templateId);
  return new File([buffer], meta.filename, { type: 'model/gltf-binary' });
}

/**
 * Trigger local browser file download of a valid .glb model so the user can test
 * genuine file upload from their local disk.
 */
export async function downloadSampleGlbFile(templateId: SampleTemplateId): Promise<void> {
  const meta = SAMPLE_TEMPLATES[templateId];
  const buffer = await generateSampleGlbBuffer(templateId);
  const blob = new Blob([buffer], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = meta.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
