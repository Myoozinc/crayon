import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { BookProject } from '../types/book';
import { KDP_PAPER_SPECS, TYPOGRAPHY_PRESETS, computeKdpSpecs } from '../lib/kdpSpecs';
import { parseChapterHtmlToBlocks, type BookBlock } from '../lib/htmlParser';

interface Props {
  project: BookProject;
  activeChapterId: string;
}

interface PreviewPage {
  pageNumber: number;
  header: string;
  isChapterOpener?: boolean;
  chapterTitle?: string;
  chapterSubtitle?: string;
  blocks: BookBlock[];
}

export const KdpBookPreview: React.FC<Props> = ({ project, activeChapterId }) => {
  const specs = useMemo(() => computeKdpSpecs(project), [project]);
  const paper = KDP_PAPER_SPECS[project.kdp.paperType] || KDP_PAPER_SPECS.cream;
  const fontCss = TYPOGRAPHY_PRESETS[project.kdp.typography]?.fontFamilyCss || 'Georgia, serif';

  const pages = useMemo<PreviewPage[]>(() => {
    const active = project.chapters.find((c) => c.id === activeChapterId) || project.chapters[0];
    if (!active) return [];

    const blocks = parseChapterHtmlToBlocks(active.html);
    const out: PreviewPage[] = [];
    const maxWeight = Math.round(1350 * ((specs.trim.widthIn * specs.trim.heightIn) / (6 * 9)));

    let curBlocks: BookBlock[] = [];
    let curWeight = 320; // Chapter opener header space
    let isOpener = true;
    let pNum = 1;

    for (const blk of blocks) {
      const weight =
        blk.type === 'image'
          ? 620
          : blk.type === 'divider'
            ? 120
            : blk.type === 'heading'
              ? 180
              : Math.max(90, blk.text.length);

      if (curBlocks.length > 0 && curWeight + weight > maxWeight) {
        out.push({
          pageNumber: pNum++,
          header: pNum % 2 === 0 ? project.title : active.title,
          isChapterOpener: isOpener,
          chapterTitle: isOpener ? active.title : undefined,
          chapterSubtitle: isOpener ? active.subtitle : undefined,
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
      header: pNum % 2 === 0 ? project.title : active.title,
      isChapterOpener: isOpener,
      chapterTitle: isOpener ? active.title : undefined,
      chapterSubtitle: isOpener ? active.subtitle : undefined,
      blocks: curBlocks,
    });

    if (out.length % 2 === 1) {
      out.push({
        pageNumber: pNum,
        header: project.title,
        blocks: [],
      });
    }
    return out;
  }, [project, activeChapterId, specs.trim.widthIn, specs.trim.heightIn]);

  const [spreadIdx, setSpreadIdx] = useState(0);
  const maxSpread = Math.max(0, Math.ceil(pages.length / 2) - 1);
  const safeSpread = Math.min(spreadIdx, maxSpread);
  const leftPage = pages[safeSpread * 2];
  const rightPage = pages[safeSpread * 2 + 1];

  const padTopPct = (specs.topMarginIn / specs.trim.heightIn) * 100;
  const padBottomPct = (specs.bottomMarginIn / specs.trim.heightIn) * 100;
  const padInPct = (specs.insideMarginIn / specs.trim.widthIn) * 100;
  const padOutPct = (specs.outsideMarginIn / specs.trim.widthIn) * 100;

  const renderPage = (pg: PreviewPage | undefined, side: 'verso' | 'recto') => {
    if (!pg) return null;
    const padLeft = side === 'recto' ? `${padInPct.toFixed(1)}%` : `${padOutPct.toFixed(1)}%`;
    const padRight = side === 'recto' ? `${padOutPct.toFixed(1)}%` : `${padInPct.toFixed(1)}%`;
    return (
      <div
        className={`kdp-page ${side}`}
        style={{
          aspectRatio: `${specs.trim.widthIn} / ${specs.trim.heightIn}`,
          backgroundColor: paper.color,
          padding: `${padTopPct.toFixed(1)}% ${padRight} ${padBottomPct.toFixed(1)}% ${padLeft}`,
          fontFamily: fontCss,
          fontSize: `${Math.max(10.5, project.kdp.fontSizePt * 0.92)}px`,
          lineHeight: project.kdp.lineHeight,
        }}
      >
        {project.kdp.runningHeaders && !pg.isChapterOpener && (
          <div className="kdp-running-header">{pg.header}</div>
        )}
        <div className="kdp-page-body">
          {pg.isChapterOpener && (
            <div style={{ textAlign: 'center', margin: '10% 0 8%' }}>
              <h3 style={{ fontSize: '1.35em', fontWeight: 700 }}>{pg.chapterTitle}</h3>
              {pg.chapterSubtitle && (
                <p style={{ textAlign: 'center', fontStyle: 'italic', color: '#6b6258', fontSize: '0.88em', marginTop: '0.25rem' }}>
                  {pg.chapterSubtitle}
                </p>
              )}
              <div style={{ width: '48px', height: '1px', background: '#c9bfb3', margin: '0.65rem auto 0' }} />
            </div>
          )}

          {pg.blocks.map((blk, i) => {
            if (blk.type === 'heading') {
              return <h4 key={i} style={{ margin: '0.8em 0 0.35em', fontWeight: 700 }}>{blk.text}</h4>;
            }
            if (blk.type === 'blockquote') {
              return (
                <blockquote
                  key={i}
                  style={{
                    borderLeft: '2px solid #A96852',
                    paddingLeft: '0.7em',
                    margin: '0.65em 0.6em',
                    fontStyle: 'italic',
                    color: '#4a423b',
                  }}
                >
                  {blk.text}
                </blockquote>
              );
            }
            if (blk.type === 'divider') {
              return <div key={i} style={{ textAlign: 'center', margin: '0.7em 0', color: '#8a7e72' }}>* * *</div>;
            }
            if (blk.type === 'image') {
              return <img key={i} src={blk.src} alt={blk.alt} />;
            }
            const isDrop = project.kdp.dropCaps && pg.isChapterOpener && i === 0 && blk.text.length > 1;
            return (
              <p key={i} style={{ textIndent: i === 0 && pg.isChapterOpener ? '0' : '1.1em' }}>
                {isDrop ? (
                  <>
                    <span
                      style={{
                        float: 'left',
                        fontSize: '2.5em',
                        lineHeight: 0.84,
                        paddingRight: '0.12em',
                        fontWeight: 700,
                        color: '#A96852',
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
        {project.kdp.pageNumbers && <div className="kdp-page-num">{pg.pageNumber}</div>}
      </div>
    );
  };

  return (
    <div className="kdp-spread-stage">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', maxWidth: '820px', flexWrap: 'wrap', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-soft)' }}>
          Vista impresa real · {specs.trim.label} · Gutter {specs.insideMarginIn.toFixed(3)}"
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={safeSpread <= 0}
            onClick={() => setSpreadIdx((s) => Math.max(0, s - 1))}
          >
            <ChevronLeft size={14} /> Anterior
          </button>
          <span style={{ fontSize: '0.76rem', fontWeight: 700 }}>
            Pliego {safeSpread + 1} / {maxSpread + 1}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={safeSpread >= maxSpread}
            onClick={() => setSpreadIdx((s) => Math.min(maxSpread, s + 1))}
          >
            Siguiente <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="kdp-spread">
        {renderPage(leftPage, 'verso')}
        {renderPage(rightPage, 'recto')}
      </div>
    </div>
  );
};
