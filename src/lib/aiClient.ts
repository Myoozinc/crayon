import type { UiLang, UserAiKeys } from '../types/book';
import { transcribeAudioInBrowser } from './browserWhisper';

export interface AiEditParams {
  task:
    | 'transcript_to_book'
    | 'improve_style'
    | 'extend_scene'
    | 'rewrite_style'
    | 'regenerate'
    | 'suggest_image_prompt'
    | 'generate_synopsis'
    | 'custom';
  text: string;
  instruction?: string;
  style?: string;
  language: UiLang;
  bookTitle?: string;
  chapterTitle?: string;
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
  userKeys: UserAiKeys;
}): Promise<{ provider: string; dataUrl: string; width: number; height: number; seed: number }> {
  const res = await fetch('./api/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: params.prompt,
      width: params.width,
      height: params.height,
      style: params.style,
      seed: params.seed,
      userKeys: { hf: params.userKeys.hf },
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error generando imagen (${res.status}): ${errText.slice(0, 180)}`);
  }
  return res.json();
}

async function blobToBase64(blob: Blob): Promise<string> {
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

export async function transcribeAudioFile(
  file: Blob,
  fileName: string,
  language: UiLang,
  userKeys: UserAiKeys,
  onProgress?: (msg: string) => void
): Promise<{ provider: string; text: string }> {
  // Files under 14MB can try server Whisper/Gemini if key configured; otherwise go straight to local browser Whisper
  if (file.size <= 14 * 1024 * 1024) {
    try {
      onProgress?.('Enviando audio al motor de transcripción...');
      const audioBase64 = await blobToBase64(file);
      const res = await fetch('./api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: file.type || 'audio/webm',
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
      // Fallback cleanly to in-browser Whisper
    }
  }

  onProgress?.('Cargando Whisper gratuito en tu navegador (solo la primera vez)...');
  const text = await transcribeAudioInBrowser(file, language, onProgress);
  return { provider: 'browser-whisper-free', text };
}
