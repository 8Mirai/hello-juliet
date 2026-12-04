import { GarmentColor } from '../types';

export interface GarmentOpaqueBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  widthRatio: number;
  heightRatio: number;
  centerOffsetX: number; // Normalized [-0.5, 0.5]
  centerOffsetY: number; // Normalized [-0.5, 0.5]
  shoulderLineYNorm: number; // Normalized top-to-bottom [0..1] where collar meets shoulders
  neckNotchYNorm: number; // Normalized top-to-bottom [0..1] of front neckline opening
  torsoHalfSpanNorm: number; // Normalized half-width of chest relative to opaque width (approx 0.22 for sleeved tops, 0.45 for sleeveless)
  armAngleLeftRad: number; // Rest vector angle (atan2(upY, rightX)) from left shoulder to sleeve cuff
  armAngleRightRad: number; // Rest vector angle from right shoulder to sleeve cuff
  hasSleeves: boolean;
}

interface CachedGarmentAsset {
  url: string;
  image: HTMLImageElement;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  meanLuminance: number;
  bounds: GarmentOpaqueBounds;
}

const assetCache = new Map<string, Promise<CachedGarmentAsset>>();

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  const num = parseInt(clean.padEnd(6, '0').slice(0, 6), 16);
  if (Number.isNaN(num)) return [40, 42, 48];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function loadShowcaseImageAsset(imageUrl: string): Promise<CachedGarmentAsset> {
  const existing = assetCache.get(imageUrl);
  if (existing) return existing;

  const promise = new Promise<CachedGarmentAsset>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxDim = 760;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const width = Math.max(1, Math.round((img.naturalWidth || 512) * scale));
      const height = Math.max(1, Math.round((img.naturalHeight || 512) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        reject(new Error('2D canvas context unavailable'));
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      const imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;

      let lumSum = 0;
      let opaqueCount = 0;
      let minX = width;
      let minY = height;
      let maxX = 0;
      let maxY = 0;

      const rowMinX = new Int32Array(height).fill(width);
      const rowMaxX = new Int32Array(height).fill(-1);

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = (y * width + x) * 4;
          const a = data[idx + 3];
          if (a > 24) {
            const lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
            lumSum += lum;
            opaqueCount++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            if (x < rowMinX[y]) rowMinX[y] = x;
            if (x > rowMaxX[y]) rowMaxX[y] = x;
          }
        }
      }

      if (opaqueCount === 0) {
        minX = 0;
        minY = 0;
        maxX = width - 1;
        maxY = height - 1;
      }

      const opaqueW = Math.max(1, maxX - minX + 1);
      const opaqueH = Math.max(1, maxY - minY + 1);
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;

      // Measure row widths to locate where the narrow collar/hood transitions into the shoulder yoke
      let shoulderLinePx = Math.round(minY + opaqueH * 0.08);
      for (let y = minY; y <= Math.min(maxY, Math.round(minY + opaqueH * 0.38)); y++) {
        if (rowMaxX[y] >= rowMinX[y]) {
          const spanRatio = (rowMaxX[y] - rowMinX[y] + 1) / opaqueW;
          if (spanRatio >= 0.48) {
            shoulderLinePx = y;
            break;
          }
        }
      }

      // Measure front center column top to estimate neckline cutout position
      const neckColStart = Math.max(0, Math.round(centerX - opaqueW * 0.04));
      const neckColEnd = Math.min(width - 1, Math.round(centerX + opaqueW * 0.04));
      let centerTopY = shoulderLinePx;
      let foundCenterTop = false;
      for (let y = minY; y <= maxY && !foundCenterTop; y++) {
        for (let x = neckColStart; x <= neckColEnd; x++) {
          if (data[(y * width + x) * 4 + 3] > 24) {
            centerTopY = y;
            foundCenterTop = true;
            break;
          }
        }
      }
      // Neck opening sits slightly below collar rim near shoulder yoke
      const neckNotchPx = Math.max(centerTopY + opaqueH * 0.025, shoulderLinePx + opaqueH * 0.02);

      // Compare upper-chest/sleeve span vs mid-hem span to detect sleeves vs sleeveless silhouette
      const sleeveCheckY = Math.min(maxY, Math.round(shoulderLinePx + opaqueH * 0.42));
      const hemCheckY = Math.min(maxY, Math.round(shoulderLinePx + opaqueH * 0.78));
      const sleeveSpanRatio =
        rowMaxX[sleeveCheckY] >= rowMinX[sleeveCheckY]
          ? (rowMaxX[sleeveCheckY] - rowMinX[sleeveCheckY] + 1) / opaqueW
          : 0.7;
      const hemSpanRatio =
        rowMaxX[hemCheckY] >= rowMinX[hemCheckY]
          ? (rowMaxX[hemCheckY] - rowMinX[hemCheckY] + 1) / opaqueW
          : 0.55;
      const hasSleeves = sleeveSpanRatio > 0.72 || sleeveSpanRatio > hemSpanRatio * 1.18;

      // Estimate rest sleeve directions from outer shoulder to lower sleeve outer mass
      let leftArmSumX = 0;
      let leftArmSumY = 0;
      let leftArmCount = 0;
      let rightArmSumX = 0;
      let rightArmSumY = 0;
      let rightArmCount = 0;

      const leftShoulderPx = centerX - opaqueW * 0.24;
      const rightShoulderPx = centerX + opaqueW * 0.24;
      const armBandMinY = Math.round(shoulderLinePx + opaqueH * 0.12);
      const armBandMaxY = Math.round(shoulderLinePx + opaqueH * 0.78);

      if (hasSleeves) {
        for (let y = armBandMinY; y <= armBandMaxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            if (data[(y * width + x) * 4 + 3] > 32) {
              if (x < centerX - opaqueW * 0.31) {
                leftArmSumX += x;
                leftArmSumY += y;
                leftArmCount++;
              } else if (x > centerX + opaqueW * 0.31) {
                rightArmSumX += x;
                rightArmSumY += y;
                rightArmCount++;
              }
            }
          }
        }
      }

      const armAngleLeftRad =
        leftArmCount > 20
          ? Math.atan2(-(leftArmSumY / leftArmCount - shoulderLinePx), leftArmSumX / leftArmCount - leftShoulderPx)
          : -2.02;
      const armAngleRightRad =
        rightArmCount > 20
          ? Math.atan2(-(rightArmSumY / rightArmCount - shoulderLinePx), rightArmSumX / rightArmCount - rightShoulderPx)
          : -1.12;

      const meanLuminance = opaqueCount > 0 ? lumSum / opaqueCount : 0.45;
      const widthRatio = Math.max(0.1, opaqueW / width);
      const heightRatio = Math.max(0.1, opaqueH / height);

      resolve({
        url: imageUrl,
        image: img,
        width,
        height,
        pixels: data,
        meanLuminance,
        bounds: {
          minX: minX / width,
          minY: minY / height,
          maxX: maxX / width,
          maxY: maxY / height,
          widthRatio,
          heightRatio,
          centerOffsetX: centerX / width - 0.5,
          centerOffsetY: centerY / height - 0.5,
          shoulderLineYNorm: shoulderLinePx / height,
          neckNotchYNorm: neckNotchPx / height,
          torsoHalfSpanNorm: hasSleeves ? 0.25 : 0.46,
          armAngleLeftRad,
          armAngleRightRad,
          hasSleeves,
        },
      });
    };

    img.onerror = () => {
      assetCache.delete(imageUrl);
      reject(new Error(`Failed to load showcase asset: ${imageUrl}`));
    };

    img.src = imageUrl;
  });

  assetCache.set(imageUrl, promise);
  return promise;
}

