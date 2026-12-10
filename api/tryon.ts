import type { IncomingMessage, ServerResponse } from 'node:http';
import { Client, handle_file } from '@gradio/client';

// Vercel reads this for non-Next.js Node functions. Hobby plans cap this at 60s
// (Pro / Fluid compute can raise it). Mirror it in vercel.json if it is ignored.
export const config = { maxDuration: 60 };

type HfEngineId = 'kolors' | 'idm-vton';
type EngineId = HfEngineId | 'gemini';
type RequestedEngine = EngineId | 'auto';

const HF_ENGINES: Record<HfEngineId, { label: string; spaceId: string }> = {
  kolors: { label: 'Kolors', spaceId: 'Kwai-Kolors/Kolors-Virtual-Try-On' },
  'idm-vton': { label: 'IDM-VTON', spaceId: 'yisol/IDM-VTON' },
};

const ENGINE_LABELS: Record<EngineId, string> = {
  kolors: HF_ENGINES.kolors.label,
  'idm-vton': HF_ENGINES['idm-vton'].label,
  gemini: 'Gemini',
};

// Gemini image model, called through Google's REST API (no extra npm package needed).
const GEMINI_MODEL = 'gemini-2.5-flash-image';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
// Raw image bytes we are willing to return inline (base64 grows ~33%, Vercel caps responses at ~4.5 MB).
const MAX_GEMINI_RESULT_BYTES = 3 * 1024 * 1024;

// Vercel serverless request bodies are limited to ~4.5 MB.
const MAX_BODY_BYTES = 4 * 1024 * 1024;
// Only inline the result as base64 if it comfortably fits in Vercel's response limit.
const MAX_INLINE_RESULT_BYTES = 3 * 1024 * 1024;
// Total time we allow ourselves, leaving headroom under maxDuration.
const TOTAL_BUDGET_MS = 55_000;
// When a fallback engine exists, cap the first engine so the second still gets a chance.
const FIRST_ENGINE_CAP_MS = 30_000;
const MIN_ATTEMPT_MS = 8_000;
// Time we keep in reserve for engines that come later in the order, so a slow Hugging Face
// Space cannot eat the whole budget before the fallback gets its turn.
const RESERVE_HF_MS = 10_000;
const RESERVE_GEMINI_MS = 18_000;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object') {
    const o = err as { message?: unknown; detail?: unknown };
    if (typeof o.message === 'string' && o.message) return o.message;
    if (typeof o.detail === 'string' && o.detail) return o.detail;
    try {
      return JSON.stringify(err);
    } catch {
      /* ignore */
    }
  }
  return 'Unknown error';
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  // Vercel (and Express in local dev) may already have parsed the body.
  const pre = (req as IncomingMessage & { body?: unknown }).body;
  if (pre !== undefined && pre !== null) {
    if (typeof pre === 'string') return JSON.parse(pre);
    if (Buffer.isBuffer(pre)) return JSON.parse(pre.toString('utf8'));
    return pre;
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buf.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Images are too large. Try a smaller photo.');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) throw new HttpError(400, 'Empty request body.');
  return JSON.parse(text);
}

function dataUrlToBlob(dataUrl: unknown, field: string): Blob {
  if (typeof dataUrl !== 'string') {
    throw new HttpError(400, `Missing ${field}.`);
  }
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(dataUrl);
  if (!match) {
    throw new HttpError(400, `${field} must be a base64 image data URL.`);
  }
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length === 0) throw new HttpError(400, `${field} is empty.`);
  return new Blob([new Uint8Array(bytes)], { type: match[1] });
}

async function blobToBase64(blob: Blob): Promise<string> {
  return Buffer.from(await blob.arrayBuffer()).toString('base64');
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)),
      ms
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function extractImageUrl(output: unknown): string | null {
  if (!output) return null;
  if (typeof output === 'string') return output;
  if (typeof output === 'object') {
    const o = output as { url?: string; path?: string };
    return o.url || o.path || null;
  }
  return null;
}

