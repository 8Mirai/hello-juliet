import React, { useState, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GarmentCategory, GarmentColor, GarmentItem, SizeLabel } from '../../types';
import { StorageService, storeModelFileInIndexedDB } from '../../services/storage';
import { GarmentViewer3D } from '../3d/GarmentViewer3D';
import {
  generateSampleGlbFile,
  downloadSampleGlbFile,
  SAMPLE_TEMPLATES,
  SampleTemplateId,
} from '../../utils/sampleGlbGenerator';
import {
  Upload,
  FileCheck,
  AlertCircle,
  X,
  Sparkles,
  Info,
  CheckCircle2,
  Download,
  Layers,
  Box,
  Palette,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';

interface UploadTabProps {
  onGarmentSaved: (savedItem: GarmentItem) => void;
  onNavigateToTab: (tab: any) => void;
}

interface ParsedModelInspection {
  meshCount: number;
  vertexCount: number;
  materials: string[];
  dimensions: { x: number; y: number; z: number };
  isParsed: boolean;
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
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [parsedInfo, setParsedInfo] = useState<ParsedModelInspection | null>(null);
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

  // Sample generation loading state
  const [generatingTemplate, setGeneratingTemplate] = useState<string | null>(null);

  // File validation & Genuine GLTFLoader parsing
  const processFile = async (file: File) => {
    setFileError(null);
    setSavedSuccess(null);
    setParsedInfo(null);
    setIsParsing(true);

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'glb' && ext !== 'gltf') {
      setFileError('Invalid file format. MIRRORA strictly requires standard 3D .glb or .gltf garment models.');
      setIsParsing(false);
      return;
    }

    // Size limit: 35MB
    if (file.size > 35 * 1024 * 1024) {
      setFileError('File size exceeds 35MB limit. Please provide an optimized clothing mesh.');
      setIsParsing(false);
      return;
    }

    try {
      const buffer = await file.arrayBuffer();

      // Actually parse the binary model with Three.js GLTFLoader
      const loader = new GLTFLoader();
      loader.parse(
        buffer,
        '',
        (gltf) => {
          // Model successfully parsed! Inspect geometries & materials
          let meshCount = 0;
          let vertexCount = 0;
          const materialNamesSet = new Set<string>();

          gltf.scene.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              meshCount++;
              if (child.geometry) {
                const pos = child.geometry.getAttribute('position');
                if (pos) vertexCount += pos.count;
              }
              if (child.material) {
                if (Array.isArray(child.material)) {
                  child.material.forEach((m) => materialNamesSet.add(m.name || 'Standard PBR'));
                } else {
                  materialNamesSet.add(child.material.name || 'Standard PBR');
                }
              }
            }
          });

          if (meshCount === 0) {
            setFileError('The uploaded 3D file does not contain any renderable mesh geometry.');
            setIsParsing(false);
            return;
          }

          const bbox = new THREE.Box3().setFromObject(gltf.scene);
          const dimensions = bbox.getSize(new THREE.Vector3());

          // Store verified inspection info
          setParsedInfo({
            meshCount,
            vertexCount,
            materials: Array.from(materialNamesSet),
            dimensions: {
              x: Number(dimensions.x.toFixed(2)),
              y: Number(dimensions.y.toFixed(2)),
              z: Number(dimensions.z.toFixed(2)),
            },
            isParsed: true,
          });

          setSelectedFile(file);
          setFileBuffer(buffer);

          // Create temporary object URL for viewport
          if (fileUrl) URL.revokeObjectURL(fileUrl);
          const objectUrl = URL.createObjectURL(file);
          setFileUrl(objectUrl);

          // Auto-fill suggested garment name from file name if empty
          const rawName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
          const formattedName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
          if (!name) setName(formattedName);
          if (!brand) setBrand('Custom Design');

          setIsParsing(false);
        },
        (error) => {
          console.error('GLTF Parsing Error:', error);
          setFileError(
            `Unable to parse 3D file structure: ${error?.message || 'Invalid or corrupted GLTF 2.0 asset.'}`
          );
          setIsParsing(false);
        }
      );
    } catch (err: any) {
      console.error('File Read Error:', err);
      setFileError('Could not read file data. Please check file permissions.');
      setIsParsing(false);
    }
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
    setParsedInfo(null);
    setName('');
    setBrand('');
    setDescription('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Generate & Test with genuine client-side GLB template
  const handleGenerateAndLoadTemplate = async (templateId: SampleTemplateId) => {
    setGeneratingTemplate(templateId);
    setFileError(null);
    try {
      const templateMeta = SAMPLE_TEMPLATES[templateId];
      setName(templateMeta.name);
      setBrand(templateMeta.brand);
      setCategory(templateMeta.category);
      setInitialColorHex(templateMeta.defaultHex);
      setDescription(templateMeta.description);

      const realGlbFile = await generateSampleGlbFile(templateId);
      await processFile(realGlbFile);
    } catch (err) {
      console.error('Failed to generate template GLB:', err);
      setFileError('Failed to generate sample 3D template.');
    } finally {
      setGeneratingTemplate(null);
    }
  };

  const handleDownloadSample = async (e: React.MouseEvent, templateId: SampleTemplateId) => {
    e.stopPropagation();
    try {
      await downloadSampleGlbFile(templateId);
    } catch (err) {
      console.error('Download sample error:', err);
    }
  };

  const handleSaveGarment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFileError('Please provide a name for this garment.');
      return;
    }

    if (!selectedFile || !parsedInfo?.isParsed) {
      setFileError('A verified 3D model file must be parsed before saving.');
      return;
    }

    setIsSaving(true);
    const newId = `garment-${Date.now()}`;
    const garmentColor: GarmentColor = {
      name: 'Tailored Finish',
      hex: initialColorHex,
      finish: 'matte',
    };

    // Store binary file in IndexedDB for permanent local persistence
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
      isSample: false, // Genuine imported model
      createdAt: new Date().toISOString(),
      modelType: 'user_gltf',
      filename: selectedFile.name,
      filesize: selectedFile.size,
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
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">
                "{savedSuccess.name}" successfully imported and saved!
              </p>
              <p className="text-xs text-emerald-700">
                The 3D model is saved in local IndexedDB. It is now active across My Wardrobe, Customization, and the Smart Mirror.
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
              className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 transition-colors shadow-xs flex items-center gap-1.5"
            >
              <span>Open in Mirror</span>
              <ArrowRight className="w-3.5 h-3.5" />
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
              className={`relative border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-200 ${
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

              <div className="w-14 h-14 rounded-2xl bg-stone-900 text-white flex items-center justify-center mb-4 shadow-sm">
                <Upload className="w-6 h-6" />
              </div>

              <h3 className="text-base font-semibold text-stone-900 mb-1">
                Drag & drop your 3D apparel model here
              </h3>
              <p className="text-xs text-stone-500 max-w-sm mb-4">
                Accepts industry-standard <strong className="text-stone-800">.GLB</strong> or <strong className="text-stone-800">.GLTF</strong> digital garments up to 35MB.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2 mb-5">
                <span className="px-2 py-0.5 rounded-md bg-stone-100 text-[10px] font-mono text-stone-600 border border-stone-200">
                  GLTF 2.0 / Binary
                </span>
                <span className="px-2 py-0.5 rounded-md bg-stone-100 text-[10px] font-mono text-stone-600 border border-stone-200">
                  Scale 1:1 Meters
                </span>
                <span className="px-2 py-0.5 rounded-md bg-stone-100 text-[10px] font-mono text-stone-600 border border-stone-200">
                  PBR Shaders
                </span>
              </div>

              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-all shadow-xs"
              >
                Browse Local Files
              </button>

              {/* Sample Quick Loader Helper */}
              <div className="mt-8 pt-6 border-t border-stone-200/80 w-full" onClick={(e) => e.stopPropagation()}>
                <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wider mb-2 flex items-center justify-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-stone-700" />
                  <span>Curated Digital Garment Templates (Generate or Download)</span>
                </p>
                <p className="text-[11px] text-stone-400 mb-3">
                  Click a template to load and verify its genuine .GLB model, or download to test local file upload:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-left">
                  {(Object.keys(SAMPLE_TEMPLATES) as SampleTemplateId[]).map((tid) => {
                    const tmpl = SAMPLE_TEMPLATES[tid];
                    const isGenerating = generatingTemplate === tid;
                    return (
                      <div
                        key={tid}
                        className="p-2.5 rounded-xl border border-stone-200 bg-white hover:border-stone-300 transition-all flex items-center justify-between gap-2 shadow-2xs"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-stone-800 truncate">{tmpl.name}</p>
                          <p className="text-[10px] text-stone-400 font-mono">{tmpl.filename}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleGenerateAndLoadTemplate(tid)}
                            disabled={isGenerating || isParsing}
                            className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-medium transition-colors flex items-center gap-1 disabled:opacity-50"
                            title="Load genuine GLB model into workspace"
                          >
                            {isGenerating ? <RefreshCw className="w-3 h-3 animate-spin" /> : null}
                            <span>Load</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleDownloadSample(e, tid)}
                            className="p-1 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-600 transition-colors"
                            title="Download .glb file to test local drag-and-drop upload"
                            aria-label={`Download ${tmpl.name} .glb`}
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* Selected File Summary & 3D Interactive Preview */
            <div className="space-y-4">
              {/* Inspection Summary Card */}
              <div className="p-4 rounded-xl bg-white border border-stone-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
                      <FileCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-stone-800 line-clamp-1">
                          {selectedFile.name}
                        </p>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                          GLTF 2.0 Verified
                        </span>
                      </div>
                      <p className="text-xs text-stone-500">
                        {(selectedFile.size / 1024).toFixed(1)} KB • Ready for virtual drape & mirror fitting
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
                    title="Remove file and choose another"
                    aria-label="Remove selected file"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Parsed 3D Technical Specs */}
                {parsedInfo && (
                  <div className="pt-2 border-t border-stone-100 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="bg-stone-50 p-2 rounded-lg border border-stone-100">
                      <span className="text-[10px] text-stone-400 uppercase tracking-wider block">Meshes</span>
                      <span className="font-semibold text-stone-800">{parsedInfo.meshCount} parts</span>
                    </div>
                    <div className="bg-stone-50 p-2 rounded-lg border border-stone-100">
                      <span className="text-[10px] text-stone-400 uppercase tracking-wider block">Vertices</span>
                      <span className="font-semibold text-stone-800">{parsedInfo.vertexCount.toLocaleString()}</span>
                    </div>
                    <div className="bg-stone-50 p-2 rounded-lg border border-stone-100">
                      <span className="text-[10px] text-stone-400 uppercase tracking-wider block">Dimensions</span>
                      <span className="font-semibold text-stone-800">{parsedInfo.dimensions.x}m × {parsedInfo.dimensions.y}m</span>
                    </div>
                    <div className="bg-stone-50 p-2 rounded-lg border border-stone-100">
                      <span className="text-[10px] text-stone-400 uppercase tracking-wider block">PBR Shaders</span>
                      <span className="font-semibold text-stone-800">
                        {parsedInfo.materials.length > 0 ? parsedInfo.materials[0].slice(0, 14) : 'PBR Mesh'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Live 3D Garment Viewer */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-stone-700 uppercase tracking-wider">
                    Interactive 3D Viewport
                  </span>
                  <span className="text-[11px] text-stone-500">Three.js PBR Engine • Orbit & Zoom</span>
                </div>
                <GarmentViewer3D
                  garment={null}
                  customFileUrl={fileUrl}
                  activeColorOverride={{
                    name: 'Selected Tone',
                    hex: initialColorHex,
                    finish: 'matte',
                  }}
                  height="380px"
                  showControls={true}
                />
              </div>
            </div>
          )}

          {/* Parsing State */}
          {isParsing && (
            <div className="p-3.5 rounded-xl bg-stone-100 border border-stone-200 text-xs text-stone-700 flex items-center gap-2.5">
              <RefreshCw className="w-4 h-4 text-stone-600 animate-spin shrink-0" />
              <span>Parsing 3D GLTF 2.0 asset structure and verifying geometry...</span>
            </div>
          )}

          {/* Validation Error Message */}
          {fileError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5 animate-in fade-in duration-200">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">3D Import Error</p>
                <p>{fileError}</p>
              </div>
            </div>
          )}

          {/* Technical Note / Disclaimer */}
          <div className="p-4 rounded-xl bg-stone-100/80 border border-stone-200/80 text-xs text-stone-600 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-stone-800">
              <Info className="w-4 h-4 text-stone-600" />
              <span>3D Digital Apparel Standards</span>
            </div>
            <p className="leading-relaxed">
              Standard garment assets exported from digital pattern tools (CLO 3D, Browzwear, Marvelous Designer, or Blender) are normalized in meters with PBR fabric texture nodes. Imported models are stored locally in IndexedDB.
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
                disabled={isSaving || isParsing || !selectedFile || !name.trim()}
                className="flex-1 py-2.5 px-4 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-xs flex items-center justify-center gap-2"
              >
                {isSaving ? 'Registering Model in Storage...' : 'Save to Wardrobe Collection'}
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
