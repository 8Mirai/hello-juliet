import React, { useState } from 'react';
import { BodyMeasurements, MeasurementUnit } from '../../types';
import {
  cmToInches,
  inchesToCm,
  validateMeasurementValue,
  MEASUREMENT_BOUNDS,
  formatMeasurement,
} from '../../utils/measurements';
import { StorageService, DEFAULT_MEASUREMENTS } from '../../services/storage';
import {
  Ruler,
  CheckCircle2,
  RotateCcw,
  Info,
  Sparkles,
  AlertCircle,
  Save,
  ArrowRight,
} from 'lucide-react';

interface MeasurementsTabProps {
  initialMeasurements: BodyMeasurements;
  onMeasurementsSaved: (updated: BodyMeasurements) => void;
  onNavigateToTab: (tab: any) => void;
}

// Preset body profiles for quick testing
const PRESETS = [
  {
    name: 'Slim Frame (Size S)',
    desc: '44cm shoulders, 92cm chest, 78cm waist',
    values: { height: 172, chest: 92, waist: 78, hips: 94, shoulderWidth: 44, armLength: 61, inseam: 79 },
  },
  {
    name: 'Athletic Standard (Size M)',
    desc: '46cm shoulders, 98cm chest, 82cm waist',
    values: { height: 178, chest: 98, waist: 82, hips: 98, shoulderWidth: 46, armLength: 63, inseam: 81 },
  },
  {
    name: 'Relaxed / Broader (Size L)',
    desc: '48cm shoulders, 104cm chest, 88cm waist',
    values: { height: 182, chest: 104, waist: 88, hips: 104, shoulderWidth: 48, armLength: 65, inseam: 83 },
  },
];

