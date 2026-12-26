import React, { useEffect, useRef, useState } from 'react';
import { FlipHorizontal2, Loader2, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import type { UserAiKeys } from '../types/book';
import { ART_STYLES } from '../lib/kdpSpecs';
import {
  type Cc0ImageResult,
  fetchCc0ImageAsDataUrl,
  generateBookImage,
  searchCc0Images,
} from '../lib/aiClient';

export interface ImageEditTarget {
  src: string;
  alt: string;
  kind: 'chapter' | 'cover' | 'gallery';
  prompt?: string;
}

interface Props {
  target: ImageEditTarget;
  userKeys: UserAiKeys;
  onApply: (newDataUrl: string, meta?: { prompt?: string; provider?: string; watermarkFree?: boolean }) => void;
  onDelete?: () => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type PresetId = 'none' | 'warm' | 'ink' | 'watercolor' | 'cinema';

const PRESETS: { id: PresetId; label: string; b: number; c: number; s: number; sep: number }[] = [
  { id: 'none', label: 'Original', b: 100, c: 100, s: 100, sep: 0 },
  { id: 'warm', label: 'Papel cálido', b: 103, c: 104, s: 94, sep: 16 },
  { id: 'ink', label: 'Tinta B/N', b: 104, c: 122, s: 0, sep: 8 },
  { id: 'watercolor', label: 'Acuarela suave', b: 106, c: 96, s: 112, sep: 6 },
  { id: 'cinema', label: 'Cinematográfico', b: 96, c: 118, s: 108, sep: 4 },
];

export const ImageStudioModal: React.FC<Props> = ({
  target,
  userKeys,
  onApply,
  onDelete,
  onClose,
  onNotify,
}) => {
  const [tab, setTab] = useState<'adjust' | 'ai' | 'cc0'>('adjust');
  const [workingSrc, setWorkingSrc] = useState(target.src);
  const [lastMeta, setLastMeta] = useState<{ prompt?: string; provider?: string; watermarkFree?: boolean }>({
    prompt: target.prompt,
  });

  // Canvas adjustment state
  const [preset, setPreset] = useState<PresetId>('none');
  const [zoom, setZoom] = useState(1);
  const [panY, setPanY] = useState(0); // -25 to +25
  const [trimBottom, setTrimBottom] = useState(0); // 0 to 16% clean bottom frame trim
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [sepia, setSepia] = useState(0);
  const [flipX, setFlipX] = useState(false);

  // AI regenerate / edit state
  const [aiPrompt, setAiPrompt] = useState(target.prompt || target.alt || '');
  const [artStyleId, setArtStyleId] = useState(ART_STYLES[0].id);
  const [editExisting, setEditExisting] = useState(Boolean(userKeys.gemini));
  const [busyAi, setBusyAi] = useState(false);

  // CC0 free archive search
  const [cc0Query, setCc0Query] = useState(target.alt || 'vintage book nature illustration');
  const [cc0Results, setCc0Results] = useState<Cc0ImageResult[]>([]);
  const [busyCc0, setBusyCc0] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  const renderCanvas = () => {
    const canvas = canvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img || !img.naturalWidth) return;

    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const safeH = Math.max(100, Math.round(ih * (1 - trimBottom / 100)));

    const maxOut = 1200;
    const scale = Math.min(1, maxOut / Math.max(iw, safeH));
    canvas.width = Math.round(iw * scale);
    canvas.height = Math.round(safeH * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%) sepia(${sepia}%)`;

    if (flipX) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }

    const cropW = iw / zoom;
    const cropH = safeH / zoom;
    const sx = (iw - cropW) / 2;
    const maxPanPx = Math.max(0, (safeH - cropH) / 2);
    const sy = Math.max(0, Math.min(safeH - cropH, (safeH - cropH) / 2 + (panY / 25) * maxPanPx));

    ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
    ctx.restore();
  };

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImgRef.current = img;
      renderCanvas();
    };
    img.src = workingSrc;
  }, [workingSrc]);

  useEffect(() => {
    renderCanvas();
  }, [zoom, panY, trimBottom, brightness, contrast, saturation, sepia, flipX]);

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setPreset(p.id);
    setBrightness(p.b);
    setContrast(p.c);
    setSaturation(p.s);
    setSepia(p.sep);
  };

  const handleSaveCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      onApply(workingSrc, lastMeta);
      onClose();
      return;
    }
    try {
      const out = canvas.toDataURL('image/jpeg', 0.92);
      onApply(out, lastMeta);
      onNotify('Imagen actualizada en el libro.');
      onClose();
    } catch {
      onApply(workingSrc, lastMeta);
      onClose();
    }
  };

  const handleUploadReplace = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = () => {
      setWorkingSrc(String(reader.result || ''));
      setLastMeta({ provider: 'archivo-propio', watermarkFree: true });
      setZoom(1);
      setTrimBottom(0);
      setTab('adjust');
      onNotify('Imagen cargada. Ajusta el encuadre y guarda.');
    };
    reader.readAsDataURL(file);
  };

  const handleAiGenerateOrEdit = async () => {
    const cleanPrompt = aiPrompt.trim() || target.alt || 'Editorial book scene';
    const styleObj = ART_STYLES.find((s) => s.id === artStyleId) || ART_STYLES[0];
    setBusyAi(true);
    try {
      const res = await generateBookImage({
        prompt: cleanPrompt,
        width: target.kind === 'cover' ? 960 : 960,
        height: target.kind === 'cover' ? 1280 : 1200,
        style: styleObj.prompt,
        sourceImageDataUrl: editExisting && userKeys.gemini ? workingSrc : undefined,
        userKeys,
      });
      setWorkingSrc(res.dataUrl);
      setLastMeta({
        prompt: cleanPrompt,
        provider: res.provider,
        watermarkFree: res.watermarkFree,
      });
      setZoom(1);
      setTrimBottom(0);
      setTab('adjust');
      onNotify(
        res.watermarkFree
          ? `Imagen lista sin marca de agua (${res.provider}).`
          : 'Imagen generada. Puedes ajustar el encuadre o conectar Gemini en ⋯ para 0% marca.'
      );
    } catch (err: any) {
      onNotify(err?.message || 'No se pudo regenerar la imagen.');
    } finally {
      setBusyAi(false);
    }
  };

  const handleSearchCc0 = async () => {
    if (!cc0Query.trim()) return;
    setBusyCc0(true);
    try {
      const list = await searchCc0Images(cc0Query.trim());
      setCc0Results(list);
      if (list.length === 0) onNotify('Sin resultados CC0 para esa búsqueda. Prueba en inglés.');
    } catch {
      onNotify('Error consultando el archivo libre.');
    } finally {
      setBusyCc0(false);
    }
  };

  const handlePickCc0 = async (item: Cc0ImageResult) => {
    setBusyCc0(true);
    try {
      const dataUrl = await fetchCc0ImageAsDataUrl(item.url);
      setWorkingSrc(dataUrl);
      setLastMeta({ prompt: item.title, provider: `CC0 · ${item.creator}`, watermarkFree: true });
      setZoom(1);
      setTrimBottom(0);
      setTab('adjust');
      onNotify('Imagen de dominio público / CC importada sin marca de agua.');
    } catch (err: any) {
      onNotify(err?.message || 'No se pudo cargar esa imagen.');
    } finally {
      setBusyCc0(false);
    }
  };

  return (
    <div className="cr-modal-backdrop" onClick={onClose}>
      <div className="cr-modal cr-modal-wide" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <h2 style={{ fontFamily: "'Bricolage Grotesque', sans-serif", fontSize: '1.15rem', fontWeight: 700 }}>
              Editor de imagen
            </h2>
            <div className="cr-segmented">
              <button type="button" className={tab === 'adjust' ? 'is-active' : ''} onClick={() => setTab('adjust')}>
                Ajustar
              </button>
              <button type="button" className={tab === 'ai' ? 'is-active' : ''} onClick={() => setTab('ai')}>
                Regenerar IA
              </button>
              <button type="button" className={tab === 'cc0' ? 'is-active' : ''} onClick={() => setTab('cc0')}>
                Archivo libre CC0
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <label className="cr-btn cr-btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={13} /> Subir propia
              <input type="file" accept="image/*" hidden onChange={handleUploadReplace} />
            </label>
            <button type="button" className="cr-icon-btn" onClick={onClose} aria-label="Cerrar">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="cr-img-editor-grid">
          {/* Live Canvas Preview */}
          <div className="cr-img-canvas-stage">
            <canvas ref={canvasRef} className="cr-img-canvas" />
            {lastMeta.provider && (
              <span className="cr-spec-caption" style={{ marginTop: '0.5rem' }}>
                Origen: {lastMeta.provider} {lastMeta.watermarkFree ? '· Sin marca de agua' : ''}
              </span>
            )}
          </div>

          {/* Right Controls */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {tab === 'adjust' && (
              <>
                <div className="cr-field">
                  <label>Acabado editorial</label>
                  <div className="cr-style-pills">
                    {PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`cr-style-pill ${preset === p.id ? 'is-active' : ''}`}
                        onClick={() => applyPreset(p)}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cr-field">
                  <label>Encuadre / Zoom · {Math.round(zoom * 100)}%</label>
                  <input
                    type="range"
                    min={1}
                    max={1.5}
                    step={0.02}
                    value={zoom}
                    onChange={(e) => setZoom(parseFloat(e.target.value))}
                    style={{ accentColor: 'var(--crayon)' }}
                  />
                </div>

                <div className="cr-field">
                  <label>Recorte limpio de margen inferior · {trimBottom}%</label>
                  <input
                    type="range"
                    min={0}
                    max={16}
                    step={1}
                    value={trimBottom}
                    onChange={(e) => setTrimBottom(parseInt(e.target.value, 10))}
                    style={{ accentColor: 'var(--crayon)' }}
                  />
                </div>

                {zoom > 1 && (
                  <div className="cr-field">
                    <label>Desplazamiento vertical</label>
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      step={1}
                      value={panY}
                      onChange={(e) => setPanY(parseInt(e.target.value, 10))}
                      style={{ accentColor: 'var(--crayon)' }}
                    />
                  </div>
                )}

                <div className="cr-field-grid">
                  <div className="cr-field">
                    <label>Brillo · {brightness}%</label>
                    <input
                      type="range"
                      min={70}
                      max={135}
                      value={brightness}
                      onChange={(e) => setBrightness(parseInt(e.target.value, 10))}
                      style={{ accentColor: 'var(--crayon)' }}
                    />
                  </div>
                  <div className="cr-field">
                    <label>Contraste · {contrast}%</label>
                    <input
                      type="range"
                      min={70}
                      max={145}
                      value={contrast}
                      onChange={(e) => setContrast(parseInt(e.target.value, 10))}
                      style={{ accentColor: 'var(--crayon)' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`cr-btn cr-btn-sm ${flipX ? 'cr-btn-ink' : ''}`}
                    onClick={() => setFlipX((f) => !f)}
                  >
                    <FlipHorizontal2 size={13} /> Voltear
                  </button>
                  <button
                    type="button"
                    className="cr-btn cr-btn-ghost cr-btn-sm"
                    onClick={() => {
                      applyPreset(PRESETS[0]);
                      setZoom(1);
                      setPanY(0);
                      setTrimBottom(0);
                      setFlipX(false);
                    }}
                  >
                    Restablecer
                  </button>
                </div>
              </>
            )}

            {tab === 'ai' && (
              <>
                <div className="cr-field">
                  <label>Describe la nueva imagen o el cambio deseado</label>
                  <textarea
                    className="cr-textarea"
                    style={{ minHeight: '95px' }}
                    placeholder="Ej.: Cambia la iluminación a atardecer cálido en acuarela editorial…"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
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

                {userKeys.gemini && (
                  <label className="cr-quiet-toggle">
                    <input
                      type="checkbox"
                      checked={editExisting}
                      onChange={(e) => setEditExisting(e.target.checked)}
                    />
                    <span>Editar sobre esta misma imagen (Gemini Flash Image · sin marca de agua)</span>
                  </label>
                )}

                <button
                  type="button"
                  className="cr-btn cr-btn-crayon"
                  disabled={busyAi}
                  onClick={handleAiGenerateOrEdit}
                >
                  {busyAi ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                  <span>{busyAi ? 'Generando…' : editExisting && userKeys.gemini ? 'Editar imagen con IA' : 'Regenerar ilustración'}</span>
                </button>
              </>
            )}

            {tab === 'cc0' && (
              <>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <input
                    className="cr-input"
                    placeholder="Buscar fotografía o grabado libre (ej.: forest vintage book)…"
                    value={cc0Query}
                    onChange={(e) => setCc0Query(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSearchCc0();
                    }}
                  />
                  <button type="button" className="cr-btn cr-btn-ink" disabled={busyCc0} onClick={handleSearchCc0}>
                    {busyCc0 ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
                  </button>
                </div>

                <p style={{ fontSize: '0.73rem', color: 'var(--ink-3)' }}>
                  Imágenes con licencia comercial abierta / dominio público (Openverse), 100% libres de marcas de agua para Amazon KDP.
                </p>

                <div className="cr-cc0-grid">
                  {cc0Results.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="cr-cc0-tile"
                      onClick={() => handlePickCc0(item)}
                      title={`${item.title} (${item.license})`}
                    >
                      <img src={item.thumbnail} alt={item.title} />
                      <span>{item.license}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--hairline)' }}>
          <div>
            {onDelete && (
              <button
                type="button"
                className="cr-btn cr-btn-ghost cr-btn-sm"
                style={{ color: 'var(--crayon)' }}
                onClick={() => {
                  onDelete();
                  onClose();
                }}
              >
                <Trash2 size={13} /> Quitar del capítulo
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="cr-btn cr-btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className="cr-btn cr-btn-ink" onClick={handleSaveCanvas}>
              Aplicar al libro
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
