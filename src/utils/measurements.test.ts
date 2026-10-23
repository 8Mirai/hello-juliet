import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cmToInches,
  inchesToCm,
  formatMeasurement,
  validateMeasurementValue,
  estimateFit,
} from './measurements';
import { BodyMeasurements } from '../types';

test('cmToInches converts correctly with 1 decimal rounding', () => {
  assert.equal(cmToInches(2.54), 1);
  assert.equal(cmToInches(25.4), 10);
  assert.equal(cmToInches(100), 39.4);
  assert.equal(cmToInches(0), 0);
  assert.equal(cmToInches(-5), 0);
});

test('inchesToCm converts correctly with 1 decimal rounding', () => {
  assert.equal(inchesToCm(1), 2.5);
  assert.equal(inchesToCm(10), 25.4);
  assert.equal(inchesToCm(30), 76.2);
});

test('formatMeasurement outputs formatted unit string', () => {
  assert.equal(formatMeasurement(100, 'cm'), '100 cm');
  assert.equal(formatMeasurement(25.4, 'in'), '10 in');
  assert.equal(formatMeasurement(0, 'cm'), '—');
});

test('validateMeasurementValue bounds validation', () => {
  // Height min 100cm, max 240cm
  assert.equal(validateMeasurementValue('height', 175, 'cm').isValid, true);
  assert.equal(validateMeasurementValue('height', 50, 'cm').isValid, false);
  assert.equal(validateMeasurementValue('height', 300, 'cm').isValid, false);

  // Negative and NaN
  assert.equal(validateMeasurementValue('waist', -10, 'cm').isValid, false);
  assert.equal(validateMeasurementValue('waist', 0, 'cm').isValid, false);

  // In inches (175cm is ~68.9 inches)
  assert.equal(validateMeasurementValue('height', 69, 'in').isValid, true);
  assert.equal(validateMeasurementValue('height', 20, 'in').isValid, false);
});

test('estimateFit calculates correct verdict and fitScore', () => {
  const profile: BodyMeasurements = {
    height: 175,
    chest: 98,
    waist: 84,
    hips: 100,
    shoulderWidth: 46,
    armLength: 62,
    inseam: 80,
    unit: 'cm',
  };

  // Size M has chest 98, so delta is 0 -> Optimal / True to Size
  const fitM = estimateFit(profile, 'jackets', 'M');
  assert.equal(fitM.verdict, 'Optimal / True to Size');
  assert.ok(fitM.fitScore >= 95);

  // Size XS has chest 86, so delta is 86 - 98 = -12 -> Snug / Fitted
  const fitXS = estimateFit(profile, 'jackets', 'XS');
  assert.equal(fitXS.verdict, 'Snug / Fitted');

  // Size XL has chest 112, delta is +14 -> Oversized
  const fitXL = estimateFit(profile, 'jackets', 'XL');
  assert.equal(fitXL.verdict, 'Oversized');
});
