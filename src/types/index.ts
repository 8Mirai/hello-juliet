export type GarmentCategory = 'shirts' | 'trousers' | 'dresses' | 'jackets' | 'skirts' | 'other';

export type SizeLabel = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'Custom';

export type MeasurementUnit = 'cm' | 'in';

export type FitPreference = 'Slim/Tailored' | 'Regular' | 'Relaxed/Boxy' | 'Oversized';

export type BodyProportionPreset = 'Petite' | 'Average' | 'Athletic/Broad Shoulders' | 'Tall';

export type ProfileSize = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';

export interface BodyMeasurements {
  height: number; // in cm
  chest: number; // in cm
  waist: number; // in cm
  hips: number; // in cm
  shoulderWidth: number; // in cm
  armLength: number; // in cm
  inseam: number; // in cm
  unit: MeasurementUnit;
  preferredSize?: ProfileSize;
  fitDrape?: FitPreference;
  bodyProportion?: BodyProportionPreset;
  stylingNotes?: string;
  updatedAt?: string;
}

export type GarmentMaterialFinish = 'matte' | 'silk' | 'synthetic' | 'leather';

export interface GarmentColor {
  name: string;
  hex: string;
  finish: GarmentMaterialFinish;
}

export interface GarmentItem {
  id: string;
  name: string;
  brand: string;
  category: GarmentCategory;
  size: SizeLabel;
  description: string;
  originalColor: GarmentColor;
  currentColor: GarmentColor;
  isSample: boolean;
  createdAt: string;
  modelType: 'image_showcase' | 'sample_procedural' | 'user_gltf';
  imageUrl?: string;
  sampleModelId?: 'blazer' | 'overshirt' | 'trousers' | 'dress';
  filename?: string;
  filesize?: number;
  userModelDataUrl?: string; // Stored glTF or DataURL if uploaded
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  garmentId: string;
  garmentName: string;
  garmentCategory: GarmentCategory;
  brand?: string;
  color: GarmentColor;
  mirrorMode: 'virtual_studio' | 'camera_live';
  fitAnalysisSummary: string;
  garmentModelType?: GarmentItem['modelType'];
  imageUrl?: string;
  userMeasurementsSnapshot?: {
    height: number;
    chest: number;
    waist: number;
    hips: number;
    unit: MeasurementUnit;
  };
  snapshotThumbnail?: string;
}

export type NavigationTab = 'upload' | 'measurements' | 'wardrobe' | 'customization' | 'mirror';
