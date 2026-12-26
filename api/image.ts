interface ImageRequestBody {
  mode?: 'generate' | 'edit' | 'search_cc0';
  prompt: string;
  width?: number;
  height?: number;
  style?: string;
  seed?: number;
  sourceImageDataUrl?: string;
  userKeys?: {
    hf?: string;
    gemini?: string;
    pollinations?: string;
  };
}

function closestAspectRatio(w: number, h: number): string {
  const ratio = w / h;
  if (Math.abs(ratio - 1) < 0.14) return '1:1';
  if (ratio < 0.72) return '2:3';
  if (ratio < 0.92) return '3:4';
  if (ratio > 1.55) return '16:9';
  return '4:3';
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function generateWithGemini(
  apiKey: string,
  prompt: string,
  width: number,
  height: number,
  sourceImageDataUrl?: string
): Promise<{ dataUrl: string; provider: string } | null> {
  const models = ['gemini-2.5-flash-image', 'gemini-2.0-flash-exp-image-generation'];
  const aspectRatio = closestAspectRatio(width, height);
  const inline = sourceImageDataUrl ? parseDataUrl(sourceImageDataUrl) : null;

  for (const model of models) {
    try {
      const parts: any[] = [];
      if (inline) {
        parts.push({ inlineData: { mimeType: inline.mimeType, data: inline.data } });
        parts.push({
          text: `Edit this book illustration cleanly according to the instruction below. Keep editorial print quality, natural framing, zero text overlays, zero logos, and zero watermarks.\nInstruction: ${prompt}`,
        });
      } else {
        parts.push({
          text: `${prompt}. Full-bleed editorial book illustration, print quality, clean corners, zero text, zero letters, zero signature, zero logo, zero watermark.`,
        });
      }

      const body: any = {
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT'],
          ...(model.includes('2.5') ? { imageConfig: { aspectRatio } } : {}),
        },
      };

      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
        }
      );
      if (!r.ok) continue;
      const json = (await r.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }>;
          };
        }>;
      };
      const imgPart = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const mime = imgPart.inlineData.mimeType || 'image/png';
        return {
          provider: model,
          dataUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
        };
      }
    } catch {
      // Try next Gemini image model
    }
  }
  return null;
}

async function searchOpenverseCc0(query: string) {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&license_type=commercial,modification&page_size=12&mature=false`;
  const r = await fetch(url, {
    headers: { 'User-Agent': 'CrayonMYOOZ/1.0 (https://www.myoozinc.com)' },
  });
  if (!r.ok) return [];
  const data = (await r.json()) as { results?: Array<any> };
  return (data.results || [])
    .filter((item) => item.url && item.thumbnail)
    .slice(0, 12)
    .map((item) => ({
      id: String(item.id),
      title: String(item.title || query),
      thumbnail: String(item.thumbnail),
      url: String(item.url),
      creator: String(item.creator || 'Dominio público / CC'),
      license: String(item.license || 'cc0').toUpperCase(),
      width: Number(item.width || 1000),
      height: Number(item.height || 1000),
    }));
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as ImageRequestBody;

    // Mode: fetch & proxy a chosen CC0 URL cleanly as base64 (avoids CORS on 300 DPI cover canvas)
    if (body?.mode === 'search_cc0') {
      if (body.sourceImageDataUrl && /^https?:\/\//i.test(body.sourceImageDataUrl)) {
        const imgRes = await fetch(body.sourceImageDataUrl, {
          headers: { 'User-Agent': 'CrayonMYOOZ/1.0' },
        });
        if (!imgRes.ok) {
          res.status(502).json({ error: 'No se pudo descargar la imagen CC0.' });
          return;
        }
        const buf = Buffer.from(await imgRes.arrayBuffer());
        const ct = imgRes.headers.get('content-type') || 'image/jpeg';
        res.status(200).json({
          provider: 'openverse-cc0',
          watermarkFree: true,
          dataUrl: `data:${ct};base64,${buf.toString('base64')}`,
        });
        return;
      }

      const items = await searchOpenverseCc0(body.prompt || 'book nature vintage illustration');
      res.status(200).json({ results: items });
      return;
    }

    if (!body?.prompt?.trim()) {
      res.status(400).json({ error: 'Missing prompt' });
      return;
    }

    const width = Math.min(1440, Math.max(512, Number(body.width) || 960));
    const height = Math.min(1600, Math.max(512, Number(body.height) || 1200));
    const seed = Number.isFinite(body.seed) ? Number(body.seed) : Math.floor(Math.random() * 999999);
    const fullPrompt = body.style
      ? `${body.prompt.trim()}, ${body.style}, editorial book print quality, crisp detail, no text, no letters, no logo, no watermark`
      : `${body.prompt.trim()}, editorial book illustration, crisp detail, no text, no letters, no logo, no watermark`;

    const geminiKey = body.userKeys?.gemini?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
    const hfToken = body.userKeys?.hf?.trim() || process.env.HF_TOKEN?.trim() || '';
    const pollKey = body.userKeys?.pollinations?.trim() || process.env.POLLINATIONS_API_KEY?.trim() || '';

    // 1. Gemini Native Image (0 visible watermarks + true AI image-to-image editing!)
    if (geminiKey) {
      const gem = await generateWithGemini(geminiKey, fullPrompt, width, height, body.sourceImageDataUrl);
      if (gem) {
        res.status(200).json({
          provider: gem.provider,
          watermarkFree: true,
          dataUrl: gem.dataUrl,
          width,
          height,
          seed,
        });
        return;
      }
    }

    // 2. Hugging Face FLUX.1-schnell (0 watermarks)
    if (hfToken) {
      try {
        const hfRes = await fetch(
          'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${hfToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              inputs: fullPrompt,
              parameters: { width, height },
            }),
          }
        );
        if (hfRes.ok) {
          const buf = Buffer.from(await hfRes.arrayBuffer());
          const ct = hfRes.headers.get('content-type') || 'image/jpeg';
          res.status(200).json({
            provider: 'huggingface-flux',
            watermarkFree: true,
            dataUrl: `data:${ct};base64,${buf.toString('base64')}`,
            width,
            height,
            seed,
          });
          return;
        }
      } catch {
        // Fallback below
      }
    }

    // 3. Pollinations FLUX (authenticated token = watermark-free; anonymous = free fallback)
    const pollUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?width=${width}&height=${height}&seed=${seed}&nologo=true&private=true&model=flux`;
    const headers: Record<string, string> = {
      'User-Agent': 'Crayon-MYOOZ-Editorial/1.0',
    };
    if (pollKey) {
      headers.Authorization = `Bearer ${pollKey}`;
    }

    const pollRes = await fetch(pollUrl, { headers });
    if (!pollRes.ok) {
      res.status(502).json({ error: `Image provider returned ${pollRes.status}` });
      return;
    }

    const buf = Buffer.from(await pollRes.arrayBuffer());
    const ct = pollRes.headers.get('content-type') || 'image/jpeg';
    res.status(200).json({
      provider: pollKey ? 'pollinations-auth' : 'pollinations-free',
      watermarkFree: Boolean(pollKey),
      dataUrl: `data:${ct};base64,${buf.toString('base64')}`,
      width,
      height,
      seed,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Image generation failed' });
  }
}
