import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  ImagePlus,
  Loader2,
  Mic,
  Plus,
  ScanText,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BookAsset, BookProject, BookSourceItem, SourceAnalysis, UserAiKeys } from '../types/book';
import { combineAllSourcesText, formatFileSize, ingestUniversalFile } from '../lib/ingestFile';
import { runAiTask, transcribeAudioChunk } from '../lib/aiClient';

interface Props {
  project: BookProject;
  userKeys: UserAiKeys;
  onAddSources: (items: BookSourceItem[]) => void;
  onUpdateSourceText: (id: string, text: string) => void;
  onRemoveSource: (id: string) => void;
  onSaveAnalysis: (analysis: SourceAnalysis) => void;
  onAddAsset: (asset: BookAsset) => void;
  onContinueToDesign: () => void;
  onNotify: (msg: string) => void;
}

const SPEECH_LOCALE: Record<string, string> = {
  es: 'es-ES',
  en: 'en-US',
  fr: 'fr-FR',
  pt: 'pt-BR',
};

const KIND_LABEL: Record<BookSourceItem['kind'], string> = {
  text: 'Texto',
  pdf: 'PDF',
  doc: 'Documento',
  image: 'Imagen OCR',
  audio: 'Audio',
  video: 'Video',
};

export const CaptureHub: React.FC<Props> = ({
  project,
  userKeys,
  onAddSources,
  onUpdateSourceText,
  onRemoveSource,
  onSaveAnalysis,
  onAddAsset,
  onContinueToDesign,
  onNotify,
}) => {
  const [dragOver, setDragOver] = useState(false);
  const [busyMsg, setBusyMsg] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [quickNote, setQuickNote] = useState('');
  const [showNoteBox, setShowNoteBox] = useState(false);

  // Live voice recording state
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const speechRef = useRef<any>(null);
  const timerRef = useRef<number | null>(null);
  const liveDictationRef = useRef('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalWords = project.sources.reduce((sum, s) => sum + s.wordCount, 0);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    const added: BookSourceItem[] = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const prefix = files.length > 1 ? `(${i + 1}/${files.length}) ` : '';
      setBusyMsg(`${prefix}Procesando ${f.name}…`);
      try {
        const item = await ingestUniversalFile(f, project.language, userKeys, (msg) =>
          setBusyMsg(`${prefix}${msg}`)
        );
        added.push(item);
      } catch (err: any) {
        onNotify(err?.message || `No se pudo leer ${f.name}.`);
      }
    }

    setBusyMsg('');
    if (added.length > 0) {
      onAddSources(added);
      onNotify(
        added.length === 1
          ? `«${added[0].name}» añadido (${added[0].wordCount.toLocaleString()} palabras extraídas).`
          : `${added.length} archivos procesados y listos para analizar.`
      );
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      handleFiles(e.dataTransfer.files);
    } else {
      const droppedText = e.dataTransfer.getData('text/plain');
      if (droppedText?.trim()) {
        addTextNote(droppedText.trim());
      }
    }
  };

  const addTextNote = (rawText?: string) => {
    const content = (rawText ?? quickNote).trim();
    if (!content) return;
    const wc = content.split(/\s+/).filter(Boolean).length;
    const firstLine = content.split('\n')[0].slice(0, 38) || 'Nota de texto';
    const item: BookSourceItem = {
      id: `src-txt-${Date.now()}`,
      name: firstLine,
      kind: 'text',
      sizeBytes: new Blob([content]).size,
      extractedText: content,
      wordCount: wc,
      provider: 'manual',
      meta: `Nota directa · ${wc} pal.`,
      createdAt: Date.now(),
    };
    onAddSources([item]);
    setQuickNote('');
    setShowNoteBox(false);
    onNotify('Texto añadido a tus fuentes originales.');
  };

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

        let text = liveDictationRef.current.trim();
        let provider = 'dictado-directo';
        if (text.length < 15) {
          setBusyMsg('Transcribiendo nota de voz…');
          try {
            const res = await transcribeAudioChunk(blob, 'nota-voz.webm', project.language, userKeys, (m) =>
              setBusyMsg(m)
            );
            text = res.text;
            provider = res.provider;
          } catch (err: any) {
            onNotify(err?.message || 'Error al transcribir la grabación.');
          } finally {
            setBusyMsg('');
          }
        }
        if (text) {
          const wc = text.split(/\s+/).filter(Boolean).length;
          onAddSources([
            {
              id: `src-mic-${Date.now()}`,
              name: `Grabación de voz (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
              kind: 'audio',
              sizeBytes: blob.size,
              extractedText: text,
              wordCount: wc,
              provider,
              meta: `Micrófono · ${wc} pal.`,
              createdAt: Date.now(),
            },
          ]);
          onNotify(`Voz capturada (${wc} palabras).`);
        }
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
            if (event.results[i].isFinal) added += `${event.results[i][0].transcript} `;
          }
          if (added.trim()) liveDictationRef.current += added;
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

  const runDeepAnalysis = async () => {
    const combined = combineAllSourcesText(project.sources);
    if (combined.trim().length < 25) {
      onNotify('Agrega al menos un texto, archivo, imagen, audio o video antes de analizar.');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await runAiTask({
        task: 'analyze_sources',
        text: combined,
        language: project.language,
        userKeys,
      });
      const d = res.data;
      if (!d || !d.summary) throw new Error('No se pudo generar el análisis.');
      onSaveAnalysis({
        summary: String(d.summary),
        themes: Array.isArray(d.themes) ? d.themes.map(String).slice(0, 6) : [],
        charactersOrConcepts: Array.isArray(d.charactersOrConcepts)
          ? d.charactersOrConcepts.map(String).slice(0, 6)
          : [],
        suggestedTitle: d.suggestedTitle ? String(d.suggestedTitle) : undefined,
        suggestedSubtitle: d.suggestedSubtitle ? String(d.suggestedSubtitle) : undefined,
        suggestedGenre: d.suggestedGenre,
        suggestedAudience: d.suggestedAudience,
        suggestedPages: Number(d.suggestedPages) || undefined,
        toneDetected: d.toneDetected ? String(d.toneDetected) : undefined,
        analyzedAt: Date.now(),
      });
      onNotify('Análisis editorial completado.');
    } catch (err: any) {
      onNotify(err?.message || 'Error al analizar las fuentes.');
    } finally {
      setAnalyzing(false);
    }
  };

  const saveSourceImageToGallery = (src: BookSourceItem) => {
    if (!src.previewDataUrl) return;
    const img = new Image();
    img.onload = () => {
      onAddAsset({
        id: `asset-src-${Date.now()}`,
        name: src.name,
        dataUrl: src.previewDataUrl!,
        width: img.naturalWidth || 1000,
        height: img.naturalHeight || 1000,
        watermarkFree: true,
        provider: 'archivo-propio',
        createdAt: Date.now(),
      });
      onNotify(`«${src.name}» guardada en la galería del libro.`);
    };
    img.src = src.previewDataUrl;
  };

  const renderKindIcon = (kind: BookSourceItem['kind']) => {
    if (kind === 'audio') return <FileAudio size={16} />;
    if (kind === 'video') return <FileVideo size={16} />;
    if (kind === 'image') return <FileImage size={16} />;
    return <FileText size={16} />;
  };

  const mm = String(Math.floor(recSeconds / 60)).padStart(2, '0');
  const ss = String(recSeconds % 60).padStart(2, '0');

  return (
    <div className="cr-canvas">
      <div className="cr-page-intro">
        <h1>Reúne tu material</h1>
        <p>
          Arrastra cualquier archivo —texto, PDF, Word, fotos con texto, notas de voz o videos largos— o habla directamente. Crayon extrae y analiza todo para dar vida a tu libro.
        </p>
      </div>

      {/* Universal Minimalist Dropzone */}
      <div
        className={`cr-dropzone ${dragOver ? 'is-dragover' : ''} ${recording ? 'is-recording' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".txt,.md,.rtf,.html,.pdf,.docx,.epub,image/*,audio/*,video/*"
          hidden
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {recording ? (
          <div className="cr-dropzone-inner">
            <div className="cr-mic-ring-wrap is-recording">
              <span className="cr-mic-ring" />
              <span className="cr-mic-ring" />
              <button type="button" className="cr-mic-btn is-recording" onClick={stopRecording}>
                <Square size={22} fill="currentColor" />
              </button>
            </div>
            <div className="cr-wave-minimal" aria-hidden="true">
              <span /><span /><span /><span /><span />
            </div>
            <div style={{ fontSize: '0.92rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              Escuchando · {mm}:{ss}
            </div>
            <span style={{ fontSize: '0.77rem', color: 'var(--ink-3)' }}>Pulsa el botón para detener y transcribir</span>
          </div>
        ) : (
          <div className="cr-dropzone-inner">
            <div className="cr-dropzone-icon" aria-hidden="true">
              <Upload size={22} />
            </div>
            <div className="cr-dropzone-title">
              Arrastra tus archivos aquí
            </div>
            <p className="cr-dropzone-sub">
              PDF · Word · EPUB · Texto · Imágenes (OCR) · Audio · Video pesado
            </p>

            <div className="cr-dropzone-actions">
              <button
                type="button"
                className="cr-btn cr-btn-ink"
                disabled={Boolean(busyMsg)}
                onClick={() => fileInputRef.current?.click()}
              >
                <Plus size={14} /> Elegir archivos
              </button>

              <button
                type="button"
                className="cr-btn"
                disabled={Boolean(busyMsg)}
                onClick={startRecording}
              >
                <Mic size={14} /> Grabar voz
              </button>

              <button
                type="button"
                className="cr-btn cr-btn-ghost"
                onClick={() => setShowNoteBox((v) => !v)}
              >
                <ScanText size={14} /> Pegar texto
              </button>
            </div>
          </div>
        )}

        {busyMsg && (
          <div className="cr-status-line" style={{ marginTop: '0.9rem' }}>
            <Loader2 size={14} className="spin" />
            <span>{busyMsg}</span>
          </div>
        )}
      </div>

      {/* Optional Inline Note Box */}
      {showNoteBox && (
        <div className="cr-card cr-stage-enter" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <span className="cr-sheet-eyebrow">Escribir o pegar texto libre</span>
          <textarea
            autoFocus
            className="cr-notebook-textarea"
            style={{ minHeight: '140px' }}
            placeholder="Pega aquí apuntes, capítulos sueltos, entrevistas, ideas o un borrador…"
            value={quickNote}
            onChange={(e) => setQuickNote(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" className="cr-btn cr-btn-ghost cr-btn-sm" onClick={() => setShowNoteBox(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="cr-btn cr-btn-crayon cr-btn-sm"
              disabled={!quickNote.trim()}
              onClick={() => addTextNote()}
            >
              Añadir a fuentes
            </button>
          </div>
        </div>
      )}

      {/* Captured Sources Tray */}
      {project.sources.length > 0 && (
        <div className="cr-card" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <span className="cr-sheet-eyebrow">
                Material capturado · {project.sources.length} {project.sources.length === 1 ? 'fuente' : 'fuentes'}
              </span>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-2)', marginTop: '0.15rem' }}>
                {totalWords.toLocaleString()} palabras extraídas · Conservado intacto para regenerar capítulos en cualquier momento
              </div>
            </div>

            <button
              type="button"
              className="cr-btn cr-btn-sm"
              disabled={analyzing || totalWords < 10}
              onClick={runDeepAnalysis}
            >
              {analyzing ? <Loader2 size={13} className="spin" /> : null}
              <span>{analyzing ? 'Analizando…' : project.sourceAnalysis ? 'Re-analizar' : 'Analizar material'}</span>
            </button>
          </div>

          <div className="cr-source-list">
            {project.sources.map((src) => {
              const expanded = expandedId === src.id;
              return (
                <div className="cr-source-item" key={src.id}>
                  <div className="cr-source-row">
                    {src.previewDataUrl ? (
                      <img src={src.previewDataUrl} alt="" className="cr-source-thumb" />
                    ) : (
                      <div className="cr-source-icon">{renderKindIcon(src.kind)}</div>
                    )}

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="cr-source-name">{src.name}</div>
                      <div className="cr-source-meta">
                        {KIND_LABEL[src.kind]} · {src.wordCount.toLocaleString()} pal. · {src.meta || formatFileSize(src.sizeBytes)}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                      {src.kind === 'image' && src.previewDataUrl && (
                        <button
                          type="button"
                          className="cr-icon-btn"
                          title="Guardar esta imagen para ilustrar el libro"
                          onClick={() => saveSourceImageToGallery(src)}
                        >
                          <ImagePlus size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="cr-icon-btn"
                        title="Ver o editar texto extraído"
                        onClick={() => setExpandedId(expanded ? null : src.id)}
                      >
                        {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      <button
                        type="button"
                        className="cr-icon-btn"
                        title="Eliminar fuente"
                        onClick={() => onRemoveSource(src.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="cr-source-drawer">
                      <div style={{ fontSize: '0.7rem', color: 'var(--ink-3)', marginBottom: '0.35rem' }}>
                        Texto original extraído (editable)
                      </div>
                      <textarea
                        className="cr-textarea"
                        style={{ minHeight: '130px', fontSize: '0.82rem' }}
                        value={src.extractedText}
                        onChange={(e) => onUpdateSourceText(src.id, e.target.value)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Editorial Analysis Result Card */}
      {project.sourceAnalysis && (
        <div className="cr-card cr-analysis-card cr-stage-enter">
          <div className="cr-sheet-eyebrow" style={{ marginBottom: '0.5rem' }}>Análisis editorial</div>
          <p style={{ fontSize: '0.94rem', lineHeight: 1.65, color: 'var(--ink)', marginBottom: '1rem' }}>
            {project.sourceAnalysis.summary}
          </p>

          <div className="cr-analysis-meta-grid">
            {project.sourceAnalysis.themes.length > 0 && (
              <div>
                <div className="cr-rail-book-label" style={{ marginBottom: '0.35rem' }}>Temas detectados</div>
                <div className="cr-style-pills">
                  {project.sourceAnalysis.themes.map((t, i) => (
                    <span className="cr-tag-quiet" key={i}>{t}</span>
                  ))}
                </div>
              </div>
            )}

            {project.sourceAnalysis.charactersOrConcepts.length > 0 && (
              <div>
                <div className="cr-rail-book-label" style={{ marginBottom: '0.35rem' }}>Elementos clave</div>
                <div className="cr-style-pills">
                  {project.sourceAnalysis.charactersOrConcepts.map((c, i) => (
                    <span className="cr-tag-quiet" key={i}>{c}</span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {project.sourceAnalysis.toneDetected && (
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-2)', marginTop: '0.9rem', paddingTop: '0.75rem', borderTop: '1px solid var(--hairline)' }}>
              Tono original: <strong style={{ color: 'var(--ink)' }}>{project.sourceAnalysis.toneDetected}</strong>
              {project.sourceAnalysis.suggestedTitle ? ` · Título sugerido: «${project.sourceAnalysis.suggestedTitle}»` : ''}
            </div>
          )}
        </div>
      )}

      {/* Clean Bottom Progression Footer */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
          {project.sources.length === 0
            ? 'También puedes pasar directo a Diseñar o editar en el Estudio.'
            : 'Siguiente paso: elige género, público, extensión y estética.'}
        </span>

        <button
          type="button"
          className="cr-btn cr-btn-crayon"
          disabled={Boolean(busyMsg) || analyzing}
          onClick={onContinueToDesign}
        >
          <span>Continuar a Diseñar</span>
          <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
};
