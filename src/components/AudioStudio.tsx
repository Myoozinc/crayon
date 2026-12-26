import React, { useRef, useState } from 'react';
import { ArrowRight, Loader2, Mic, Square, Upload } from 'lucide-react';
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
  const [showExtra, setShowExtra] = useState(false);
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

        if (liveDictationRef.current.trim().length > 20) {
          setProviderBadge('Dictado directo');
          onNotify('Grabación transcrita.');
          return;
        }
        await handleTranscribeBlob(blob, 'grabacion-crayon.webm');
      };

      mediaRecRef.current = rec;
      rec.start(500);
      setRecording(true);
      setRecSeconds(0);
      timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);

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
    setBusyMsg('Transcribiendo audio…');
    try {
      const res = await transcribeAudioFile(blob, fileName, project.language, userKeys, (msg) => setBusyMsg(msg));
      setTranscript((prev) => (prev.trim() ? `${prev.trim()}\n\n${res.text}` : res.text));
      setProviderBadge(res.provider);
      onNotify('Audio transcrito.');
    } catch (err: any) {
      onNotify(err?.message || 'No se pudo transcribir el audio.');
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
      onNotify('Graba, sube un audio o pega un texto antes de continuar.');
      return;
    }
    setBusyMsg('Convirtiendo en capítulos…');
    try {
      const res = await runAiTask({
        task: 'transcript_to_book',
        text: transcript,
        style: LITERARY_STYLES[style]?.promptHint,
        instruction: instruction || undefined,
        language: project.language,
        bookTitle: project.title,
        userKeys,
      });

      const data = res.data;
      if (!data || !Array.isArray(data.chapters) || data.chapters.length === 0) {
        throw new Error('No se pudieron estructurar capítulos. Inténtalo de nuevo.');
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
      onNotify(`${newChapters.length} capítulos creados en tu manuscrito.`);
    } catch (err: any) {
      onNotify(err?.message || 'Error al estructurar capítulos.');
    } finally {
      setBusyMsg('');
    }
  };

  const mm = String(Math.floor(recSeconds / 60)).padStart(2, '0');
  const ss = String(recSeconds % 60).padStart(2, '0');

  return (
    <div className="cr-canvas">
      <div className="cr-page-intro">
        <h1>De tu voz a capítulos</h1>
        <p>
          Graba directamente o sube una nota de voz. Crayon transcribe tus palabras y las convierte en capítulos editables.
        </p>
      </div>

      {/* Focal Minimalist Recorder Card */}
      <div className="cr-card cr-voice-stage">
        <div className={`cr-mic-ring-wrap ${recording ? 'is-recording' : ''}`}>
          <span className="cr-mic-ring" aria-hidden="true" />
          <span className="cr-mic-ring" aria-hidden="true" />
          <button
            type="button"
            className={`cr-mic-btn ${recording ? 'is-recording' : ''}`}
            onClick={recording ? stopRecording : startRecording}
            disabled={Boolean(busyMsg)}
            aria-label={recording ? 'Detener grabación' : 'Comenzar grabación'}
          >
            {recording ? <Square size={24} fill="currentColor" /> : <Mic size={28} />}
          </button>
        </div>

        {recording ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
            <div className="cr-wave-minimal" aria-hidden="true">
              <span /><span /><span /><span /><span />
            </div>
            <span style={{ fontSize: '0.9rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              Grabando · {mm}:{ss}
            </span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.95rem', fontWeight: 600 }}>Pulsa para hablar tu historia</span>
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
              Transcripción instantánea en tu idioma ({project.language.toUpperCase()})
            </span>
          </div>
        )}

        {busyMsg ? (
          <div className="cr-status-line">
            <Loader2 size={14} className="spin" />
            <span>{busyMsg}</span>
          </div>
        ) : (
          !recording && (
            <>
              <input ref={fileInputRef} type="file" accept="audio/*" hidden onChange={onFileSelect} />
              <button
                type="button"
                className="cr-voice-upload"
                onClick={() => fileInputRef.current?.click()}
                style={{ background: 'transparent' }}
              >
                <Upload size={14} /> o sube un archivo de audio (MP3, WAV, M4A, WhatsApp)
              </button>
            </>
          )
        )}
      </div>

      {/* Clean Notebook Transcript Sheet */}
      <div className="cr-card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <span className="cr-sheet-eyebrow">Texto transcrito</span>
          {providerBadge && (
            <span style={{ fontSize: '0.72rem', color: 'var(--ink-3)' }}>{providerBadge}</span>
          )}
        </div>

        <textarea
          aria-label="Texto transcrito"
          className="cr-notebook-textarea"
          placeholder="Aquí aparecerá tu transcripción en tiempo real. También puedes pegar notas, una entrevista o cualquier borrador…"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
        />

        {showExtra && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', paddingTop: '0.75rem', borderTop: '1px solid var(--hairline)' }}>
            <input
              className="cr-input"
              placeholder="Indicación opcional (ej.: divídelo en 3 capítulos con diálogos vivos)…"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
            />
            <label className="cr-quiet-toggle">
              <input
                type="checkbox"
                checked={replaceAll}
                onChange={(e) => setReplaceAll(e.target.checked)}
              />
              <span>Reemplazar los capítulos actuales en lugar de añadirlos al final</span>
            </label>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            paddingTop: '0.85rem',
            borderTop: '1px solid var(--hairline)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <select
              aria-label="Estilo literario"
              className="cr-select"
              style={{ width: 'auto', borderRadius: '999px', padding: '0.42rem 0.85rem', fontSize: '0.78rem' }}
              value={style}
              onChange={(e) => setStyle(e.target.value as LiteraryStyleId)}
            >
              {Object.entries(LITERARY_STYLES).map(([id, def]) => (
                <option key={id} value={id}>
                  {def.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="cr-btn cr-btn-ghost cr-btn-sm"
              onClick={() => setShowExtra((s) => !s)}
            >
              {showExtra ? 'Ocultar ajustes' : '+ Opciones'}
            </button>
          </div>

          <button
            type="button"
            className="cr-btn cr-btn-crayon"
            onClick={convertToBookChapters}
            disabled={Boolean(busyMsg) || transcript.trim().length < 20}
          >
            <span>Convertir en capítulos</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
