import React, { useMemo, useState } from 'react';
import {
  BookImage,
  Image as ImageIcon,
  Loader2,
  PlusCircle,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BookAsset, BookProject, CoverConfig, UserAiKeys } from '../types/book';
import { ART_STYLES, computeKdpSpecs, stripHtmlToText } from '../lib/kdpSpecs';
import { generateBookImage, runAiTask } from '../lib/aiClient';

interface Props {
  project: BookProject;
  activeChapterTitle: string;
  userKeys: UserAiKeys;
  onUpdateProject: (patch: Partial<BookProject>) => void;
  onUpdateCover: (patch: Partial<CoverConfig>) => void;
  onAddAsset: (asset: BookAsset) => void;
  onDeleteAsset: (id: string) => void;
  onInsertIntoChapter: (asset: BookAsset) => void;
  onNotify: (msg: string) => void;
}

export const CoverAndImagesStudio: React.FC<Props> = ({
  project,
  activeChapterTitle,
  userKeys,
  onUpdateProject,
  onUpdateCover,
  onAddAsset,
  onDeleteAsset,
  onInsertIntoChapter,
  onNotify,
}) => {
  const specs = useMemo(() => computeKdpSpecs(project), [project]);
  const [prompt, setPrompt] = useState('');
  const [artStyleId, setArtStyleId] = useState(ART_STYLES[0].id);
  const [ratio, setRatio] = useState<'portrait' | 'square' | 'landscape'>(
    project.kdp.trimSize === '8.5x8.5' ? 'square' : 'portrait'
  );
  const [busyImg, setBusyImg] = useState(false);
  const [busySynopsis, setBusySynopsis] = useState(false);

  const handleGenerate = async () => {
    const cleanPrompt =
      prompt.trim() ||
      `Editorial book illustration inspired by "${project.title}": ${project.synopsis.slice(0, 140)}`;
    const styleObj = ART_STYLES.find((s) => s.id === artStyleId) || ART_STYLES[0];
    const dims =
      ratio === 'square'
        ? { w: 1024, h: 1024 }
        : ratio === 'landscape'
          ? { w: 1200, h: 900 }
          : { w: 960, h: 1280 };

    setBusyImg(true);
    try {
      const res = await generateBookImage({
        prompt: cleanPrompt,
        width: dims.w,
        height: dims.h,
        style: styleObj.prompt,
        userKeys,
      });
      const asset: BookAsset = {
        id: `img-${Date.now()}`,
        name: prompt.trim().slice(0, 36) || `Arte · ${styleObj.label}`,
        dataUrl: res.dataUrl,
        width: res.width,
        height: res.height,
        prompt: cleanPrompt,
        style: styleObj.label,
        createdAt: Date.now(),
      };
      onAddAsset(asset);
      if (!project.cover.frontImageUrl) {
        onUpdateCover({ frontImageUrl: asset.dataUrl });
      }
      onNotify(`Imagen generada con ${res.provider}.`);
    } catch (err: any) {
      onNotify(err?.message || 'Error generando la imagen.');
    } finally {
      setBusyImg(false);
    }
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>, asCover?: boolean) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
        if (asCover) onUpdateCover({ frontImageUrl: dataUrl });
        onNotify(asCover ? 'Portada cargada correctamente.' : 'Imagen añadida a la galería del libro.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateSynopsis = async () => {
    const corpus = project.chapters.map((c) => `${c.title}\n${stripHtmlToText(c.html)}`).join('\n\n');
    if (corpus.trim().length < 30) {
      onNotify('Escribe algo en tus capítulos para generar la sinopsis automáticamente.');
      return;
    }
    setBusySynopsis(true);
    try {
      const res = await runAiTask({
        task: 'generate_synopsis',
        text: corpus,
        language: project.language,
        bookTitle: project.title,
        userKeys,
      });
      if (res.result) {
        onUpdateProject({ synopsis: res.result.trim() });
        onNotify(`Sinopsis generada con ${res.provider}.`);
      }
    } catch (err: any) {
      onNotify(err?.message || 'Error generando la sinopsis.');
    } finally {
      setBusySynopsis(false);
    }
  };

  const spinePct = Math.max(4, Math.min(14, (specs.spineWidthIn / specs.coverTotalWidthIn) * 100));

  return (
    <div className="editor-shell">
      {/* Full-wrap Amazon KDP Cover Studio */}
      <div className="paper-card">
        <div className="editor-header-row" style={{ marginBottom: '0.75rem' }}>
          <div>
            <div className="section-title" style={{ marginBottom: '0.15rem' }}>
              <BookImage size={19} color="var(--crayon-berry)" />
              <span>Portada completa Amazon KDP (Contraportada + Lomo + Portada)</span>
            </div>
            <p className="section-sub" style={{ marginBottom: 0 }}>
              Lienzo exacto de exportación: <strong>{specs.coverTotalWidthIn}" × {specs.coverTotalHeightIn}"</strong> ({specs.coverWidthPx300}×{specs.coverHeightPx300} px a 300 DPI) · Lomo: <strong>{specs.spineWidthIn.toFixed(3)}" ({specs.spineWidthMm} mm)</strong>
            </p>
          </div>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={14} /> Subir arte de portada
            <input type="file" accept="image/*" hidden onChange={(e) => handleUploadFile(e, true)} />
          </label>
        </div>

        <div className="cover-studio-grid">
          {/* Live Wrap Spread Preview */}
          <div>
            <div
              className="wrap-preview"
              style={{
                aspectRatio: `${specs.coverTotalWidthIn} / ${specs.coverTotalHeightIn}`,
                backgroundColor: project.cover.backBgColor,
              }}
            >
              {/* Back Cover */}
              <div
                className="wrap-panel-back"
                style={{ backgroundColor: project.cover.backBgColor, color: project.cover.textColor }}
              >
                <div>
                  <div
                    style={{
                      fontFamily: "'Bricolage Grotesque', serif",
                      fontWeight: 800,
                      fontSize: 'clamp(0.75rem, 1.3vw, 1rem)',
                      color: project.cover.accentColor,
                      marginBottom: '0.45rem',
                    }}
                  >
                    {project.title}
                  </div>
                  <p
                    style={{
                      fontFamily: "'Lora', Georgia, serif",
                      fontSize: 'clamp(0.56rem, 0.9vw, 0.72rem)',
                      lineHeight: 1.5,
                      opacity: 0.92,
                      display: '-webkit-box',
                      WebkitLineClamp: 9,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {project.synopsis}
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: project.cover.accentColor }}>
                    {project.imprint || 'Editorial MYOOZ InC'}
                  </span>
                  {project.cover.showBarcodeZone && (
                    <div className="barcode-box">
                      Zona ISBN<br />2" × 1.2"
                    </div>
                  )}
                </div>
              </div>

              {/* Spine */}
              <div
                className="wrap-panel-spine"
                style={{
                  width: `${spinePct}%`,
                  backgroundColor: project.cover.spineColor,
                  color: project.cover.textColor,
                }}
                title={`Lomo calculado: ${specs.spineWidthIn.toFixed(3)}" (${specs.spineWidthMm} mm)`}
              >
                {project.cover.showSpineText && specs.canHaveSpineText && (
                  <span>{project.title}</span>
                )}
              </div>

              {/* Front Cover */}
              <div
                className="wrap-panel-front"
                style={{
                  backgroundColor: project.cover.spineColor,
                  backgroundImage: project.cover.frontImageUrl
                    ? `url(${project.cover.frontImageUrl})`
                    : `linear-gradient(145deg, ${project.cover.spineColor}, ${project.cover.backBgColor})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  color: project.cover.textColor,
                  textAlign: 'center',
                }}
              >
                {!project.cover.rawFrontArtOnly && (
                  <>
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: project.cover.frontImageUrl
                          ? 'linear-gradient(180deg, rgba(12,9,8,0.58) 0%, rgba(12,9,8,0.08) 42%, rgba(12,9,8,0.68) 100%)'
                          : 'none',
                        pointerEvents: 'none',
                      }}
                    />
                    <div style={{ position: 'relative', zIndex: 1, marginTop: '8%' }}>
                      <div
                        style={{
                          fontFamily: "'Bricolage Grotesque', serif",
                          fontWeight: 800,
                          fontSize: 'clamp(0.95rem, 1.8vw, 1.45rem)',
                          lineHeight: 1.08,
                        }}
                      >
                        {project.title}
                      </div>
                      {project.subtitle && (
                        <div
                          style={{
                            fontSize: 'clamp(0.58rem, 0.9vw, 0.76rem)',
                            color: project.cover.accentColor,
                            marginTop: '0.35rem',
                          }}
                        >
                          {project.subtitle}
                        </div>
                      )}
                    </div>
                    <div
                      style={{
                        position: 'relative',
                        zIndex: 1,
                        fontSize: 'clamp(0.62rem, 0.95vw, 0.78rem)',
                        fontWeight: 700,
                        letterSpacing: '0.12em',
                        textTransform: 'uppercase',
                      }}
                    >
                      {project.author}
                    </div>
                  </>
                )}
              </div>
            </div>
            <p style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', marginTop: '0.5rem' }}>
              La línea punteada indica el sangrado oficial de 0.125" exigido por Amazon KDP.
            </p>
          </div>

          {/* Cover Controls */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className="field-grid">
              <div className="field">
                <label>Autor</label>
                <input
                  className="input"
                  value={project.author}
                  onChange={(e) => onUpdateProject({ author: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Sello editorial</label>
                <input
                  className="input"
                  value={project.imprint}
                  onChange={(e) => onUpdateProject({ imprint: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label>Subtítulo</label>
              <input
                className="input"
                value={project.subtitle}
                onChange={(e) => onUpdateProject({ subtitle: e.target.value })}
              />
            </div>

            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label>Sinopsis de contraportada</label>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  disabled={busySynopsis}
                  onClick={handleGenerateSynopsis}
                >
                  {busySynopsis ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Generar con IA
                </button>
              </div>
              <textarea
                className="textarea"
                style={{ minHeight: '95px' }}
                value={project.synopsis}
                onChange={(e) => onUpdateProject({ synopsis: e.target.value })}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <label className="field" style={{ width: '82px' }}>
                <span>Contraport.</span>
                <input
                  type="color"
                  value={project.cover.backBgColor}
                  onChange={(e) => onUpdateCover({ backBgColor: e.target.value })}
                  style={{ width: '100%', height: '34px', borderRadius: '8px', border: '1px solid var(--line)', cursor: 'pointer' }}
                />
              </label>
              <label className="field" style={{ width: '82px' }}>
                <span>Lomo</span>
                <input
                  type="color"
                  value={project.cover.spineColor}
                  onChange={(e) => onUpdateCover({ spineColor: e.target.value })}
                  style={{ width: '100%', height: '34px', borderRadius: '8px', border: '1px solid var(--line)', cursor: 'pointer' }}
                />
              </label>
              <label className="field" style={{ width: '82px' }}>
                <span>Texto</span>
                <input
                  type="color"
                  value={project.cover.textColor}
                  onChange={(e) => onUpdateCover({ textColor: e.target.value })}
                  style={{ width: '100%', height: '34px', borderRadius: '8px', border: '1px solid var(--line)', cursor: 'pointer' }}
                />
              </label>
              <label className="field" style={{ width: '82px' }}>
                <span>Acento</span>
                <input
                  type="color"
                  value={project.cover.accentColor}
                  onChange={(e) => onUpdateCover({ accentColor: e.target.value })}
                  style={{ width: '100%', height: '34px', borderRadius: '8px', border: '1px solid var(--line)', cursor: 'pointer' }}
                />
              </label>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.8rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={project.cover.rawFrontArtOnly}
                  onChange={(e) => onUpdateCover({ rawFrontArtOnly: e.target.checked })}
                />
                <span>Mi imagen de portada ya incluye el título (no superponer texto)</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={project.cover.showBarcodeZone}
                  onChange={(e) => onUpdateCover({ showBarcodeZone: e.target.checked })}
                />
                <span>Mostrar guía de zona de código de barras ISBN (solo vista previa)</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* AI Image Generator + Book Gallery */}
      <div className="paper-card">
        <div className="editor-header-row" style={{ marginBottom: '0.75rem' }}>
          <div>
            <div className="section-title" style={{ marginBottom: '0.15rem' }}>
              <ImageIcon size={19} color="var(--crayon-clay)" />
              <span>Generador de ilustraciones editoriales (IA gratuita)</span>
            </div>
            <p className="section-sub" style={{ marginBottom: 0 }}>
              Crea ilustraciones para tus capítulos o portada y aplícalas en 1 clic a <strong>{activeChapterTitle}</strong>.
            </p>
          </div>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={14} /> Subir imagen propia
            <input type="file" accept="image/*" hidden onChange={(e) => handleUploadFile(e, false)} />
          </label>
        </div>

        <div className="field-grid" style={{ marginBottom: '0.8rem' }}>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Describe la escena o portada que deseas ilustrar</label>
            <input
              className="input"
              placeholder="Ej.: Un pequeño zorro leyendo bajo una lámpara cálida en un bosque nevado..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busyImg) handleGenerate();
              }}
            />
          </div>

          <div className="field">
            <label>Estilo artístico</label>
            <select className="select" value={artStyleId} onChange={(e) => setArtStyleId(e.target.value)}>
              {ART_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Proporción</label>
            <select className="select" value={ratio} onChange={(e) => setRatio(e.target.value as any)}>
              <option value="portrait">Vertical (Portada / 6×9)</option>
              <option value="square">Cuadrada (Infantil 8.5×8.5)</option>
              <option value="landscape">Horizontal (Escena interior)</option>
            </select>
          </div>

          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-berry" disabled={busyImg} onClick={handleGenerate}>
              {busyImg ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
              <span>{busyImg ? 'Ilustrando...' : 'Generar ilustración'}</span>
            </button>
          </div>
        </div>

        {project.assets.length > 0 ? (
          <div className="asset-grid">
            {project.assets.map((asset) => (
              <div className="asset-card" key={asset.id}>
                <img src={asset.dataUrl} alt={asset.name} />
                <div className="asset-card-actions">
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {asset.name}
                  </span>
                  <span style={{ fontSize: '0.67rem', color: 'var(--ink-muted)' }}>
                    {asset.width}×{asset.height} px
                  </span>
                  <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      style={{ flex: 1 }}
                      onClick={() => onInsertIntoChapter(asset)}
                    >
                      <PlusCircle size={12} /> Al capítulo
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onUpdateCover({ frontImageUrl: asset.dataUrl });
                        onNotify('Imagen asignada como portada del libro.');
                      }}
                    >
                      Portada
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-soft"
                      onClick={() => onDeleteAsset(asset.id)}
                      title="Eliminar"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', padding: '0.6rem 0' }}>
            Aún no hay imágenes en tu galería. Genera una ilustración arriba o sube tu propio arte.
          </p>
        )}
      </div>
    </div>
  );
};
