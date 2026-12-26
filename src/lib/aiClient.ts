import type { UiLang, UserAiKeys } from '../types/book';
import { transcribeAudioInBrowser } from './browserWhisper';

export interface AiEditParams {
  task:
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

export async function runAiTask(params: AiEditParams): Promise<{ provider: string; result?: string; data?: any }> {
  const res = await fetch('./api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error IA (${res.status}): ${errText.slice(0, 180)}`);
  }
  return res.json();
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
    const errText = await res.text();
    throw new Error(`Error generando imagen (${res.status}): ${errText.slice(0, 180)}`);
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
  // Keep serverless payload comfortably under Vercel's 4.5 MB body limit (~3.2 MB binary = ~4.2 MB base64)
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
