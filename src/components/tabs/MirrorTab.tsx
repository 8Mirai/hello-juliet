import React, { useState, useEffect, useRef } from 'react';
import { BodyMeasurements, GarmentItem, HistoryEntry } from '../../types';
import { GarmentViewer3D } from '../3d/GarmentViewer3D';
import { renderTintedGarmentToCanvas } from '../../utils/garmentImageTint';
import {
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  RefreshCw,
  Shirt,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';

interface MirrorTabProps {
  garments: GarmentItem[];
  activeGarment: GarmentItem | null;
  measurements: BodyMeasurements;
  onSelectGarment: (garment: GarmentItem) => void;
  onHistoryLogged?: (entry: HistoryEntry) => void;
  onExitToDashboard: () => void;
  onEditFitProfile?: () => void;
}

type TryOnSpaceId = 'idm-vton' | 'kolors';

interface TryOnSpaceOption {
  id: TryOnSpaceId;
  label: string;
  subtitle: string;
  url: string;
}

const TRY_ON_SPACES: TryOnSpaceOption[] = [
  {
    id: 'idm-vton',
    label: 'IDM-VTON',
    subtitle: 'yisol-idm-vton.hf.space',
    url: 'https://yisol-idm-vton.hf.space',
  },
  {
    id: 'kolors',
    label: 'Kolors Virtual Try-On',
    subtitle: 'kwai-kolors-kolors-virtual-try-on.hf.space',
    url: 'https://kwai-kolors-kolors-virtual-try-on.hf.space',
  },
];

function slugifyFilename(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const MirrorTab: React.FC<MirrorTabProps> = ({
  garments,
  activeGarment,
  measurements,
  onSelectGarment,
  onExitToDashboard,
  onEditFitProfile,
}) => {
  const selected = activeGarment || (garments.length > 0 ? garments[0] : null);

  const activeSize = measurements.preferredSize || 'M';
  const activeFitDrape = measurements.fitDrape || 'Regular';
  const activeProportion = measurements.bodyProportion || 'Average';
  const activeStylingNotes = (measurements.stylingNotes || '').trim();

  // Garment preview image (tinted to selected colorway for showcase images)
  const [garmentPreviewUrl, setGarmentPreviewUrl] = useState<string | null>(null);
  const [isPreparingGarment, setIsPreparingGarment] = useState<boolean>(false);
  const [downloadSuccess, setDownloadSuccess] = useState<boolean>(false);
  const viewer3DContainerRef = useRef<HTMLDivElement>(null);

  // Embedded Hugging Face Space switcher
  const [activeSpaceId, setActiveSpaceId] = useState<TryOnSpaceId>('idm-vton');
  const [iframeReloadKey, setIframeReloadKey] = useState<number>(0);

  const activeSpace =
    TRY_ON_SPACES.find((space) => space.id === activeSpaceId) || TRY_ON_SPACES[0];

  // Keep Anywear JSON-LD Product metadata synced with active garment for the floating Anywear popup
  useEffect(() => {
    const scriptId = 'mirrora-anywear-product-ldjson';
    let ldScript = document.getElementById(scriptId) as HTMLScriptElement | null;

    if (!selected) {
      ldScript?.remove();
      return;
    }

    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = scriptId;
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }

    const absoluteImageUrl = selected.imageUrl
      ? new URL(selected.imageUrl, window.location.origin).href
      : undefined;

    ldScript.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: selected.name,
      brand: {
        '@type': 'Brand',
        name: selected.brand,
      },
      category: selected.category,
      color: selected.currentColor.name,
      ...(absoluteImageUrl ? { image: [absoluteImageUrl] } : {}),
    });

    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [selected]);

  // Render tinted showcase garment preview whenever selected garment or colorway changes
  useEffect(() => {
    let cancelled = false;

    if (!selected?.imageUrl) {
      setGarmentPreviewUrl(null);
      setIsPreparingGarment(false);
      return;
    }

    setIsPreparingGarment(true);
    renderTintedGarmentToCanvas(
      selected.imageUrl,
      selected.currentColor,
      selected.originalColor.hex
    )
      .then(({ canvas }) => {
        if (cancelled) return;
        setGarmentPreviewUrl(canvas.toDataURL('image/png'));
        setIsPreparingGarment(false);
      })
      .catch(() => {
        if (cancelled) return;
        setGarmentPreviewUrl(selected.imageUrl || null);
        setIsPreparingGarment(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    selected?.id,
    selected?.imageUrl,
    selected?.currentColor.hex,
    selected?.currentColor.finish,
    selected?.originalColor.hex,
  ]);

  const handleDownloadGarmentImage = async () => {
    if (!selected) return;

    let downloadHref: string | null = null;

    if (selected.imageUrl) {
      if (garmentPreviewUrl) {
        downloadHref = garmentPreviewUrl;
      } else {
        try {
          const { canvas } = await renderTintedGarmentToCanvas(
            selected.imageUrl,
            selected.currentColor,
            selected.originalColor.hex
          );
          downloadHref = canvas.toDataURL('image/png');
        } catch {
          downloadHref = selected.imageUrl;
        }
      }
    } else {
      const canvas = viewer3DContainerRef.current?.querySelector('canvas');
      if (canvas) {
        downloadHref = canvas.toDataURL('image/png');
      }
    }

    if (!downloadHref) return;

    const baseName = slugifyFilename(
      `${selected.name}-${selected.currentColor.name}`
    ) || 'mirrora-garment';
    const link = document.createElement('a');
    link.href = downloadHref;
    link.download = `${baseName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setDownloadSuccess(true);
    window.setTimeout(() => setDownloadSuccess(false), 2200);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2 text-xs text-stone-500">
            <span className="font-semibold text-stone-700 uppercase tracking-wider">
              Section 05
            </span>
            <span aria-hidden="true">·</span>
            <span>Virtual Try-On Workspace</span>
          </div>
          <h2 className="text-3xl font-serif-luxury font-medium text-stone-900 tracking-tight">
            Snapshot Try-On
          </h2>
          <p className="text-stone-600 text-sm mt-1 max-w-2xl">
            Download your selected wardrobe garment below, review your Fit &amp; Style Profile notes, and upload them directly into the embedded try-on studio.
          </p>
        </div>

        {/* Garment Switcher & Back to Wardrobe */}
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={onExitToDashboard}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-stone-700 transition-colors shadow-xs whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Wardrobe</span>
          </button>

          {selected && (
            <div className="flex items-center gap-3 p-1.5 pl-3 rounded-2xl bg-white border border-stone-200 shadow-xs">
              <div className="flex items-center gap-2">
                <span
                  className="w-3.5 h-3.5 rounded-full border border-stone-300 shrink-0"
                  style={{ backgroundColor: selected.currentColor.hex }}
                />
                <span className="text-xs font-semibold text-stone-800 line-clamp-1 max-w-[160px]">
                  {selected.name}
                </span>
              </div>

              <select
                value={selected.id}
                onChange={(e) => {
                  const found = garments.find((g) => g.id === e.target.value);
                  if (found) onSelectGarment(found);
                }}
                className="text-xs py-1 px-2 rounded-xl bg-stone-100 border-none font-medium text-stone-700 cursor-pointer focus:outline-none"
                aria-label="Switch active wardrobe garment"
              >
                {garments.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Compact Top Reference Bar: Selected Wardrobe Garment + Active Fit & Style Profile */}
      <section className="rounded-2xl bg-white border border-stone-200 shadow-xs p-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Selected Garment Summary + One-Click Download */}
          <div className="lg:col-span-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 lg:pr-5 lg:border-r lg:border-stone-200">
            {selected ? (
              <>
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-16 h-16 rounded-xl bg-stone-100 border border-stone-200 flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                    {selected.imageUrl ? (
                      <img
                        src={garmentPreviewUrl || selected.imageUrl}
                        alt={`${selected.name} in ${selected.currentColor.name}`}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <div
                        ref={viewer3DContainerRef}
                        className="w-14 h-14 overflow-hidden rounded-lg"
                      >
                        <GarmentViewer3D
                          garment={selected}
                          height="56px"
                          showControls={false}
                        />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Selected from My Wardrobe
                    </p>
                    <h3 className="text-sm font-semibold text-stone-900 truncate">
                      {selected.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                      <span className="inline-flex items-center gap-1.5 font-medium text-stone-700">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-stone-300"
                          style={{ backgroundColor: selected.currentColor.hex }}
                        />
                        {selected.currentColor.name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selected.brand}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{selected.category}</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadGarmentImage}
                  disabled={isPreparingGarment}
                  className={`shrink-0 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 whitespace-nowrap ${
                    downloadSuccess
                      ? 'bg-emerald-700 text-white'
                      : 'bg-stone-900 hover:bg-stone-800 text-white shadow-xs'
                  } disabled:opacity-60`}
                >
                  {downloadSuccess ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Downloaded</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Garment Image</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-stone-100 border border-dashed border-stone-300 flex items-center justify-center text-stone-400">
                    <Shirt className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-stone-900">
                      No garment selected
                    </p>
                    <p className="text-xs text-stone-500">
                      Choose a piece from My Wardrobe to prepare it for try-on.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onExitToDashboard}
                  className="px-3 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors shrink-0"
                >
                  Open Wardrobe
                </button>
              </div>
            )}
          </div>

          {/* Active Fit & Style Profile Summary from Tab 2 */}
          <div className="lg:col-span-6 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-700">
                  Active Fit &amp; Style Profile
                </span>
              </div>
              {onEditFitProfile && (
                <button
                  type="button"
                  onClick={onEditFitProfile}
                  className="text-xs font-medium text-indigo-700 hover:text-indigo-900 transition-colors"
                >
                  Edit in Tab 2 →
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-200 font-semibold text-stone-800">
                Size {activeSize}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-200 font-medium text-stone-800">
                {activeFitDrape}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-200 font-medium text-stone-800">
                {activeProportion}
              </span>
            </div>

            <div className="px-3 py-2 rounded-xl bg-stone-50 border border-stone-200/80 text-xs text-stone-700">
              <span className="font-semibold text-stone-500 uppercase tracking-wider text-[10px] mr-2">
                Styling &amp; Fit Notes:
              </span>
              <span className="font-medium text-stone-800">
                {activeStylingNotes || 'Standard wear (no custom notes selected in Tab 2)'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Embedded Try-On Studio Container */}
      <section className="rounded-3xl bg-white border border-stone-200 shadow-xs overflow-hidden">
        {/* Studio Toolbar with Model Switcher */}
        <div className="px-4 py-3 border-b border-stone-200 bg-stone-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
            <div>
              <span className="text-xs font-semibold text-stone-900">
                Virtual Try-On Studio
              </span>
              <span className="hidden md:inline text-xs text-stone-500 ml-2">
                ({activeSpace.subtitle})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center p-1 rounded-xl bg-stone-200/70 border border-stone-300/60"
              role="group"
              aria-label="Select virtual try-on engine"
            >
              {TRY_ON_SPACES.map((space) => {
                const isActive = space.id === activeSpace.id;
                return (
                  <button
                    key={space.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setActiveSpaceId(space.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-stone-900 text-white shadow-xs font-semibold'
                        : 'text-stone-700 hover:text-stone-900 hover:bg-white/60'
                    }`}
                  >
                    {space.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setIframeReloadKey((prev) => prev + 1)}
              className="p-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-100 text-stone-600 hover:text-stone-900 transition-colors"
              title="Reload embedded try-on studio"
              aria-label="Reload embedded try-on studio"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>

            <a
              href={activeSpace.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-100 text-xs font-medium text-stone-700 transition-colors"
            >
              <span>Open Fullscreen</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Clean Embedded Iframe */}
        <div className="w-full bg-white">
          <iframe
            key={`${activeSpace.id}-${iframeReloadKey}`}
            src={activeSpace.url}
            title={`${activeSpace.label} Virtual Try-On`}
            className="w-full h-[780px] border-0 block"
            allow="camera; microphone; clipboard-read; clipboard-write; fullscreen"
            loading="eager"
          />
        </div>
      </section>
    </div>
  );
};