async function runHfEngine(
  engine: HfEngineId,
  person: Blob,
  garment: Blob,
  description: string
): Promise<string> {
  // Optional: a free Hugging Face token (env HF_TOKEN) raises the shared-GPU quota.
  // Both option names are passed because the option was renamed between client versions.
  const token = process.env.HF_TOKEN;
  const options: Record<string, unknown> = {};
  if (token) {
    options.hf_token = token;
    options.token = token;
  }

  const client = await Client.connect(HF_ENGINES[engine].spaceId, options as never);

  if (engine === 'kolors') {
    const result = await client.predict('/tryon', {
      person_img: handle_file(person),
      garment_img: handle_file(garment),
      seed: 0,
      randomize_seed: true,
    });
    const data = (result as { data: unknown[] }).data;
    const url = extractImageUrl(data?.[0]);
    if (!url) {
      throw new Error(
        typeof data?.[2] === 'string' && data[2] ? String(data[2]) : 'No image returned.'
      );
    }
    return url;
  }

  const result = await client.predict('/tryon', {
    dict: {
      background: handle_file(person),
      layers: [],
      composite: null,
    },
    garm_img: handle_file(garment),
    garment_des: description,
    is_checked: true,
    is_checked_crop: false,
    denoise_steps: 30,
    seed: 42,
  });
  const data = (result as { data: unknown[] }).data;
  const url = extractImageUrl(data?.[0]);
  if (!url) throw new Error('No image returned.');
  return url;
}

interface GeminiPart {
  text?: string;
  inlineData?: { mimeType?: string; data?: string };
  inline_data?: { mime_type?: string; data?: string };
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: GeminiPart[] }; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string; status?: string };
}

/** Virtual try-on with Gemini (gemini-2.5-flash-image) via a direct REST call. Returns a data URL. */
async function runGemini(
  person: Blob,
  garment: Blob,
  description: string,
  timeoutMs: number
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not set on the server.');
  }

  const prompt = [
    'You are a virtual try-on engine.',
    'Image 1 is a photo of a person. Image 2 is a garment on its own.',
    'Edit Image 1 so the same person is wearing the garment from Image 2.',
    'Keep the person\'s face, hair, skin tone, body shape, pose, hands and the background exactly the same.',
    'Match the garment\'s exact colour, pattern, fabric and design, and fit it naturally to the body with realistic folds and shadows.',
    'Replace only the matching clothing item; leave everything else untouched.',
    description ? `Garment details and fit notes: ${description}.` : '',
    'Return only the edited photo.',
  ]
    .filter(Boolean)
    .join(' ');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inlineData: { mimeType: person.type || 'image/jpeg', data: await blobToBase64(person) } },
              { inlineData: { mimeType: garment.type || 'image/jpeg', data: await blobToBase64(garment) } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const raw = await response.text();
  let json: GeminiResponse | null = null;
  try {
    json = JSON.parse(raw) as GeminiResponse;
  } catch {
    json = null;
  }

  if (!response.ok) {
    const detail = json?.error?.message || raw.slice(0, 200) || 'no details';
    throw new Error(`HTTP ${response.status}: ${detail}`);
  }

  if (json?.promptFeedback?.blockReason) {
    throw new Error(`the request was blocked (${json.promptFeedback.blockReason}).`);
  }

  const parts = json?.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    const inline = part.inlineData ?? part.inline_data;
    const data = inline?.data;
    if (!data) continue;
    const mime =
      (part.inlineData?.mimeType ?? part.inline_data?.mime_type) || 'image/png';
    // base64 length -> approximate raw byte size
    if ((data.length * 3) / 4 > MAX_GEMINI_RESULT_BYTES) {
      throw new Error('the generated image is too large to return. Try a smaller photo.');
    }
    return `data:${mime};base64,${data}`;
  }

  const text = parts.map((p) => p.text).filter(Boolean).join(' ').slice(0, 200);
  const reason = json?.candidates?.[0]?.finishReason;
  throw new Error(text || (reason ? `no image returned (${reason}).` : 'no image returned.'));
}

