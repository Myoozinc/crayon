import JSZip from 'jszip';
import type { BookSourceItem, SourceKind, UiLang, UserAiKeys } from '../types/book';
import { blobToBase64, transcribeAudioChunk } from './aiClient';

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function detectSourceKind(file: File): SourceKind {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|tiff?|heic)$/i.test(name)) return 'image';
  if (type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(name)) return 'video';
  if (type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|oga|opus|flac|aac|wma)$/i.test(name)) return 'audio';
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (/\.(docx|epub|odt)$/i.test(name)) return 'doc';
  return 'text';
}

function countPlainWords(txt: string): number {
  const clean = txt.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

// ============================================================================
// 1. PDF Extraction (Heavy multi-page PDFs locally via pdfjs-dist)
// ============================================================================
async function extractPdfText(file: File, onProgress?: (msg: string) => void): Promise<{ text: string; meta: string }> {
  onProgress?.('Cargando lector de PDF…');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const total = doc.numPages;
  const pages: string[] = [];

  for (let p = 1; p <= total; p++) {
    if (p === 1 || p % 4 === 0 || p === total) {
      onProgress?.(`Extrayendo PDF (${p} / ${total} páginas)…`);
    }
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const lines = content.items
      .map((item: any) => (typeof item.str === 'string' ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (lines) pages.push(lines);
  }

  return {
    text: pages.join('\n\n'),
    meta: `${total} páginas PDF`,
  };
}

// ============================================================================
// 2. DOCX / EPUB / ODT Extraction via JSZip (Zero server limits!)
// ============================================================================
async function extractZipDocument(file: File, onProgress?: (msg: string) => void): Promise<{ text: string; meta: string }> {
  onProgress?.('Extrayendo texto del documento…');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.docx')) {
    const docXml = await zip.file('word/document.xml')?.async('string');
    if (!docXml) throw new Error('No se encontró contenido legible en el archivo .docx.');
    const xml = new DOMParser().parseFromString(docXml, 'application/xml');
    const paras = Array.from(xml.getElementsByTagName('w:p'))
      .map((p) =>
        Array.from(p.getElementsByTagName('w:t'))
          .map((t) => t.textContent || '')
          .join('')
          .trim()
      )
      .filter(Boolean);
    return { text: paras.join('\n\n'), meta: `${paras.length} párrafos Word` };
  }

  if (lower.endsWith('.epub')) {
    const xhtmlFiles = Object.keys(zip.files)
      .filter((k) => /\.(xhtml|html|htm)$/i.test(k) && !k.toLowerCase().includes('nav'))
      .sort();
    const parts: string[] = [];
    for (const k of xhtmlFiles) {
      const raw = await zip.file(k)?.async('string');
      if (!raw) continue;
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      const txt = (doc.body?.textContent || '').replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (txt.length > 20) parts.push(txt);
    }
    return { text: parts.join('\n\n'), meta: `${parts.length} secciones EPUB` };
  }

  // ODT fallback
  const contentXml = await zip.file('content.xml')?.async('string');
  if (contentXml) {
    const plain = contentXml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return { text: plain, meta: 'Documento ODT' };
  }
  throw new Error('Formato de documento no compatible.');
}

// ============================================================================
// 3. Image OCR (Gemini Vision OCR -> Tesseract.js in-browser fallback)
// ============================================================================
async function fileToResizedJpegDataUrl(file: File, maxDim = 1800): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const orig = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(orig);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      };
      img.onerror = () => resolve(orig);
      img.src = orig;
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

const TESS_LANG: Record<UiLang, string> = {
  es: 'spa',
  en: 'eng',
  fr: 'fra',
  pt: 'por',
};

async function extractImageOcr(
  file: File,
  language: UiLang,
  userKeys: UserAiKeys,
  onProgress?: (msg: string) => void
): Promise<{ text: string; provider: string; previewDataUrl: string }> {
  onProgress?.('Preparando imagen para lectura OCR…');
  const previewDataUrl = await fileToResizedJpegDataUrl(file, 1600);
  const comma = previewDataUrl.indexOf(',');
  const imageBase64 = comma >= 0 ? previewDataUrl.slice(comma + 1) : previewDataUrl;

  // Try fast Gemini Vision OCR first (excellent for handwriting & complex layouts)
  try {
    onProgress?.('Analizando texto e información de la imagen…');
    const res = await fetch('./api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64,
        mimeType: 'image/jpeg',
        language,
        describeVisualIfNoText: true,
        userKeys: { gemini: userKeys.gemini },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.text && !data.useBrowserOcr) {
        return { text: data.text, provider: data.provider || 'gemini-vision', previewDataUrl };
      }
    }
  } catch {
    // Fall back to local Tesseract.js OCR
  }

  // Zero-cost open-source Tesseract.js OCR directly in the browser!
  onProgress?.('Leyendo texto de la imagen con OCR local (Tesseract)…');
  const Tesseract = await import('tesseract.js');
  const tessLang = TESS_LANG[language] || 'spa';
  const result = await Tesseract.recognize(previewDataUrl, tessLang, {
    logger: (m: any) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(`Transcribiendo imagen OCR (${Math.round(m.progress * 100)}%)…`);
      }
    },
  });
  const text = (result?.data?.text || '').replace(/\n{3,}/g, '\n\n').trim();
  return {
    text: text || `[Imagen añadida sin texto detectable: ${file.name}]`,
    provider: 'tesseract-ocr',
    previewDataUrl,
  };
}

