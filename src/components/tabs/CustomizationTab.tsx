import React, { useState, useEffect } from 'react';
import { GarmentColor, GarmentItem, GarmentMaterialFinish } from '../../types';
import { StorageService } from '../../services/storage';
import { GarmentViewer3D } from '../3d/GarmentViewer3D';
import { GarmentShowcaseImage } from '../common/GarmentShowcaseImage';
import {
  Palette,
  Check,
  RotateCcw,
  Sparkles,
  Layers,
  Save,
  ArrowRight,
  Info,
  CheckCircle2,
} from 'lucide-react';

interface CustomizationTabProps {
  garments: GarmentItem[];
  selectedGarment: GarmentItem | null;
  onSelectGarment: (garment: GarmentItem) => void;
  onGarmentUpdated: (updated: GarmentItem) => void;
  onNavigateToMirror: (garment: GarmentItem) => void;
}

// Curated Luxury Color Swatches
const CURATED_PALETTE: { name: string; hex: string }[] = [
  { name: 'Onyx Black', hex: '#1E1E24' },
  { name: 'Ivory White', hex: '#F8F7F4' },
  { name: 'Heather Gray', hex: '#8A8D93' },
  { name: 'Midnight Navy', hex: '#1C2541' },
  { name: 'Crimson Wine', hex: '#8B1E28' },
  { name: 'Forest Pine', hex: '#2D4739' },
  { name: 'Warm Camel', hex: '#C2A68C' },
  { name: 'Dusty Rose', hex: '#B87A84' },
  { name: 'Royal Cobalt', hex: '#1E40AF' },
  { name: 'Sage Green', hex: '#6B8E7B' },
  { name: 'Espresso Brown', hex: '#3B2F2F' },
  { name: 'Mustard Ochre', hex: '#C89D3C' },
];

const FINISH_OPTIONS: { id: GarmentMaterialFinish; label: string; desc: string }[] = [
  { id: 'matte', label: 'Matte Natural', desc: 'Non-reflective cotton, wool, or linen weave' },
  { id: 'silk', label: 'Silk / Satin Sheen', desc: 'Glossy soft micro-sheen with high-end specular bounce' },
  { id: 'synthetic', label: 'Technical Poly', desc: 'Modern sport / technical water-repellent weave' },
  { id: 'leather', label: 'Lustre Leather', desc: 'Supple waxed leather or polished surface finish' },
];

