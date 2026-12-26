interface ImageRequestBody {
  prompt: string;
  width?: number;
  height?: number;
  style?: string;
  seed?: number;
  userKeys?: {
    hf?: string;
  };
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
    if (!body?.prompt?.trim()) {
      res.status(400).json({ error: 'Missing prompt' });
      return;
    }

    const width = Math.min(1440, Math.max(512, Number(body.width) || 1024));
    const height = Math.min(1600, Math.max(512, Number(body.height) || 1280));
    const seed = Number.isFinite(body.seed) ? Number(body.seed) : Math.floor(Math.random() * 999999);
    const fullPrompt = body.style
      ? `${body.prompt.trim()}, ${body.style}, book print quality, high detail, no text, no watermark`
      : `${body.prompt.trim()}, editorial book illustration, high detail, no text, no watermark`;

    const hfToken = body.userKeys?.hf?.trim() || process.env.HF_TOKEN?.trim() || '';

    if (hfToken) {
      try {
        const hfRes = await fetch('https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${hfToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            inputs: fullPrompt,
            parameters: { width, height },
          }),
        });
        if (hfRes.ok) {
          const buf = Buffer.from(await hfRes.arrayBuffer());
          const ct = hfRes.headers.get('content-type') || 'image/jpeg';
          res.status(200).json({
            provider: 'huggingface-flux',
            dataUrl: `data:${ct};base64,${buf.toString('base64')}`,
            width,
            height,
            seed,
          });
          return;
        }
      } catch {
        // Fallback to Pollinations
      }
    }

    const pollUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?width=${width}&height=${height}&seed=${seed}&nologo=true&model=flux`;
    const pollRes = await fetch(pollUrl, {
      headers: { 'User-Agent': 'Crayon-MYOOZ-Editorial/1.0' },
    });

    if (!pollRes.ok) {
      res.status(502).json({ error: `Image provider returned ${pollRes.status}` });
      return;
    }

    const buf = Buffer.from(await pollRes.arrayBuffer());
    const ct = pollRes.headers.get('content-type') || 'image/jpeg';
    res.status(200).json({
      provider: 'pollinations-flux',
      dataUrl: `data:${ct};base64,${buf.toString('base64')}`,
      width,
      height,
      seed,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Image generation failed' });
  }
}