// ============================================================================
// 4. Heavy Audio & Video Chunked Extraction (16kHz Mono WAV chunks < 2.2 MB!)
// ============================================================================
function encodePcm16MonoWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

async function decodeMediaTo16kMono(file: File, onProgress?: (msg: string) => void): Promise<Float32Array> {
  onProgress?.(`Extrayendo pista de audio (${formatFileSize(file.size)})…`);
  const arr = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    const targetRate = 16000;
    const targetLength = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, targetLength, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    ctx.close().catch(() => {});
  }
}

async function captureVideoThumbnail(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = url;
    const cleanup = () => URL.revokeObjectURL(url);
    video.onloadeddata = () => {
      video.currentTime = Math.min(1.5, (video.duration || 2) / 3);
    };
    video.onseeked = () => {
      try {
        const w = Math.min(640, video.videoWidth || 640);
        const h = Math.round(w * ((video.videoHeight || 360) / (video.videoWidth || 640)));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(video, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        cleanup();
        resolve(dataUrl);
      } catch {
        cleanup();
        resolve(undefined);
      }
    };
    video.onerror = () => {
      cleanup();
      resolve(undefined);
    };
    setTimeout(() => {
      cleanup();
      resolve(undefined);
    }, 4500);
  });
}

async function extractAudioOrVideo(
  file: File,
  kind: 'audio' | 'video',
  language: UiLang,
  userKeys: UserAiKeys,
  onProgress?: (msg: string) => void
): Promise<{ text: string; provider: string; meta: string; previewDataUrl?: string }> {
  const previewDataUrl = kind === 'video' ? await captureVideoThumbnail(file) : undefined;

  // Small audio file (< 3 MB): transcribe directly without re-encoding
  if (kind === 'audio' && file.size <= 3 * 1024 * 1024) {
    const res = await transcribeAudioChunk(file, file.name, language, userKeys, onProgress);
    return {
      text: res.text,
      provider: res.provider,
      meta: `Audio · ${formatFileSize(file.size)}`,
    };
  }

  // Heavy audio OR video file: decode locally in browser -> 16kHz mono WAV chunks (~65s ≈ 2.08 MB each)
  try {
    const pcm = await decodeMediaTo16kMono(file, onProgress);
    const totalSec = Math.round(pcm.length / 16000);
    const chunkSamples = 16000 * 65; // ~2.08 MB WAV per chunk — safely under Vercel 4.5MB limit!
    const totalChunks = Math.max(1, Math.ceil(pcm.length / chunkSamples));
    const transcripts: string[] = [];
    let lastProvider = 'whisper';

    for (let i = 0; i < totalChunks; i++) {
      const start = i * chunkSamples;
      const end = Math.min(pcm.length, start + chunkSamples);
      const slice = pcm.subarray(start, end);
      const wavBlob = encodePcm16MonoWav(slice, 16000);
      onProgress?.(
        totalChunks > 1
          ? `Transcribiendo ${kind === 'video' ? 'video' : 'audio'} (segmento ${i + 1} / ${totalChunks})…`
          : `Transcribiendo pista de audio (${totalSec}s)…`
      );
      const res = await transcribeAudioChunk(
        wavBlob,
        `${file.name}-part-${i + 1}.wav`,
        language,
        userKeys,
        (sub) => onProgress?.(totalChunks > 1 ? `[${i + 1}/${totalChunks}] ${sub}` : sub)
      );
      lastProvider = res.provider;
      if (res.text.trim()) transcripts.push(res.text.trim());
    }

    const mins = Math.floor(totalSec / 60);
    const secs = String(totalSec % 60).padStart(2, '0');
    return {
      text: transcripts.join('\n\n'),
      provider: lastProvider,
      meta: `${kind === 'video' ? 'Video' : 'Audio'} · ${mins}:${secs} · ${formatFileSize(file.size)}`,
      previewDataUrl,
    };
  } catch (err: any) {
    // Graceful fallback: if video codec wasn't decodable by AudioContext, try OCR on captured frame
    if (kind === 'video' && previewDataUrl) {
      const b64 = previewDataUrl.split(',')[1] || '';
      try {
        const ocrRes = await fetch('./api/ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: b64,
            mimeType: 'image/jpeg',
            language,
            describeVisualIfNoText: true,
            userKeys: { gemini: userKeys.gemini },
          }),
        });
        if (ocrRes.ok) {
          const data = await ocrRes.json();
          if (data.text) {
            return {
              text: data.text,
              provider: 'video-frame-vision',
              meta: `Video · ${formatFileSize(file.size)}`,
              previewDataUrl,
            };
          }
        }
      } catch {}
    }
    throw new Error(
      `No se pudo decodificar el audio de "${file.name}" (${err?.message || 'códec no soportado'}). Prueba convertir a MP4/MP3/WAV.`
    );
  }
}

