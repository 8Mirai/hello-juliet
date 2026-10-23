import React, { useState, useRef } from 'react';
import { GarmentCategory, GarmentColor, GarmentItem, SizeLabel } from '../../types';
import { StorageService, storeModelFileInIndexedDB } from '../../services/storage';
import { GarmentViewer3D } from '../3d/GarmentViewer3D';
import {
  Upload,
  FileCheck,
  AlertCircle,
  X,
  Sparkles,
  Info,
  CheckCircle2,
  FolderOpen,
} from 'lucide-react';

interface UploadTabProps {
  onGarmentSaved: (savedItem: GarmentItem) => void;
  onNavigateToTab: (tab: any) => void;
}

const CATEGORIES: { id: GarmentCategory; label: string }[] = [
  { id: 'jackets', label: 'Jackets & Coats' },
  { id: 'shirts', label: 'Shirts & Tops' },
  { id: 'trousers', label: 'Trousers & Pants' },
  { id: 'dresses', label: 'Dresses' },
  { id: 'skirts', label: 'Skirts' },
  { id: 'other', label: 'Other Garment' },
];

const SIZES: SizeLabel[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Custom'];

export const UploadTab: React.FC<UploadTabProps> = ({ onGarmentSaved, onNavigateToTab }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // File state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Form metadata state
  const [name, setName] = useState<string>('');
  const [brand, setBrand] = useState<string>('');
  const [category, setCategory] = useState<GarmentCategory>('jackets');
  const [size, setSize] = useState<SizeLabel>('M');
  const [description, setDescription] = useState<string>('');
  const [initialColorHex, setInitialColorHex] = useState<string>('#262833');

  // Saving state
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<GarmentItem | null>(null);

  // File validation
  const processFile = (file: File) => {
    setFileError(null);
    setSavedSuccess(null);

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'glb' && ext !== 'gltf') {
      setFileError('Invalid file format. MIRRORA supports standard 3D .glb and .gltf garment models.');
      return;
    }

    // Size limit: 35MB
    if (file.size > 35 * 1024 * 1024) {
      setFileError('File size exceeds 35MB limit. Please provide an optimized clothing mesh.');
      return;
    }

    setSelectedFile(file);

    // Auto-fill suggested garment name from file name
    const rawName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
    const formattedName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    if (!name) setName(formattedName);
    if (!brand) setBrand('Custom Design');

    // Read into memory
    const objectUrl = URL.createObjectURL(file);
    setFileUrl(objectUrl);

    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result instanceof ArrayBuffer) {
        setFileBuffer(e.target.result);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const handleClearSelection = () => {
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    setSelectedFile(null);
    setFileUrl(null);
    setFileBuffer(null);
    setFileError(null);
    setName('');
    setBrand('');
    setDescription('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Demo: Quick load sample 3D template to test upload flow without local file
  const handleLoadSampleTemplate = (sampleCat: GarmentCategory, sampleName: string, sampleModelId: 'blazer' | 'overshirt' | 'trousers' | 'dress') => {
    handleClearSelection();
    setName(sampleName);
    setBrand('Studio Atelier');
    setCategory(sampleCat);
    setSize('M');
    setDescription(`Curated 3D clothing template designed for virtual mirror drape and fit inspection.`);
    // Create a dummy mock file for demonstration
    const blob = new Blob(['sample-3d-model'], { type: 'model/gltf-binary' });
    const dummyFile = new File([blob], `${sampleModelId}-tailored.glb`, { type: 'model/gltf-binary' });
    setSelectedFile(dummyFile);
  };

  const handleSaveGarment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFileError('Please provide a name for this garment.');
      return;
    }

    setIsSaving(true);
    const newId = `garment-${Date.now()}`;
    const garmentColor: GarmentColor = {
      name: 'Tailored Finish',
      hex: initialColorHex,
      finish: 'matte',
    };

    // Store binary file in IndexedDB if present
    if (fileBuffer) {
      await storeModelFileInIndexedDB(newId, fileBuffer);
    }

    const newGarment: GarmentItem = {
      id: newId,
      name: name.trim(),
      brand: brand.trim() || 'Independent Designer',
      category,
      size,
      description: description.trim() || 'Imported 3D clothing asset for MIRRORA virtual mirror.',
      originalColor: garmentColor,
      currentColor: garmentColor,
      isSample: false,
      createdAt: new Date().toISOString(),
      modelType: fileUrl ? 'user_gltf' : 'sample_procedural',
      sampleModelId: category === 'trousers' || category === 'skirts' ? 'trousers' : category === 'dresses' ? 'dress' : category === 'shirts' ? 'overshirt' : 'blazer',
      filename: selectedFile?.name,
      filesize: selectedFile?.size,
      userModelDataUrl: fileUrl || undefined,
    };

    StorageService.addGarment(newGarment);
    onGarmentSaved(newGarment);
    setIsSaving(false);
    setSavedSuccess(newGarment);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-600 text-xs font-semibold tracking-wider uppercase border border-stone-200">
            Section 01
          </span>
          <span className="text-xs text-stone-500">Digital Asset Ingestion</span>
        </div>
        <h2 className="text-3xl font-serif-luxury font-medium text-stone-900 tracking-tight">
          Upload 3D Garment Model
        </h2>
        <p className="text-stone-600 text-sm mt-1 max-w-2xl">
          Import downloadable 3D apparel assets (.glb / .gltf) provided by fashion labels or digital clothing designers to preview fit, drape, and material textures.
        </p>
      </div>

      {/* Success Notification */}
      {savedSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">
                "{savedSuccess.name}" saved to your Wardrobe!
              </p>
              <p className="text-xs text-emerald-700">
                You can now customize its colors or open it immediately in the smart mirror.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateToTab('customization')}
              className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs font-medium text-emerald-800 hover:bg-emerald-100/50 transition-colors"
            >
              Customize Colors
            </button>
            <button
              type="button"
              onClick={() => onNavigateToTab('mirror')}
              className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 transition-colors shadow-xs"
            >
              Open in Mirror
            </button>
          </div>
        </div>
      )}

      {/* Main Grid: Upload Dropzone & Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Dropzone & 3D Preview (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {!selectedFile ? (
            /* Drag and Drop Zone */
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => fileInputRef.current?.click()}
              className={`relative border-2 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-200 ${
                isDragging
                  ? 'border-indigo-600 bg-indigo-50/50 scale-[1.01]'
                  : 'border-stone-300 bg-white hover:border-stone-400 hover:bg-stone-50/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".glb,.gltf"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Upload 3D garment file"
              />

              <div className="w-16 h-16 rounded-2xl bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-600 mb-4 shadow-xs">
                <Upload className="w-7 h-7" />
              </div>

              <h3 className="text-base font-semibold text-stone-800 mb-1">
                Drag & drop your 3D garment file here
              </h3>
              <p className="text-xs text-stone-500 max-w-sm mb-4">
                Accepts standard <strong className="text-stone-700">.GLB</strong> or <strong className="text-stone-700">.GLTF</strong> format files up to 35MB.
              </p>

              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 transition-all shadow-xs"
              >
                Browse Local Files
              </button>

              {/* Sample Quick Loader Helper */}
              <div className="mt-8 pt-6 border-t border-stone-200 w-full" onClick={(e) => e.stopPropagation()}>
                <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wider mb-2.5 flex items-center justify-center gap-1">
                  <Sparkles className="w-3 h-3 text-indigo-500" /> Don't have a 3D file on hand?
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoadSampleTemplate('jackets', 'Classic Houndstooth Trench', 'blazer')}
                    className="px-2.5 py-1 text-xs rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
                  >
                    + Trench Coat
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleTemplate('shirts', 'Structured Oxford Shirt', 'overshirt')}
                    className="px-2.5 py-1 text-xs rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
                  >
                    + Oxford Shirt
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleTemplate('trousers', 'Tailored Wool Slacks', 'trousers')}
                    className="px-2.5 py-1 text-xs rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
                  >
                    + Wool Slacks
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleTemplate('dresses', 'Evening Column Gown', 'dress')}
                    className="px-2.5 py-1 text-xs rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
                  >
                    + Column Gown
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Selected File Summary & 3D Interactive Preview */
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white border border-stone-200 shadow-xs flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                    <FileCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-stone-800 line-clamp-1">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-stone-500">
                      {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • Ready for 3D simulation
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
                  title="Remove file"
                  aria-label="Remove selected file"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Live 3D Garment Viewer */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-stone-700 uppercase tracking-wider">
                    Interactive 3D Viewport
                  </span>
                  <span className="text-[11px] text-stone-500">Three.js PBR Engine</span>
                </div>
                <GarmentViewer3D
                  garment={null}
                  customFileUrl={fileUrl}
                  activeColorOverride={{
                    name: 'Selected Finish',
                    hex: initialColorHex,
                    finish: 'matte',
                  }}
                  height="380px"
                  showControls={true}
                />
              </div>
            </div>
          )}

          {/* Validation Error Message */}
          {fileError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{fileError}</span>
            </div>
          )}

          {/* Technical Note / Disclaimer */}
          <div className="p-4 rounded-xl bg-stone-100/80 border border-stone-200/80 text-xs text-stone-600 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-stone-800">
              <Info className="w-4 h-4 text-stone-600" />
              <span>Understanding 3D Virtual Garment Standards</span>
            </div>
            <p className="leading-relaxed">
              A generic 3D asset is not automatically suitable for clothing drape. Production garment models should be exported from pattern tools (such as CLO 3D or Browzwear) with normalized scales in meters, center pivot origins, and PBR fabric textures.
            </p>
          </div>
        </div>

        {/* Right Column: Metadata Form (5 cols) */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleSaveGarment}
            className="p-6 rounded-2xl bg-white border border-stone-200 shadow-sm space-y-5"
          >
            <h3 className="text-base font-semibold text-stone-900 border-b border-stone-100 pb-3">
              Garment Specifications
            </h3>

            {/* Name */}
            <div>
              <label htmlFor="garmentName" className="block text-xs font-medium text-stone-700 mb-1">
                Garment Name <span className="text-red-500">*</span>
              </label>
              <input
                id="garmentName"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Minimalist Linen Overshirt"
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-stone-900 focus:border-stone-900 bg-stone-50/50"
              />
            </div>

            {/* Brand / Designer */}
            <div>
              <label htmlFor="brandName" className="block text-xs font-medium text-stone-700 mb-1">
                Brand or Source Label
              </label>
              <input
                id="brandName"
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Studio Kura / Zara / Independent"
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-stone-900 focus:border-stone-900 bg-stone-50/50"
              />
            </div>

            {/* Category & Size Row */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="categorySelect" className="block text-xs font-medium text-stone-700 mb-1">
                  Category
                </label>
                <select
                  id="categorySelect"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GarmentCategory)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-stone-900 focus:border-stone-900 bg-stone-50/50 cursor-pointer"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sizeSelect" className="block text-xs font-medium text-stone-700 mb-1">
                  Size Label
                </label>
                <select
                  id="sizeSelect"
                  value={size}
                  onChange={(e) => setSize(e.target.value as SizeLabel)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-stone-900 focus:border-stone-900 bg-stone-50/50 cursor-pointer"
                >
                  {SIZES.map((s) => (
                    <option key={s} value={s}>
                      Size {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Default Color Preview */}
            <div>
              <label htmlFor="colorPicker" className="block text-xs font-medium text-stone-700 mb-1.5">
                Base Color Tone
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="colorPicker"
                  type="color"
                  value={initialColorHex}
                  onChange={(e) => setInitialColorHex(e.target.value)}
                  className="w-9 h-9 rounded-lg border border-stone-300 cursor-pointer p-0.5 bg-white"
                />
                <input
                  type="text"
                  value={initialColorHex.toUpperCase()}
                  onChange={(e) => setInitialColorHex(e.target.value)}
                  className="w-28 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-stone-300 uppercase"
                />
                <span className="text-[11px] text-stone-500">
                  Customizable in Tab 4 anytime
                </span>
              </div>
            </div>

            {/* Description */}
            <div>
              <label htmlFor="garmentDesc" className="block text-xs font-medium text-stone-700 mb-1">
                Fabric Details & Notes (Optional)
              </label>
              <textarea
                id="garmentDesc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Washed Belgian linen, mother-of-pearl buttons, straight relaxed cut."
                className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-stone-900 focus:border-stone-900 bg-stone-50/50 resize-none"
              />
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex items-center gap-3">
              <button
                type="submit"
                disabled={isSaving || !name.trim()}
                className="flex-1 py-2.5 px-4 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-xs flex items-center justify-center gap-2"
              >
                {isSaving ? 'Registering Model...' : 'Save to Collection'}
              </button>

              {selectedFile && (
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="py-2.5 px-3 rounded-xl border border-stone-300 text-stone-700 text-xs font-medium hover:bg-stone-100 transition-colors"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
