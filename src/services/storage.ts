import {
  BodyMeasurements,
  BodyProportionPreset,
  FitPreference,
  GarmentItem,
  HistoryEntry,
  ProfileSize,
} from '../types';

const STORAGE_KEYS = {
  MEASUREMENTS: 'mirrora_body_measurements_v1',
  GARMENTS: 'mirrora_garments_v1',
  HISTORY: 'mirrora_tryon_history_v1',
  ACTIVE_GARMENT_ID: 'mirrora_active_garment_id_v1',
};

const SHOWCASE_MIGRATION_KEY = 'mirrora_showcase_migrated_v2';

const LEGACY_SAMPLE_IDS = new Set([
  'sample-blazer-01',
  'sample-overshirt-02',
  'sample-trousers-03',
  'sample-dress-04',
]);

const VALID_PROFILE_SIZES = new Set<ProfileSize>(['XS', 'S', 'M', 'L', 'XL', 'XXL']);
const VALID_FIT_DRAPES = new Set<FitPreference>([
  'Slim/Tailored',
  'Regular',
  'Relaxed/Boxy',
  'Oversized',
]);
const VALID_BODY_PROPORTIONS = new Set<BodyProportionPreset>([
  'Petite',
  'Average',
  'Athletic/Broad Shoulders',
  'Tall',
]);

export const DEFAULT_MEASUREMENTS: BodyMeasurements = {
  height: 176,
  chest: 98,
  waist: 82,
  hips: 98,
  shoulderWidth: 46,
  armLength: 63,
  inseam: 81,
  unit: 'cm',
  preferredSize: 'M',
  fitDrape: 'Regular',
  bodyProportion: 'Average',
  stylingNotes: '',
  updatedAt: new Date().toISOString(),
};

