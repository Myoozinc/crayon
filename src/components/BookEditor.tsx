import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import ImageExtension from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import {
  ArrowRight,
  Bold,
  Expand,
  Feather,
  FileSearch,
  Heading2,
  ImagePlus,
  Italic,
  Loader2,
  Mic,
  Minus,
  PenTool,
  Quote,
  RefreshCw,
  Undo2,
  X,
} from 'lucide-react';
import type { BookAsset, BookChapter, BookProject, LiteraryStyleId, UserAiKeys } from '../types/book';
import { ART_STYLES, LITERARY_STYLES, TYPOGRAPHY_PRESETS, stripHtmlToText } from '../lib/kdpSpecs';
import { combineAllSourcesText } from '../lib/ingestFile';
import { generateBookImage, runAiTask } from '../lib/aiClient';

interface Props {
  project: BookProject;
  chapter: BookChapter;
  chapterIndex: number;
  userKeys: UserAiKeys;
  onUpdateChapter: (patch: Partial<BookChapter>) => void;
  onAddAsset: (asset: BookAsset) => void;
  onEditImage: (src: string, alt: string) => void;
  onGoToCapture: () => void;
  onNotify: (msg: string) => void;
}

export const BookEditor: React.FC<Props> = ({
  project,
  chapter,
  chapterIndex,
  userKeys,
  onUpdateChapter,
  onAddAsset,
  onEditImage,
  onGoToCapture,
  onNotify,
}) => {
  const [assistOpen, setAssistOpen] = useState(false);
  const [aiStyle, setAiStyle] = useState<LiteraryStyleId>(project.literaryStyle);
  const [customPrompt, setCustomPrompt] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [lastBackupHtml, setLastBackupHtml] = useState<string | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const editorWrapRef = useRef<HTMLDivElement | null>(null);

  const hasSources = project.sources.length > 0;

  const editor = useEditor({
    extensions: [
      StarterKit,
      ImageExtension.configure({ inline: false, allowBase64: true }),
      Placeholder.configure({
        placeholder: 'Comienza a escribir aquí…',
      }),
    ],
    content: chapter.html,
    onUpdate: ({ editor: ed }) => {
      onUpdateChapter({ html: ed.getHTML() });
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (editor.getHTML() !== chapter.html) {
      editor.commands.setContent(chapter.html, false);
    }
  }, [chapter.id, chapter.html, editor]);

  useEffect(() => {
    if (!assistOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setAssistOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAssistOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [assistOpen]);

  // Clicking any inline image inside the chapter opens our Image Editor directly!
  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (el && el.tagName === 'IMG') {
      const img = el as HTMLImageElement;
      const src = img.getAttribute('src') || '';
      const alt = img.getAttribute('alt') || chapter.title;
      if (src) {
        e.preventDefault();
        onEditImage(src, alt);
      }
    }
  };

  const handleAiEdit = async (
    task: 'improve_style' | 'extend_scene' | 'rewrite_style' | 'regenerate' | 'write_chapter_from_source' | 'custom',
    label: string
  ) => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const hasSelection = to > from && task !== 'write_chapter_from_source';
    const targetText = hasSelection
      ? editor.state.doc.textBetween(from, to, '\n')
      : stripHtmlToText(chapter.html);

    const originalSourceText = hasSources ? combineAllSourcesText(project.sources) : '';

    if (task === 'write_chapter_from_source' && !originalSourceText.trim()) {
      onNotify('Primero añade algún archivo, foto, audio o texto en el paso Capturar.');
      return;
    }

    if (task !== 'write_chapter_from_source' && !targetText.trim()) {
      onNotify('Escribe primero unas líneas en este capítulo.');
      return;
    }

    setAssistOpen(false);
    setBusyAction(label);
    setLastBackupHtml(editor.getHTML());
    try {
      const res = await runAiTask({
        task,
        text: task === 'write_chapter_from_source' ? originalSourceText : targetText,
        originalSource: originalSourceText || undefined,
        style: LITERARY_STYLES[aiStyle]?.promptHint,
        genre: project.brief.genre,
        audience: project.brief.audience,
        targetPages: project.brief.targetPages,
        chapterCount: project.chapters.length,
        chapterSummary: chapter.summary,
        instruction: task === 'custom' || task === 'write_chapter_from_source' ? customPrompt || undefined : undefined,
        language: project.language,
        bookTitle: project.title,
        chapterTitle: chapter.title,
        userKeys,
      });

      if (!res.result) throw new Error('Respuesta vacía');

      if (hasSelection) {
        editor.chain().focus().deleteSelection().insertContent(res.result).run();
      } else {
        editor.commands.setContent(res.result, true);
      }
      if (task === 'custom') setCustomPrompt('');
      onNotify(`${label} aplicado. Puedes deshacer desde la barra inferior.`);
    } catch (err: any) {
      onNotify(err?.message || 'No se pudo completar la edición.');
    } finally {
      setBusyAction('');
    }
  };

  const handleIllustrateScene = async () => {
    if (!editor) return;
    const plain = stripHtmlToText(chapter.html);
    if (plain.length < 15) {
      onNotify('Escribe al menos un párrafo para ilustrar esta escena.');
      return;
    }
    const artStyle = ART_STYLES.find((a) => a.id === project.brief.artStyleId) || ART_STYLES[0];
    setAssistOpen(false);
    setBusyAction('Ilustrando escena…');
    try {
      const promptRes = await runAiTask({
        task: 'suggest_image_prompt',
        text: plain,
        style: artStyle.prompt,
        audience: project.brief.audience,
        language: project.language,
        bookTitle: project.title,
        chapterTitle: chapter.title,
        userKeys,
      });
      const prompt = promptRes.result || `${project.title} ${chapter.title} book scene`;
      const isSquare = project.kdp.trimSize === '8.5x8.5';
      const imgRes = await generateBookImage({
        prompt,
        width: isSquare ? 1024 : 960,
        height: isSquare ? 1024 : 1200,
        style: artStyle.prompt,
        userKeys,
      });

      const asset: BookAsset = {
        id: `img-${Date.now()}`,
        name: `Escena · ${chapter.title}`,
        dataUrl: imgRes.dataUrl,
        width: imgRes.width,
        height: imgRes.height,
        prompt,
        style: artStyle.label,
        provider: imgRes.provider,
        watermarkFree: imgRes.watermarkFree,
        createdAt: Date.now(),
      };
      onAddAsset(asset);
      editor.chain().focus().setImage({ src: asset.dataUrl, alt: chapter.title }).run();
      onNotify(
        imgRes.watermarkFree
          ? 'Ilustración añadida sin marca de agua. Haz clic sobre ella para editarla.'
          : 'Ilustración añadida. Haz clic sobre la imagen para encuadrarla o cambiarla.'
      );
    } catch (err: any) {
      onNotify(err?.message || 'No se pudo generar la ilustración.');
    } finally {
      setBusyAction('');
    }
  };

  const handleUploadInlineImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const asset: BookAsset = {
          id: `up-${Date.now()}`,
          name: file.name,
          dataUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          provider: 'archivo-propio',
          watermarkFree: true,
          createdAt: Date.now(),
        };
        onAddAsset(asset);
        editor.chain().focus().setImage({ src: dataUrl, alt: file.name.replace(/\.[^.]+$/, '') }).run();
        onNotify('Imagen insertada. Haz clic sobre ella para editar o recortar.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const restoreBackup = () => {
    if (!editor || !lastBackupHtml) return;
    editor.commands.setContent(lastBackupHtml, true);
    setLastBackupHtml(null);
    onNotify('Se restauró la versión anterior.');
  };

  const typoCss = TYPOGRAPHY_PRESETS[project.kdp.typography]?.fontFamilyCss || "'EB Garamond', Georgia, serif";

  return (
    <>
      <article className="cr-paper-sheet">
        <div className="cr-sheet-eyebrow-row">
          <span className="cr-sheet-eyebrow">Capítulo {String(chapterIndex + 1).padStart(2, '0')}</span>
          <label className="cr-quiet-toggle" title="Inicia este capítulo siempre en página impar al exportar a Amazon KDP">
            <input
              type="checkbox"
              checked={Boolean(chapter.startOnRightPage)}
              onChange={(e) => onUpdateChapter({ startOnRightPage: e.target.checked })}
            />
            <span>Página derecha</span>
          </label>
        </div>

        <input
          aria-label="Título del capítulo"
          className="cr-chapter-title-input"
          value={chapter.title}
          onChange={(e) => onUpdateChapter({ title: e.target.value })}
          placeholder="Título del capítulo"
        />

        <input
          aria-label="Subtítulo del capítulo"
          className="cr-chapter-sub-input"
          value={chapter.subtitle || ''}
          onChange={(e) => onUpdateChapter({ subtitle: e.target.value })}
          placeholder="Subtítulo o epígrafe opcional…"
        />

        <div className="cr-crayon-rule" aria-hidden="true" />

        <div
          ref={editorWrapRef}
          className="cr-editor-body"
          style={{ fontFamily: typoCss }}
          onClick={handleEditorClick}
        >
          <EditorContent editor={editor} />
        </div>
      </article>

      {/* Single Minimalist Floating Bottom Dock */}
      <div className="cr-dock-anchor" ref={dockRef}>
        {assistOpen && (
          <div className="cr-assist-sheet" role="dialog" aria-label="Asistente editorial">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--ink-2)' }}>
                Editar capítulo o texto seleccionado
              </span>
              <button
                type="button"
                className="cr-tiny-btn"
                onClick={() => setAssistOpen(false)}
                aria-label="Cerrar asistente"
              >
                <X size={14} />
              </button>
            </div>

            <div className="cr-assist-input-row">
              <input
                autoFocus
                placeholder="Pide un cambio libre (ej.: haz el diálogo más íntimo)…"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customPrompt.trim() && !busyAction) {
                    handleAiEdit('custom', 'Cambio aplicado');
                  }
                }}
              />
              <button
                type="button"
                className="cr-btn cr-btn-crayon cr-btn-sm"
                disabled={!customPrompt.trim() || Boolean(busyAction)}
                onClick={() => handleAiEdit('custom', 'Cambio aplicado')}
              >
                <ArrowRight size={13} />
              </button>
            </div>

            <div className="cr-assist-actions">
              {hasSources && (
                <button
                  type="button"
                  className="cr-chip-action is-highlight"
                  disabled={Boolean(busyAction)}
                  onClick={() => handleAiEdit('write_chapter_from_source', 'Regenerado desde fuente original')}
                >
                  <FileSearch size={13} /> Regenerar desde archivo original
                </button>
              )}
              <button
                type="button"
                className="cr-chip-action"
                disabled={Boolean(busyAction)}
                onClick={() => handleAiEdit('improve_style', 'Pulido editorial')}
              >
                <Feather size={13} /> Pulir redacción
              </button>
              <button
                type="button"
                className="cr-chip-action"
                disabled={Boolean(busyAction)}
                onClick={() => handleAiEdit('extend_scene', 'Escena extendida')}
              >
                <Expand size={13} /> Extender escena
              </button>
              <button
                type="button"
                className="cr-chip-action"
                disabled={Boolean(busyAction)}
                onClick={() => handleAiEdit('regenerate', 'Capítulo regenerado')}
              >
                <RefreshCw size={13} /> Nueva versión
              </button>
              <button
                type="button"
                className="cr-chip-action"
                disabled={Boolean(busyAction)}
                onClick={handleIllustrateScene}
              >
                <ImagePlus size={13} /> Ilustrar escena
              </button>
            </div>

            <div className="cr-assist-tone-row">
              <span style={{ fontSize: '0.74rem', color: 'var(--ink-2)', fontWeight: 500 }}>Cambiar tono</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <select
                  aria-label="Tono literario"
                  className="cr-select"
                  style={{ width: 'auto', padding: '0.32rem 0.65rem', fontSize: '0.76rem', borderRadius: '999px' }}
                  value={aiStyle}
                  onChange={(e) => setAiStyle(e.target.value as LiteraryStyleId)}
                >
                  {Object.entries(LITERARY_STYLES).map(([id, s]) => (
                    <option key={id} value={id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="cr-btn cr-btn-sm"
                  disabled={Boolean(busyAction)}
                  onClick={() => handleAiEdit('rewrite_style', `Tono ${LITERARY_STYLES[aiStyle].label}`)}
                >
                  Aplicar
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="cr-dock" role="toolbar" aria-label="Herramientas de escritura">
          {editor && (
            <>
              <button
                type="button"
                className={`cr-dock-btn ${editor.isActive('bold') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleBold().run()}
                title="Negrita"
              >
                <Bold size={15} />
              </button>
              <button
                type="button"
                className={`cr-dock-btn ${editor.isActive('italic') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleItalic().run()}
                title="Cursiva"
              >
                <Italic size={15} />
              </button>
              <button
                type="button"
                className={`cr-dock-btn ${editor.isActive('heading', { level: 2 }) ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                title="Subtítulo"
              >
                <Heading2 size={15} />
              </button>
              <button
                type="button"
                className={`cr-dock-btn ${editor.isActive('blockquote') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                title="Cita"
              >
                <Quote size={15} />
              </button>
              <button
                type="button"
                className="cr-dock-btn"
                onClick={() => editor.chain().focus().setHorizontalRule().run()}
                title="Separador de escena"
              >
                <Minus size={15} />
              </button>
              <label className="cr-dock-btn" style={{ cursor: 'pointer' }} title="Insertar imagen">
                <ImagePlus size={15} />
                <input type="file" accept="image/*" hidden onChange={handleUploadInlineImage} />
              </label>

              <span className="cr-divider-v" aria-hidden="true" />
            </>
          )}

          {busyAction ? (
            <span className="cr-dock-assist is-open" style={{ cursor: 'default' }}>
              <Loader2 size={14} className="spin" /> {busyAction}
            </span>
          ) : (
            <button
              type="button"
              className={`cr-dock-assist ${assistOpen ? 'is-open' : ''}`}
              onClick={() => setAssistOpen((o) => !o)}
            >
              <PenTool size={13} /> Asistente
            </button>
          )}

          {lastBackupHtml && !busyAction && (
            <button
              type="button"
              className="cr-dock-btn"
              onClick={restoreBackup}
              title="Deshacer último cambio editorial"
            >
              <Undo2 size={14} />
            </button>
          )}

          <span className="cr-divider-v" aria-hidden="true" />

          <button
            type="button"
            className="cr-dock-btn"
            onClick={onGoToCapture}
            title="Añadir más audio, archivos o imágenes"
          >
            <Mic size={15} />
          </button>
        </div>
      </div>
    </>
  );
};
