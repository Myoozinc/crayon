type AiTask =
  | 'analyze_sources'
  | 'generate_full_book'
  | 'generate_book_blueprint'
  | 'write_chapter_from_source'
  | 'transcript_to_book'
  | 'improve_style'
  | 'extend_scene'
  | 'rewrite_style'
  | 'regenerate'
  | 'suggest_image_prompt'
  | 'generate_synopsis'
  | 'custom';

interface AiRequestBody {
  task: AiTask;
  text: string;
  originalSource?: string;
  instruction?: string;
  style?: string;
  genre?: string;
  audience?: string;
  targetPages?: number;
  chapterCount?: number;
  aesthetic?: string;
  language?: string;
  bookTitle?: string;
  chapterTitle?: string;
  chapterSummary?: string;
  userKeys?: {
    groq?: string;
    gemini?: string;
  };
}

function buildPrompts(body: AiRequestBody): { system: string; user: string; jsonMode?: boolean } {
  const langMap: Record<string, string> = {
    es: 'español',
    en: 'English',
    fr: 'français',
    pt: 'português',
  };
  const langName = langMap[body.language || 'es'] || 'español';
  const styleDesc = body.style || 'literario cuidado, claro y envolvente';

  if (body.task === 'analyze_sources') {
    return {
      jsonMode: true,
      system: `Eres director editorial senior en Editorial MYOOZ InC. Analiza todo el material fuente capturado por el autor y entrega un diagnóstico editorial claro en ${langName}.
Responde EXCLUSIVAMENTE con JSON válido:
{"summary":"Resumen editorial claro de 2 a 3 frases","themes":["tema 1","tema 2","tema 3"],"charactersOrConcepts":["elemento 1","elemento 2","elemento 3"],"suggestedTitle":"Título sugerido","suggestedSubtitle":"Subtítulo sugerido","suggestedGenre":"novela|infantil|memorias|ensayo|guia|fantasia|poesia","suggestedAudience":"infantil|juvenil|adultos|profesional","suggestedPages":80,"toneDetected":"Tono original del autor"}`,
      user: `Material original capturado:\n${body.text.slice(0, 26000)}`,
    };
  }

  if (body.task === 'generate_full_book') {
    const chCount = Math.min(8, Math.max(3, Number(body.chapterCount) || 4));
    return {
      jsonMode: true,
      system: `Eres director y escritor literario senior de Editorial MYOOZ InC. A partir del material original del autor y sus elecciones creativas, crea un libro completo, coherente y publicable en ${langName}.
Responde EXCLUSIVAMENTE con JSON válido (sin markdown ni texto fuera del JSON):
{"title":"Título editorial atractivo","subtitle":"Subtítulo evocador","synopsis":"Sinopsis de contraportada Amazon KDP de 85 a 125 palabras","dedication":"Dedicatoria breve","coverPrompt":"Vivid concise English art direction prompt for the book cover with ZERO text, ZERO letters, ZERO watermarks","chapters":[{"title":"Capítulo I · ...","subtitle":"Subtítulo breve","summary":"Resumen de 1 línea","imagePrompt":"Concise English illustration prompt for a key scene in this chapter, ZERO text, ZERO watermarks","html":"<p>Primer párrafo bien desarrollado...</p><p>Segundo párrafo...</p><blockquote>«Cita memorable...»</blockquote><p>Tercer párrafo...</p>"}]}
Reglas:
- Crea exactamente ${chCount} capítulos ricos y bien escritos (mínimo 3 a 5 párrafos literarios sustanciosos por capítulo en HTML limpio usando solo <p>, <h2>, <blockquote>, <em>, <strong>).
- Respeta fielmente los hechos, personajes e ideas del material original del autor.`,
      user: `Configuración del autor:
- Tipo de historia / género: ${body.genre || 'novela'}
- Público lector: ${body.audience || 'adultos'}
- Extensión objetivo: ~${body.targetPages || 80} páginas (${chCount} capítulos)
- Estética del libro: ${body.aesthetic || 'Editorial Clásico'} (${styleDesc})
- Indicaciones personales: ${body.instruction || 'Transforma el material en un libro cuidado y envolvente listo para Amazon KDP.'}

Material original capturado:
${body.text.slice(0, 24000)}`,
    };
  }

  if (body.task === 'generate_book_blueprint') {
    const chCount = Math.min(10, Math.max(2, Number(body.chapterCount) || 4));
    return {
      jsonMode: true,
      system: `Eres arquitecto editorial de Editorial MYOOZ InC. Diseña el plan completo del libro en ${langName}.
Responde EXCLUSIVAMENTE con JSON válido:
{"title":"Título final","subtitle":"Subtítulo","synopsis":"Sinopsis de 85 a 125 palabras","dedication":"Dedicatoria breve","coverPrompt":"Concise English cover art prompt with ZERO text and ZERO watermarks","chapters":[{"title":"Capítulo I · ...","subtitle":"Subtítulo","summary":"Qué cubre este capítulo","imagePrompt":"Concise English illustration prompt with ZERO text and ZERO watermarks"}]}`,
      user: `Género: ${body.genre || 'novela'} · Público: ${body.audience || 'adultos'} · Páginas: ~${body.targetPages || 80} (${chCount} capítulos) · Estética: ${body.aesthetic || 'Editorial Clásico'} (${styleDesc})
Indicaciones: ${body.instruction || 'Ninguna'}
Material original:
${body.text.slice(0, 24000)}`,
    };
  }

  if (body.task === 'write_chapter_from_source') {
    const targetWords = Math.min(
      1400,
      Math.max(320, Math.round(((Number(body.targetPages) || 60) * 230) / Math.max(2, Number(body.chapterCount) || 4) / 2.2))
    );
    return {
      system: `Eres escritor y editor literario senior de Editorial MYOOZ InC. Redacta un capítulo completo y publicable en ${langName} basándote fielmente en el material original capturado por el autor.
Reglas:
- Responde EXCLUSIVAMENTE con HTML semántico limpio usando solo <p>, <h2>, <blockquote>, <em>, <strong> (sin <h1>, sin bloques markdown).
- Adapta vocabulario y ritmo al género (${body.genre || 'novela'}) y público (${body.audience || 'adultos'}) con estilo ${styleDesc}.
- Extensión orientativa: ~${targetWords} palabras bien desarrolladas.`,
      user: `Libro: "${body.bookTitle || 'Sin título'}"
Capítulo: "${body.chapterTitle || 'Capítulo'}"
Enfoque: ${body.chapterSummary || 'Desarrolla esta parte con riqueza narrativa.'}
${body.instruction ? `Indicación especial: ${body.instruction}\n` : ''}
Material fuente original del autor:
${(body.originalSource || body.text).slice(0, 22000)}`,
    };
  }

  if (body.task === 'transcript_to_book') {
    return {
      jsonMode: true,
      system: `Eres editor literario de Editorial MYOOZ InC. Convierte el texto en capítulos publicables en ${langName} con estilo ${styleDesc}.
Responde EXCLUSIVAMENTE con JSON válido:
{"title":"Título sugerido","subtitle":"Subtítulo","synopsis":"Sinopsis de 70 a 110 palabras","chapters":[{"title":"Título del capítulo","html":"<p>Párrafo 1...</p><p>Párrafo 2...</p>"}]}`,
      user: `Libro: "${body.bookTitle || 'Sin título'}" · Estilo: ${styleDesc}
Instrucción: ${body.instruction || 'Divide en capítulos coherentes.'}
Material:
${body.text.slice(0, 24000)}`,
    };
  }

  if (body.task === 'suggest_image_prompt') {
    return {
      system: `You are an art director for book illustrations. Write ONE vivid, concise English image generation prompt (max 55 words) for a high-resolution book illustration with zero text, zero letters, and zero watermarks. Return ONLY the prompt.`,
      user: `Book: "${body.bookTitle || ''}" · Chapter: "${body.chapterTitle || ''}" · Audience: ${body.audience || 'general'} · Style: ${styleDesc}
Excerpt:
${body.text.slice(0, 2200)}`,
    };
  }

  if (body.task === 'generate_synopsis') {
    return {
      system: `Eres editor literario. Redacta una sinopsis de contraportada profesional para Amazon KDP en ${langName} (90 a 140 palabras, sin spoilers del final). Devuelve solo texto plano.`,
      user: `Título: "${body.bookTitle || ''}"
Manuscrito:
${body.text.slice(0, 6000)}`,
    };
  }

  const taskInstructions: Record<string, string> = {
    improve_style: `Corrige ortografía, puntuación, ritmo y claridad manteniendo intacta la voz del autor en ${langName}.`,
    extend_scene: `Amplía y profundiza el texto en ${langName} añadiendo atmósfera, detalles sensoriales y desarrollo (+60% a +100% de extensión), estilo ${styleDesc}.`,
    rewrite_style: `Reescribe el texto en ${langName} adoptando claramente el estilo "${styleDesc}" sin perder las ideas originales.`,
    regenerate: `Propón una versión alternativa fresca y literariamente más fuerte del pasaje en ${langName} con estilo ${styleDesc}.`,
    custom: body.instruction || `Edita el texto en ${langName} con criterio editorial profesional.`,
  };

  return {
    system: `Eres un editor literario senior de Editorial MYOOZ InC. Responde EXCLUSIVAMENTE con HTML semántico limpio usando solo <p>, <h2>, <h3>, <blockquote>, <em>, <strong> (sin bloques markdown ni explicaciones). Idioma: ${langName}.`,
    user: `Libro: "${body.bookTitle || ''}" · Capítulo: "${body.chapterTitle || ''}"
Tarea: ${taskInstructions[body.task] || taskInstructions.improve_style}
${body.instruction ? `Nota del autor: ${body.instruction}\n` : ''}${body.originalSource ? `Referencia del archivo original:\n${body.originalSource.slice(0, 8000)}\n\n` : ''}Texto actual:
${body.text}`,
  };
}

