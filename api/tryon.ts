import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Client, handle_file } from '@gradio/client';

type EngineId = 'kolors' | 'idm-vton' | 'weshop' | 'ootd' | 'gemini';

const ATTEMPT_TIMEOUT_MS = 22000;
const RETRY_DELAY_MS = 1200;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function imageInputToBlob(input: string): Promise<{ blob: Blob; base64: string; mimeType: string }> {
  if (!input || typeof input !== 'string') {
    throw new Error('Missing image input');
  }

  if (input.startsWith('data:')) {
    const match = input.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      throw new Error('Invalid data URL format');
    }
    const mimeType = match[1] || 'image/png';
    const base64 = match[2];
    const buffer = Buffer.from(base64, 'base64');
    return {
      blob: new Blob([buffer], { type: mimeType }),
      base64,
      mimeType,
    };
  }

  // Handle relative or absolute HTTP(S) URLs
  const fetchUrl = input.startsWith('/')
    ? `${process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'https://mirrora-rust.vercel.app'}${input}`
    : input;

  const response = await fetch(fetchUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch image (${response.status})`);
  }
  const mimeType = response.headers.get('content-type') || 'image/png';
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return {
    blob: new Blob([buffer], { type: mimeType }),
    base64: buffer.toString('base64'),
    mimeType,
  };
}

function extractImageUrlFromGradio(data: unknown): string {
  const arr = Array.isArray(data) ? data : [data];
  for (const item of arr) {
    if (!item) continue;
    if (typeof item === 'string' && (item.startsWith('http') || item.startsWith('data:'))) {
      return item;
    }
    if (typeof item === 'object') {
      const obj = item as Record<string, any>;
      if (typeof obj.url === 'string' && obj.url.startsWith('http')) return obj.url;
      if (typeof obj.path === 'string' && obj.path.startsWith('http')) return obj.path;
      if (obj.image && typeof obj.image === 'object' && typeof obj.image.url === 'string') {
        return obj.image.url;
      }
    }
  }
  throw new Error('No output image URL returned from engine');
}

function getClientOptions() {
  const hfToken = process.env.HF_TOKEN?.trim();
  return hfToken ? { hf_token: hfToken as `hf_${string}` } : undefined;
}

async function runKolors(personBlob: Blob, garmentBlob: Blob): Promise<string> {
  const app = await Client.connect('Kwai-Kolors/Kolors-Virtual-Try-On', getClientOptions());
  const result = await app.predict('/tryon', [
    handle_file(personBlob),
    handle_file(garmentBlob),
    0,
    true,
  ]);
  return extractImageUrlFromGradio(result.data);
}

async function runIdmVton(personBlob: Blob, garmentBlob: Blob, description: string): Promise<string> {
  const app = await Client.connect('yisol/IDM-VTON', getClientOptions());
  const result = await app.predict('/tryon', [
    {
      background: handle_file(personBlob),
      layers: [],
      composite: null,
    },
    handle_file(garmentBlob),
    description || 'Stylish modern garment',
    true,
    true,
    30,
    42,
  ]);
  return extractImageUrlFromGradio(result.data);
}

async function runWeShop(personBlob: Blob, garmentBlob: Blob): Promise<string> {
  const app = await Client.connect('WeShopAI/WeShopAI-Virtual-Try-On', getClientOptions());
  const result = await app.predict('/tryon', [
    handle_file(personBlob),
    handle_file(garmentBlob),
  ]);
  return extractImageUrlFromGradio(result.data);
}

async function runOotDiffusion(personBlob: Blob, garmentBlob: Blob, category: string): Promise<string> {
  const app = await Client.connect('levihsu/OOTDiffusion', getClientOptions());
  const normalizedCategory =
    category?.toLowerCase().includes('bottom') || category?.toLowerCase().includes('pant')
      ? 'Lower-body'
      : category?.toLowerCase().includes('dress')
      ? 'Dress'
      : 'Upper-body';

  const result = await app.predict('/process_dc', [
    handle_file(personBlob),
    handle_file(garmentBlob),
    normalizedCategory,
    1,
    20,
    2.0,
    -1,
  ]);
  const first = Array.isArray(result.data) ? result.data[0] : result.data;
  if (Array.isArray(first) && first.length > 0) {
    return extractImageUrlFromGradio(first[0]);
  }
  return extractImageUrlFromGradio(result.data);
}

async function runGemini(
  person: { base64: string; mimeType: string },
  garment: { base64: string; mimeType: string },
  description: string
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY not configured');
  }

  const prompt = `Photorealistic virtual try-on fashion photograph. Dress the exact person from the first image in the clothing item shown in the second image (${description || 'garment'}). Preserve the person's exact face, identity, hair, skin tone, body proportions, pose, and background while naturally draping the garment with realistic fabric folds, shadows, and lighting.`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: person.mimeType, data: person.base64 } },
              { inline_data: { mime_type: garment.mimeType, data: garment.base64 } },
            ],
          },
        ],
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error (${response.status}): ${errText.slice(0, 160)}`);
  }

  const json = await response.json();
  const parts = json?.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    const inline = part.inlineData || part.inline_data;
    if (inline?.data) {
      const mime = inline.mimeType || inline.mime_type || 'image/png';
      return `data:${mime};base64,${inline.data}`;
    }
  }
  throw new Error('Gemini returned no image data');
}

function normalizeEngine(raw?: string): EngineId {
  const val = (raw || 'kolors').toLowerCase();
  if (val.includes('idm')) return 'idm-vton';
  if (val.includes('weshop')) return 'weshop';
  if (val.includes('oot')) return 'ootd';
  if (val.includes('gemini')) return 'gemini';
  return 'kolors';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const rawPerson = body.personImage || body.userImage || body.humanImage || body.modelImage;
    const rawGarment = body.garmentImage || body.clothImage || body.clothingImage;
    const requestedEngine = normalizeEngine(body.engine || body.model || body.provider);
    const description = body.garmentDescription || body.description || body.garmentName || '';
    const category = body.category || body.garmentCategory || 'Upper-body';

    if (!rawPerson || !rawGarment) {
      return res.status(400).json({ error: 'Both person image and garment image are required.' });
    }

    const [person, garment] = await Promise.all([
      imageInputToBlob(rawPerson),
      imageInputToBlob(rawGarment),
    ]);

    const allEngines: EngineId[] = ['kolors', 'idm-vton', 'weshop', 'ootd'];
    if (process.env.GEMINI_API_KEY?.trim()) {
      allEngines.push('gemini');
    }

    // Put the user's chosen engine first, followed by automatic backup engines
    const fallbackChain: EngineId[] = [
      requestedEngine,
      ...allEngines.filter((e) => e !== requestedEngine),
    ];

    const startTime = Date.now();
    const errors: string[] = [];

    for (const currentEngine of fallbackChain) {
      // Stop starting new attempts if we're close to Vercel's 60s limit
      if (Date.now() - startTime > 48000) break;

      const maxAttempts = currentEngine === requestedEngine ? 2 : 1;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (Date.now() - startTime > 48000) break;

        try {
          const execute = async () => {
            switch (currentEngine) {
              case 'kolors':
                return runKolors(person.blob, garment.blob);
              case 'idm-vton':
                return runIdmVton(person.blob, garment.blob, description);
              case 'weshop':
                return runWeShop(person.blob, garment.blob);
              case 'ootd':
                return runOotDiffusion(person.blob, garment.blob, category);
              case 'gemini':
                return runGemini(person, garment, description);
            }
          };

          const outputUrl = await withTimeout(
            execute(),
            ATTEMPT_TIMEOUT_MS,
            `${currentEngine} (attempt ${attempt})`
          );

         return res.status(200).json({
            success: true,
            ok: true,
            image: outputUrl,
            imageUrl: outputUrl,
            result: outputUrl,
            resultImage: outputUrl,
            output: outputUrl,
            outputUrl: outputUrl,
            generatedImage: outputUrl,
            url: outputUrl,
            data: outputUrl,
            usedEngine: currentEngine,
       });
        } catch (err: any) {
          const msg = err?.message || String(err);
          errors.push(`${currentEngine}#${attempt}: ${msg}`);
          if (attempt < maxAttempts) {
            await sleep(RETRY_DELAY_MS);
          }
        }
      }
    }

    return res.status(502).json({
      error: 'Try-on workers are temporarily busy. Please click Generate again.',
      details: errors,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: err?.message || 'Unexpected server error during virtual try-on.',
    });
  }
}
