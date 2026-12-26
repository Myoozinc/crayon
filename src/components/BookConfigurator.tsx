import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Loader2 } from 'lucide-react';
import type {
  BookAestheticId,
  BookAsset,
  BookAudienceId,
  BookChapter,
  BookDesignBrief,
  BookGenreId,
  BookProject,
  IllustrationLevelId,
  KdpTrimId,
  LiteraryStyleId,
  UserAiKeys,
} from '../types/book';
import { ART_STYLES, KDP_TRIMS, LITERARY_STYLES, stripHtmlToText } from '../lib/kdpSpecs';
import { combineAllSourcesText } from '../lib/ingestFile';
import { generateBookImage, runAiTask } from '../lib/aiClient';

interface Props {
  project: BookProject;
  userKeys: UserAiKeys;
  onUpdateBrief: (patch: Partial<BookDesignBrief>) => void;
  onUpdateKdpTrim: (trim: KdpTrimId) => void;
  onBookGenerated: (payload: {
    title: string;
    subtitle: string;
    synopsis: string;
    dedication?: string;
    literaryStyle: LiteraryStyleId;
    chapters: BookChapter[];
    newAssets: BookAsset[];
    coverUrl?: string;
    kdpPatch: Partial<BookProject['kdp']>;
    coverPatch: Partial<BookProject['cover']>;
  }) => void;
  onBackToCapture: () => void;
  onNotify: (msg: string) => void;
}

const GENRES: { id: BookGenreId; label: string; style: LiteraryStyleId }[] = [
  { id: 'novela', label: 'Novela / Ficción', style: 'literario' },
  { id: 'infantil', label: 'Cuento infantil', style: 'infantil' },
  { id: 'memorias', label: 'Memorias / Biografía', style: 'memorias' },
  { id: 'ensayo', label: 'Ensayo / No ficción', style: 'ensayo' },
  { id: 'fantasia', label: 'Fantasía / Aventura', style: 'cinematografico' },
  { id: 'guia', label: 'Guía / Manual', style: 'practico' },
  { id: 'poesia', label: 'Poético / Crónica', style: 'poetico' },
];

const AUDIENCES: { id: BookAudienceId; label: string; sub: string }[] = [
  { id: 'infantil', label: 'Infantil', sub: '4–8 años' },
  { id: 'juvenil', label: 'Juvenil', sub: '9–15 años' },
  { id: 'adultos', label: 'Adultos', sub: 'Lectura general' },
  { id: 'profesional', label: 'Profesional', sub: 'Especializado' },
];

const PAGE_PRESETS = [24, 48, 80, 120, 180, 240];

const AESTHETICS: {
  id: BookAestheticId;
  label: string;
  desc: string;
  paper: BookProject['kdp']['paperType'];
  typography: BookProject['kdp']['typography'];
  artStyleId: string;
  swatchPaper: string;
  swatchCover: string;
  swatchSpine: string;
  swatchAccent: string;
  fontSample: string;
}[] = [
  {
    id: 'clasico',
    label: 'Editorial Clásico',
    desc: 'Papel crema · EB Garamond · Grabado fino',
    paper: 'cream',
    typography: 'garamond',
    artStyleId: 'classic_engraving',
    swatchPaper: '#f7f1e3',
    swatchCover: '#2a1d19',
    swatchSpine: '#A96852',
    swatchAccent: '#E8B8A2',
    fontSample: "'EB Garamond', Georgia, serif",
  },
  {
    id: 'acuarela',
    label: 'Cuaderno Acuarela',
    desc: 'Tono cálido · Lora · Acuarela ilustrada',
    paper: 'premium_color',
    typography: 'lora',
    artStyleId: 'editorial_watercolor',
    swatchPaper: '#faf7f0',
    swatchCover: '#2d3b32',
    swatchSpine: '#6d8b74',
    swatchAccent: '#e2dcc8',
    fontSample: "'Lora', Georgia, serif",
  },
  {
    id: 'cinematografico',
    label: 'Cinematográfico',
    desc: 'Contraste intenso · Lora · Óleo atmosférico',
    paper: 'premium_color',
    typography: 'lora',
    artStyleId: 'cinematic_oil',
    swatchPaper: '#f5f2ec',
    swatchCover: '#161b26',
    swatchSpine: '#3d5a80',
    swatchAccent: '#d9c5a0',
    fontSample: "'Bricolage Grotesque', sans-serif",
  },
  {
    id: 'minimalista',
    label: 'Minimalista Moderno',
    desc: 'Papel blanco · Merriweather · Línea limpia',
    paper: 'white',
    typography: 'merriweather',
    artStyleId: 'minimal_ink',
    swatchPaper: '#ffffff',
    swatchCover: '#1b1917',
    swatchSpine: '#b8543b',
    swatchAccent: '#e6dfd5',
    fontSample: "'Merriweather', Georgia, serif",
  },
];

