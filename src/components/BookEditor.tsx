import React, { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import ImageExtension from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  BookOpen,
  Expand,
  Heading2,
  ImagePlus,
  Italic,
  Loader2,
  Minus,
  Palette,
  PenLine,
  Quote,
  RefreshCw,
  Sparkles,
  Undo2,
} from 'lucide-react';
import type { BookAsset, BookChapter, BookProject, LiteraryStyleId, UserAiKeys } from '../types/book';
import { ART_STYLES, LITERARY_STYLES, TYPOGRAPHY_PRESETS, stripHtmlToText } from '../lib/kdpSpecs';
import { generateBookImage, runAiTask } from '../lib/aiClient';
import { KdpBookPreview } from './KdpBookPreview';

interface Props {
  project: BookProject;
  chapter: BookChapter;
  userKeys: UserAiKeys;
  onUpdateChapter: (patch: Partial<BookChapter>) => void;
  onAddAsset: (asset: BookAsset) => void;
  onNotify: (msg: string) => void;
}

export const BookEditor: React.FC<Props> = ({
  project,
  chapter,
  userKeys,
  onUpdateChapter,
  onAddAsset,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'write' | 'kdp'>('write');
  const [aiStyle, setAiStyle] = useState<LiteraryStyleId>(project.literaryStyle);
  const [customPrompt, setCustomPrompt] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [lastBackupHtml, setLastBackupHtml] = useState<string | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit,
      ImageExtension.configure({ inline: false, allowBase64: true }),
      Placeholder.configure({
        placeholder: 'Empieza a escribir tu capítulo aquí, o usa las herramientas IA de arriba...',
      }),
    ],
    content: chapter.html,
    onUpdate: ({ editor: ed }) => {
      onUpdateChapter({ html: ed.getHTML() });
    },
  });

  // Sync editor when user switches chapters or external audio/AI updates chapter HTML
  useEffect(() => {
    if (!editor) return;
    if (editor.getHTML() !== chapter.html) {
      editor.commands.setContent(chapter.html, false);
    }
  }, [chapter.id, chapter.html, editor]);

  const handleAiEdit = async (
    task: 'improve_style' | 'extend_scene' | 'rewrite_style' | 'regenerate' | 'custom',
    label: string
  ) => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const hasSelection = to > from;
    const targetText = hasSelection
      ? editor.state.doc.textBetween(from, to, '\n')
      : stripHtmlToText(chapter.html);

    if (!targetText.trim()) {
      onNotify('Escribe algo en el capítulo antes de usar el editor IA.');
      return;
    }

    setBusyAction(label);
    setLastBackupHtml(editor.getHTML());
    try {
      const res = await runAiTask({
        task,
        text: targetText,
        style: LITERARY_STYLES[aiStyle]?.promptHint,
        instruction: task === 'custom' ? customPrompt : undefined,
        language: project.language,
        bookTitle: project.title,
        chapterTitle: chapter.title,
        userKeys,
      });

      if (!res.result) throw new Error('Respuesta vacía del motor IA');

      if (hasSelection) {
        editor.chain().focus().deleteSelection().insertContent(res.result).run();
      } else {
        editor.commands.setContent(res.result, true);
      }
      if (task === 'custom') setCustomPrompt('');
      onNotify(`${label} aplicado (${res.provider}). Puedes deshacer en 1 clic.`);
    } catch (err: any) {
      onNotify(err?.message || 'Error al editar con IA.');
    } finally {
      setBusyAction('');
    }
  };

  const handleIllustrateScene = async () => {
    if (!editor) return;
    const plain = stripHtmlToText(chapter.html);
    if (plain.length < 15) {
      onNotify('Escribe al menos un párrafo para que Crayon ilustre la escena.');
      return;
    }
    setBusyAction('Creando ilustración para el capítulo...');
    try {
      const promptRes = await runAiTask({
        task: 'suggest_image_prompt',
        text: plain,
        style: ART_STYLES[0].prompt,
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
        style: ART_STYLES[0].prompt,
        userKeys,
      });

      const asset: BookAsset = {
        id: `img-${Date.now()}`,
        name: `Ilustración · ${chapter.title}`,
        dataUrl: imgRes.dataUrl,
        width: imgRes.width,
        height: imgRes.height,
        prompt,
        style: ART_STYLES[0].label,
        createdAt: Date.now(),
      };
      onAddAsset(asset);
      editor
        .chain()
        .focus()
        .setImage({ src: asset.dataUrl, alt: chapter.title })
        .run();
      onNotify(`Ilustración generada (${imgRes.provider}) e insertada en el capítulo.`);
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
          createdAt: Date.now(),
        };
        onAddAsset(asset);
        editor.chain().focus().setImage({ src: dataUrl, alt: file.name.replace(/\.[^.]+$/, '') }).run();
        onNotify('Imagen insertada en el capítulo y guardada en tu galería.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const restoreBackup = () => {
    if (!editor || !lastBackupHtml) return;
    editor.commands.setContent(lastBackupHtml, true);
    setLastBackupHtml(null);
    onNotify('Se restauró la versión anterior del capítulo.');
  };

  const typoCss = TYPOGRAPHY_PRESETS[project.kdp.typography]?.fontFamilyCss || 'Georgia, serif';

  return (
    <div className="editor-shell">
      <div className="editor-header-row">
        <div className="view-switch" role="tablist">
          <button
            type="button"
            className={viewMode === 'write' ? 'is-active' : ''}
            onClick={() => setViewMode('write')}
          >
            <PenLine size={14} /> Cuaderno editable
          </button>
          <button
            type="button"
            className={viewMode === 'kdp' ? 'is-active' : ''}
            onClick={() => setViewMode('kdp')}
          >
            <BookOpen size={14} /> Vista Libro KDP
          </button>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: 'var(--ink-soft)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={Boolean(chapter.startOnRightPage)}
            onChange={(e) => onUpdateChapter({ startOnRightPage: e.target.checked })}
          />
          <span>Iniciar capítulo en página derecha (impar)</span>
        </label>
      </div>

      {/* AI Editorial Copilot Bar */}
      <div className="ai-bar">
        <span className="ai-bar-label">
          <Sparkles size={14} /> Editor IA
        </span>
        <button
          type="button"
          className="btn btn-sm"
          disabled={Boolean(busyAction)}
          onClick={() => handleAiEdit('improve_style', 'Corrección editorial')}
        >
          Pulir estilo
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={Boolean(busyAction)}
          onClick={() => handleAiEdit('extend_scene', 'Extensión narrativa')}
        >
          <Expand size={13} /> Extender
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={Boolean(busyAction)}
          onClick={() => handleAiEdit('regenerate', 'Regeneración')}
        >
          <RefreshCw size={13} /> Regenerar
        </button>

        <select
          aria-label="Estilo literario"
          className="select"
          style={{ width: 'auto', padding: '0.32rem 0.58rem', fontSize: '0.75rem' }}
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
          className="btn btn-sm"
          disabled={Boolean(busyAction)}
          onClick={() => handleAiEdit('rewrite_style', `Estilo ${LITERARY_STYLES[aiStyle].label}`)}
        >
          <Palette size={13} /> Aplicar estilo
        </button>

        <button
          type="button"
          className="btn btn-sm btn-berry"
          disabled={Boolean(busyAction)}
          onClick={handleIllustrateScene}
        >
          <ImagePlus size={13} /> Ilustrar escena
        </button>

        {lastBackupHtml && (
          <button type="button" className="btn btn-sm btn-soft" onClick={restoreBackup}>
            <Undo2 size={13} /> Deshacer IA
          </button>
        )}
      </div>

      {/* Custom instruction inline bar */}
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <input
          className="input"
          placeholder="Instrucción libre para el capítulo o el texto seleccionado (ej.: añade diálogo más cálido, resume el final...)"
          value={customPrompt}
          onChange={(e) => setCustomPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && customPrompt.trim() && !busyAction) {
              handleAiEdit('custom', 'Edición personalizada');
            }
          }}
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled={Boolean(busyAction) || !customPrompt.trim()}
          onClick={() => handleAiEdit('custom', 'Edición personalizada')}
        >
          {busyAction ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
          <span>{busyAction || 'Aplicar'}</span>
        </button>
      </div>

      {viewMode === 'kdp' ? (
        <KdpBookPreview project={project} activeChapterId={chapter.id} />
      ) : (
        <div className="notebook-sheet">
          {editor && (
            <div className="format-toolbar">
              <button
                type="button"
                className={`fmt-btn ${editor.isActive('bold') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleBold().run()}
                title="Negrita"
              >
                <Bold size={15} />
              </button>
              <button
                type="button"
                className={`fmt-btn ${editor.isActive('italic') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleItalic().run()}
                title="Cursiva"
              >
                <Italic size={15} />
              </button>
              <button
                type="button"
                className={`fmt-btn ${editor.isActive('heading', { level: 2 }) ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                title="Subtítulo de sección"
              >
                <Heading2 size={15} />
              </button>
              <button
                type="button"
                className={`fmt-btn ${editor.isActive('blockquote') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                title="Cita destacada"
              >
                <Quote size={15} />
              </button>
              <button
                type="button"
                className="fmt-btn"
                onClick={() => editor.chain().focus().setHorizontalRule().run()}
                title="Separador de escena (* * *)"
              >
                <Minus size={15} /> Escena
              </button>
              <label className="fmt-btn" style={{ cursor: 'pointer' }} title="Insertar imagen desde tu dispositivo">
                <ImagePlus size={15} /> Subir imagen
                <input type="file" accept="image/*" hidden onChange={handleUploadInlineImage} />
              </label>
            </div>
          )}

          <div className="chapter-meta-inputs">
            <input
              className="chapter-title-field"
              value={chapter.title}
              onChange={(e) => onUpdateChapter({ title: e.target.value })}
              placeholder="Título del capítulo"
            />
            <input
              className="chapter-sub-field"
              value={chapter.subtitle || ''}
              onChange={(e) => onUpdateChapter({ subtitle: e.target.value })}
              placeholder="Subtítulo o epígrafe opcional..."
            />
          </div>

          <div className="tiptap-wrap" style={{ fontFamily: typoCss }}>
            <EditorContent editor={editor} />
          </div>
        </div>
      )}
    </div>
  );
};
