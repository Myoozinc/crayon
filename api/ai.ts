type AiTask =
  | 'analyze_sources'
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
      system: `Eres director editorial senior en Editorial MYOOZ InC. Analiza todo el material fuente capturado por el autor (textos, PDFs, documentos, OCR de imágenes, transcripciones de audio y video) y entrega un diagnóstico editorial claro en ${langName}.
Responde EXCLUSIVAMENTE con JSON válido:
{"summary":"Resumen editorial claro de 2 a 3 frases sobre de qué trata el material","themes":["tema 1","tema 2","tema 3"],"charactersOrConcepts":["personaje o concepto clave 1","elemento 2","elemento 3"],"suggestedTitle":"Título sugerido atractivo","suggestedSubtitle":"Subtítulo sugerido","suggestedGenre":"novela|infantil|memorias|ensayo|guia|fantasia|poesia","suggestedAudience":"infantil|juvenil|adultos|profesional","suggestedPages":80,"toneDetected":"Descripción breve del tono original del autor"}`,
      user: `Material original capturado:\n${body.text.slice(0, 28000)}`,
    };
  }

  if (body.task === 'generate_book_blueprint') {
    const chCount = Math.min(12, Math.max(2, Number(body.chapterCount) || 4));
    return {
      jsonMode: true,
      system: `Eres arquitecto editorial de Editorial MYOOZ InC. A partir del material original capturado por el autor y sus decisiones creativas, diseña el plan completo del libro en ${langName}.
Responde EXCLUSIVAMENTE con JSON válido:
{"title":"Título final pulido","subtitle":"Subtítulo evocador","synopsis":"Sinopsis de contraportada KDP de 85 a 125 palabras","dedication":"Dedicatoria breve y emotiva","coverPrompt":"Vivid concise English art direction prompt for the front book cover with ZERO text, ZERO letters, ZERO watermarks","chapters":[{"title":"Capítulo I · ...","subtitle":"Subtítulo breve","summary":"Qué hechos/escenas del material original cubre este capítulo","imagePrompt":"Concise English book illustration prompt for a key scene in this chapter, ZERO text, ZERO watermarks"}]}`,
      user: `Configuración elegida por el autor:
- Tipo de historia / género: ${body.genre || 'novela'}
- Público objetivo: ${body.audience || 'adultos'}
- Extensión objetivo: ~${body.targetPages || 80} páginas (diseña exactamente ${chCount} capítulos equilibrados)
- Estética visual y narrativa: ${body.aesthetic || 'Editorial Clásico'} (${styleDesc})
- Indicaciones personales del autor: ${body.instruction || 'Respeta fielmente la esencia del material capturado y dale estructura profesional de libro.'}

Material original capturado:
${body.text.slice(0, 28000)}`,
    };
  }

  if (body.task === 'write_chapter_from_source') {
    const targetWords = Math.min(1600, Math.max(320, Math.round(((Number(body.targetPages) || 60) * 230) / Math.max(2, Number(body.chapterCount) || 4) / 2.2)));
    return {
      system: `Eres escritor y editor literario senior de Editorial MYOOZ InC. Redacta un capítulo completo, cuidado y publicable en ${langName} basándote fielmente en el material original capturado por el autor.
Reglas:
- Responde EXCLUSIVAMENTE con HTML semántico limpio usando solo <p>, <h2>, <blockquote>, <em>, <strong> (sin <h1>, sin bloques markdown, sin comentarios fuera del texto).
- Adapta vocabulario, ritmo y profundidad al género (${body.genre || 'novela'}) y público (${body.audience || 'adultos'}) con estilo ${styleDesc}.
- Extensión orientativa: ~${targetWords} palabras bien desarrolladas con ritmo editorial natural.`,
      user: `Libro: "${body.bookTitle || 'Sin título'}"
Capítulo a redactar: "${body.chapterTitle || 'Capítulo'}"
Enfoque del capítulo: ${body.chapterSummary || 'Desarrolla esta parte de la historia con riqueza narrativa.'}
${body.instruction ? `Indicación especial del autor: ${body.instruction}\n` : ''}
Material fuente original del autor:
${(body.originalSource || body.text).slice(0, 22000)}`,
    };
  }

  if (body.task === 'transcript_to_book') {
    return {
      jsonMode: true,
      system: `Eres un editor literario profesional de Editorial MYOOZ InC. Convierte transcripciones o apuntes en capítulos de libro publicables en ${langName}, preservando la voz, intención y hechos del autor mientras organizas la narrativa con estilo ${styleDesc}.
Responde EXCLUSIVAMENTE con JSON válido:
{"title":"Título sugerido del libro","subtitle":"Subtítulo sugerido","synopsis":"Sinopsis de contraportada de 70 a 110 palabras","chapters":[{"title":"Título del capítulo","html":"<p>Párrafo 1...</p><p>Párrafo 2...</p>"}]}`,
      user: `Libro actual: "${body.bookTitle || 'Sin título'}"
Estilo editorial deseado: ${styleDesc}
Instrucción extra del autor: ${body.instruction || 'Divide en capítulos coherentes y redacta con ritmo editorial listo para Amazon KDP.'}

Material original:
${body.text.slice(0, 26000)}`,
    };
  }

  if (body.task === 'suggest_image_prompt') {
    return {
      system: `You are an art director for book illustrations. Given a book chapter excerpt, write ONE vivid, concise English image generation prompt (max 55 words) suitable for a high-resolution book illustration with zero text, zero letters, and zero watermarks inside the image. Return ONLY the prompt.`,
      user: `Book: "${body.bookTitle || ''}"
Chapter: "${body.chapterTitle || ''}"
Audience: ${body.audience || 'general'}
Art direction: ${styleDesc}
Excerpt:
${body.text.slice(0, 2200)}`,
    };
  }

  if (body.task === 'generate_synopsis') {
    return {
      system: `Eres editor literario. Redacta una sinopsis de contraportada profesional para Amazon KDP en ${langName} (90 a 140 palabras, sin spoilers del final, con gancho editorial limpio). Devuelve solo el texto plano de la sinopsis.`,
      user: `Título: "${body.bookTitle || ''}"
Contenido del manuscrito:
${body.text.slice(0, 6000)}`,
    };
  }

  const taskInstructions: Record<string, string> = {
    improve_style: `Corrige ortografía, puntuación, ritmo y claridad manteniendo intacta la voz del autor en ${langName}.`,
    extend_scene: `Amplía y profundiza el texto en ${langName} añadiendo atmósfera, detalles sensoriales, desarrollo emocional o argumentos sólidos (aprox. +60% a +100% de extensión), respetando el estilo ${styleDesc}.`,
    rewrite_style: `Reescribe el texto en ${langName} adoptando claramente el estilo editorial "${styleDesc}", sin perder las ideas ni los hechos originales.`,
    regenerate: `Propón una versión alternativa fresca y literariamente más fuerte del pasaje en ${langName} con estilo ${styleDesc}.`,
    custom: body.instruction || `Edita el texto en ${langName} con criterio editorial profesional.`,
  };

  return {
    system: `Eres un editor literario senior de Editorial MYOOZ InC. Responde EXCLUSIVAMENTE con HTML semántico limpio usando solo etiquetas <p>, <h2>, <h3>, <blockquote>, <em>, <strong> (sin bloques de código markdown, sin saludos ni explicaciones). Idioma obligatorio: ${langName}.`,
    user: `Libro: "${body.bookTitle || ''}" · Capítulo: "${body.chapterTitle || ''}"
Tarea: ${taskInstructions[body.task] || taskInstructions.improve_style}
${body.instruction ? `Nota del autor: ${body.instruction}\n` : ''}${body.originalSource ? `Referencia del archivo original capturado:\n${body.originalSource.slice(0, 8000)}\n\n` : ''}Texto actual:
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

async function callGemini(apiKey: string, system: string, user: string, jsonMode?: boolean): Promise<string> {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  let lastErr = '';
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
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
      lastErr = `Gemini ${model} ${res.status}: ${await res.text()}`;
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
  if (!res.ok) throw new Error(`Pollinations ${res.status}: ${await res.text()}`);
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

    if (!raw) {
      res.status(502).json({ error: 'All AI providers failed', details: errors });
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