async function callGroq(apiKey: string, system: string, user: string, jsonMode?: boolean): Promise<string> {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      temperature: 0.72,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const out = data.choices?.[0]?.message?.content?.trim();
  if (!out) throw new Error('Groq empty response');
  return out;
}

// Supports BOTH standard AIza... (generativelanguage) AND AQ.... (Vertex AI Express Mode) keys!
async function callGemini(apiKey: string, system: string, user: string, jsonMode?: boolean): Promise<string> {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  const isExpressKey = apiKey.startsWith('AQ.');
  const bases = isExpressKey
    ? [
        'https://aiplatform.googleapis.com/v1/publishers/google/models',
        'https://generativelanguage.googleapis.com/v1beta/models',
      ]
    : [
        'https://generativelanguage.googleapis.com/v1beta/models',
        'https://aiplatform.googleapis.com/v1/publishers/google/models',
      ];

  let lastErr = '';
  for (const base of bases) {
    for (const model of models) {
      try {
        const url = `${base}/${model}:generateContent`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { role: 'system', parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig: {
              temperature: 0.72,
              ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
            },
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
          if (out) return out;
        } else {
          lastErr = `Gemini (${model}) ${res.status}`;
        }
      } catch (e: any) {
        lastErr = e?.message || 'Gemini fetch error';
      }
    }
  }
  throw new Error(lastErr || 'Gemini empty response');
}

