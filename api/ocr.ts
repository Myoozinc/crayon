interface OcrBody {
  imageBase64: string;
  mimeType?: string;
  language?: string;
  describeVisualIfNoText?: boolean;
  userKeys?: {
    gemini?: string;
  };
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '12mb',
    },
  },
};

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
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as OcrBody;
    if (!body?.imageBase64) {
      res.status(400).json({ error: 'Missing imageBase64' });
      return;
    }

    const geminiKey = body.userKeys?.gemini?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
    if (!geminiKey) {
      res.status(200).json({ useBrowserOcr: true });
      return;
    }

    const lang = body.language || 'es';
    const prompt = body.describeVisualIfNoText
      ? `Extract ALL readable printed or handwritten text from this image accurately in language "${lang}". If the image contains mostly a visual scene or artwork with little or no text, transcribe any visible text AND add a short descriptive note of the scene in "${lang}" so it can inspire a book chapter. Return ONLY clean plain text.`
      : `Transcribe ALL readable printed or handwritten text from this image verbatim in language "${lang}". Preserve paragraphs cleanly. Return ONLY the extracted text.`;

    const isExpressKey = geminiKey.startsWith('AQ.');
    const bases = isExpressKey
      ? [
          'https://aiplatform.googleapis.com/v1/publishers/google/models',
          'https://generativelanguage.googleapis.com/v1beta/models',
        ]
      : [
          'https://generativelanguage.googleapis.com/v1beta/models',
          'https://aiplatform.googleapis.com/v1/publishers/google/models',
        ];

    for (const base of bases) {
      for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
        try {
          const r = await fetch(`${base}/${model}:generateContent`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': geminiKey,
            },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: prompt },
                    {
                      inlineData: {
                        mimeType: body.mimeType || 'image/jpeg',
                        data: body.imageBase64,
                      },
                    },
                  ],
                },
              ],
            }),
          });
          if (r.ok) {
            const data = (await r.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
            if (text) {
              res.status(200).json({ provider: `gemini-vision (${model})`, text });
              return;
            }
          }
        } catch {
          // Try next base/model
        }
      }
    }

    res.status(200).json({ useBrowserOcr: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'OCR failed' });
  }
}