async function tryInline(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_INLINE_RESULT_BYTES) return null;
    const mime = response.headers.get('content-type')?.split(';')[0] || 'image/png';
    return `data:${mime};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const body = (await readJsonBody(req)) as {
      personImage?: unknown;
      garmentImage?: unknown;
      engine?: unknown;
      garmentDescription?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      throw new HttpError(400, 'Invalid JSON body.');
    }

    const person = dataUrlToBlob(body.personImage, 'personImage');
    const garment = dataUrlToBlob(body.garmentImage, 'garmentImage');
    const description =
      typeof body.garmentDescription === 'string' ? body.garmentDescription.slice(0, 500) : '';

    const requested: RequestedEngine =
      body.engine === 'kolors' || body.engine === 'idm-vton' || body.engine === 'gemini'
        ? body.engine
        : 'auto';

    // Order: the chosen engine first, then the other Hugging Face Space, and Gemini as the
    // final automatic fallback. If Gemini was chosen it goes first and the Spaces back it up.
    const order: EngineId[] =
      requested === 'gemini'
        ? ['gemini', 'kolors', 'idm-vton']
        : requested === 'idm-vton'
          ? ['idm-vton', 'kolors', 'gemini']
          : ['kolors', 'idm-vton', 'gemini'];

    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );

    const startedAt = Date.now();
    const attempts: string[] = [];

    for (let i = 0; i < order.length; i++) {
      const engine = order[i];
      const label = ENGINE_LABELS[engine];

      // Gemini as a silent fallback is skipped when no key is configured; only report it
      // as a failure when the user explicitly picked it.
      if (engine === 'gemini' && !geminiConfigured) {
        if (requested === 'gemini') attempts.push('Gemini: GEMINI_API_KEY is not set on the server.');
        continue;
      }

      const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remaining < MIN_ATTEMPT_MS) break;

      // Reserve time for the engines still to come.
      const later = order.slice(i + 1).filter((e) => e !== 'gemini' || geminiConfigured);
      const reserve = later.reduce(
        (sum, e) => sum + (e === 'gemini' ? RESERVE_GEMINI_MS : RESERVE_HF_MS),
        0
      );
      let budget = later.length > 0 ? Math.max(MIN_ATTEMPT_MS, remaining - reserve) : remaining;
      if (i === 0 && later.length > 0) budget = Math.min(budget, FIRST_ENGINE_CAP_MS);
      budget = Math.min(budget, remaining);

      try {
        let imageUrl: string | null = null;
        let imageDataUrl: string | null = null;

        if (engine === 'gemini') {
          imageDataUrl = await runGemini(person, garment, description, budget);
        } else {
          imageUrl = await withTimeout(
            runHfEngine(engine, person, garment, description),
            budget,
            label
          );
          imageDataUrl = await tryInline(imageUrl);
        }

        sendJson(res, 200, {
          ok: true,
          engine,
          engineLabel: label,
          imageUrl,
          imageDataUrl,
          attempts,
        });
        return;
      } catch (err) {
        const message = `${label}: ${errorMessage(err)}`;
        console.warn('[api/tryon] engine failed:', message);
        attempts.push(message);
      }
    }

    sendJson(res, 502, {
      ok: false,
      error: attempts.length
        ? attempts.join(' | ')
        : 'Not enough time left to contact a try-on engine.',
      attempts,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson(res, err.status, { ok: false, error: err.message });
      return;
    }
    if (err instanceof SyntaxError) {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
      return;
    }
    console.error('[api/tryon] unexpected error:', err);
    sendJson(res, 500, { ok: false, error: errorMessage(err) });
  }
}