export const SAMPLE_GARMENTS: GarmentItem[] = [
  {
    id: 'showcase-sweatshirt-01',
    name: 'Heavyweight Crew-Neck Sweatshirt',
    brand: 'Nordique Atelier',
    category: 'shirts',
    size: 'M',
    description: 'Relaxed French terry crew-neck sweatshirt with ribbed collar, cuffs, and structured shoulder seams.',
    originalColor: {
      name: 'Charcoal Slate',
      hex: '#3A3B3D',
      finish: 'matte',
    },
    currentColor: {
      name: 'Charcoal Slate',
      hex: '#3A3B3D',
      finish: 'matte',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'image_showcase',
    imageUrl: '/assets/aistudio/vecteezy_plain-dark-grey-crew-neck-sweatshirt-isolated-on-transparent_85600640_fe2972be.png',
  },
  {
    id: 'showcase-shirt-02',
    name: 'Tailored Rolled-Sleeve Shirt',
    brand: 'Sartorial Studio',
    category: 'shirts',
    size: 'M',
    description: 'Crisp cotton-poplin button-down shirt featuring a structured collar and casually cuffed sleeves.',
    originalColor: {
      name: 'Emerald Pine',
      hex: '#1B5E43',
      finish: 'matte',
    },
    currentColor: {
      name: 'Emerald Pine',
      hex: '#1B5E43',
      finish: 'matte',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'image_showcase',
    imageUrl: '/assets/aistudio/vecteezy_emerald-green-men-s-tailored-button-up-shirt-on-transparent_77108492_afe0fce1.png',
  },
  {
    id: 'showcase-dress-03',
    name: 'Ruched Sleeveless Midi Dress',
    brand: 'Élan Atelier',
    category: 'dresses',
    size: 'S',
    description: 'Sculpted sleeveless bodycon midi dress with asymmetrical side ruching and fluid jersey drape.',
    originalColor: {
      name: 'Deep Teal',
      hex: '#126771',
      finish: 'silk',
    },
    currentColor: {
      name: 'Deep Teal',
      hex: '#126771',
      finish: 'silk',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'image_showcase',
    imageUrl: '/assets/aistudio/vecteezy_teal-ruched-bodycon-dress-sleeveless-summer-fashion-apparel_71511089_000eab4a.png',
  },
  {
    id: 'showcase-overcoat-04',
    name: 'Herringbone Wool Overcoat',
    brand: 'Studio Kura',
    category: 'jackets',
    size: 'L',
    description: 'Tailored full-length wool-blend coat with wide notch lapels, patch pockets, and tonal buttons.',
    originalColor: {
      name: 'Warm Charcoal',
      hex: '#595550',
      finish: 'matte',
    },
    currentColor: {
      name: 'Warm Charcoal',
      hex: '#595550',
      finish: 'matte',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'image_showcase',
    imageUrl: '/assets/aistudio/vecteezy_coat-jacket-clothing_48759413_cf87d3c0.png',
  },
  {
    id: 'showcase-bomber-05',
    name: 'Zip-Up Technical Bomber Jacket',
    brand: 'Atelier Urban',
    category: 'jackets',
    size: 'M',
    description: 'Lightweight water-repellent bomber jacket with rib-knit stand collar, welt pockets, and matte zipper.',
    originalColor: {
      name: 'Royal Cobalt',
      hex: '#1D4ED8',
      finish: 'synthetic',
    },
    currentColor: {
      name: 'Royal Cobalt',
      hex: '#1D4ED8',
      finish: 'synthetic',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'image_showcase',
    imageUrl: '/assets/aistudio/vecteezy_stylish-blue-shirt-for-men-casual-formal-wear-fashion-clothing_70055896_4b4435a7.png',
  },
  {
    id: 'showcase-hoodie-06',
    name: 'Washed Cotton Pullover Hoodie',
    brand: 'Veloce Casual',
    category: 'jackets',
    size: 'M',
    description: 'Garment-washed fleece pullover hoodie with double-lined hood, kangaroo pocket, and ribbed hem.',
    originalColor: {
      name: 'Burnt Terracotta',
      hex: '#C2410C',
      finish: 'matte',
    },
    currentColor: {
      name: 'Burnt Terracotta',
      hex: '#C2410C',
      finish: 'matte',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'image_showcase',
    imageUrl: '/assets/aistudio/vecteezy_orange-hoodie-sweatshirt-isolated-on-transparent-background_81839802_e183a8a8.png',
  },
];

// IndexedDB Helper for uploaded 3D files (large buffers)
const DB_NAME = 'MirroraFileStorage';
const DB_VERSION = 1;
const STORE_NAME = 'model_files';

function openIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function storeModelFileInIndexedDB(id: string, fileData: ArrayBuffer | string): Promise<boolean> {
  try {
    const db = await openIndexedDB();
    if (!db) return false;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(fileData, id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch (err) {
    console.error('Failed to store model in IndexedDB:', err);
    return false;
  }
}

export async function getModelFileFromIndexedDB(id: string): Promise<ArrayBuffer | string | null> {
  try {
    const db = await openIndexedDB();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteModelFileFromIndexedDB(id: string): Promise<boolean> {
  try {
    const db = await openIndexedDB();
    if (!db) return false;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export const StorageService = {
  getMeasurements(): BodyMeasurements {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.MEASUREMENTS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return {
            height: Number(parsed.height) > 0 ? Number(parsed.height) : DEFAULT_MEASUREMENTS.height,
            chest: Number(parsed.chest) > 0 ? Number(parsed.chest) : DEFAULT_MEASUREMENTS.chest,
            waist: Number(parsed.waist) > 0 ? Number(parsed.waist) : DEFAULT_MEASUREMENTS.waist,
            hips: Number(parsed.hips) > 0 ? Number(parsed.hips) : DEFAULT_MEASUREMENTS.hips,
            shoulderWidth: Number(parsed.shoulderWidth) > 0 ? Number(parsed.shoulderWidth) : DEFAULT_MEASUREMENTS.shoulderWidth,
            armLength: Number(parsed.armLength) > 0 ? Number(parsed.armLength) : DEFAULT_MEASUREMENTS.armLength,
            inseam: Number(parsed.inseam) > 0 ? Number(parsed.inseam) : DEFAULT_MEASUREMENTS.inseam,
            unit: parsed.unit === 'in' ? 'in' : 'cm',
            preferredSize: VALID_PROFILE_SIZES.has(parsed.preferredSize)
              ? parsed.preferredSize
              : DEFAULT_MEASUREMENTS.preferredSize,
            fitDrape: VALID_FIT_DRAPES.has(parsed.fitDrape)
              ? parsed.fitDrape
              : DEFAULT_MEASUREMENTS.fitDrape,
            bodyProportion: VALID_BODY_PROPORTIONS.has(parsed.bodyProportion)
              ? parsed.bodyProportion
              : DEFAULT_MEASUREMENTS.bodyProportion,
            stylingNotes:
              typeof parsed.stylingNotes === 'string'
                ? parsed.stylingNotes.slice(0, 280)
                : DEFAULT_MEASUREMENTS.stylingNotes,
            updatedAt: parsed.updatedAt || new Date().toISOString(),
          };
        }
      }
    } catch (e) {
      console.warn('Failed to parse saved measurements, using defaults', e);
    }
    return DEFAULT_MEASUREMENTS;
  },

  saveMeasurements(measurements: BodyMeasurements): void {
    try {
      localStorage.setItem(
        STORAGE_KEYS.MEASUREMENTS,
        JSON.stringify({ ...measurements, updatedAt: new Date().toISOString() })
      );
    } catch (e) {
      console.error('Failed to save measurements:', e);
    }
  },

  getGarments(): GarmentItem[] {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.GARMENTS);
      const hasMigrated = localStorage.getItem(SHOWCASE_MIGRATION_KEY) === 'true';

      if (saved) {
        const parsed = JSON.parse(saved) as GarmentItem[];
        if (Array.isArray(parsed)) {
          if (!hasMigrated) {
            const userUploaded = parsed.filter(
              (g) => g && !LEGACY_SAMPLE_IDS.has(g.id) && g.modelType === 'user_gltf'
            );
            const merged = [...userUploaded, ...SAMPLE_GARMENTS];
            this.saveGarments(merged);
            localStorage.setItem(SHOWCASE_MIGRATION_KEY, 'true');

            const activeId = this.getActiveGarmentId();
            if (activeId && LEGACY_SAMPLE_IDS.has(activeId) && merged.length > 0) {
              this.setActiveGarmentId(merged[0].id);
            }
            return merged;
          }

          if (parsed.length > 0) {
            return parsed;
          }
          // User explicitly deleted all items after migration; respect empty state
          return [];
        }
      }
    } catch (e) {
      console.warn('Failed to parse saved garments, seeding showcase', e);
    }
    // Seed showcase garments
    localStorage.setItem(SHOWCASE_MIGRATION_KEY, 'true');
    this.saveGarments(SAMPLE_GARMENTS);
    return SAMPLE_GARMENTS;
  },

  restoreShowcaseDefaults(): GarmentItem[] {
    const existing = this.getGarments();
    const existingIds = new Set(existing.map((g) => g.id));
    const missingShowcase = SAMPLE_GARMENTS.filter((s) => !existingIds.has(s.id));
    const merged = [...existing, ...missingShowcase];
    localStorage.setItem(SHOWCASE_MIGRATION_KEY, 'true');
    this.saveGarments(merged);
    return merged;
  },

  saveGarments(garments: GarmentItem[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.GARMENTS, JSON.stringify(garments));
    } catch (e) {
      console.error('Failed to save garments:', e);
    }
  },

  addGarment(garment: GarmentItem): void {
    const garments = this.getGarments();
    const updated = [garment, ...garments];
    this.saveGarments(updated);
  },

  updateGarmentColor(id: string, newColor: GarmentItem['currentColor']): void {
    const garments = this.getGarments();
    const updated = garments.map((g) => (g.id === id ? { ...g, currentColor: newColor } : g));
    this.saveGarments(updated);
  },

  deleteGarment(id: string): void {
    const garments = this.getGarments();
    const updated = garments.filter((g) => g.id !== id);
    this.saveGarments(updated);
    deleteModelFileFromIndexedDB(id);

    // If active garment was deleted, point to remaining or clear
    if (this.getActiveGarmentId() === id) {
      if (updated.length > 0) {
        this.setActiveGarmentId(updated[0].id);
      } else {
        try {
          localStorage.removeItem(STORAGE_KEYS.ACTIVE_GARMENT_ID);
        } catch {
          // ignore
        }
      }
    }
  },

  getHistory(): HistoryEntry[] {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HISTORY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse history:', e);
    }
    return [];
  },

  saveHistory(history: HistoryEntry[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history.slice(0, 50)));
    } catch (e) {
      console.error('Failed to save history:', e);
    }
  },

  addHistoryEntry(entry: HistoryEntry): void {
    const history = this.getHistory();
    const updated = [entry, ...history];
    this.saveHistory(updated);
  },

  deleteHistoryEntry(id: string): void {
    const history = this.getHistory();
    const updated = history.filter((h) => h.id !== id);
    this.saveHistory(updated);
  },

  clearHistory(): void {
    try {
      localStorage.removeItem(STORAGE_KEYS.HISTORY);
    } catch (e) {
      console.error('Failed to clear history:', e);
    }
  },

  getActiveGarmentId(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.ACTIVE_GARMENT_ID);
    } catch {
      return null;
    }
  },

  setActiveGarmentId(id: string): void {
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_GARMENT_ID, id);
    } catch {
      // ignore
    }
  },

  resetAllData(): void {
    try {
      localStorage.removeItem(STORAGE_KEYS.MEASUREMENTS);
      localStorage.removeItem(STORAGE_KEYS.GARMENTS);
      localStorage.removeItem(STORAGE_KEYS.HISTORY);
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_GARMENT_ID);
      localStorage.removeItem(SHOWCASE_MIGRATION_KEY);
    } catch {
      // ignore
    }
  },
};
