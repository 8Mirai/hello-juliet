import React, { useState } from 'react';
import {
  BodyMeasurements,
  BodyProportionPreset,
  FitPreference,
  NavigationTab,
  ProfileSize,
} from '../../types';
import { SIZE_BENCHMARKS } from '../../utils/measurements';
import { StorageService, DEFAULT_MEASUREMENTS } from '../../services/storage';
import {
  CheckCircle2,
  RotateCcw,
  Sparkles,
  Save,
  ArrowRight,
  Sliders,
  Plus,
  Check,
  UserCheck,
  MessageSquare,
} from 'lucide-react';

interface MeasurementsTabProps {
  initialMeasurements: BodyMeasurements;
  onMeasurementsSaved: (updated: BodyMeasurements) => void;
  onNavigateToTab: (tab: NavigationTab) => void;
}

const SIZE_OPTIONS: { size: ProfileSize; hint: string }[] = [
  { size: 'XS', hint: 'Extra Small' },
  { size: 'S', hint: 'Small' },
  { size: 'M', hint: 'Medium' },
  { size: 'L', hint: 'Large' },
  { size: 'XL', hint: 'Extra Large' },
  { size: 'XXL', hint: 'Double XL' },
];

const FIT_DRAPE_OPTIONS: { value: FitPreference; desc: string }[] = [
  {
    value: 'Slim/Tailored',
    desc: 'Close-cut contour with crisp seams and minimal excess fabric.',
  },
  {
    value: 'Regular',
    desc: 'Balanced everyday ease with a clean, natural hang.',
  },
  {
    value: 'Relaxed/Boxy',
    desc: 'Roomier torso drape with slightly eased shoulders.',
  },
  {
    value: 'Oversized',
    desc: 'Generous volume, dropped shoulders, and extended silhouette.',
  },
];

const BODY_PROPORTION_OPTIONS: { value: BodyProportionPreset; desc: string }[] = [
  {
    value: 'Petite',
    desc: 'Compact stature with shorter torso and sleeve balance.',
  },
  {
    value: 'Average',
    desc: 'Standard balanced shoulder, chest, and length proportions.',
  },
  {
    value: 'Athletic/Broad Shoulders',
    desc: 'Broader upper frame and shoulders with a tapered waist.',
  },
  {
    value: 'Tall',
    desc: 'Elongated torso, longer arms, and extended hem drop.',
  },
];

const QUICK_STYLING_CHIPS = [
  'Tucked in',
  'Untucked',
  'Sleeves rolled up',
  'Open/unbuttoned',
  'Cropped length',
] as const;

function buildProfilePayload(
  preferredSize: ProfileSize,
  fitDrape: FitPreference,
  bodyProportion: BodyProportionPreset,
  stylingNotes: string
): BodyMeasurements {
  const base = SIZE_BENCHMARKS[preferredSize] || SIZE_BENCHMARKS.M;

  const heightAdj =
    bodyProportion === 'Petite' ? -12 : bodyProportion === 'Tall' ? 12 : 0;
  const shoulderAdj =
    bodyProportion === 'Athletic/Broad Shoulders' ? 3 : bodyProportion === 'Petite' ? -2 : 0;
  const armAdj = bodyProportion === 'Tall' ? 4 : bodyProportion === 'Petite' ? -4 : 0;
  const easeAdj =
    fitDrape === 'Slim/Tailored'
      ? 2
      : fitDrape === 'Relaxed/Boxy'
      ? -4
      : fitDrape === 'Oversized'
      ? -8
      : 0;

  return {
    height: Math.round(176 + heightAdj),
    chest: Math.round(base.chest + easeAdj),
    waist: Math.round(base.waist + easeAdj),
    hips: Math.round(base.hips + easeAdj),
    shoulderWidth: Math.round(base.shoulders + shoulderAdj),
    armLength: Math.round(63 + armAdj),
    inseam: Math.round(81 + heightAdj * 0.5),
    unit: 'cm',
    preferredSize,
    fitDrape,
    bodyProportion,
    stylingNotes: stylingNotes.slice(0, 240),
    updatedAt: new Date().toISOString(),
  };
}

