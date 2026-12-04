import React, { useEffect, useState } from 'react';
import { GarmentColor, GarmentItem } from '../../types';
import { renderTintedGarmentToCanvas } from '../../utils/garmentImageTint';
import { Shirt } from 'lucide-react';

interface GarmentShowcaseImageProps {
  garment: GarmentItem;
  activeColorOverride?: GarmentColor;
  className?: string;
  imageClassName?: string;
  showShadow?: boolean;
}

export const GarmentShowcaseImage: React.FC<GarmentShowcaseImageProps> = ({
  garment,
  activeColorOverride,
  className = '',
  imageClassName = '',
  showShadow = true,
}) => {
  const effectiveColor = activeColorOverride || garment.currentColor;
  const imageUrl = garment.imageUrl || '';
  const isUntintedMatte =
    effectiveColor.hex.trim().toLowerCase() === garment.originalColor.hex.trim().toLowerCase() &&
    effectiveColor.finish === garment.originalColor.finish;

  const [tintedSrc, setTintedSrc] = useState<string | null>(null);
  const [hasError, setHasError] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  useEffect(() => {
    setHasError(false);
    if (!imageUrl) {
      setHasError(true);
      setTintedSrc(null);
      return;
    }

    if (isUntintedMatte) {
      setTintedSrc(null);
      setIsProcessing(false);
      return;
    }

    let cancelled = false;
    setIsProcessing(true);

    renderTintedGarmentToCanvas(imageUrl, effectiveColor, garment.originalColor.hex)
      .then(({ canvas }) => {
        if (cancelled) return;
        setTintedSrc(canvas.toDataURL('image/png'));
        setIsProcessing(false);
      })
      .catch(() => {
        if (cancelled) return;
        setTintedSrc(null);
        setIsProcessing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    imageUrl,
    effectiveColor.hex,
    effectiveColor.finish,
    garment.originalColor.hex,
    garment.originalColor.finish,
    isUntintedMatte,
  ]);

  if (!imageUrl || hasError) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-stone-100 to-stone-200/70 text-stone-400 p-4 text-center ${className}`}
      >
        <div className="w-12 h-12 rounded-2xl bg-white/80 border border-stone-200 flex items-center justify-center mb-2 text-stone-500">
          <Shirt className="w-6 h-6" />
        </div>
        <p className="text-xs font-medium text-stone-600 line-clamp-1">{garment.name}</p>
        <p className="text-[11px] text-stone-400 mt-0.5">{garment.brand}</p>
      </div>
    );
  }

  const displaySrc = tintedSrc || imageUrl;

  return (
    <div className={`relative w-full h-full flex items-center justify-center select-none ${className}`}>
      <img
        src={displaySrc}
        alt={`${garment.name} in ${effectiveColor.name}`}
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
        className={`max-h-full max-w-full w-auto h-auto object-contain transition-transform duration-300 ${
          showShadow ? 'drop-shadow-[0_14px_22px_rgba(24,24,27,0.14)]' : ''
        } ${isProcessing ? 'opacity-85' : 'opacity-100'} ${imageClassName}`}
      />
    </div>
  );
};