async function callPollinations(system: string, user: string): Promise<string> {
  const res = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai',
      temperature: 0.72,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Pollinations ${res.status}: ${(await res.text()).slice(0, 140)}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const out = data.choices?.[0]?.message?.content?.trim();
  if (!out) throw new Error('Pollinations empty response');
  return out;
}

function stripCodeFences(raw: string): string {
  return raw.replace(/^```(?:json|html)?\s*/i, '').replace(/\s*```$/i, '').trim();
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
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as AiRequestBody;
    if (!body?.text || !body?.task) {
      res.status(400).json({ error: 'Missing task or text' });
      return;
    }

    const { system, user, jsonMode } = buildPrompts(body);
    const groqKey = body.userKeys?.groq?.trim() || process.env.GROQ_API_KEY?.trim() || '';
    const geminiKey = body.userKeys?.gemini?.trim() || process.env.GEMINI_API_KEY?.trim() || '';

    const errors: string[] = [];
    let raw = '';
    let provider = '';

    if (groqKey) {
      try {
        raw = await callGroq(groqKey, system, user, jsonMode);
        provider = 'groq';
      } catch (e: any) {
        errors.push(e?.message || 'Groq error');
      }
    }

    if (!raw && geminiKey) {
      try {
        raw = await callGemini(geminiKey, system, user, jsonMode);
        provider = 'gemini';
      } catch (e: any) {
        errors.push(e?.message || 'Gemini error');
      }
    }

    if (!raw) {
      try {
        raw = await callPollinations(system, user);
        provider = 'pollinations-free';
      } catch (e: any) {
        errors.push(e?.message || 'Pollinations error');
      }
    }

    // If Vercel shared IP hit Pollinations free rate-limit, return the prepared prompt so the browser can retry directly from the user's own clean IP!
    if (!raw) {
      res.status(200).json({
        useBrowserFallback: true,
        promptPayload: { system, user, jsonMode: Boolean(jsonMode) },
        details: errors,
      });
      return;
    }

    const cleaned = stripCodeFences(raw);
    if (jsonMode) {
      const jsonStart = cleaned.indexOf('{');
      const jsonEnd = cleaned.lastIndexOf('}');
      const slice = jsonStart >= 0 && jsonEnd > jsonStart ? cleaned.slice(jsonStart, jsonEnd + 1) : cleaned;
      const parsed = JSON.parse(slice);
      res.status(200).json({ provider, data: parsed });
      return;
    }

    res.status(200).json({ provider, result: cleaned });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'AI processing failed' });
  }
}
