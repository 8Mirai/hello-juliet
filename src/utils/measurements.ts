import { BodyMeasurements, GarmentCategory, MeasurementUnit, SizeLabel } from '../types';

export const CM_PER_INCH = 2.54;

export function cmToInches(cm: number): number {
  if (isNaN(cm) || cm <= 0) return 0;
  return Math.round((cm / CM_PER_INCH) * 10) / 10;
}

export function inchesToCm(inches: number): number {
  if (isNaN(inches) || inches <= 0) return 0;
  return Math.round(inches * CM_PER_INCH * 10) / 10;
}

export function formatMeasurement(valueInCm: number, displayUnit: MeasurementUnit): string {
  if (valueInCm <= 0) return '—';
  if (displayUnit === 'in') {
    return `${cmToInches(valueInCm)} in`;
  }
  return `${Math.round(valueInCm * 10) / 10} cm`;
}

export interface ValidationResult {
  isValid: boolean;
  error?: string;
}

export type NumericMeasurementField =
  | 'height'
  | 'chest'
  | 'waist'
  | 'hips'
  | 'shoulderWidth'
  | 'armLength'
  | 'inseam';

// Sensible physical limits in CM for human clothing sizing
export const MEASUREMENT_BOUNDS: Record<NumericMeasurementField, { min: number; max: number; label: string }> = {
  height: { min: 100, max: 240, label: 'Height' },
  chest: { min: 50, max: 180, label: 'Chest' },
  waist: { min: 45, max: 170, label: 'Waist' },
  hips: { min: 55, max: 190, label: 'Hips' },
  shoulderWidth: { min: 25, max: 75, label: 'Shoulder width' },
  armLength: { min: 35, max: 95, label: 'Arm length' },
  inseam: { min: 45, max: 110, label: 'Inseam' },
};

export function validateMeasurementValue(
  field: NumericMeasurementField,
  valueInInputUnit: number,
  unit: MeasurementUnit
): ValidationResult {
  if (isNaN(valueInInputUnit) || valueInInputUnit <= 0) {
    return { isValid: false, error: 'Please enter a positive numeric value.' };
  }

  const valInCm = unit === 'in' ? valueInInputUnit * CM_PER_INCH : valueInInputUnit;
  const bounds = MEASUREMENT_BOUNDS[field];

  if (!bounds) return { isValid: true };

  const minInUnit = unit === 'in' ? Math.round((bounds.min / CM_PER_INCH) * 10) / 10 : bounds.min;
  const maxInUnit = unit === 'in' ? Math.round((bounds.max / CM_PER_INCH) * 10) / 10 : bounds.max;

  if (valInCm < bounds.min) {
    return {
      isValid: false,
      error: `${bounds.label} is below plausible range (min: ${minInUnit} ${unit}).`,
    };
  }

  if (valInCm > bounds.max) {
    return {
      isValid: false,
      error: `${bounds.label} exceeds plausible range (max: ${maxInUnit} ${unit}).`,
    };
  }

  return { isValid: true };
}

// Standard garment size guide reference in CM
export const SIZE_BENCHMARKS: Record<SizeLabel, { chest: number; waist: number; hips: number; shoulders: number }> = {
  XS: { chest: 86, waist: 72, hips: 88, shoulders: 42 },
  S: { chest: 92, waist: 78, hips: 94, shoulders: 44 },
  M: { chest: 98, waist: 84, hips: 100, shoulders: 46 },
  L: { chest: 104, waist: 90, hips: 106, shoulders: 48 },
  XL: { chest: 112, waist: 98, hips: 114, shoulders: 50 },
  XXL: { chest: 120, waist: 106, hips: 122, shoulders: 52 },
  Custom: { chest: 98, waist: 84, hips: 100, shoulders: 46 },
};

export interface FitEstimation {
  fitScore: number; // 0 to 100 (100 = optimal match)
  verdict: 'Snug / Fitted' | 'Optimal / True to Size' | 'Comfortable / Relaxed' | 'Oversized';
  primaryDeltaCm: number;
  notes: string[];
}

export function estimateFit(
  profile: BodyMeasurements,
  category: GarmentCategory,
  size: SizeLabel
): FitEstimation {
  const benchmark = SIZE_BENCHMARKS[size] || SIZE_BENCHMARKS.M;
  const notes: string[] = [];

  let targetUserDim = profile.chest;
  let targetGarmentDim = benchmark.chest;
  let dimName = 'chest';

  if (category === 'trousers' || category === 'skirts') {
    targetUserDim = profile.waist;
    targetGarmentDim = benchmark.waist;
    dimName = 'waist';
  } else if (category === 'dresses') {
    targetUserDim = (profile.chest + profile.waist) / 2;
    targetGarmentDim = (benchmark.chest + benchmark.waist) / 2;
    dimName = 'torso';
  }

  const delta = targetGarmentDim - targetUserDim; // positive = garment is roomier than body

  let verdict: FitEstimation['verdict'] = 'Optimal / True to Size';
  let fitScore = 95;

  if (delta < -4) {
    verdict = 'Snug / Fitted';
    fitScore = Math.max(50, 90 - Math.abs(delta) * 5);
    notes.push(`Garment ${dimName} is approx ${Math.abs(Math.round(delta))}cm narrower than profile. Expect a close-fitting contour.`);
  } else if (delta >= -4 && delta <= 5) {
    verdict = 'Optimal / True to Size';
    fitScore = 98 - Math.abs(delta) * 2;
    notes.push(`Proportions closely align with your ${dimName} measurement (+${Math.round(delta)}cm standard ease).`);
  } else if (delta > 5 && delta <= 12) {
    verdict = 'Comfortable / Relaxed';
    fitScore = 88;
    notes.push(`Provides a relaxed silhouette with ${Math.round(delta)}cm of comfort drape.`);
  } else {
    verdict = 'Oversized';
    fitScore = 75;
    notes.push(`Generous drape (+${Math.round(delta)}cm over body measurement).`);
  }

  // Secondary check: shoulders
  if (category === 'jackets' || category === 'shirts') {
    const shoulderDelta = benchmark.shoulders - profile.shoulderWidth;
    if (Math.abs(shoulderDelta) > 4) {
      notes.push(
        shoulderDelta > 0
          ? `Shoulder seams will sit slightly dropped (${Math.round(shoulderDelta)}cm).`
          : `Shoulder width is tailored closely to your frame.`
      );
    }
  }

  return {
    fitScore: Math.min(100, Math.max(20, Math.round(fitScore))),
    verdict,
    primaryDeltaCm: Math.round(delta * 10) / 10,
    notes,
  };
}
