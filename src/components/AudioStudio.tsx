import React, { useRef, useState } from 'react';
import {
  FileAudio,
  Loader2,
  Mic,
  Sparkles,
  Square,
  Upload,
  Wand2,
} from 'lucide-react';
import type { BookChapter, BookProject, LiteraryStyleId, UserAiKeys } from '../types/book';
import { LITERARY_STYLES } from '../lib/kdpSpecs';
import { runAiTask, transcribeAudioFile } from '../lib/aiClient';

interface Props {
  project: BookProject;
  userKeys: UserAiKeys;
  onApplyChapters: (payload: {
    title?: string;
    subtitle?: string;
    synopsis?: string;
    chapters: BookChapter[];
    replaceAll: boolean;
  }) => void;
  onNotify: (msg: string) => void;
}

const SPEECH_LOCALE: Record<string, string> = {
  es: 'es-ES',
  en: 'en-US',
  fr: 'fr-FR',
  pt: 'pt-BR',
};

export const AudioStudio: React.FC<Props> = ({ project, userKeys, onApplyChapters, onNotify }) => {
  const [transcript, setTranscript] = useState('');
  const [style, setStyle] = useState<LiteraryStyleId>(project.literaryStyle);
  const [instruction, setInstruction] = useState('');
  const [replaceAll, setReplaceAll] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [busyMsg, setBusyMsg] = useState('');
  const [providerBadge, setProviderBadge] = useState('');

  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const speechRef = useRef<any>(null);
  const timerRef = useRef<number | null>(null);
  const liveDictationRef = useRef('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      liveDictationRef.current = '';

      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });

        // If Web Speech already produced a solid live transcript, keep it; otherwise run Whisper/Gemini!
        if (liveDictationRef.current.trim().length > 20) {
          setProviderBadge('Dictado en vivo (navegador)');
          onNotify('Grabación transcrita al instante.');
          return;
        }
        await handleTranscribeBlob(blob, 'grabacion-crayon.webm');
      };

      mediaRecRef.current = rec;
      rec.start(500);
      setRecording(true);
      setRecSeconds(0);
      timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);

      // Start live Web Speech API in parallel for instant zero-cost feedback when supported
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const sr = new SpeechRecognition();
        sr.continuous = true;
        sr.interimResults = false;
        sr.lang = SPEECH_LOCALE[project.language] || 'es-ES';
        sr.onresult = (event: any) => {
          let added = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            if (event.results[i].isFinal) {
              added += `${event.results[i][0].transcript} `;
            }
          }
          if (added.trim()) {
            liveDictationRef.current += added;
            setTranscript((prev) => `${prev ? `${prev.trim()} ` : ''}${added.trim()}`);
          }
        };
        sr.onerror = () => {};
        try {
          sr.start();
          speechRef.current = sr;
        } catch {}
      }
    } catch (err: any) {
      onNotify(`No se pudo abrir el micrófono: ${err?.message || 'permiso denegado'}`);
    }
  };

  const stopRecording = () => {
    setRecording(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      speechRef.current?.stop();
    } catch {}
    speechRef.current = null;
    try {
      if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
        mediaRecRef.current.stop();
      }
    } catch {}
  };

  const handleTranscribeBlob = async (blob: Blob, fileName: string) => {
    setBusyMsg('Iniciando transcripción...');
    try {
      const res = await transcribeAudioFile(blob, fileName, project.language, userKeys, (msg) => setBusyMsg(msg));
      setTranscript((prev) => (prev.trim() ? `${prev.trim()}\n\n${res.text}` : res.text));
      setProviderBadge(res.provider);
      onNotify(`Audio transcrito con ${res.provider}.`);
    } catch (err: any) {
      onNotify(err?.message || 'Error transcribiendo el audio.');
    } finally {
      setBusyMsg('');
    }
  };

  const onFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    await handleTranscribeBlob(file, file.name);
  };

  const convertToBookChapters = async () => {
    if (transcript.trim().length < 20) {
      onNotify('Graba, sube un audio o pega un borrador de al menos unas frases primero.');
      return;
    }
    setBusyMsg('Estructurando tu transcripción en capítulos editoriales...');
    try {
      const res = await runAiTask({
        task: 'transcript_to_book',
        text: transcript,
        style: LITERARY_STYLES[style]?.promptHint,
        instruction,
        language: project.language,
        bookTitle: project.title,
        userKeys,
      });

      const data = res.data;
      if (!data || !Array.isArray(data.chapters) || data.chapters.length === 0) {
        throw new Error('La IA no devolvió capítulos estructurados. Intenta de nuevo.');
      }

      const newChapters: BookChapter[] = data.chapters.map((c: any, idx: number) => ({
        id: `ch-audio-${Date.now()}-${idx}`,
        title: String(c.title || `Capítulo ${idx + 1}`),
        subtitle: '',
        html: String(c.html || '<p></p>'),
        startOnRightPage: idx === 0,
      }));

      onApplyChapters({
        title: data.title,
        subtitle: data.subtitle,
        synopsis: data.synopsis,
        chapters: newChapters,
        replaceAll,
      });
      onNotify(`¡Listo! Se crearon ${newChapters.length} capítulos con ${res.provider}.`);
    } catch (err: any) {
      onNotify(err?.message || 'No se pudo convertir la transcripción en capítulos.');
    } finally {
      setBusyMsg('');
    }
  };

  const mm = String(Math.floor(recSeconds / 60)).padStart(2, '0');
  const ss = String(recSeconds % 60).padStart(2, '0');

  return (
    <div className="editor-shell">
      <div className="paper-card">
        <div className="section-title">
          <Mic size={19} color="var(--crayon-blue)" />
          <span>Estudio Audio → Libro</span>
        </div>
        <p className="section-sub">
          Habla tu historia o sube grabaciones de voz (MP3, WAV, M4A, WhatsApp OGG). Crayon las transcribe y las convierte en capítulos editables listos para Amazon KDP.
        </p>

        <div className="audio-grid">
          <div className={`record-zone ${recording ? 'is-recording' : ''}`}>
            {recording ? (
              <>
                <div className="wave-bars" aria-hidden="true">
                  <span /><span /><span /><span /><span />
                </div>
                <strong style={{ fontSize: '1.15rem', fontVariantNumeric: 'tabular-nums' }}>
                  Grabando · {mm}:{ss}
                </strong>
                <button type="button" className="btn btn-primary" onClick={stopRecording}>
                  <Square size={15} /> Detener y transcribir
                </button>
              </>
            ) : (
              <>
                <Mic size={28} color="var(--crayon-blue)" />
                <strong>Dictar o grabar capítulo con voz</strong>
                <p style={{ fontSize: '0.78rem', color: 'var(--ink-soft)' }}>
                  Funciona gratis al instante en el navegador y usa Gemini / Whisper al detener.
                </p>
                <button
                  type="button"
                  className="btn btn-blue"
                  onClick={startRecording}
                  disabled={Boolean(busyMsg)}
                >
                  <Mic size={15} /> Empezar a grabar
                </button>
              </>
            )}
          </div>

          <div className="record-zone">
            <FileAudio size={28} color="var(--crayon-clay)" />
            <strong>Subir audio existente</strong>
            <p style={{ fontSize: '0.78rem', color: 'var(--ink-soft)' }}>
              MP3, WAV, M4A, OGG o WebM. Si no hay clave en nube, corre Whisper gratis local en tu navegador.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              hidden
              onChange={onFileSelect}
            />
            <button
              type="button"
              className="btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={Boolean(busyMsg) || recording}
            >
              <Upload size={15} /> Elegir archivo de audio
            </button>
          </div>
        </div>

        {busyMsg && (
          <div
            style={{
              marginTop: '0.9rem',
              padding: '0.75rem 1rem',
              borderRadius: '12px',
              background: 'var(--crayon-blue-soft)',
              border: '1.5px solid color-mix(in srgb, var(--crayon-blue) 35%, var(--line))',
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
              fontSize: '0.84rem',
              fontWeight: 600,
            }}
          >
            <Loader2 size={16} className="spin" color="var(--crayon-blue)" />
            <span>{busyMsg}</span>
          </div>
        )}
      </div>

      <div className="paper-card">
        <div className="editor-header-row" style={{ marginBottom: '0.65rem' }}>
          <div className="section-title" style={{ marginBottom: 0 }}>
            <Wand2 size={18} color="var(--crayon-gold)" />
            <span>Transcripción y conversión a libro</span>
          </div>
          {providerBadge && (
            <span className="kdp-stat-chip">Motor: <strong>{providerBadge}</strong></span>
          )}
        </div>

        <div className="field" style={{ marginBottom: '0.85rem' }}>
          <label htmlFor="transcriptBox">Texto transcrito (puedes editarlo o pegar cualquier borrador/nota)</label>
          <textarea
            id="transcriptBox"
            className="textarea"
            style={{ minHeight: '180px' }}
            placeholder="Aquí aparecerá tu transcripción... También puedes pegar una entrevista, notas de voz o un borrador suelto."
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
          />
        </div>

        <div className="field-grid" style={{ marginBottom: '0.95rem' }}>
          <div className="field">
            <label htmlFor="audioStyleSelect">Estilo literario del libro</label>
            <select
              id="audioStyleSelect"
              className="select"
              value={style}
              onChange={(e) => setStyle(e.target.value as LiteraryStyleId)}
            >
              {Object.entries(LITERARY_STYLES).map(([id, def]) => (
                <option key={id} value={id}>
                  {def.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="audioInst">Indicación editorial opcional</label>
            <input
              id="audioInst"
              className="input"
              placeholder="Ej.: Divídelo en 3 capítulos con diálogos vivos..."
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
            />
          </div>
        </div>

        <div className="editor-header-row">
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={replaceAll}
              onChange={(e) => setReplaceAll(e.target.checked)}
            />
            <span>Reemplazar capítulos actuales (si está desmarcado, se añaden al libro)</span>
          </label>

          <button
            type="button"
            className="btn btn-primary"
            onClick={convertToBookChapters}
            disabled={Boolean(busyMsg) || transcript.trim().length < 20}
          >
            <Sparkles size={16} /> Convertir en capítulos de libro
          </button>
        </div>
      </div>
    </div>
  );
};