const ILLUSTRATION_LEVELS: { id: IllustrationLevelId; label: string; desc: string }[] = [
  { id: 'none', label: 'Solo texto', desc: 'Edición tipográfica limpia' },
  { id: 'balanced', label: 'Portada + capítulos clave', desc: 'Equilibrio editorial' },
  { id: 'rich', label: 'Muy ilustrado', desc: 'Portada e imagen en cada capítulo' },
];

export const BookConfigurator: React.FC<Props> = ({
  project,
  userKeys,
  onUpdateBrief,
  onUpdateKdpTrim,
  onBookGenerated,
  onBackToCapture,
  onNotify,
}) => {
  const { brief } = project;
  const [building, setBuilding] = useState(false);
  const [progressStep, setProgressStep] = useState('');
  const [progressPct, setProgressPct] = useState(0);

  const sourceWordCount = project.sources.reduce((sum, s) => sum + s.wordCount, 0);
  const recommendedChapters =
    brief.targetPages <= 36 ? 3 : brief.targetPages <= 70 ? 4 : brief.targetPages <= 130 ? 5 : 6;
  const estimatedSpineMm = Number((brief.targetPages * 0.0025 * 25.4).toFixed(1));

  const selectAesthetic = (id: BookAestheticId) => {
    const preset = AESTHETICS.find((a) => a.id === id);
    if (!preset) return;
    onUpdateBrief({ aesthetic: id, artStyleId: preset.artStyleId });
  };

  const handleGenerateFullBook = async () => {
    const combinedSources =
      project.sources.length > 0
        ? combineAllSourcesText(project.sources)
        : project.chapters.map((c) => `${c.title}\n${stripHtmlToText(c.html)}`).join('\n\n');

    if (combinedSources.trim().length < 25) {
      onNotify('Primero añade texto o algún archivo en el paso Capturar.');
      return;
    }

    const genreObj = GENRES.find((g) => g.id === brief.genre) || GENRES[0];
    const aestheticObj = AESTHETICS.find((a) => a.id === brief.aesthetic) || AESTHETICS[0];
    const artStyleObj = ART_STYLES.find((a) => a.id === brief.artStyleId) || ART_STYLES[0];
    const styleDesc = LITERARY_STYLES[genreObj.style]?.promptHint || '';

    setBuilding(true);
    setProgressPct(10);
    setProgressStep('Diseñando arquitectura del libro y estructura de capítulos…');

    try {
      // 1. Generate Book Blueprint
      const bpRes = await runAiTask({
        task: 'generate_book_blueprint',
        text: combinedSources,
        genre: genreObj.label,
        audience: brief.audience,
        targetPages: brief.targetPages,
        chapterCount: recommendedChapters,
        aesthetic: aestheticObj.label,
        style: styleDesc,
        instruction: brief.customNotes,
        language: project.language,
        userKeys,
      });

      const bp = bpRes.data;
      if (!bp || !Array.isArray(bp.chapters) || bp.chapters.length === 0) {
        throw new Error('No se pudo estructurar el plan del libro. Inténtalo nuevamente.');
      }

      const finalTitle = String(bp.title || project.title || 'Libro sin título');
      const finalSubtitle = String(bp.subtitle || project.subtitle || '');
      const finalSynopsis = String(bp.synopsis || project.synopsis || '');
      const finalDedication = bp.dedication ? String(bp.dedication) : project.dedication;

      const chapters: BookChapter[] = [];
      const newAssets: BookAsset[] = [];
      const totalChapters = bp.chapters.length;

      // 2. Write each chapter faithfully from original source material
      for (let i = 0; i < totalChapters; i++) {
        const planCh = bp.chapters[i];
        setProgressPct(18 + Math.round(((i + 1) / totalChapters) * 44));
        setProgressStep(`Redactando capítulo ${i + 1} de ${totalChapters}: «${planCh.title}»…`);

        const chRes = await runAiTask({
          task: 'write_chapter_from_source',
          text: combinedSources,
          originalSource: combinedSources,
          bookTitle: finalTitle,
          chapterTitle: String(planCh.title || `Capítulo ${i + 1}`),
          chapterSummary: String(planCh.summary || ''),
          genre: genreObj.label,
          audience: brief.audience,
          targetPages: brief.targetPages,
          chapterCount: totalChapters,
          style: styleDesc,
          instruction: brief.customNotes,
          language: project.language,
          userKeys,
        });

        let html = (chRes.result || '<p></p>').trim();
        if (!html.startsWith('<')) html = `<p>${html}</p>`;

        chapters.push({
          id: `ch-gen-${Date.now()}-${i}`,
          title: String(planCh.title || `Capítulo ${i + 1}`),
          subtitle: planCh.subtitle ? String(planCh.subtitle) : '',
          summary: planCh.summary ? String(planCh.summary) : '',
          html,
          startOnRightPage: i === 0,
        });
      }

      // 3. Generate adapted cover & chapter illustrations
      let generatedCoverUrl: string | undefined;
      let anyAnonymousWatermark = false;

      if (brief.illustrationLevel !== 'none') {
        const isSquare = project.kdp.trimSize === '8.5x8.5';
        // Cover illustration
        setProgressPct(70);
        setProgressStep('Creando ilustración principal de portada…');
        try {
          const coverImg = await generateBookImage({
            prompt: String(bp.coverPrompt || `${finalTitle} atmospheric editorial book cover`),
            width: isSquare ? 1024 : 960,
            height: isSquare ? 1024 : 1280,
            style: artStyleObj.prompt,
            userKeys,
          });
          if (coverImg.watermarkFree === false) anyAnonymousWatermark = true;
          generatedCoverUrl = coverImg.dataUrl;
          newAssets.push({
            id: `img-cover-${Date.now()}`,
            name: `Portada · ${finalTitle}`,
            dataUrl: coverImg.dataUrl,
            width: coverImg.width,
            height: coverImg.height,
            prompt: String(bp.coverPrompt || finalTitle),
            style: artStyleObj.label,
            provider: coverImg.provider,
            watermarkFree: coverImg.watermarkFree,
            createdAt: Date.now(),
          });
        } catch {
          // Continue cleanly even if cover image provider hiccups
        }

        // Chapter illustrations (1-2 key chapters for balanced, up to all chapters for rich)
        const maxChapterImages = brief.illustrationLevel === 'rich' ? Math.min(totalChapters, 4) : Math.min(totalChapters, 2);
        for (let i = 0; i < maxChapterImages; i++) {
          const planCh = bp.chapters[i];
          if (!planCh?.imagePrompt) continue;
          setProgressPct(76 + Math.round(((i + 1) / maxChapterImages) * 20));
          setProgressStep(`Ilustrando capítulo ${i + 1}…`);
          try {
            const chImg = await generateBookImage({
              prompt: String(planCh.imagePrompt),
              width: isSquare ? 1024 : 960,
              height: isSquare ? 1024 : 1200,
              style: artStyleObj.prompt,
              userKeys,
            });
            if (chImg.watermarkFree === false) anyAnonymousWatermark = true;
            const asset: BookAsset = {
              id: `img-ch-${Date.now()}-${i}`,
              name: `Ilustración · ${chapters[i].title}`,
              dataUrl: chImg.dataUrl,
              width: chImg.width,
              height: chImg.height,
              prompt: String(planCh.imagePrompt),
              style: artStyleObj.label,
              provider: chImg.provider,
              watermarkFree: chImg.watermarkFree,
              createdAt: Date.now(),
            };
            newAssets.push(asset);
            // Insert cleanly after the first paragraph of the chapter
            const firstPClose = chapters[i].html.indexOf('</p>');
            const imgHtml = `<img src="${asset.dataUrl}" alt="${chapters[i].title.replace(/"/g, '')}" />`;
            if (firstPClose > 0) {
              chapters[i].html =
                chapters[i].html.slice(0, firstPClose + 4) + imgHtml + chapters[i].html.slice(firstPClose + 4);
            } else {
              chapters[i].html += imgHtml;
            }
          } catch {
            // Non-blocking
          }
        }
      }

      setProgressPct(100);
      onBookGenerated({
        title: finalTitle,
        subtitle: finalSubtitle,
        synopsis: finalSynopsis,
        dedication: finalDedication,
        literaryStyle: genreObj.style,
        chapters,
        newAssets,
        coverUrl: generatedCoverUrl,
        kdpPatch: {
          paperType: aestheticObj.paper,
          typography: aestheticObj.typography,
          trimSize: brief.genre === 'infantil' ? '8.5x8.5' : project.kdp.trimSize,
        },
        coverPatch: {
          backBgColor: aestheticObj.swatchCover,
          spineColor: aestheticObj.swatchSpine,
          accentColor: aestheticObj.swatchAccent,
          ...(generatedCoverUrl ? { frontImageUrl: generatedCoverUrl } : {}),
        },
      });

      if (anyAnonymousWatermark) {
        onNotify(
          'Libro creado. Tip: añade tu clave Gemini en ⋯ → Motores IA o haz clic en cualquier imagen para recortarla/regenerarla 100% sin marca.'
        );
      } else {
        onNotify(`Libro «${finalTitle}» creado con ${chapters.length} capítulos listos para explorar y editar.`);
      }
    } catch (err: any) {
      onNotify(err?.message || 'Error al generar el libro.');
    } finally {
      setBuilding(false);
      setProgressStep('');
      setProgressPct(0);
    }
  };

  return (
    <div className="cr-canvas" style={{ maxWidth: '860px' }}>
      <div className="cr-page-intro">
        <h1>Diseña tu libro</h1>
        <p>
          Elige el tipo de historia, a quién está dirigida, la extensión aproximada y la estética editorial antes de generar el manuscrito ilustrado.
        </p>
      </div>

      {/* Quiet Source Context Summary */}
      <div className="cr-context-strip">
        <span>
          {project.sources.length > 0
            ? `Trabajando sobre ${project.sources.length} ${project.sources.length === 1 ? 'fuente original' : 'fuentes originales'} (${sourceWordCount.toLocaleString()} palabras)`
            : 'Usando el manuscrito actual como base · Puedes añadir archivos en Capturar'}
        </span>
        <button type="button" className="cr-btn cr-btn-ghost cr-btn-sm" onClick={onBackToCapture}>
          <ArrowLeft size={13} /> Editar fuentes
        </button>
      </div>

      {building ? (
        <div className="cr-card cr-building-stage cr-stage-enter">
          <div className="cr-building-nib" aria-hidden="true">
            <Loader2 size={24} className="spin" color="var(--crayon)" />
          </div>
          <h2 style={{ fontFamily: "'Bricolage Grotesque', sans-serif", fontSize: '1.25rem', fontWeight: 700 }}>
            Dando forma a tu libro…
          </h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--ink-2)', maxWidth: '420px' }}>{progressStep}</p>
          <div className="cr-progress-track">
            <div className="cr-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <span style={{ fontSize: '0.73rem', color: 'var(--ink-3)' }}>{progressPct}% completado</span>
        </div>
      ) : (
        <>
          {/* 1. Genre & Audience */}
          <div className="cr-card" style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
            <div>
              <div className="cr-sheet-eyebrow" style={{ marginBottom: '0.65rem' }}>1 · Tipo de historia</div>
              <div className="cr-choice-grid">
                {GENRES.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={`cr-choice-pill ${brief.genre === g.id ? 'is-active' : ''}`}
                    onClick={() => onUpdateBrief({ genre: g.id })}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ paddingTop: '1.1rem', borderTop: '1px solid var(--hairline)' }}>
              <div className="cr-sheet-eyebrow" style={{ marginBottom: '0.65rem' }}>2 · Público lector</div>
              <div className="cr-audience-grid">
                {AUDIENCES.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={`cr-audience-card ${brief.audience === a.id ? 'is-active' : ''}`}
                    onClick={() => onUpdateBrief({ audience: a.id })}
                  >
                    <strong>{a.label}</strong>
                    <span>{a.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ paddingTop: '1.1rem', borderTop: '1px solid var(--hairline)' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
                <div className="cr-sheet-eyebrow">3 · Extensión objetivo</div>
                <span style={{ fontSize: '0.78rem', color: 'var(--ink-2)' }}>
                  <strong style={{ color: 'var(--ink)' }}>{brief.targetPages} páginas</strong> · {recommendedChapters} capítulos · Lomo ~{estimatedSpineMm} mm
                </span>
              </div>

              <div className="cr-page-presets">
                {PAGE_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`cr-choice-pill ${brief.targetPages === p ? 'is-active' : ''}`}
                    onClick={() => onUpdateBrief({ targetPages: p })}
                  >
                    {p} pág.
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={24}
                max={300}
                step={4}
                value={brief.targetPages}
                onChange={(e) => onUpdateBrief({ targetPages: Number(e.target.value) })}
                style={{ width: '100%', marginTop: '0.75rem', accentColor: 'var(--crayon)' }}
              />
            </div>
          </div>

          {/* 4. Visual Aesthetic Cards */}
          <div className="cr-card" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <div className="cr-sheet-eyebrow" style={{ marginBottom: '0.65rem' }}>4 · Estética del libro</div>
              <div className="cr-aesthetic-grid">
                {AESTHETICS.map((a) => {
                  const active = brief.aesthetic === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className={`cr-aesthetic-card ${active ? 'is-active' : ''}`}
                      onClick={() => selectAesthetic(a.id)}
                    >
                      <div className="cr-aesthetic-preview" style={{ backgroundColor: a.swatchPaper }}>
                        <span className="cr-aesthetic-book-mini" style={{ backgroundColor: a.swatchCover }}>
                          <span style={{ backgroundColor: a.swatchSpine }} />
                        </span>
                        <span className="cr-aesthetic-aa" style={{ fontFamily: a.fontSample }}>Aa</span>
                      </div>
                      <div className="cr-aesthetic-meta">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <strong>{a.label}</strong>
                          {active && <Check size={14} color="var(--crayon)" />}
                        </div>
                        <span>{a.desc}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5. Illustrations & Fine Personalization */}
            <div style={{ paddingTop: '1.1rem', borderTop: '1px solid var(--hairline)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="cr-sheet-eyebrow">5 · Ilustraciones y personalización</div>

              <div className="cr-audience-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))' }}>
                {ILLUSTRATION_LEVELS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    className={`cr-audience-card ${brief.illustrationLevel === lvl.id ? 'is-active' : ''}`}
                    onClick={() => onUpdateBrief({ illustrationLevel: lvl.id })}
                  >
                    <strong>{lvl.label}</strong>
                    <span>{lvl.desc}</span>
                  </button>
                ))}
              </div>

              {brief.illustrationLevel !== 'none' && (
                <div className="cr-field">
                  <label>Estilo artístico de las imágenes</label>
                  <div className="cr-style-pills">
                    {ART_STYLES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className={`cr-style-pill ${brief.artStyleId === s.id ? 'is-active' : ''}`}
                        onClick={() => onUpdateBrief({ artStyleId: s.id })}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="cr-field-grid">
                <div className="cr-field">
                  <label>Formato físico Amazon KDP</label>
                  <select
                    className="cr-select"
                    value={project.kdp.trimSize}
                    onChange={(e) => onUpdateKdpTrim(e.target.value as KdpTrimId)}
                  >
                    {Object.values(KDP_TRIMS).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="cr-field">
                  <label>Indicaciones personales del autor (opcional)</label>
                  <input
                    className="cr-input"
                    placeholder="Ej.: Mantén los nombres reales, tono cálido, capítulos cortos…"
                    value={brief.customNotes}
                    onChange={(e) => onUpdateBrief({ customNotes: e.target.value })}
                  />
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
            <button type="button" className="cr-btn cr-btn-ghost" onClick={onBackToCapture}>
              <ArrowLeft size={14} /> Volver a Capturar
            </button>

            <button type="button" className="cr-btn cr-btn-crayon" onClick={handleGenerateFullBook}>
              <span>Generar libro completo</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
};