// ============================================================================
// Master Universal File Ingestor
// ============================================================================
export async function ingestUniversalFile(
  file: File,
  language: UiLang,
  userKeys: UserAiKeys,
  onProgress?: (msg: string) => void
): Promise<BookSourceItem> {
  const kind = detectSourceKind(file);
  let extractedText = '';
  let provider = 'local';
  let meta = formatFileSize(file.size);
  let previewDataUrl: string | undefined;

  if (kind === 'pdf') {
    const r = await extractPdfText(file, onProgress);
    extractedText = r.text;
    provider = 'pdfjs';
    meta = `${r.meta} · ${formatFileSize(file.size)}`;
  } else if (kind === 'doc') {
    const r = await extractZipDocument(file, onProgress);
    extractedText = r.text;
    provider = 'document-parser';
    meta = `${r.meta} · ${formatFileSize(file.size)}`;
  } else if (kind === 'image') {
    const r = await extractImageOcr(file, language, userKeys, onProgress);
    extractedText = r.text;
    provider = r.provider;
    previewDataUrl = r.previewDataUrl;
    meta = `Imagen OCR · ${formatFileSize(file.size)}`;
  } else if (kind === 'audio' || kind === 'video') {
    const r = await extractAudioOrVideo(file, kind, language, userKeys, onProgress);
    extractedText = r.text;
    provider = r.provider;
    meta = r.meta;
    previewDataUrl = r.previewDataUrl;
  } else {
    onProgress?.('Leyendo archivo de texto…');
    const raw = await file.text();
    if (file.name.toLowerCase().endsWith('.html') || file.name.toLowerCase().endsWith('.htm')) {
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      extractedText = (doc.body?.textContent || raw).trim();
    } else if (file.name.toLowerCase().endsWith('.rtf')) {
      extractedText = raw.replace(/\\[a-z]+\d* ?|[{}]/g, '').replace(/\s+/g, ' ').trim();
    } else {
      extractedText = raw.trim();
    }
    provider = 'text-reader';
    meta = `Texto · ${formatFileSize(file.size)}`;
  }

  return {
    id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    kind,
    sizeBytes: file.size,
    extractedText,
    wordCount: countPlainWords(extractedText),
    provider,
    previewDataUrl,
    meta,
    createdAt: Date.now(),
  };
}

export function combineAllSourcesText(sources: BookSourceItem[]): string {
  return sources
    .map((s, idx) => `--- FUENTE ${idx + 1}: ${s.name} (${s.kind.toUpperCase()}) ---\n${s.extractedText}`)
    .join('\n\n');
}

// Keep unused export check satisfied
export { blobToBase64 };
