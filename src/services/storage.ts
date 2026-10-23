import { BodyMeasurements, GarmentItem, HistoryEntry } from '../types';

const STORAGE_KEYS = {
  MEASUREMENTS: 'mirrora_body_measurements_v1',
  GARMENTS: 'mirrora_garments_v1',
  HISTORY: 'mirrora_tryon_history_v1',
  ACTIVE_GARMENT_ID: 'mirrora_active_garment_id_v1',
};

export const DEFAULT_MEASUREMENTS: BodyMeasurements = {
  height: 176,
  chest: 98,
  waist: 82,
  hips: 98,
  shoulderWidth: 46,
  armLength: 63,
  inseam: 81,
  unit: 'cm',
  updatedAt: new Date().toISOString(),
};

export const SAMPLE_GARMENTS: GarmentItem[] = [
  {
    id: 'sample-blazer-01',
    name: 'Atelier Tailored Blazer',
    brand: 'Studio Kura',
    category: 'jackets',
    size: 'M',
    description: 'Structured single-breasted blazer with notch lapels, horn buttons, and tailored Italian wool drape.',
    originalColor: {
      name: 'Midnight Navy',
      hex: '#1C2541',
      finish: 'matte',
    },
    currentColor: {
      name: 'Midnight Navy',
      hex: '#1C2541',
      finish: 'matte',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'sample_procedural',
    sampleModelId: 'blazer',
  },
  {
    id: 'sample-overshirt-02',
    name: 'Minimalist Linen Overshirt',
    brand: 'Nordique Atelier',
    category: 'shirts',
    size: 'L',
    description: 'Relaxed-silhouette camp collar overshirt in washed Belgian linen with organic mother-of-pearl buttons.',
    originalColor: {
      name: 'Sage Green',
      hex: '#6B8E7B',
      finish: 'matte',
    },
    currentColor: {
      name: 'Sage Green',
      hex: '#6B8E7B',
      finish: 'matte',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'sample_procedural',
    sampleModelId: 'overshirt',
  },
  {
    id: 'sample-trousers-03',
    name: 'Structured Pleated Trousers',
    brand: 'Veloce Sartorial',
    category: 'trousers',
    size: 'M',
    description: 'Double-pleated straight-leg trousers with side adjusters, pressed crease lines, and clean cuff breaks.',
    originalColor: {
      name: 'Charcoal Slate',
      hex: '#333742',
      finish: 'matte',
    },
    currentColor: {
      name: 'Charcoal Slate',
      hex: '#333742',
      finish: 'matte',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'sample_procedural',
    sampleModelId: 'trousers',
  },
  {
    id: 'sample-dress-04',
    name: 'Silk Wrap Midi Dress',
    brand: 'Élan Atelier',
    category: 'dresses',
    size: 'S',
    description: 'Fluid bias-cut wrap dress with graceful drape, sash tie waist, and soft sheen silk twill finish.',
    originalColor: {
      name: 'Dusty Rose',
      hex: '#B87A84',
      finish: 'silk',
    },
    currentColor: {
      name: 'Dusty Rose',
      hex: '#B87A84',
      finish: 'silk',
    },
    isSample: true,
    createdAt: new Date().toISOString(),
    modelType: 'sample_procedural',
    sampleModelId: 'dress',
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
        return JSON.parse(saved);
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
      if (saved) {
        const parsed = JSON.parse(saved) as GarmentItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Failed to parse saved garments, seeding samples', e);
    }
    // Seed sample garments
    this.saveGarments(SAMPLE_GARMENTS);
    return SAMPLE_GARMENTS;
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

  addHistoryEntry(entry: HistoryEntry): void {
    const history = this.getHistory();
    const updated = [entry, ...history];
    // Keep last 40 entries
    const capped = updated.slice(0, 40);
    try {
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(capped));
    } catch (e) {
      console.error('Failed to save history entry:', e);
    }
  },

  deleteHistoryEntry(id: string): void {
    const history = this.getHistory();
    const updated = history.filter((h) => h.id !== id);
    try {
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(updated));
    } catch (e) {
      console.error('Failed to delete history entry:', e);
    }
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
    } catch {
      // ignore
    }
  },
};
