import type { UiLang, UserAiKeys } from '../types/book';
import { transcribeAudioInBrowser } from './browserWhisper';

export interface AiEditParams {
  task:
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
  text: string;
  originalSource?: string;
  instruction?: string;
  style?: string;
  genre?: string;
  audience?: string;
  targetPages?: number;
  chapterCount?: number;
  aesthetic?: string;
  language: UiLang;
  bookTitle?: string;
  chapterTitle?: string;
  chapterSummary?: string;
  userKeys: UserAiKeys;
}

function stripFences(raw: string): string {
  return raw.replace(/^```(?:json|html)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

function parseJsonSafe(raw: string): any {
  const cleaned = stripFences(raw);
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  return JSON.parse(slice);
}

function extractTag(src: string, tag: string): string {
  const m = src.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? m[1].trim() : '';
}

function parseTaggedFullBookClient(raw: string): any {
  const cleaned = stripFences(raw);
  const title = extractTag(cleaned, 'TITLE');
  const subtitle = extractTag(cleaned, 'SUBTITLE');
  const synopsis = extractTag(cleaned, 'SYNOPSIS');
  const dedication = extractTag(cleaned, 'DEDICATION');
  const coverPrompt = extractTag(cleaned, 'COVER_PROMPT');

  const chapters: Array<{ title: string; subtitle: string; summary: string; imagePrompt: string; html: string }> = [];
  const chRegex = /<CHAPTER>([\s\S]*?)<\/CHAPTER>/gi;
  let match: RegExpExecArray | null;
  while ((match = chRegex.exec(cleaned)) !== null) {
    const block = match[1];
    let chHtml = extractTag(block, 'CH_HTML');
    if (chHtml && !chHtml.startsWith('<')) {
      chHtml = chHtml
        .split(/\n{2,}/)
        .map((p) => `<p>${p.trim()}</p>`)
        .join('');
    }
    chapters.push({
      title: extractTag(block, 'CH_TITLE') || `Capítulo ${chapters.length + 1}`,
      subtitle: extractTag(block, 'CH_SUBTITLE'),
      summary: extractTag(block, 'CH_SUMMARY'),
      imagePrompt: extractTag(block, 'CH_IMAGE_PROMPT'),
      html: chHtml || '<p></p>',
    });
  }
  if (chapters.length > 0) {
    return { title, subtitle, synopsis, dedication, coverPrompt, chapters };
  }
  return parseJsonSafe(cleaned);
}

async function callPollinationsFromBrowser(
  system: string,
  user: string,
  jsonMode: boolean,
  taggedBook = false
): Promise<{ provider: string; result?: string; data?: any }> {
  let lastStatus = 0;

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: attempt === 0 ? 'openai' : 'openai-fast',
        temperature: 0.72,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });

    if (res.ok) {
      const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const raw = json.choices?.[0]?.message?.content?.trim();
      if (raw) {
        if (taggedBook) {
          return { provider: 'pollinations-browser', data: parseTaggedFullBookClient(raw) };
        }
        if (jsonMode) {
          return { provider: 'pollinations-browser', data: parseJsonSafe(raw) };
        }
        return { provider: 'pollinations-browser', result: stripFences(raw) };
      }
    }

    lastStatus = res.status;
    if ((res.status === 402 || res.status === 429) && attempt === 0) {
      const retryAfter = Number(res.headers.get('retry-after') || '0');
      const waitMs = Math.min(6000, Math.max(2500, retryAfter * 1000));
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    break;
  }

  if (lastStatus === 402 || lastStatus === 429) {
    throw new Error(
      'El motor gratuito alcanzó su pausa momentánea. Espera unos segundos o pega tu clave gratuita de Google AI Studio en ⋯ → Motores IA para generación ilimitada.'
    );
  }
  throw new Error('No se pudo conectar con el motor de IA. Intenta de nuevo en unos segundos.');
}

export async function runAiTask(params: AiEditParams): Promise<{ provider: string; result?: string; data?: any }> {
  const res = await fetch('./api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    throw new Error(
      'El servidor de IA tuvo una pausa temporal. Conecta tu clave gratuita de Google AI Studio en ⋯ → Motores IA o reintenta en unos segundos.'
    );
  }

  const data = await res.json();

  // If Vercel's shared serverless IP hit Pollinations' free limit, automatically complete from user's own browser IP!
  if (data?.useBrowserFallback && data?.promptPayload) {
    return callPollinationsFromBrowser(
      String(data.promptPayload.system || ''),
      String(data.promptPayload.user || ''),
      Boolean(data.promptPayload.jsonMode),
      Boolean(data.promptPayload.taggedBook)
    );
  }

  return data;
}

export async function generateBookImage(params: {
  prompt: string;
  width: number;
  height: number;
  style?: string;
  seed?: number;
  sourceImageDataUrl?: string;
  userKeys: UserAiKeys;
}): Promise<{
  provider: string;
  watermarkFree?: boolean;
  dataUrl: string;
  width: number;
  height: number;
  seed: number;
}> {
  const res = await fetch('./api/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: params.sourceImageDataUrl ? 'edit' : 'generate',
      prompt: params.prompt,
      width: params.width,
      height: params.height,
      style: params.style,
      seed: params.seed,
      sourceImageDataUrl: params.sourceImageDataUrl,
      userKeys: {
        hf: params.userKeys.hf,
        gemini: params.userKeys.gemini,
        pollinations: params.userKeys.pollinations,
      },
    }),
  });
  if (!res.ok) {
    let msg = 'Los motores gratuitos de imagen están ocupados. Reintenta o añade tu clave Gemini en ⋯ → Motores IA.';
    try {
      const errJson = await res.json();
      if (errJson?.error) msg = errJson.error;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export interface Cc0ImageResult {
  id: string;
  title: string;
  thumbnail: string;
  url: string;
  creator: string;
  license: string;
  width: number;
  height: number;
}

export async function searchCc0Images(query: string): Promise<Cc0ImageResult[]> {
  const res = await fetch('./api/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'search_cc0', prompt: query }),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.results) ? data.results : [];
}

export async function fetchCc0ImageAsDataUrl(url: string): Promise<string> {
  const res = await fetch('./api/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'search_cc0', prompt: 'proxy', sourceImageDataUrl: url }),
  });
  if (!res.ok) throw new Error('No se pudo importar la imagen libre.');
  const data = await res.json();
  return String(data.dataUrl || '');
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const s = String(reader.result || '');
      const comma = s.indexOf(',');
      resolve(comma >= 0 ? s.slice(comma + 1) : s);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function transcribeAudioChunk(
  file: Blob,
  fileName: string,
  language: UiLang,
  userKeys: UserAiKeys,
  onProgress?: (msg: string) => void
): Promise<{ provider: string; text: string }> {
  if (file.size <= 3.1 * 1024 * 1024) {
    try {
      const audioBase64 = await blobToBase64(file);
      const res = await fetch('./api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: file.type || 'audio/wav',
          fileName,
          language,
          userKeys: { groq: userKeys.groq, gemini: userKeys.gemini },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.text && !data.useBrowserWhisper) {
          return { provider: data.provider || 'cloud-whisper', text: data.text };
        }
      }
    } catch {
      // Fall through cleanly to local browser Whisper
    }
  }

  onProgress?.('Transcribiendo localmente con Whisper gratuito en el navegador…');
  const text = await transcribeAudioInBrowser(file, language, onProgress);
  return { provider: 'browser-whisper', text };
}

export async function transcribeAudioFile(
  file: Blob,
  fileName: string,
  language: UiLang,
  userKeys: UserAiKeys,
  onProgress?: (msg: string) => void
): Promise<{ provider: string; text: string }> {
  return transcribeAudioChunk(file, fileName, language, userKeys, onProgress);
}
