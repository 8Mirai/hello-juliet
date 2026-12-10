import React, { useState, useEffect, useRef } from 'react';
import { BodyMeasurements, GarmentItem, HistoryEntry } from '../../types';
import { GarmentViewer3D } from '../3d/GarmentViewer3D';
import { renderTintedGarmentToCanvas } from '../../utils/garmentImageTint';
import { launchAnywearPopup } from '../../utils/anywear';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Video,
  Wand2,
  X,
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

type TryOnSpaceId = 'kolors' | 'idm-vton' | 'weshop' | 'gemini';
type ApiEngineId = 'kolors' | 'idm-vton' | 'gemini';

interface TryOnSpaceOption {
  id: TryOnSpaceId;
  label: string;
  subtitle: string;
  url: string; // public Space page (used for the embedded studio / fullscreen link)
  apiEnabled: boolean; // false = embedded studio only (no public zero-key API)
  embeddable: boolean; // false = no public page that can be shown in the embedded studio iframe
}

const TRY_ON_SPACES: TryOnSpaceOption[] = [
  {
    id: 'kolors',
    label: 'Kolors',
    subtitle: 'Kwai-Kolors/Kolors-Virtual-Try-On',
    url: 'https://kwai-kolors-kolors-virtual-try-on.hf.space',
    apiEnabled: true,
    embeddable: true,
  },
  {
    id: 'idm-vton',
    label: 'IDM-VTON',
    subtitle: 'yisol/IDM-VTON',
    url: 'https://yisol-idm-vton.hf.space',
    apiEnabled: true,
    embeddable: true,
  },
  {
    id: 'weshop',
    label: 'WeShop AI',
    subtitle: 'WeShopAI/WeShopAI-Virtual-Try-On (embedded only)',
    url: 'https://weshopai-weshopai-virtual-try-on.hf.space',
    apiEnabled: false,
    embeddable: true,
  },
  {
    id: 'gemini',
    label: 'Gemini',
    subtitle: 'gemini-2.5-flash-image (server-side API)',
    url: 'https://aistudio.google.com/',
    apiEnabled: true,
    embeddable: false,
  },
];

type TryOnStatus = 'idle' | 'running' | 'done' | 'error';

interface TryOnApiResponse {
  ok: boolean;
  engine?: string;
  engineLabel?: string;
  imageUrl?: string | null;
  imageDataUrl?: string | null;
  error?: string;
}

