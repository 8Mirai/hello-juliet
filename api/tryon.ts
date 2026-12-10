import type { IncomingMessage, ServerResponse } from 'node:http';
import { Client, handle_file } from '@gradio/client';

// Vercel reads this for non-Next.js Node functions. Hobby plans cap this at 60s
// (Pro / Fluid compute can raise it). Mirror it in vercel.json if it is ignored.
export const config = { maxDuration: 60 };

type EngineId = 'kolors' | 'idm-vton';
type RequestedEngine = EngineId | 'auto';

const ENGINES: Record<EngineId, { label: string; spaceId: string }> = {
  kolors: { label: 'Kolors', spaceId: 'Kwai-Kolors/Kolors-Virtual-Try-On' },
  'idm-vton': { label: 'IDM-VTON', spaceId: 'yisol/IDM-VTON' },
};

// Vercel serverless request bodies are limited to ~4.5 MB.
const MAX_BODY_BYTES = 4 * 1024 * 1024;
// Only inline the result as base64 if it comfortably fits in Vercel's response limit.
const MAX_INLINE_RESULT_BYTES = 3 * 1024 * 1024;
// Total time we allow ourselves, leaving headroom under maxDuration.
const TOTAL_BUDGET_MS = 55_000;
// When a fallback engine exists, cap the first engine so the second still gets a chance.
const FIRST_ENGINE_CAP_MS = 35_000;
const MIN_ATTEMPT_MS = 8_000;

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

async function runEngine(
  engine: EngineId,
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

  const client = await Client.connect(ENGINES[engine].spaceId, options as never);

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
      body.engine === 'kolors' || body.engine === 'idm-vton' ? body.engine : 'auto';

    // Preferred engine first, the other one as automatic backup. Default order: Kolors, then IDM-VTON.
    const order: EngineId[] =
      requested === 'idm-vton' ? ['idm-vton', 'kolors'] : ['kolors', 'idm-vton'];

    const startedAt = Date.now();
    const attempts: string[] = [];

    for (let i = 0; i < order.length; i++) {
      const engine = order[i];
      const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remaining < MIN_ATTEMPT_MS) break;

      const hasFallback = i < order.length - 1;
      const budget = hasFallback ? Math.min(remaining, FIRST_ENGINE_CAP_MS) : remaining;

      try {
        const imageUrl = await withTimeout(
          runEngine(engine, person, garment, description),
          budget,
          ENGINES[engine].label
        );
        const imageDataUrl = await tryInline(imageUrl);
        sendJson(res, 200, {
          ok: true,
          engine: engine,
          engineLabel: ENGINES[engine].label,
          imageUrl,
          imageDataUrl,
          attempts,
        });
        return;
      } catch (err) {
        const message = `${ENGINES[engine].label}: ${errorMessage(err)}`;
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
