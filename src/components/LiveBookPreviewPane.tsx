import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, RotateCw } from 'lucide-react';
import type { BookProject } from '../types/book';
import { KDP_PAPER_SPECS, TYPOGRAPHY_PRESETS, computeKdpSpecs } from '../lib/kdpSpecs';
import { parseChapterHtmlToBlocks, type BookBlock } from '../lib/htmlParser';

interface Props {
  project: BookProject;
  activeChapterId: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onSelectChapter: (id: string) => void;
  onEditCoverImage?: () => void;
  onEditInlineImage?: (src: string, alt: string) => void;
}

interface BookPreviewPage {
  pageNumber: number;
  kind: 'title' | 'dedication' | 'toc' | 'chapter' | 'blank';
  chapterId?: string;
  header: string;
  isChapterOpener?: boolean;
  chapterTitle?: string;
  chapterSubtitle?: string;
  blocks: BookBlock[];
}

export const LiveBookPreviewPane: React.FC<Props> = ({
  project,
  activeChapterId,
  expanded,
  onToggleExpand,
  onSelectChapter,
  onEditCoverImage,
  onEditInlineImage,
}) => {
  const specs = useMemo(() => computeKdpSpecs(project), [project]);
  const paper = KDP_PAPER_SPECS[project.kdp.paperType] || KDP_PAPER_SPECS.cream;
  const fontCss = TYPOGRAPHY_PRESETS[project.kdp.typography]?.fontFamilyCss || "'EB Garamond', Georgia, serif";

  const [mode, setMode] = useState<'pages' | '3d' | 'wrap'>('pages');
  const [flipped3d, setFlipped3d] = useState(false);

  // Build full navigable book pages (Front matter + TOC + ALL chapters!)
  const { pages, chapterStartPage } = useMemo(() => {
    const out: BookPreviewPage[] = [];
    const startMap: Record<string, number> = {};
    let pNum = 1;

    // Page 1: Title page
    out.push({
      pageNumber: pNum++,
      kind: 'title',
      header: project.title,
      blocks: [],
    });

    // Page 2: Dedication or Copyright
    out.push({
      pageNumber: pNum++,
      kind: 'dedication',
      header: project.title,
      blocks: [],
    });

    // Page 3: Table of Contents
    out.push({
      pageNumber: pNum++,
      kind: 'toc',
      header: 'Índice',
      blocks: [],
    });

    // Page 4: Clean verso before Ch 1
    out.push({
      pageNumber: pNum++,
      kind: 'blank',
      header: project.title,
      blocks: [],
    });

    const maxWeight = Math.round(1180 * ((specs.trim.widthIn * specs.trim.heightIn) / (6 * 9)));

    for (const ch of project.chapters) {
      if (ch.startOnRightPage && out.length % 2 === 1) {
        out.push({ pageNumber: pNum++, kind: 'blank', header: project.title, blocks: [] });
      }
      startMap[ch.id] = out.length;

      const blocks = parseChapterHtmlToBlocks(ch.html);
      let curBlocks: BookBlock[] = [];
      let curWeight = 300;
      let isOpener = true;

      for (const blk of blocks) {
        const weight =
          blk.type === 'image'
            ? 560
            : blk.type === 'divider'
              ? 100
              : blk.type === 'heading'
                ? 170
                : Math.max(80, blk.text.length);

        if (curBlocks.length > 0 && curWeight + weight > maxWeight) {
          out.push({
            pageNumber: pNum++,
            kind: 'chapter',
            chapterId: ch.id,
            header: pNum % 2 === 0 ? project.title : ch.title,
            isChapterOpener: isOpener,
            chapterTitle: isOpener ? ch.title : undefined,
            chapterSubtitle: isOpener ? ch.subtitle : undefined,
            blocks: curBlocks,
          });
          curBlocks = [];
          curWeight = 0;
          isOpener = false;
        }
        curBlocks.push(blk);
        curWeight += weight;
      }

      out.push({
        pageNumber: pNum++,
        kind: 'chapter',
        chapterId: ch.id,
        header: pNum % 2 === 0 ? project.title : ch.title,
        isChapterOpener: isOpener,
        chapterTitle: isOpener ? ch.title : undefined,
        chapterSubtitle: isOpener ? ch.subtitle : undefined,
        blocks: curBlocks,
      });
    }

    if (out.length % 2 === 1) {
      out.push({ pageNumber: pNum, kind: 'blank', header: project.title, blocks: [] });
    }

    return { pages: out, chapterStartPage: startMap };
  }, [project, specs.trim.widthIn, specs.trim.heightIn]);

  // Step through single pages in split-screen (clearer & bigger!) or 2-page spreads when expanded!
  const stepSize = expanded ? 2 : 1;
  const [pageIdx, setPageIdx] = useState<number>(() => chapterStartPage[activeChapterId] ?? 4);

  // Smoothly follow active chapter when user switches chapters
  useEffect(() => {
    const target = chapterStartPage[activeChapterId];
    if (typeof target === 'number') {
      setPageIdx(expanded ? target - (target % 2) : target);
    }
  }, [activeChapterId, expanded]);

  const safeIdx = Math.min(Math.max(0, pageIdx), Math.max(0, pages.length - stepSize));
  const visiblePages = expanded ? [pages[safeIdx], pages[safeIdx + 1]].filter(Boolean) : [pages[safeIdx]].filter(Boolean);

  const padTopPct = (specs.topMarginIn / specs.trim.heightIn) * 100;
  const padBottomPct = (specs.bottomMarginIn / specs.trim.heightIn) * 100;
  const padInPct = (specs.insideMarginIn / specs.trim.widthIn) * 100;
  const padOutPct = (specs.outsideMarginIn / specs.trim.widthIn) * 100;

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

  const spinePct = Math.max(4, Math.min(13, (specs.spineWidthIn / specs.coverTotalWidthIn) * 100));

  const renderPage = (pg: BookPreviewPage, side: 'verso' | 'recto') => {
    const padLeft = side === 'recto' ? `${padInPct.toFixed(1)}%` : `${padOutPct.toFixed(1)}%`;
    const padRight = side === 'recto' ? `${padOutPct.toFixed(1)}%` : `${padInPct.toFixed(1)}%`;

    return (
      <div
        key={pg.pageNumber}
        className={`cr-kdp-page ${side}`}
        style={{
          aspectRatio: `${specs.trim.widthIn} / ${specs.trim.heightIn}`,
          backgroundColor: paper.color,
          padding: `${padTopPct.toFixed(1)}% ${padRight} ${padBottomPct.toFixed(1)}% ${padLeft}`,
          fontFamily: fontCss,
          fontSize: expanded ? `${Math.max(10.5, project.kdp.fontSizePt * 0.92)}px` : `${Math.max(9.5, project.kdp.fontSizePt * 0.84)}px`,
          lineHeight: project.kdp.lineHeight,
        }}
      >
        {pg.kind === 'title' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'center', textAlign: 'center', padding: '14% 6%' }}>
            <div style={{ marginTop: '14%' }}>
              <h2 style={{ fontFamily: "'Bricolage Grotesque', serif", fontSize: '1.55em', fontWeight: 700, lineHeight: 1.12 }}>
                {project.title}
              </h2>
              {project.subtitle && (
                <p style={{ textAlign: 'center', fontStyle: 'italic', color: '#6b6258', fontSize: '0.92em', marginTop: '0.5em' }}>
                  {project.subtitle}
                </p>
              )}
              <div style={{ width: '36px', height: '1.5px', background: '#b8543b', margin: '1em auto 0', opacity: 0.65 }} />
            </div>
            <div>
              <div style={{ fontSize: '0.88em', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                {project.author}
              </div>
              <div style={{ fontSize: '0.68em', color: '#7a7066', marginTop: '0.4em', letterSpacing: '0.08em' }}>
                {project.imprint || 'Editorial MYOOZ InC'}
              </div>
            </div>
          </div>
        )}

        {pg.kind === 'dedication' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '14% 8%' }}>
            <div style={{ marginTop: '24%', textAlign: 'center', fontStyle: 'italic', color: '#47403a', fontSize: '0.96em' }}>
              {project.dedication || ' '}
            </div>
            <div style={{ fontSize: '0.64em', color: '#7a7066', lineHeight: 1.45 }}>
              © {new Date().getFullYear()} {project.author}<br />
              {project.imprint || 'Editorial MYOOZ InC'} · Formato {specs.trim.id}"<br />
              {project.isbn ? `ISBN: ${project.isbn}` : 'Edición preparada en Crayon'}
            </div>
          </div>
        )}

        {pg.kind === 'toc' && (
          <div style={{ flex: 1, paddingTop: '8%' }}>
            <div style={{ textAlign: 'center', fontSize: '1.15em', fontWeight: 700, marginBottom: '1.1em' }}>
              Contenido
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45em' }}>
              {project.chapters.map((ch) => {
                const startPg = (chapterStartPage[ch.id] ?? 0) + 1;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      onSelectChapter(ch.id);
                      const idx = chapterStartPage[ch.id] ?? 0;
                      setPageIdx(expanded ? idx - (idx % 2) : idx);
                    }}
                    style={{
                      border: 0,
                      background: 'transparent',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      textAlign: 'left',
                      fontFamily: 'inherit',
                      fontSize: '0.88em',
                      color: '#2b2622',
                      cursor: 'pointer',
                      padding: '2px 0',
                      borderBottom: '1px dotted rgba(0,0,0,0.14)',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch.title}</span>
                    <span style={{ color: '#7a7066', flex: 'none' }}>{startPg}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {pg.kind === 'chapter' && (
          <>
            {project.kdp.runningHeaders && !pg.isChapterOpener && (
              <div className="cr-kdp-header-run">{pg.header}</div>
            )}
            <div className="cr-kdp-body">
              {pg.isChapterOpener && (
                <div style={{ textAlign: 'center', margin: '8% 0 7%' }}>
                  <h3 style={{ fontSize: '1.3em', fontWeight: 700, lineHeight: 1.2 }}>{pg.chapterTitle}</h3>
                  {pg.chapterSubtitle && (
                    <p style={{ textAlign: 'center', fontStyle: 'italic', color: '#6b6258', fontSize: '0.86em', marginTop: '0.25rem' }}>
                      {pg.chapterSubtitle}
                    </p>
                  )}
                  <div style={{ width: '36px', height: '1px', background: '#c9bfb3', margin: '0.55rem auto 0' }} />
                </div>
              )}

              {pg.blocks.map((blk, i) => {
                if (blk.type === 'heading') {
                  return <h4 key={i} style={{ margin: '0.75em 0 0.3em', fontWeight: 700 }}>{blk.text}</h4>;
                }
                if (blk.type === 'blockquote') {
                  return (
                    <blockquote
                      key={i}
                      style={{
                        borderLeft: '2px solid #b8543b',
                        paddingLeft: '0.65em',
                        margin: '0.6em 0.5em',
                        fontStyle: 'italic',
                        color: '#4a423b',
                      }}
                    >
                      {blk.text}
                    </blockquote>
                  );
                }
                if (blk.type === 'divider') {
                  return <div key={i} style={{ textAlign: 'center', margin: '0.65em 0', color: '#8a7e72' }}>· · ·</div>;
                }
                if (blk.type === 'image') {
                  return (
                    <img
                      key={i}
                      src={blk.src}
                      alt={blk.alt}
                      style={{ cursor: onEditInlineImage ? 'pointer' : 'default' }}
                      title="Haz clic para editar esta imagen"
                      onClick={() => onEditInlineImage?.(blk.src, blk.alt)}
                    />
                  );
                }
                const isDrop = project.kdp.dropCaps && pg.isChapterOpener && i === 0 && blk.text.length > 1;
                return (
                  <p key={i} style={{ textIndent: i === 0 && pg.isChapterOpener ? '0' : '1.05em' }}>
                    {isDrop ? (
                      <>
                        <span
                          style={{
                            float: 'left',
                            fontSize: '2.4em',
                            lineHeight: 0.84,
                            paddingRight: '0.12em',
                            fontWeight: 700,
                            color: '#b8543b',
                          }}
                        >
                          {blk.text[0]}
                        </span>
                        {blk.text.slice(1)}
                      </>
                    ) : (
                      blk.text
                    )}
                  </p>
                );
              })}
            </div>
            {project.kdp.pageNumbers && <div className="cr-kdp-num">{pg.pageNumber}</div>}
          </>
        )}
      </div>
    );
  };

  return (
    <aside className={`cr-preview-pane ${expanded ? 'is-expanded' : ''}`} aria-label="Vista previa en vivo del libro">
      <div className="cr-preview-bar">
        <div className="cr-segmented">
          <button type="button" className={mode === 'pages' ? 'is-active' : ''} onClick={() => setMode('pages')}>
            Páginas
          </button>
          <button type="button" className={mode === '3d' ? 'is-active' : ''} onClick={() => setMode('3d')}>
            Libro 3D
          </button>
          <button type="button" className={mode === 'wrap' ? 'is-active' : ''} onClick={() => setMode('wrap')}>
            Pliego
          </button>
        </div>

        <button
          type="button"
          className="cr-icon-btn"
          onClick={onToggleExpand}
          title={expanded ? 'Volver a vista dividida' : 'Explorar libro a pantalla completa'}
        >
          {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
      </div>

      {mode === 'pages' && (
        <div className="cr-preview-stage">
          <div className={`cr-kdp-spread ${expanded ? '' : 'is-single'}`}>
            {visiblePages.map((pg, idx) => renderPage(pg, expanded ? (idx === 0 ? 'verso' : 'recto') : pg.pageNumber % 2 === 1 ? 'recto' : 'verso'))}
          </div>

          <div className="cr-preview-pager">
            <button
              type="button"
              className="cr-icon-btn"
              disabled={safeIdx <= 0}
              onClick={() => setPageIdx((i) => Math.max(0, i - stepSize))}
              aria-label="Página anterior"
            >
              <ChevronLeft size={16} />
            </button>

            <span className="cr-spec-caption">
              {expanded
                ? `Pág. ${safeIdx + 1}–${Math.min(pages.length, safeIdx + 2)} de ${pages.length}`
                : `Pág. ${safeIdx + 1} de ${pages.length}`}
              {' · '}
              {specs.trim.id}"
            </span>

            <button
              type="button"
              className="cr-icon-btn"
              disabled={safeIdx + stepSize >= pages.length}
              onClick={() => setPageIdx((i) => Math.min(pages.length - stepSize, i + stepSize))}
              aria-label="Página siguiente"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* Quick Front Matter Jump */}
          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="cr-mini-pill" onClick={() => setPageIdx(0)}>
              Portadilla
            </button>
            <button type="button" className="cr-mini-pill" onClick={() => setPageIdx(2)}>
              Índice
            </button>
            {project.chapters.map((ch, idx) => (
              <button
                key={ch.id}
                type="button"
                className={`cr-mini-pill ${ch.id === activeChapterId ? 'is-active' : ''}`}
                onClick={() => {
                  onSelectChapter(ch.id);
                  const start = chapterStartPage[ch.id] ?? 0;
                  setPageIdx(expanded ? start - (start % 2) : start);
                }}
              >
                Cap. {idx + 1}
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === '3d' && (
        <div className="cr-preview-stage">
          <div className="cr-3d-scene" style={{ padding: '1rem 0.5rem 1.5rem' }}>
            <div
              className={`cr-book-3d ${flipped3d ? 'is-flipped' : ''}`}
              style={{ width: expanded ? '260px' : '210px' }}
              onClick={() => setFlipped3d((f) => !f)}
              title="Haz clic para girar"
            >
              <div className="cr-book-face cr-book-front" style={frontBgStyle}>
                {!project.cover.rawFrontArtOnly && (
                  <>
                    {project.cover.frontImageUrl && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'linear-gradient(180deg, rgba(14,10,8,0.58) 0%, rgba(14,10,8,0.06) 44%, rgba(14,10,8,0.68) 100%)',
                          pointerEvents: 'none',
                        }}
                      />
                    )}
                    <div style={{ position: 'relative', zIndex: 1, marginTop: '10%' }}>
                      <div style={{ fontFamily: "'Bricolage Grotesque', serif", fontWeight: 700, fontSize: '1.15rem', lineHeight: 1.12 }}>
                        {project.title}
                      </div>
                      {project.subtitle && (
                        <div style={{ fontSize: '0.66rem', color: project.cover.accentColor, marginTop: '0.35rem' }}>
                          {project.subtitle}
                        </div>
                      )}
                    </div>
                    <div style={{ position: 'relative', zIndex: 1, fontSize: '0.64rem', fontWeight: 600, letterSpacing: '0.13em', textTransform: 'uppercase' }}>
                      {project.author}
                    </div>
                  </>
                )}
              </div>

              <div className="cr-book-spine" style={{ backgroundColor: project.cover.spineColor, color: project.cover.textColor }}>
                {project.cover.showSpineText && <span>{project.title}</span>}
              </div>
              <div className="cr-book-pages-edge" />

              <div className="cr-book-face cr-book-back" style={{ backgroundColor: project.cover.backBgColor, color: project.cover.textColor }}>
                <div>
                  <div style={{ fontFamily: "'Bricolage Grotesque', serif", fontWeight: 700, fontSize: '0.85rem', color: project.cover.accentColor, marginBottom: '0.45rem' }}>
                    {project.title}
                  </div>
                  <p style={{ fontFamily: "'EB Garamond', Georgia, serif", fontSize: '0.72rem', lineHeight: 1.5, opacity: 0.9, display: '-webkit-box', WebkitLineClamp: 9, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {project.synopsis}
                  </p>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                  <span style={{ fontSize: '0.52rem', letterSpacing: '0.09em', textTransform: 'uppercase', color: project.cover.accentColor }}>
                    {project.imprint || 'Editorial MYOOZ InC'}
                  </span>
                  {project.cover.showBarcodeZone && <div className="cr-barcode-zone" style={{ width: '60px', height: '36px' }}>ISBN</div>}
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="cr-btn cr-btn-sm" onClick={() => setFlipped3d((f) => !f)}>
              <RotateCw size={13} /> {flipped3d ? 'Portada' : 'Girar libro'}
            </button>
            {onEditCoverImage && (
              <button type="button" className="cr-btn cr-btn-sm" onClick={onEditCoverImage}>
                Editar imagen de portada
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'wrap' && (
        <div className="cr-preview-stage" style={{ justifyContent: 'center' }}>
          <div
            className="cr-wrap-spread"
            style={{
              aspectRatio: `${specs.coverTotalWidthIn} / ${specs.coverTotalHeightIn}`,
              backgroundColor: project.cover.backBgColor,
            }}
          >
            <div className="cr-wrap-back" style={{ backgroundColor: project.cover.backBgColor, color: project.cover.textColor, padding: '0.75rem' }}>
              <div>
                <div style={{ fontFamily: "'Bricolage Grotesque', serif", fontWeight: 700, fontSize: '0.7rem', color: project.cover.accentColor, marginBottom: '0.25rem' }}>
                  {project.title}
                </div>
                <p style={{ fontFamily: "'EB Garamond', Georgia, serif", fontSize: '0.56rem', lineHeight: 1.4, opacity: 0.9, display: '-webkit-box', WebkitLineClamp: 7, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {project.synopsis}
                </p>
              </div>
              {project.cover.showBarcodeZone && <div className="cr-barcode-zone" style={{ width: '56px', height: '32px', alignSelf: 'flex-end' }}>ISBN</div>}
            </div>
            <div className="cr-wrap-spine" style={{ width: `${spinePct}%`, backgroundColor: project.cover.spineColor, color: project.cover.textColor }}>
              {project.cover.showSpineText && specs.canHaveSpineText && <span>{project.title}</span>}
            </div>
            <div className="cr-wrap-front" style={{ ...frontBgStyle, padding: '0.75rem' }}>
              {!project.cover.rawFrontArtOnly && (
                <>
                  <div style={{ position: 'relative', zIndex: 1, marginTop: '10%', fontFamily: "'Bricolage Grotesque', serif", fontWeight: 700, fontSize: '0.82rem', lineHeight: 1.1 }}>
                    {project.title}
                  </div>
                  <div style={{ position: 'relative', zIndex: 1, fontSize: '0.52rem', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                    {project.author}
                  </div>
                </>
              )}
            </div>
          </div>
          <span className="cr-spec-caption" style={{ textAlign: 'center' }}>
            {specs.coverTotalWidthIn}" × {specs.coverTotalHeightIn}" · Lomo {specs.spineWidthMm} mm · 300 DPI
          </span>
        </div>
      )}
    </aside>
  );
};
