import type { UiLang } from '../types/book';

let cachedTranscriber: any = null;

const LANG_NAME: Record<UiLang, string> = {
  es: 'spanish',
  en: 'english',
  fr: 'french',
  pt: 'portuguese',
};

async function decodeTo16kMonoFloat32(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const ctx = new AudioCtx({ sampleRate: 16000 });
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    if (decoded.sampleRate === 16000 && decoded.numberOfChannels === 1) {
      return decoded.getChannelData(0);
    }
    const targetLength = Math.ceil(decoded.duration * 16000);
    const offline = new OfflineAudioContext(1, targetLength, 16000);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function transcribeAudioInBrowser(
  blob: Blob,
  language: UiLang,
  onProgress?: (status: string) => void
): Promise<string> {
  onProgress?.('Decodificando audio a 16 kHz...');
  const pcm = await decodeTo16kMonoFloat32(blob);

  if (!cachedTranscriber) {
    onProgress?.('Descargando modelo Whisper gratuito (Xenova/whisper-tiny)...');
    const transformers = await import('@huggingface/transformers');
    transformers.env.allowLocalModels = false;
    cachedTranscriber = await transformers.pipeline(
      'automatic-speech-recognition',
      'Xenova/whisper-tiny',
      {
        dtype: 'q8',
        progress_callback: (info: any) => {
          if (info?.status === 'progress' && typeof info.progress === 'number') {
            onProgress?.(`Descargando Whisper local: ${Math.round(info.progress)}%`);
          }
        },
      }
    );
  }

  onProgress?.('Transcribiendo audio localmente en tu dispositivo...');
  const out = await cachedTranscriber(pcm, {
    language: LANG_NAME[language] || 'spanish',
    task: 'transcribe',
    chunk_length_s: 30,
    stride_length_s: 5,
  });

  const text = (Array.isArray(out) ? out.map((x: any) => x.text).join(' ') : out?.text || '').trim();
  if (!text) {
    throw new Error('No se detectó voz clara en el audio.');
  }
  return text;
}