export const MeasurementsTab: React.FC<MeasurementsTabProps> = ({
  initialMeasurements,
  onMeasurementsSaved,
  onNavigateToTab,
}) => {
  const [unit, setUnit] = useState<MeasurementUnit>(initialMeasurements.unit || 'cm');

  // Working state: raw values in current active unit
  const [formValues, setFormValues] = useState<Record<string, string>>(() => {
    const isInch = initialMeasurements.unit === 'in';
    return {
      height: isInch ? cmToInches(initialMeasurements.height).toString() : initialMeasurements.height.toString(),
      chest: isInch ? cmToInches(initialMeasurements.chest).toString() : initialMeasurements.chest.toString(),
      waist: isInch ? cmToInches(initialMeasurements.waist).toString() : initialMeasurements.waist.toString(),
      hips: isInch ? cmToInches(initialMeasurements.hips).toString() : initialMeasurements.hips.toString(),
      shoulderWidth: isInch ? cmToInches(initialMeasurements.shoulderWidth).toString() : initialMeasurements.shoulderWidth.toString(),
      armLength: isInch ? cmToInches(initialMeasurements.armLength).toString() : initialMeasurements.armLength.toString(),
      inseam: isInch ? cmToInches(initialMeasurements.inseam).toString() : initialMeasurements.inseam.toString(),
    };
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showSavedFeedback, setShowSavedFeedback] = useState<boolean>(false);

  // Switch display unit with exact conversions
  const handleUnitToggle = (newUnit: MeasurementUnit) => {
    if (newUnit === unit) return;

    const updatedForm: Record<string, string> = {};
    for (const [key, valStr] of Object.entries(formValues)) {
      const num = parseFloat(valStr);
      if (!isNaN(num) && num > 0) {
        if (newUnit === 'in') {
          // cm to inch
          updatedForm[key] = cmToInches(num).toString();
        } else {
          // inch to cm
          updatedForm[key] = inchesToCm(num).toString();
        }
      } else {
        updatedForm[key] = valStr;
      }
    }

    setUnit(newUnit);
    setFormValues(updatedForm);
    setErrors({});
  };

  const handleInputChange = (field: string, rawVal: string) => {
    setFormValues((prev) => ({ ...prev, [field]: rawVal }));
    setShowSavedFeedback(false);

    // Validate on change
    const num = parseFloat(rawVal);
    const result = validateMeasurementValue(
      field as any,
      num,
      unit
    );

    setErrors((prev) => {
      const copy = { ...prev };
      if (!result.isValid && result.error) {
        copy[field] = result.error;
      } else {
        delete copy[field];
      }
      return copy;
    });
  };

  const handleApplyPreset = (presetValues: typeof PRESETS[0]['values']) => {
    const isInch = unit === 'in';
    const updated: Record<string, string> = {
      height: isInch ? cmToInches(presetValues.height).toString() : presetValues.height.toString(),
      chest: isInch ? cmToInches(presetValues.chest).toString() : presetValues.chest.toString(),
      waist: isInch ? cmToInches(presetValues.waist).toString() : presetValues.waist.toString(),
      hips: isInch ? cmToInches(presetValues.hips).toString() : presetValues.hips.toString(),
      shoulderWidth: isInch ? cmToInches(presetValues.shoulderWidth).toString() : presetValues.shoulderWidth.toString(),
      armLength: isInch ? cmToInches(presetValues.armLength).toString() : presetValues.armLength.toString(),
      inseam: isInch ? cmToInches(presetValues.inseam).toString() : presetValues.inseam.toString(),
    };
    setFormValues(updated);
    setErrors({});
    setShowSavedFeedback(false);
  };

  const handleResetToDefault = () => {
    handleApplyPreset(DEFAULT_MEASUREMENTS);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    // Validate all fields
    const newErrors: Record<string, string> = {};
    const numericInCm: Partial<BodyMeasurements> = {};

    const fields: (keyof typeof MEASUREMENT_BOUNDS)[] = [
      'height',
      'chest',
      'waist',
      'hips',
      'shoulderWidth',
      'armLength',
      'inseam',
    ];

    for (const f of fields) {
      const raw = parseFloat(formValues[f]);
      const check = validateMeasurementValue(f, raw, unit);
      if (!check.isValid && check.error) {
        newErrors[f] = check.error;
      } else {
        numericInCm[f] = unit === 'in' ? inchesToCm(raw) : raw;
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    const completed: BodyMeasurements = {
      height: numericInCm.height || DEFAULT_MEASUREMENTS.height,
      chest: numericInCm.chest || DEFAULT_MEASUREMENTS.chest,
      waist: numericInCm.waist || DEFAULT_MEASUREMENTS.waist,
      hips: numericInCm.hips || DEFAULT_MEASUREMENTS.hips,
      shoulderWidth: numericInCm.shoulderWidth || DEFAULT_MEASUREMENTS.shoulderWidth,
      armLength: numericInCm.armLength || DEFAULT_MEASUREMENTS.armLength,
      inseam: numericInCm.inseam || DEFAULT_MEASUREMENTS.inseam,
      unit,
      updatedAt: new Date().toISOString(),
    };

    StorageService.saveMeasurements(completed);
    onMeasurementsSaved(completed);
    setShowSavedFeedback(true);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-600 text-xs font-semibold tracking-wider uppercase border border-stone-200">
              Section 02
            </span>
            <span className="text-xs text-stone-500">Anthropometric Profile</span>
          </div>
          <h2 className="text-3xl font-serif-luxury font-medium text-stone-900 tracking-tight">
            Body Measurements
          </h2>
          <p className="text-stone-600 text-sm mt-1 max-w-xl">
            Enter your tailoring dimensions to calculate fit recommendations and adjust the 3D virtual mannequin in the smart mirror.
          </p>
        </div>

        {/* Unit Selector Pill */}
        <div className="flex items-center p-1 rounded-xl bg-stone-200/70 border border-stone-300 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => handleUnitToggle('cm')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              unit === 'cm'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Centimeters (cm)
          </button>
          <button
            type="button"
            onClick={() => handleUnitToggle('in')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              unit === 'in'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Inches (in)
          </button>
        </div>
      </div>

      {/* Save Success Banner */}
      {showSavedFeedback && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-4 animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">
                Body profile saved successfully!
              </p>
              <p className="text-xs text-emerald-700">
                These proportions will be preserved and applied to the 3D virtual mannequin in the mirror.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateToTab('mirror')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 transition-colors shadow-xs shrink-0"
          >
            <span>Proceed to Mirror</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Grid: Form + Sizing Visualizer & Presets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Form Column (7 cols) */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 p-6 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-6"
        >
          <div className="flex items-center justify-between pb-3 border-b border-stone-100">
            <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
              <Ruler className="w-4 h-4 text-stone-600" />
              <span>Tailoring Dimensions</span>
            </h3>
            <span className="text-[11px] text-stone-400">Values stored in metric {unit}</span>
          </div>

          <div className="space-y-6">
            {/* Section A: Frame & Stature */}
            <div>
              <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider mb-2.5">
                1. Frame & Stature
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="heightInput" className="block text-xs font-medium text-stone-700 mb-1">
                    Height ({unit}) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="heightInput"
                      type="number"
                      step="0.1"
                      value={formValues.height}
                      onChange={(e) => handleInputChange('height', e.target.value)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-stone-900 pr-10 ${
                        errors.height ? 'border-red-400 bg-red-50/30' : 'border-stone-300 bg-stone-50/50'
                      }`}
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-stone-400 font-mono">
                      {unit}
                    </span>
                  </div>
                  {errors.height && <p className="text-[11px] text-red-600 mt-1">{errors.height}</p>}
                </div>

                <div>
                  <label htmlFor="shoulderInput" className="block text-xs font-medium text-stone-700 mb-1">
                    Shoulder Width ({unit}) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="shoulderInput"
                      type="number"
                      step="0.1"
                      value={formValues.shoulderWidth}
                      onChange={(e) => handleInputChange('shoulderWidth', e.target.value)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-stone-900 pr-10 ${
                        errors.shoulderWidth ? 'border-red-400 bg-red-50/30' : 'border-stone-300 bg-stone-50/50'
                      }`}
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-stone-400 font-mono">
                      {unit}
                    </span>
                  </div>
                  {errors.shoulderWidth && <p className="text-[11px] text-red-600 mt-1">{errors.shoulderWidth}</p>}
                </div>

                <div>
                  <label htmlFor="armInput" className="block text-xs font-medium text-stone-700 mb-1">
                    Arm Length ({unit}) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="armInput"
                      type="number"
                      step="0.1"
                      value={formValues.armLength}
                      onChange={(e) => handleInputChange('armLength', e.target.value)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-stone-900 pr-10 ${
                        errors.armLength ? 'border-red-400 bg-red-50/30' : 'border-stone-300 bg-stone-50/50'
                      }`}
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-stone-400 font-mono">
                      {unit}
                    </span>
                  </div>
                  {errors.armLength && <p className="text-[11px] text-red-600 mt-1">{errors.armLength}</p>}
                </div>
              </div>
            </div>

            {/* Section B: Torso & Silhouette */}
            <div>
              <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider mb-2.5">
                2. Torso & Silhouette
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="chestInput" className="block text-xs font-medium text-stone-700 mb-1">
                    Chest Circumference ({unit}) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="chestInput"
                      type="number"
                      step="0.1"
                      value={formValues.chest}
                      onChange={(e) => handleInputChange('chest', e.target.value)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-stone-900 pr-10 ${
                        errors.chest ? 'border-red-400 bg-red-50/30' : 'border-stone-300 bg-stone-50/50'
                      }`}
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-stone-400 font-mono">
                      {unit}
                    </span>
                  </div>
                  {errors.chest && <p className="text-[11px] text-red-600 mt-1">{errors.chest}</p>}
                </div>

                <div>
                  <label htmlFor="waistInput" className="block text-xs font-medium text-stone-700 mb-1">
                    Waist Circumference ({unit}) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="waistInput"
                      type="number"
                      step="0.1"
                      value={formValues.waist}
                      onChange={(e) => handleInputChange('waist', e.target.value)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-stone-900 pr-10 ${
                        errors.waist ? 'border-red-400 bg-red-50/30' : 'border-stone-300 bg-stone-50/50'
                      }`}
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-stone-400 font-mono">
                      {unit}
                    </span>
                  </div>
                  {errors.waist && <p className="text-[11px] text-red-600 mt-1">{errors.waist}</p>}
                </div>
              </div>
            </div>

            {/* Section C: Lower Frame & Leg Break */}
            <div>
              <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider mb-2.5">
                3. Lower Frame & Inseam
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="hipsInput" className="block text-xs font-medium text-stone-700 mb-1">
                    Hip Circumference ({unit}) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="hipsInput"
                      type="number"
                      step="0.1"
                      value={formValues.hips}
                      onChange={(e) => handleInputChange('hips', e.target.value)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-stone-900 pr-10 ${
                        errors.hips ? 'border-red-400 bg-red-50/30' : 'border-stone-300 bg-stone-50/50'
                      }`}
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-stone-400 font-mono">
                      {unit}
                    </span>
                  </div>
                  {errors.hips && <p className="text-[11px] text-red-600 mt-1">{errors.hips}</p>}
                </div>

                <div>
                  <label htmlFor="inseamInput" className="block text-xs font-medium text-stone-700 mb-1">
                    Inseam Length ({unit}) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="inseamInput"
                      type="number"
                      step="0.1"
                      value={formValues.inseam}
                      onChange={(e) => handleInputChange('inseam', e.target.value)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-stone-900 pr-10 ${
                        errors.inseam ? 'border-red-400 bg-red-50/30' : 'border-stone-300 bg-stone-50/50'
                      }`}
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-stone-400 font-mono">
                      {unit}
                    </span>
                  </div>
                  {errors.inseam && <p className="text-[11px] text-red-600 mt-1">{errors.inseam}</p>}
                </div>
              </div>
            </div>
          </div>

          {/* Form Actions */}
          <div className="pt-4 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleResetToDefault}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Defaults</span>
            </button>

            <button
              type="submit"
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-all shadow-xs"
            >
              <Save className="w-4 h-4" />
              <span>Save Measurements</span>
            </button>
          </div>
        </form>

        {/* Right Column: Presets & Tailoring Disclaimer (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Quick Presets Card */}
          <div className="p-5 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-900">
                Quick Preset Frames
              </h3>
            </div>
            <p className="text-xs text-stone-500">
              Select a benchmark profile to instantly populate tailoring coordinates:
            </p>

            <div className="space-y-2 pt-1">
              {PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => handleApplyPreset(preset.values)}
                  className="w-full text-left p-3 rounded-xl border border-stone-200 hover:border-stone-400 hover:bg-stone-50 transition-all group flex items-center justify-between"
                >
                  <div>
                    <p className="text-xs font-semibold text-stone-800 group-hover:text-stone-900">
                      {preset.name}
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5">{preset.desc}</p>
                  </div>
                  <span className="text-[11px] text-indigo-600 font-medium group-hover:translate-x-0.5 transition-transform">
                    Apply →
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Sizing Proportions Summary Card */}
          <div className="p-5 rounded-2xl bg-stone-900 text-stone-100 shadow-md space-y-4">
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <span className="text-xs font-semibold tracking-wider uppercase text-stone-400">
                Active Virtual Silhouette
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-stone-800 text-stone-300">
                {unit.toUpperCase()}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[10px] text-stone-400 uppercase">Chest</p>
                <p className="font-semibold text-stone-100 mt-0.5">
                  {formValues.chest || '—'} {unit}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-stone-400 uppercase">Waist</p>
                <p className="font-semibold text-stone-100 mt-0.5">
                  {formValues.waist || '—'} {unit}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-stone-400 uppercase">Hips</p>
                <p className="font-semibold text-stone-100 mt-0.5">
                  {formValues.hips || '—'} {unit}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-stone-400 uppercase">Shoulders</p>
                <p className="font-semibold text-stone-100 mt-0.5">
                  {formValues.shoulderWidth || '—'} {unit}
                </p>
              </div>
            </div>
          </div>

          {/* Prototype Fitting Notice */}
          <div className="p-4 rounded-xl bg-stone-100/90 border border-stone-200 text-xs text-stone-600 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-stone-800">
              <Info className="w-4 h-4 text-stone-600" />
              <span>Simulated Fit Disclaimer</span>
            </div>
            <p className="leading-relaxed">
              Measurements are user-provided. MIRRORA demonstrates digital drape estimation and silhouette alignment. It does not replace professional bespoken physical garment tailoring or medical anthropometry.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