export async function renderTintedGarmentToCanvas(
  imageUrl: string,
  targetColor: GarmentColor,
  originalHex?: string
): Promise<{
  canvas: HTMLCanvasElement;
  bounds: GarmentOpaqueBounds;
  aspectRatio: number;
  isUntintedOriginal: boolean;
}> {
  const asset = await loadShowcaseImageAsset(imageUrl);
  const canvas = document.createElement('canvas');
  canvas.width = asset.width;
  canvas.height = asset.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize offscreen tint canvas');
  }

  const normalizedTarget = targetColor.hex.trim().toLowerCase();
  const normalizedOrig = originalHex?.trim().toLowerCase();
  const isOriginalHex = !!normalizedOrig && normalizedTarget === normalizedOrig;

  if (isOriginalHex && targetColor.finish === 'matte') {
    ctx.drawImage(asset.image, 0, 0, asset.width, asset.height);
    return {
      canvas,
      bounds: asset.bounds,
      aspectRatio: asset.width / asset.height,
      isUntintedOriginal: true,
    };
  }

  const outData = ctx.createImageData(asset.width, asset.height);
  const src = asset.pixels;
  const dst = outData.data;

  const [tr, tg, tb] = hexToRgb(targetColor.hex);
  const targetLum = (0.299 * tr + 0.587 * tg + 0.114 * tb) / 255;
  const meanL = Math.max(asset.meanLuminance, 0.12);

  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3];
    if (a === 0) {
      dst[i + 3] = 0;
      continue;
    }

    const r = src[i];
    const g = src[i + 1];
    const b = src[i + 2];

    if (isOriginalHex) {
      // Preserve true original colors while applying subtle finish specular/contrast
      let mult = 1;
      let spec = 0;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (targetColor.finish === 'silk') {
        spec = lum > meanL * 1.1 ? (lum - meanL) * 42 : 0;
        mult = 1.04;
      } else if (targetColor.finish === 'leather') {
        mult = lum < meanL ? 0.92 : 1.08;
        spec = lum > meanL * 1.2 ? (lum - meanL) * 65 : 0;
      } else if (targetColor.finish === 'synthetic') {
        mult = 1.02;
        spec = lum > meanL * 1.15 ? 12 : 0;
      }
      dst[i] = Math.min(255, Math.max(0, r * mult + spec));
      dst[i + 1] = Math.min(255, Math.max(0, g * mult + spec));
      dst[i + 2] = Math.min(255, Math.max(0, b * mult + spec));
      dst[i + 3] = a;
      continue;
    }

    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    let rel = Math.min(2.25, Math.max(0.18, lum / meanL));

    // Apply material finish light-response curve
    let specular = 0;
    if (targetColor.finish === 'silk') {
      rel = Math.pow(rel, 0.9);
      specular = rel > 1.12 ? (rel - 1.12) * 58 : 0;
    } else if (targetColor.finish === 'leather') {
      rel = Math.pow(rel, 1.18);
      specular = rel > 1.2 ? (rel - 1.2) * 78 : 0;
    } else if (targetColor.finish === 'synthetic') {
      specular = rel > 1.18 ? (rel - 1.18) * 32 : 0;
    }

    // Keep fold/crease contrast even on very dark swatches (e.g. Onyx Black)
    const darkLift = targetLum < 0.16 ? (rel - 0.85) * 34 : 0;

    let nr = tr * rel + specular + darkLift;
    let ng = tg * rel + specular + darkLift;
    let nb = tb * rel + specular + darkLift;

    // Subtle fabric texture preservation blend (10%)
    const gray = lum * 255;
    nr = nr * 0.9 + gray * 0.1 * Math.max(0.35, targetLum);
    ng = ng * 0.9 + gray * 0.1 * Math.max(0.35, targetLum);
    nb = nb * 0.9 + gray * 0.1 * Math.max(0.35, targetLum);

    dst[i] = Math.min(255, Math.max(0, nr));
    dst[i + 1] = Math.min(255, Math.max(0, ng));
    dst[i + 2] = Math.min(255, Math.max(0, nb));
    dst[i + 3] = a;
  }

  ctx.putImageData(outData, 0, 0);

  return {
    canvas,
    bounds: asset.bounds,
    aspectRatio: asset.width / asset.height,
    isUntintedOriginal: false,
  };
}
