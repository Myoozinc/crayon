interface TranscribeBody {
  audioBase64: string;
  mimeType?: string;
  fileName?: string;
  language?: string;
  userKeys?: {
    groq?: string;
    gemini?: string;
  };
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '20mb',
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
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as TranscribeBody;
    if (!body?.audioBase64) {
      res.status(400).json({ error: 'Missing audioBase64' });
      return;
    }

    const groqKey = body.userKeys?.groq?.trim() || process.env.GROQ_API_KEY?.trim() || '';
    const geminiKey = body.userKeys?.gemini?.trim() || process.env.GEMINI_API_KEY?.trim() || '';

    if (!groqKey && !geminiKey) {
      res.status(200).json({ useBrowserWhisper: true, reason: 'no_server_key' });
      return;
    }

    const mimeType = body.mimeType || 'audio/webm';
    const fileName = body.fileName || 'recording.webm';
    const lang = (body.language || 'es').slice(0, 2);

    if (groqKey) {
      try {
        const buffer = Buffer.from(body.audioBase64, 'base64');
        const form = new FormData();
        const blob = new Blob([buffer], { type: mimeType });
        form.append('file', blob, fileName);
        form.append('model', 'whisper-large-v3-turbo');
        form.append('response_format', 'json');
        if (lang) form.append('language', lang);

        const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${groqKey}` },
          body: form,
        });
        if (r.ok) {
          const data = (await r.json()) as { text?: string };
          if (data.text?.trim()) {
            res.status(200).json({ provider: 'groq-whisper', text: data.text.trim() });
            return;
          }
        }
      } catch {
        // Fall through
      }
    }

    if (geminiKey) {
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
                      {
                        text: `Transcribe verbatim the following audio in language "${lang}". Return ONLY the clean punctuated transcript with paragraph breaks.`,
                      },
                      {
                        inlineData: {
                          mimeType,
                          data: body.audioBase64,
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
              const txt = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
              if (txt) {
                res.status(200).json({ provider: `gemini-audio (${model})`, text: txt });
                return;
              }
            }
          } catch {
            // Next base/model
          }
        }
      }
    }

    res.status(200).json({ useBrowserWhisper: true, reason: 'provider_fallback' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Transcription failed' });
  }
}
