import React, { useMemo, useState } from 'react';
import { Loader2, Plus, RotateCw, Trash2, Upload } from 'lucide-react';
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
  const [previewMode, setPreviewMode] = useState<'3d' | 'wrap'>('3d');
  const [flipped3d, setFlipped3d] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'cover' | 'art'>('cover');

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
        name: prompt.trim().slice(0, 34) || styleObj.label,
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
      onNotify('Ilustración creada.');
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
        onNotify(asCover ? 'Portada actualizada.' : 'Imagen añadida a la galería.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateSynopsis = async () => {
    const corpus = project.chapters.map((c) => `${c.title}\n${stripHtmlToText(c.html)}`).join('\n\n');
    if (corpus.trim().length < 30) {
      onNotify('Escribe algo en tus capítulos primero.');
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
        onNotify('Sinopsis redactada.');
      }
    } catch (err: any) {
      onNotify(err?.message || 'No se pudo generar la sinopsis.');
    } finally {
      setBusySynopsis(false);
    }
  };

  const spinePct = Math.max(4, Math.min(13, (specs.spineWidthIn / specs.coverTotalWidthIn) * 100));

  const frontBgStyle: React.CSSProperties = {
    backgroundColor: project.cover.spineColor,
    backgroundImage: project.cover.frontImageUrl
      ? `url(${project.cover.frontImageUrl})`
      : `linear-gradient(155deg, ${project.cover.spineColor}, ${project.cover.backBgColor})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    color: project.cover.textColor,
    textAlign: 'center',
  };

  return (
    <div className="cr-canvas cr-canvas-wide">
      <div className="cr-page-intro">
        <h1>Portada e ilustraciones</h1>
        <p>
          Diseña el libro completo con lomo calculado a 300 DPI o crea ilustraciones a medida para tus capítulos.
        </p>
      </div>

      <div className="cr-cover-layout">
        {/* Left Studio Stage: 3D Paperback or Exact KDP Full Wrap */}
        <div className="cr-cover-stage">
          <div className="cr-cover-stage-bar">
            <div className="cr-segmented">
              <button
                type="button"
                className={previewMode === '3d' ? 'is-active' : ''}
                onClick={() => setPreviewMode('3d')}
              >
                Libro 3D
              </button>
              <button
                type="button"
                className={previewMode === 'wrap' ? 'is-active' : ''}
                onClick={() => setPreviewMode('wrap')}
              >
                Pliego KDP
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <span className="cr-spec-caption">
                {specs.coverTotalWidthIn}" × {specs.coverTotalHeightIn}" · Lomo {specs.spineWidthMm} mm
              </span>
              {previewMode === '3d' && (
                <button
                  type="button"
                  className="cr-btn cr-btn-sm"
                  onClick={() => setFlipped3d((f) => !f)}
                >
                  <RotateCw size={13} /> {flipped3d ? 'Ver portada' : 'Girar'}
                </button>
              )}
            </div>
          </div>

          {previewMode === '3d' ? (
            <div className="cr-3d-scene">
              <div
                className={`cr-book-3d ${flipped3d ? 'is-flipped' : ''}`}
                onClick={() => setFlipped3d((f) => !f)}
                title="Haz clic para girar el libro"
              >
                {/* Front Face */}
                <div className="cr-book-face cr-book-front" style={frontBgStyle}>
                  {!project.cover.rawFrontArtOnly && (
                    <>
                      {project.cover.frontImageUrl && (
                        <div
                          style={{
                            position: 'absolute',
                            inset: 0,
                            background:
                              'linear-gradient(180deg, rgba(14,10,8,0.58) 0%, rgba(14,10,8,0.06) 44%, rgba(14,10,8,0.68) 100%)',
                            pointerEvents: 'none',
                          }}
                        />
                      )}
                      <div style={{ position: 'relative', zIndex: 1, marginTop: '10%' }}>
                        <div
                          style={{
                            fontFamily: "'Bricolage Grotesque', serif",
                            fontWeight: 700,
                            fontSize: '1.35rem',
                            lineHeight: 1.1,
                            letterSpacing: '-0.02em',
                          }}
                        >
                          {project.title}
                        </div>
                        {project.subtitle && (
                          <div
                            style={{
                              fontSize: '0.74rem',
                              color: project.cover.accentColor,
                              marginTop: '0.45rem',
                              lineHeight: 1.35,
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
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          letterSpacing: '0.14em',
                          textTransform: 'uppercase',
                          opacity: 0.92,
                        }}
                      >
                        {project.author}
                      </div>
                    </>
                  )}
                </div>

                {/* Spine Face */}
                <div
                  className="cr-book-spine"
                  style={{ backgroundColor: project.cover.spineColor, color: project.cover.textColor }}
                >
                  {project.cover.showSpineText && <span>{project.title}</span>}
                </div>

                {/* Page Block Edge */}
                <div className="cr-book-pages-edge" />

                {/* Back Face */}
                <div
                  className="cr-book-face cr-book-back"
                  style={{ backgroundColor: project.cover.backBgColor, color: project.cover.textColor }}
                >
                  <div>
                    <div
                      style={{
                        fontFamily: "'Bricolage Grotesque', serif",
                        fontWeight: 700,
                        fontSize: '0.95rem',
                        color: project.cover.accentColor,
                        marginBottom: '0.6rem',
                      }}
                    >
                      {project.title}
                    </div>
                    <p
                      style={{
                        fontFamily: "'EB Garamond', Georgia, serif",
                        fontSize: '0.82rem',
                        lineHeight: 1.55,
                        opacity: 0.9,
                        display: '-webkit-box',
                        WebkitLineClamp: 10,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {project.synopsis}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.58rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: project.cover.accentColor }}>
                      {project.imprint || 'Editorial MYOOZ InC'}
                    </span>
                    {project.cover.showBarcodeZone && <div className="cr-barcode-zone">ISBN</div>}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '0.65rem' }}>
              <div
                className="cr-wrap-spread"
                style={{
                  aspectRatio: `${specs.coverTotalWidthIn} / ${specs.coverTotalHeightIn}`,
                  backgroundColor: project.cover.backBgColor,
                }}
              >
                <div
                  className="cr-wrap-back"
                  style={{ backgroundColor: project.cover.backBgColor, color: project.cover.textColor }}
                >
                  <div>
                    <div
                      style={{
                        fontFamily: "'Bricolage Grotesque', serif",
                        fontWeight: 700,
                        fontSize: 'clamp(0.7rem, 1.2vw, 0.95rem)',
                        color: project.cover.accentColor,
                        marginBottom: '0.4rem',
                      }}
                    >
                      {project.title}
                    </div>
                    <p
                      style={{
                        fontFamily: "'EB Garamond', Georgia, serif",
                        fontSize: 'clamp(0.56rem, 0.9vw, 0.72rem)',
                        lineHeight: 1.48,
                        opacity: 0.9,
                        display: '-webkit-box',
                        WebkitLineClamp: 8,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {project.synopsis}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.54rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: project.cover.accentColor }}>
                      {project.imprint || 'Editorial MYOOZ InC'}
                    </span>
                    {project.cover.showBarcodeZone && <div className="cr-barcode-zone">ISBN</div>}
                  </div>
                </div>

                <div
                  className="cr-wrap-spine"
                  style={{
                    width: `${spinePct}%`,
                    backgroundColor: project.cover.spineColor,
                    color: project.cover.textColor,
                  }}
                >
                  {project.cover.showSpineText && specs.canHaveSpineText && <span>{project.title}</span>}
                </div>

                <div className="cr-wrap-front" style={frontBgStyle}>
                  {!project.cover.rawFrontArtOnly && (
                    <>
                      {project.cover.frontImageUrl && (
                        <div
                          style={{
                            position: 'absolute',
                            inset: 0,
                            background:
                              'linear-gradient(180deg, rgba(14,10,8,0.58) 0%, rgba(14,10,8,0.06) 44%, rgba(14,10,8,0.68) 100%)',
                            pointerEvents: 'none',
                          }}
                        />
                      )}
                      <div style={{ position: 'relative', zIndex: 1, marginTop: '8%' }}>
                        <div
                          style={{
                            fontFamily: "'Bricolage Grotesque', serif",
                            fontWeight: 700,
                            fontSize: 'clamp(0.88rem, 1.5vw, 1.28rem)',
                            lineHeight: 1.08,
                          }}
                        >
                          {project.title}
                        </div>
                        {project.subtitle && (
                          <div style={{ fontSize: 'clamp(0.55rem, 0.85vw, 0.7rem)', color: project.cover.accentColor, marginTop: '0.3rem' }}>
                            {project.subtitle}
                          </div>
                        )}
                      </div>
                      <div
                        style={{
                          position: 'relative',
                          zIndex: 1,
                          fontSize: 'clamp(0.56rem, 0.85vw, 0.72rem)',
                          fontWeight: 600,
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
              <span className="cr-spec-caption" style={{ textAlign: 'center' }}>
                Línea punteada: sangrado oficial Amazon KDP de 0.125" ({specs.coverWidthPx300}×{specs.coverHeightPx300} px).
              </span>
            </div>
          )}
        </div>

        {/* Right Clean Tabbed Inspector (Portada | Ilustraciones) */}
        <div className="cr-card" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div className="cr-segmented">
              <button
                type="button"
                className={inspectorTab === 'cover' ? 'is-active' : ''}
                onClick={() => setInspectorTab('cover')}
              >
                Diseño
              </button>
              <button
                type="button"
                className={inspectorTab === 'art' ? 'is-active' : ''}
                onClick={() => setInspectorTab('art')}
              >
                Ilustraciones {project.assets.length > 0 ? `(${project.assets.length})` : ''}
              </button>
            </div>

            <label className="cr-btn cr-btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={13} /> Subir arte
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => handleUploadFile(e, inspectorTab === 'cover')}
              />
            </label>
          </div>

          {inspectorTab === 'cover' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div className="cr-field-grid">
                <div className="cr-field">
                  <label>Autor</label>
                  <input
                    className="cr-input"
                    value={project.author}
                    onChange={(e) => onUpdateProject({ author: e.target.value })}
                  />
                </div>
                <div className="cr-field">
                  <label>Sello</label>
                  <input
                    className="cr-input"
                    value={project.imprint}
                    onChange={(e) => onUpdateProject({ imprint: e.target.value })}
                  />
                </div>
              </div>

              <div className="cr-field">
                <label>Subtítulo</label>
                <input
                  className="cr-input"
                  value={project.subtitle}
                  onChange={(e) => onUpdateProject({ subtitle: e.target.value })}
                />
              </div>

              <div className="cr-field">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label>Sinopsis de contraportada</label>
                  <button
                    type="button"
                    className="cr-btn cr-btn-ghost cr-btn-sm"
                    disabled={busySynopsis}
                    onClick={handleGenerateSynopsis}
                    style={{ height: '24px', padding: '0 0.45rem', color: 'var(--crayon)' }}
                  >
                    {busySynopsis ? <Loader2 size={12} className="spin" /> : 'Redactar desde el libro'}
                  </button>
                </div>
                <textarea
                  className="cr-textarea"
                  style={{ minHeight: '92px' }}
                  value={project.synopsis}
                  onChange={(e) => onUpdateProject({ synopsis: e.target.value })}
                />
              </div>

              <div>
                <div className="cr-rail-book-label" style={{ marginBottom: '0.55rem' }}>Paleta del libro</div>
                <div className="cr-swatch-row">
                  <label className="cr-swatch-item">
                    <span className="cr-swatch-dot" style={{ backgroundColor: project.cover.backBgColor }}>
                      <input
                        type="color"
                        value={project.cover.backBgColor}
                        onChange={(e) => onUpdateCover({ backBgColor: e.target.value })}
                      />
                    </span>
                    <span>Fondo</span>
                  </label>
                  <label className="cr-swatch-item">
                    <span className="cr-swatch-dot" style={{ backgroundColor: project.cover.spineColor }}>
                      <input
                        type="color"
                        value={project.cover.spineColor}
                        onChange={(e) => onUpdateCover({ spineColor: e.target.value })}
                      />
                    </span>
                    <span>Lomo</span>
                  </label>
                  <label className="cr-swatch-item">
                    <span className="cr-swatch-dot" style={{ backgroundColor: project.cover.textColor }}>
                      <input
                        type="color"
                        value={project.cover.textColor}
                        onChange={(e) => onUpdateCover({ textColor: e.target.value })}
                      />
                    </span>
                    <span>Texto</span>
                  </label>
                  <label className="cr-swatch-item">
                    <span className="cr-swatch-dot" style={{ backgroundColor: project.cover.accentColor }}>
                      <input
                        type="color"
                        value={project.cover.accentColor}
                        onChange={(e) => onUpdateCover({ accentColor: e.target.value })}
                      />
                    </span>
                    <span>Acento</span>
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', paddingTop: '0.5rem', borderTop: '1px solid var(--hairline)' }}>
                <label className="cr-quiet-toggle">
                  <input
                    type="checkbox"
                    checked={project.cover.rawFrontArtOnly}
                    onChange={(e) => onUpdateCover({ rawFrontArtOnly: e.target.checked })}
                  />
                  <span>Mi imagen ya trae título (no superponer texto)</span>
                </label>
                <label className="cr-quiet-toggle">
                  <input
                    type="checkbox"
                    checked={project.cover.showBarcodeZone}
                    onChange={(e) => onUpdateCover({ showBarcodeZone: e.target.checked })}
                  />
                  <span>Mostrar guía de código de barras ISBN</span>
                </label>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div className="cr-field">
                <label>Describe la ilustración</label>
                <textarea
                  className="cr-textarea"
                  style={{ minHeight: '78px' }}
                  placeholder="Ej.: Un pequeño zorro leyendo bajo una lámpara cálida en un bosque nevado…"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                />
              </div>

              <div className="cr-field">
                <label>Estilo visual</label>
                <div className="cr-style-pills">
                  {ART_STYLES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`cr-style-pill ${artStyleId === s.id ? 'is-active' : ''}`}
                      onClick={() => setArtStyleId(s.id)}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
                <select
                  aria-label="Proporción"
                  className="cr-select"
                  style={{ width: 'auto', borderRadius: '999px', padding: '0.4rem 0.8rem', fontSize: '0.78rem' }}
                  value={ratio}
                  onChange={(e) => setRatio(e.target.value as any)}
                >
                  <option value="portrait">Vertical (Portada)</option>
                  <option value="square">Cuadrada (Infantil)</option>
                  <option value="landscape">Horizontal (Interior)</option>
                </select>

                <button
                  type="button"
                  className="cr-btn cr-btn-crayon"
                  disabled={busyImg}
                  onClick={handleGenerate}
                >
                  {busyImg ? <Loader2 size={14} className="spin" /> : null}
                  <span>{busyImg ? 'Generando…' : 'Crear ilustración'}</span>
                </button>
              </div>

              {project.assets.length > 0 ? (
                <div className="cr-gallery-grid">
                  {project.assets.map((asset) => (
                    <div className="cr-gallery-card" key={asset.id}>
                      <img src={asset.dataUrl} alt={asset.name} />
                      <div className="cr-gallery-overlay">
                        <span className="cr-gallery-name" title={asset.name}>
                          {asset.name}
                        </span>
                        <div style={{ display: 'flex', gap: '0.3rem' }}>
                          <button
                            type="button"
                            className="cr-btn cr-btn-sm"
                            style={{ flex: 1, height: '27px', fontSize: '0.71rem', padding: '0 0.45rem' }}
                            onClick={() => onInsertIntoChapter(asset)}
                            title={`Insertar en ${activeChapterTitle}`}
                          >
                            <Plus size={11} /> Capítulo
                          </button>
                          <button
                            type="button"
                            className="cr-btn cr-btn-sm"
                            style={{ height: '27px', fontSize: '0.71rem', padding: '0 0.5rem' }}
                            onClick={() => {
                              onUpdateCover({ frontImageUrl: asset.dataUrl });
                              onNotify('Asignada como portada.');
                            }}
                          >
                            Portada
                          </button>
                          <button
                            type="button"
                            className="cr-tiny-btn"
                            style={{ width: '27px', height: '27px' }}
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
                <p style={{ fontSize: '0.8rem', color: 'var(--ink-3)', paddingTop: '0.35rem' }}>
                  Las ilustraciones que generes o subas aparecerán aquí para usarlas en la portada o dentro de «{activeChapterTitle}».
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