/** Re-encode any image Blob as a downscaled JPEG data URL (keeps the POST body small). */
async function blobToJpegDataUrl(blob: Blob, maxSide: number, quality = 0.88): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  // White background so transparent garment PNGs do not turn black as JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/** Sends both images to our own serverless function, which talks to the Gradio Spaces. */
async function requestTryOn(payload: {
  personImage: string;
  garmentImage: string;
  engine: ApiEngineId | 'auto';
  garmentDescription: string;
}): Promise<TryOnApiResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 75_000);

  try {
    const response = await fetch('/api/tryon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    // Vercel can answer with plain text/HTML (413, 504, ...), so parse defensively.
    const raw = await response.text();
    let json: TryOnApiResponse | null = null;
    try {
      json = JSON.parse(raw) as TryOnApiResponse;
    } catch {
      json = null;
    }

    if (!response.ok || !json?.ok) {
      if (json?.error) throw new Error(json.error);
      if (response.status === 413) throw new Error('Your photo is too large. Try a smaller image.');
      if (response.status === 504 || response.status === 408) {
        throw new Error('The try-on took too long. Please try again.');
      }
      if (response.status === 404) {
        throw new Error('The /api/tryon endpoint was not found. Is the api/ folder deployed?');
      }
      throw new Error(`Try-on request failed (HTTP ${response.status}).`);
    }
    return json;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('The try-on took too long. Please try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (/quota|zerogpu|gpu/i.test(msg)) {
    return 'The free shared GPU is busy right now. Try another engine or wait a minute.';
  }
  if (/GEMINI_API_KEY/i.test(msg)) {
    return 'Gemini is not configured on the server yet (missing GEMINI_API_KEY).';
  }
  return msg || 'The try-on service did not respond.';
}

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

  // Engine switcher + embedded studio (manual fallback)
  const [activeSpaceId, setActiveSpaceId] = useState<TryOnSpaceId>('kolors');
  const [iframeReloadKey, setIframeReloadKey] = useState<number>(0);
  const [showStudio, setShowStudio] = useState<boolean>(false);

  // "Dress Me" state
  const [personFile, setPersonFile] = useState<File | null>(null);
  const [personPreviewUrl, setPersonPreviewUrl] = useState<string | null>(null);
  const [tryOnStatus, setTryOnStatus] = useState<TryOnStatus>('idle');
  const [tryOnMessage, setTryOnMessage] = useState<string>('');
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultEngineLabel, setResultEngineLabel] = useState<string>('');
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Real Anywear live camera launcher (popup fallback)
  const [anywearNotice, setAnywearNotice] = useState<string>('');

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

  const handlePhotoChosen = (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setTryOnStatus('error');
      setTryOnMessage('Please choose an image file (JPG, PNG or WebP).');
      return;
    }
    if (personPreviewUrl) URL.revokeObjectURL(personPreviewUrl);
    setPersonFile(file);
    setPersonPreviewUrl(URL.createObjectURL(file));
    setResultUrl(null);
    setTryOnStatus('idle');
    setTryOnMessage('');
  };

  const clearPhoto = () => {
    if (personPreviewUrl) URL.revokeObjectURL(personPreviewUrl);
    setPersonFile(null);
    setPersonPreviewUrl(null);
    setResultUrl(null);
    setTryOnStatus('idle');
    setTryOnMessage('');
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  /** Resolve the selected garment into an image Blob for the try-on engines. */
  const getGarmentBlob = async (): Promise<Blob> => {
    if (!selected) throw new Error('Select a garment from My Wardrobe first.');

    let href: string | null = null;
    if (selected.imageUrl) {
      href = garmentPreviewUrl || selected.imageUrl;
    } else {
      const canvas = viewer3DContainerRef.current?.querySelector('canvas');
      if (canvas) href = canvas.toDataURL('image/png');
    }
    if (!href) {
      throw new Error(
        'This garment has no flat image to send. Pick a wardrobe piece that has a showcase image.'
      );
    }
    const res = await fetch(href);
    if (!res.ok) throw new Error('Could not read the selected garment image.');
    return res.blob();
  };

  const handleDressMe = async () => {
    if (!selected) {
      setTryOnStatus('error');
      setTryOnMessage('Select a garment from My Wardrobe first.');
      return;
    }
    if (!personFile) {
      setTryOnStatus('error');
      setTryOnMessage('Upload a full-body or upper-body photo of yourself first.');
      return;
    }

    setTryOnStatus('running');
    setTryOnMessage('Preparing your images…');
    setResultUrl(null);

    try {
      const garmentBlob = await getGarmentBlob();
      const [personImage, garmentImage] = await Promise.all([
        blobToJpegDataUrl(personFile, 1024),
        blobToJpegDataUrl(garmentBlob, 768),
      ]);

      const description = [
        `${selected.currentColor.name} ${selected.name}`,
        `size ${activeSize}`,
        `${activeFitDrape} fit`,
        activeStylingNotes,
      ]
        .filter(Boolean)
        .join(', ');

      const chosen = TRY_ON_SPACES.find((sp) => sp.id === activeSpaceId);
      const engine: ApiEngineId | 'auto' =
        chosen && chosen.apiEnabled ? (chosen.id as ApiEngineId) : 'auto';

      setTryOnMessage('Dressing you… this can take up to a minute on the free GPU.');

      // The server tries the chosen engine first, then the others automatically
      // (Gemini is the last-resort fallback when the Hugging Face Spaces fail).
      const result = await requestTryOn({
        personImage,
        garmentImage,
        engine,
        garmentDescription: description,
      });

      const finalUrl = result.imageDataUrl || result.imageUrl || null;
      if (!finalUrl) throw new Error('The try-on finished but returned no image.');

      setResultUrl(finalUrl);
      setResultEngineLabel(result.engineLabel || 'AI engine');
      if (result.engine === 'kolors' || result.engine === 'idm-vton' || result.engine === 'gemini') {
        setActiveSpaceId(result.engine);
      }
      setTryOnStatus('done');
      setTryOnMessage('');
    } catch (err) {
      console.warn('[Mirrora] try-on failed', err);
      setTryOnStatus('error');
      setTryOnMessage(
        `${friendlyError(err)}${
          activeSpace.embeddable ? ' You can also use the embedded studio below.' : ''
        }`
      );
    }
  };

  /**
   * Opens the real Anywear live-camera studio in its own window. This is the backup for when the
   * in-page Anywear panel shows "anywear.decart.ai refused to connect" on this host.
   * Must stay synchronous (no await before window.open) so popup blockers allow it.
   */
  const handleOpenAnywearPopup = () => {
    const result = launchAnywearPopup(selected?.imageUrl);
    if (!result.opened) {
      setAnywearNotice('Your browser blocked the popup. Allow popups for this site and try again.');
      return;
    }
    setAnywearNotice(
      result.garmentUrl
        ? 'Anywear opened in a new window. Allow camera access, then drag the garment in (its image link was copied to your clipboard).'
        : 'Anywear opened in a new window. Allow camera access to start the live try-on.'
    );
  };

  const handleDownloadResult = async () => {
    if (!resultUrl) return;
    const name = `${slugifyFilename(selected?.name || 'mirrora')}-tryon.png`;
    try {
      const blob = await (await fetch(resultUrl)).blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(href);
    } catch {
      window.open(resultUrl, '_blank', 'noopener,noreferrer');
    }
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
            Pick a garment from My Wardrobe, upload your photo, and press Dress Me. Choose Kolors, IDM-VTON, WeShop AI or Gemini, or go live with the Anywear camera try-on.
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
                      <span>Download Selected Garment</span>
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

      {/* Real Anywear live camera try-on (Decart). The in-page widget is loaded from index.html. */}
      <section className="rounded-2xl bg-white border border-stone-200 shadow-xs p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
            <Video className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-stone-900">Live Camera Try-On · Anywear</p>
            <p className="text-xs text-stone-500 mt-0.5">
              Real-time AI clothing on your live camera. Use the floating Try-On button on this page, or
              open Anywear in its own window if the panel shows “refused to connect”.
            </p>
            {anywearNotice && (
              <p className="text-[11px] text-indigo-800 mt-1.5" role="status">
                {anywearNotice}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleOpenAnywearPopup}
          className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <Video className="w-3.5 h-3.5" />
          <span>Open Anywear Live Camera</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </section>

      {/* Dress Me panel */}
      <section className="rounded-3xl bg-white border border-stone-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 bg-stone-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
            <span className="text-xs font-semibold text-stone-900">Virtual Try-On</span>
          </div>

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
                  onClick={() => {
                    setActiveSpaceId(space.id);
                    if (!space.apiEnabled) setShowStudio(true);
                  }}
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
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* 1. Garment */}
          <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              1 · Garment
            </p>
            <div className="aspect-[3/4] rounded-xl bg-stone-100 flex items-center justify-center overflow-hidden p-3">
              {selected?.imageUrl ? (
                <img
                  src={garmentPreviewUrl || selected.imageUrl}
                  alt={selected.name}
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <Shirt className="w-8 h-8 text-stone-300" />
              )}
            </div>
            <p className="text-xs font-medium text-stone-800 truncate">
              {selected ? `${selected.name} · ${selected.currentColor.name}` : 'None selected'}
            </p>
          </div>

          {/* 2. Photo */}
          <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              2 · Your photo
            </p>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handlePhotoChosen(e.target.files?.[0])}
            />
            <div className="aspect-[3/4] rounded-xl bg-stone-100 border border-dashed border-stone-300 flex items-center justify-center overflow-hidden relative">
              {personPreviewUrl ? (
                <>
                  <img
                    src={personPreviewUrl}
                    alt="Your uploaded photo"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={clearPhoto}
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-white/90 hover:bg-white text-stone-700 shadow-xs"
                    aria-label="Remove photo"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex flex-col items-center gap-2 text-stone-500 hover:text-stone-800 transition-colors p-4 text-center"
                >
                  <Upload className="w-6 h-6" />
                  <span className="text-xs font-medium">Upload your photo</span>
                  <span className="text-[10px] text-stone-400">
                    Front-facing, one person, plain background works best
                  </span>
                </button>
              )}
            </div>
            {personPreviewUrl && (
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-900"
              >
                Replace photo
              </button>
            )}
          </div>

          {/* 3. Result */}
          <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              3 · Result
            </p>
            <div className="aspect-[3/4] rounded-xl bg-stone-100 flex items-center justify-center overflow-hidden">
              {tryOnStatus === 'running' ? (
                <div className="flex flex-col items-center gap-2 text-stone-500 p-4 text-center">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-xs">{tryOnMessage || 'Working…'}</span>
                </div>
              ) : resultUrl ? (
                <img
                  src={resultUrl}
                  alt="Virtual try-on result"
                  className="w-full h-full object-contain bg-white"
                />
              ) : (
                <Wand2 className="w-8 h-8 text-stone-300" />
              )}
            </div>
            {resultUrl && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-stone-500">via {resultEngineLabel}</span>
                <button
                  type="button"
                  onClick={handleDownloadResult}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save result
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="px-4 pb-4 space-y-3">
          <button
            type="button"
            onClick={handleDressMe}
            disabled={tryOnStatus === 'running' || !selected || !personFile}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {tryOnStatus === 'running' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Wand2 className="w-4 h-4" />
            )}
            <span>{tryOnStatus === 'running' ? 'Dressing you…' : 'Dress Me'}</span>
          </button>

          {tryOnStatus === 'error' && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{tryOnMessage}</span>
            </div>
          )}

          <p className="text-[11px] text-stone-500">
            Your photo is sent through Mirrora's server to the selected engine (Hugging Face Spaces or Gemini) to
            generate the result. If one engine is busy or fails, Mirrora automatically tries the next, with
            Gemini as the final fallback.
          </p>
        </div>
      </section>

      {/* Embedded studio (manual backup) */}
      {activeSpace.embeddable && (
      <section className="rounded-3xl bg-white border border-stone-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70">
          <button
            type="button"
            onClick={() => setShowStudio((v) => !v)}
            className="text-xs font-semibold text-stone-800 hover:text-stone-950"
            aria-expanded={showStudio}
          >
            {showStudio ? 'Hide' : 'Show'} embedded {activeSpace.label} studio (manual backup)
          </button>
          {showStudio && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIframeReloadKey((prev) => prev + 1)}
                className="p-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-100 text-stone-600 transition-colors"
                title="Reload embedded studio"
                aria-label="Reload embedded studio"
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
          )}
        </div>

        {showStudio && (
          <iframe
            key={`${activeSpace.id}-${iframeReloadKey}`}
            src={activeSpace.url}
            title={`${activeSpace.label} Virtual Try-On`}
            className="w-full h-[780px] border-0 block"
            allow="camera; microphone; clipboard-read; clipboard-write; fullscreen"
            loading="lazy"
          />
        )}
      </section>
      )}
    </div>
  );
};