function parseNotesTokens(notes: string): string[] {
  return notes
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function hasChip(notes: string, chip: string): boolean {
  const lower = chip.toLowerCase();
  return parseNotesTokens(notes).some((token) => token.toLowerCase() === lower);
}

export const MeasurementsTab: React.FC<MeasurementsTabProps> = ({
  initialMeasurements,
  onMeasurementsSaved,
  onNavigateToTab,
}) => {
  const [preferredSize, setPreferredSize] = useState<ProfileSize>(
    initialMeasurements.preferredSize || 'M'
  );
  const [fitDrape, setFitDrape] = useState<FitPreference>(
    initialMeasurements.fitDrape || 'Regular'
  );
  const [bodyProportion, setBodyProportion] = useState<BodyProportionPreset>(
    initialMeasurements.bodyProportion || 'Average'
  );
  const [stylingNotes, setStylingNotes] = useState<string>(
    initialMeasurements.stylingNotes || ''
  );
  const [showSavedFeedback, setShowSavedFeedback] = useState<boolean>(false);

  const syncProfile = (
    nextSize: ProfileSize,
    nextFit: FitPreference,
    nextProp: BodyProportionPreset,
    nextNotes: string
  ) => {
    const updated = buildProfilePayload(nextSize, nextFit, nextProp, nextNotes);
    StorageService.saveMeasurements(updated);
    onMeasurementsSaved(updated);
  };

  const handleSizeChange = (size: ProfileSize) => {
    setPreferredSize(size);
    setShowSavedFeedback(false);
    syncProfile(size, fitDrape, bodyProportion, stylingNotes);
  };

  const handleFitChange = (fit: FitPreference) => {
    setFitDrape(fit);
    setShowSavedFeedback(false);
    syncProfile(preferredSize, fit, bodyProportion, stylingNotes);
  };

  const handleProportionChange = (prop: BodyProportionPreset) => {
    setBodyProportion(prop);
    setShowSavedFeedback(false);
    syncProfile(preferredSize, fitDrape, prop, stylingNotes);
  };

  const handleNotesChange = (val: string) => {
    const clipped = val.slice(0, 240);
    setStylingNotes(clipped);
    setShowSavedFeedback(false);
    syncProfile(preferredSize, fitDrape, bodyProportion, clipped);
  };

  const handleToggleChip = (chip: string) => {
    const tokens = parseNotesTokens(stylingNotes);
    const exists = tokens.some((t) => t.toLowerCase() === chip.toLowerCase());
    const nextTokens = exists
      ? tokens.filter((t) => t.toLowerCase() !== chip.toLowerCase())
      : [...tokens, chip];
    const nextNotes = nextTokens.join(', ').slice(0, 240);
    setStylingNotes(nextNotes);
    setShowSavedFeedback(false);
    syncProfile(preferredSize, fitDrape, bodyProportion, nextNotes);
  };

  const handleResetToDefault = () => {
    const defaultSize = DEFAULT_MEASUREMENTS.preferredSize || 'M';
    const defaultFit = DEFAULT_MEASUREMENTS.fitDrape || 'Regular';
    const defaultProp = DEFAULT_MEASUREMENTS.bodyProportion || 'Average';
    const defaultNotes = DEFAULT_MEASUREMENTS.stylingNotes || '';

    setPreferredSize(defaultSize);
    setFitDrape(defaultFit);
    setBodyProportion(defaultProp);
    setStylingNotes(defaultNotes);
    setShowSavedFeedback(false);
    syncProfile(defaultSize, defaultFit, defaultProp, defaultNotes);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    syncProfile(preferredSize, fitDrape, bodyProportion, stylingNotes);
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
            <span className="text-xs text-stone-500">Visual Styling &amp; Fit Preferences</span>
          </div>
          <h2 className="text-3xl font-serif-luxury font-medium text-stone-900 tracking-tight">
            Fit &amp; Style Profile
          </h2>
          <p className="text-stone-600 text-sm mt-1 max-w-xl">
            Choose your preferred size, garment drape, body proportions, and styling cues—automatically applied in Snapshot Try-On.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateToTab('mirror')}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors shadow-xs self-start sm:self-auto"
        >
          <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
          <span>Open Snapshot Try-On</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Save Success Banner */}
      {showSavedFeedback && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-4 animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">
                Fit &amp; Style Profile saved!
              </p>
              <p className="text-xs text-emerald-700">
                Your size, drape, proportions, and styling notes are synced with Snapshot Try-On.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateToTab('mirror')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 transition-colors shadow-xs shrink-0"
          >
            <span>Go to Snapshot Try-On</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Grid: Visual Styling Controls + Active Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Controls Column (7 cols) */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 p-6 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-7"
        >
          {/* 1. Size Selector Pills */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-stone-900 uppercase tracking-wider flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-stone-500" />
                <span>1. Preferred Size</span>
              </label>
              <span className="text-[11px] text-stone-400">Select target garment size</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {SIZE_OPTIONS.map(({ size, hint }) => {
                const isSelected = preferredSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => handleSizeChange(size)}
                    title={hint}
                    aria-pressed={isSelected}
                    className={`py-2.5 px-3 rounded-xl border text-center transition-all ${
                      isSelected
                        ? 'bg-stone-900 text-white border-stone-900 shadow-xs font-semibold'
                        : 'bg-stone-50/70 text-stone-700 border-stone-200 hover:border-stone-400 hover:bg-stone-100/70 font-medium'
                    }`}
                  >
                    <span className="text-sm block leading-none">{size}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Fit & Drape Pills */}
          <div className="space-y-3 pt-2 border-t border-stone-100">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-stone-900 uppercase tracking-wider">
                2. Fit &amp; Drape
              </label>
              <span className="text-[11px] text-stone-400">How the silhouette falls</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {FIT_DRAPE_OPTIONS.map((option) => {
                const isSelected = fitDrape === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => handleFitChange(option.value)}
                    aria-pressed={isSelected}
                    className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'bg-stone-900 text-white border-stone-900 shadow-xs'
                        : 'bg-stone-50/70 text-stone-800 border-stone-200 hover:border-stone-400 hover:bg-stone-100/70'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold">{option.value}</p>
                      <p
                        className={`text-[11px] mt-1 leading-relaxed ${
                          isSelected ? 'text-stone-300' : 'text-stone-500'
                        }`}
                      >
                        {option.desc}
                      </p>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Body Proportion Preset Pills */}
          <div className="space-y-3 pt-2 border-t border-stone-100">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-stone-900 uppercase tracking-wider flex items-center gap-2">
                <UserCheck className="w-3.5 h-3.5 text-stone-500" />
                <span>3. Body Proportion Preset</span>
              </label>
              <span className="text-[11px] text-stone-400">Frame &amp; shoulder balance</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {BODY_PROPORTION_OPTIONS.map((option) => {
                const isSelected = bodyProportion === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => handleProportionChange(option.value)}
                    aria-pressed={isSelected}
                    className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'bg-stone-900 text-white border-stone-900 shadow-xs'
                        : 'bg-stone-50/70 text-stone-800 border-stone-200 hover:border-stone-400 hover:bg-stone-100/70'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold">{option.value}</p>
                      <p
                        className={`text-[11px] mt-1 leading-relaxed ${
                          isSelected ? 'text-stone-300' : 'text-stone-500'
                        }`}
                      >
                        {option.desc}
                      </p>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Styling & Fit Notes + Quick-Add Chips */}
          <div className="space-y-3 pt-2 border-t border-stone-100">
            <div className="flex items-center justify-between">
              <label
                htmlFor="stylingNotesInput"
                className="text-xs font-semibold text-stone-900 uppercase tracking-wider flex items-center gap-2"
              >
                <MessageSquare className="w-3.5 h-3.5 text-stone-500" />
                <span>4. Styling &amp; Fit Notes</span>
              </label>
              <span className="text-[11px] text-stone-400 font-mono">
                {stylingNotes.length}/240
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {QUICK_STYLING_CHIPS.map((chip) => {
                const active = hasChip(stylingNotes, chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleToggleChip(chip)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all flex items-center gap-1.5 ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-stone-400 hover:bg-stone-100'
                    }`}
                  >
                    {active ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Plus className="w-3 h-3 text-stone-400" />
                    )}
                    <span>{chip}</span>
                  </button>
                );
              })}
            </div>

            <textarea
              id="stylingNotesInput"
              rows={3}
              value={stylingNotes}
              onChange={(e) => handleNotesChange(e.target.value)}
              placeholder="Add custom styling instructions (e.g., Tucked in, Sleeves rolled up, layered loosely)..."
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-stone-300 bg-stone-50/50 focus:outline-none focus:ring-2 focus:ring-stone-900 resize-none leading-relaxed text-stone-800"
            />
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
              <span>Save Fit &amp; Style Profile</span>
            </button>
          </div>
        </form>

        {/* Right Column: Live Linked Profile Summary (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="p-6 rounded-2xl bg-stone-900 text-stone-100 shadow-md space-y-5">
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <span className="text-xs font-semibold tracking-wider uppercase text-stone-400">
                Active Fit &amp; Style Profile
              </span>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 font-medium">
                Linked to Snapshot Try-On
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-stone-800/70 border border-stone-700/60 flex items-center justify-between">
                <div>
                  <p className="text-[10px] text-stone-400 uppercase tracking-wider">Size</p>
                  <p className="text-sm font-semibold text-white mt-0.5">
                    Size {preferredSize}
                  </p>
                </div>
                <span className="w-9 h-9 rounded-xl bg-white text-stone-900 font-bold text-sm flex items-center justify-center">
                  {preferredSize}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-stone-800/70 border border-stone-700/60">
                  <p className="text-[10px] text-stone-400 uppercase tracking-wider">Fit &amp; Drape</p>
                  <p className="font-semibold text-stone-100 mt-1">{fitDrape}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-stone-800/70 border border-stone-700/60">
                  <p className="text-[10px] text-stone-400 uppercase tracking-wider">Proportion</p>
                  <p className="font-semibold text-stone-100 mt-1">{bodyProportion}</p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-stone-800/70 border border-stone-700/60 space-y-1.5">
                <p className="text-[10px] text-stone-400 uppercase tracking-wider">
                  Styling &amp; Fit Notes
                </p>
                {stylingNotes.trim() ? (
                  <p className="text-xs text-stone-200 leading-relaxed">{stylingNotes}</p>
                ) : (
                  <p className="text-xs text-stone-400 italic">
                    No styling notes selected yet — tap quick-add chips or type custom cues.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-2.5 text-xs text-stone-600">
            <div className="flex items-center gap-2 font-semibold text-stone-900">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <span>How This Guides AI Photo Try-On</span>
            </div>
            <p className="leading-relaxed">
              Every selection here—size, drape silhouette, body proportion, and styling notes—is injected directly into your Snapshot Try-On generation so the outfit wears the exact way you styled it while keeping your face, pose, and background unchanged.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