export const CustomizationTab: React.FC<CustomizationTabProps> = ({
  garments,
  selectedGarment,
  onSelectGarment,
  onGarmentUpdated,
  onNavigateToMirror,
}) => {
  // Fallback to first garment if none selected
  const activeGarment = selectedGarment || (garments.length > 0 ? garments[0] : null);

  // Active working color state
  const [currentColor, setCurrentColor] = useState<GarmentColor>(() => {
    return (
      activeGarment?.currentColor || {
        name: 'Midnight Navy',
        hex: '#1C2541',
        finish: 'matte',
      }
    );
  });

  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);

  // Sync color when activeGarment changes
  useEffect(() => {
    if (activeGarment) {
      setCurrentColor(activeGarment.currentColor);
      setSavedSuccess(false);
    }
  }, [activeGarment?.id]);

  const handleSelectSwatch = (swatch: { name: string; hex: string }) => {
    setCurrentColor((prev) => ({
      ...prev,
      name: swatch.name,
      hex: swatch.hex,
    }));
    setSavedSuccess(false);
  };

  const handleCustomHexChange = (hexVal: string) => {
    setCurrentColor((prev) => ({
      ...prev,
      name: `Custom (${hexVal.toUpperCase()})`,
      hex: hexVal,
    }));
    setSavedSuccess(false);
  };

  const handleFinishChange = (finish: GarmentMaterialFinish) => {
    setCurrentColor((prev) => ({
      ...prev,
      finish,
    }));
    setSavedSuccess(false);
  };

  const handleResetToOriginal = () => {
    if (activeGarment) {
      setCurrentColor(activeGarment.originalColor);
      setSavedSuccess(false);
    }
  };

  const handlePreviewInMirror = () => {
    if (!activeGarment) return;
    StorageService.updateGarmentColor(activeGarment.id, currentColor);
    const updated: GarmentItem = {
      ...activeGarment,
      currentColor,
    };
    onGarmentUpdated(updated);
    onNavigateToMirror(updated);
  };

  const handleSaveColor = () => {
    if (!activeGarment) return;
    StorageService.updateGarmentColor(activeGarment.id, currentColor);
    const updated: GarmentItem = {
      ...activeGarment,
      currentColor,
    };
    onGarmentUpdated(updated);
    setSavedSuccess(true);
  };

  if (!activeGarment) {
    return (
      <div className="max-w-2xl mx-auto p-12 text-center rounded-2xl bg-white border border-stone-200 space-y-4">
        <Palette className="w-10 h-10 text-stone-400 mx-auto" />
        <h3 className="text-base font-semibold text-stone-800">No garments available</h3>
        <p className="text-xs text-stone-500">
          Upload a 3D garment first in Tab 1 or explore sample items in My Wardrobe.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2 text-xs text-stone-500">
            <span className="font-semibold text-stone-700 uppercase tracking-wider">Section 04</span>
            <span aria-hidden="true">·</span>
            <span>Fabric & Material Studio</span>
          </div>
          <h2 className="text-3xl font-serif-luxury font-medium text-stone-900 tracking-tight">
            Colors & Customization
          </h2>
          <p className="text-stone-600 text-sm mt-1 max-w-xl">
            Preview different fabric dyes and surface finishes on your showcase garments and uploaded 3D models.
          </p>
        </div>

        {/* Garment Selector Dropdown */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <label htmlFor="activeGarmentSelect" className="text-xs font-medium text-stone-600 whitespace-nowrap">
            Selected:
          </label>
          <select
            id="activeGarmentSelect"
            value={activeGarment.id}
            onChange={(e) => {
              const found = garments.find((g) => g.id === e.target.value);
              if (found) onSelectGarment(found);
            }}
            className="px-3 py-1.5 text-xs rounded-xl border border-stone-300 bg-white shadow-xs focus:outline-none focus:ring-2 focus:ring-stone-900 font-medium text-stone-800"
          >
            {garments.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.size})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Success Notification */}
      {savedSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-4 animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">
                Custom color "{currentColor.name}" saved to {activeGarment.name}!
              </p>
              <p className="text-xs text-emerald-700">
                The updated color swatch is now active in your Wardrobe and ready in the Smart Mirror.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handlePreviewInMirror}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 transition-colors shadow-xs shrink-0"
          >
            <span>Preview in Mirror</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Grid: 3D Live Viewer & Swatches */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: 3D Garment Viewport with Real-Time Color (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-700 uppercase tracking-wider">
              Live Color Simulation
            </span>
            <div className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full border border-stone-300 inline-block"
                style={{ backgroundColor: currentColor.hex }}
              />
              <span className="text-xs font-medium text-stone-800">
                {currentColor.name} • <span className="capitalize">{currentColor.finish}</span>
              </span>
            </div>
          </div>

          {/* Live Garment Preview (Showcase Studio Image or 3D PBR Viewer) */}
          {activeGarment.modelType === 'image_showcase' ? (
            <div className="relative h-[440px] w-full rounded-2xl bg-[#F3F2EF] border border-stone-200 shadow-xs flex items-center justify-center p-8 overflow-hidden">
              <GarmentShowcaseImage
                garment={activeGarment}
                activeColorOverride={currentColor}
              />
              <div className="absolute top-3.5 left-4 text-left pointer-events-none">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-stone-500">
                  {activeGarment.brand}
                </p>
                <p className="text-xs font-semibold text-stone-900">
                  {activeGarment.name}
                </p>
              </div>
              <div className="absolute bottom-3.5 right-4 text-[11px] text-stone-500 pointer-events-none">
                Studio Garment Dye Preview
              </div>
            </div>
          ) : (
            <GarmentViewer3D
              garment={activeGarment}
              activeColorOverride={currentColor}
              height="440px"
              showControls={true}
            />
          )}

          {/* Technical Info Box */}
          <div className="p-4 rounded-xl bg-stone-100/90 border border-stone-200 text-xs text-stone-600 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-stone-800">
              <Info className="w-4 h-4 text-stone-600" />
              <span>
                {activeGarment.modelType === 'image_showcase'
                  ? 'Luminance-Preserving Dye Simulation'
                  : 'PBR Fabric Shader Logic'}
              </span>
            </div>
            <p className="leading-relaxed">
              {activeGarment.modelType === 'image_showcase'
                ? 'Color customization applies luminance-preserving tinting over the studio photograph so natural seams, shadows, and fabric creases stay visible. Click Reset to Original anytime to restore the unaltered garment look.'
                : 'Recoloring modifies the base albedo and roughness parameters of the garment mesh while preserving secondary details like stitchings, horn buttons, and fabric ambient occlusion maps. Original uploaded files are never destructively overwritten.'}
            </p>
          </div>
        </div>

        {/* Right Column: Swatches, Material Finishes, Actions (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Swatches Card */}
          <div className="p-6 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                <Palette className="w-4 h-4 text-stone-600" />
                <span>Curated Fabric Dyes</span>
              </h3>
              <button
                type="button"
                onClick={handleResetToOriginal}
                className="text-[11px] text-stone-500 hover:text-stone-900 transition-colors flex items-center gap-1"
                title="Reset to default original garment color"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset to Original</span>
              </button>
            </div>

            {/* Categorized Seasonal Palettes */}
            <div className="space-y-3">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-stone-400 mb-1.5">
                  Atelier Neutrals
                </p>
                <div className="grid grid-cols-4 gap-2.5">
                  {CURATED_PALETTE.slice(0, 4).map((swatch) => {
                    const isSelected = currentColor.hex.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => handleSelectSwatch(swatch)}
                        className={`group flex items-center gap-2 p-1.5 rounded-xl border transition-all ${
                          isSelected
                            ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                            : 'border-stone-200 hover:border-stone-300 bg-white'
                        }`}
                        title={swatch.name}
                      >
                        <div
                          className="w-6 h-6 rounded-lg border border-stone-300 shadow-2xs shrink-0 flex items-center justify-center"
                          style={{ backgroundColor: swatch.hex }}
                        >
                          {isSelected && (
                            <Check
                              className={`w-3.5 h-3.5 ${
                                swatch.hex === '#F8F7F4' || swatch.hex === '#C2A68C'
                                  ? 'text-stone-900'
                                  : 'text-white'
                              }`}
                            />
                          )}
                        </div>
                        <span className="text-[11px] text-stone-800 font-medium truncate">
                          {swatch.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-stone-400 mb-1.5">
                  Sartorial Darks
                </p>
                <div className="grid grid-cols-4 gap-2.5">
                  {CURATED_PALETTE.slice(4, 8).map((swatch) => {
                    const isSelected = currentColor.hex.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => handleSelectSwatch(swatch)}
                        className={`group flex items-center gap-2 p-1.5 rounded-xl border transition-all ${
                          isSelected
                            ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                            : 'border-stone-200 hover:border-stone-300 bg-white'
                        }`}
                        title={swatch.name}
                      >
                        <div
                          className="w-6 h-6 rounded-lg border border-stone-300 shadow-2xs shrink-0 flex items-center justify-center"
                          style={{ backgroundColor: swatch.hex }}
                        >
                          {isSelected && (
                            <Check
                              className={`w-3.5 h-3.5 ${
                                swatch.hex === '#F8F7F4' || swatch.hex === '#C2A68C'
                                  ? 'text-stone-900'
                                  : 'text-white'
                              }`}
                            />
                          )}
                        </div>
                        <span className="text-[11px] text-stone-800 font-medium truncate">
                          {swatch.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-stone-400 mb-1.5">
                  Editorial Accents
                </p>
                <div className="grid grid-cols-4 gap-2.5">
                  {CURATED_PALETTE.slice(8, 12).map((swatch) => {
                    const isSelected = currentColor.hex.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => handleSelectSwatch(swatch)}
                        className={`group flex items-center gap-2 p-1.5 rounded-xl border transition-all ${
                          isSelected
                            ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                            : 'border-stone-200 hover:border-stone-300 bg-white'
                        }`}
                        title={swatch.name}
                      >
                        <div
                          className="w-6 h-6 rounded-lg border border-stone-300 shadow-2xs shrink-0 flex items-center justify-center"
                          style={{ backgroundColor: swatch.hex }}
                        >
                          {isSelected && (
                            <Check
                              className={`w-3.5 h-3.5 ${
                                swatch.hex === '#F8F7F4' || swatch.hex === '#C2A68C'
                                  ? 'text-stone-900'
                                  : 'text-white'
                              }`}
                            />
                          )}
                        </div>
                        <span className="text-[11px] text-stone-800 font-medium truncate">
                          {swatch.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Custom Hex Picker */}
            <div className="pt-3 border-t border-stone-100">
              <label htmlFor="customHex" className="block text-xs font-medium text-stone-700 mb-1.5">
                Custom Palette HEX Code
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="customHex"
                  type="color"
                  value={currentColor.hex}
                  onChange={(e) => handleCustomHexChange(e.target.value)}
                  className="w-9 h-9 rounded-lg border border-stone-300 cursor-pointer p-0.5 bg-white"
                />
                <input
                  type="text"
                  value={currentColor.hex.toUpperCase()}
                  onChange={(e) => handleCustomHexChange(e.target.value)}
                  className="w-28 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-stone-300 uppercase focus:outline-none focus:ring-1 focus:ring-stone-900"
                />
                <span className="text-xs text-stone-500 font-medium">
                  {currentColor.name}
                </span>
              </div>
            </div>
          </div>

          {/* Material Finishes */}
          <div className="p-6 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-3">
            <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2 pb-2 border-b border-stone-100">
              <Layers className="w-4 h-4 text-stone-600" />
              <span>Material Texture & Finish</span>
            </h3>

            <div className="space-y-2 pt-1">
              {FINISH_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleFinishChange(f.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between ${
                    currentColor.finish === f.id
                      ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                      : 'border-stone-200 hover:border-stone-300 hover:bg-stone-50/50'
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold text-stone-900">{f.label}</p>
                    <p className="text-[11px] text-stone-500 mt-0.5">{f.desc}</p>
                  </div>
                  {currentColor.finish === f.id && (
                    <Check className="w-4 h-4 text-stone-900 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-3 pt-2">
            <button
              type="button"
              onClick={handleSaveColor}
              className="w-full py-3 px-4 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-all shadow-xs flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>Save Color to Garment Record</span>
            </button>

            <button
              type="button"
              onClick={handlePreviewInMirror}
              className="w-full py-2.5 px-4 rounded-xl border border-stone-300 text-stone-700 text-xs font-medium hover:bg-stone-100 transition-colors flex items-center justify-center gap-2"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
              <span>Preview in Smart Mirror with this Color</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
