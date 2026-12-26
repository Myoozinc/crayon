import React, { useMemo, useState } from 'react';
import { BookOpen, Download, FileText, Layers, Loader2, Printer } from 'lucide-react';
import type { BookProject, KdpPaperType, KdpSettings, KdpTrimId, TypographyPresetId } from '../types/book';
import { KDP_PAPER_SPECS, KDP_TRIMS, TYPOGRAPHY_PRESETS, computeKdpSpecs } from '../lib/kdpSpecs';
import { exportKdpInteriorPdf } from '../lib/exportKdpPdf';
import { exportKdpCoverPdf } from '../lib/exportKdpCover';
import { exportEpub3 } from '../lib/exportEpub';
import { exportBookDocx } from '../lib/exportDocx';
import { downloadBlob, slugifyFilename } from '../lib/storage';

interface Props {
  project: BookProject;
  onUpdateProject: (patch: Partial<BookProject>) => void;
  onUpdateKdp: (patch: Partial<KdpSettings>) => void;
  onImportProject: (proj: BookProject) => void;
  onNotify: (msg: string) => void;
}

export const ExportKdpPanel: React.FC<Props> = ({
  project,
  onUpdateProject,
  onUpdateKdp,
  onNotify,
}) => {
  const specs = useMemo(() => computeKdpSpecs(project), [project]);
  const [busyExport, setBusyExport] = useState('');
  const [lastRealPages, setLastRealPages] = useState<number | null>(null);

  const slug = slugifyFilename(project.title);

  const handleExportPdf = async () => {
    setBusyExport('Preparando PDF interior Amazon KDP…');
    try {
      const { blob, actualPages } = await exportKdpInteriorPdf(project, (s) => setBusyExport(s));
      setLastRealPages(actualPages);
      downloadBlob(blob, `${slug}-interior-KDP-${specs.trim.id}.pdf`);
      onNotify(`PDF interior descargado (${actualPages} páginas).`);
    } catch (err: any) {
      onNotify(err?.message || 'Error exportando el PDF interior.');
    } finally {
      setBusyExport('');
    }
  };

  const handleExportCover = async () => {
    setBusyExport('Renderizando portada 300 DPI…');
    try {
      const blob = await exportKdpCoverPdf(project, lastRealPages || undefined, (s) => setBusyExport(s));
      downloadBlob(blob, `${slug}-portada-KDP-300dpi.pdf`);
      onNotify('Portada completa a 300 DPI descargada.');
    } catch (err: any) {
      onNotify(err?.message || 'Error exportando la portada.');
    } finally {
      setBusyExport('');
    }
  };

  const handleExportEpub = async () => {
    setBusyExport('Empaquetando EPUB 3 para Kindle…');
    try {
      const blob = await exportEpub3(project, (s) => setBusyExport(s));
      downloadBlob(blob, `${slug}-kindle.epub`);
      onNotify('Archivo EPUB 3 descargado.');
    } catch (err: any) {
      onNotify(err?.message || 'Error generando EPUB 3.');
    } finally {
      setBusyExport('');
    }
  };

  const handleExportDocx = async () => {
    setBusyExport('Generando Word (.docx)…');
    try {
      const blob = await exportBookDocx(project, (s) => setBusyExport(s));
      downloadBlob(blob, `${slug}-manuscrito.docx`);
      onNotify('Manuscrito Word (.docx) descargado.');
    } catch (err: any) {
      onNotify(err?.message || 'Error generando DOCX.');
    } finally {
      setBusyExport('');
    }
  };

  return (
    <div className="cr-canvas cr-canvas-wide" style={{ maxWidth: '1000px' }}>
      <div className="cr-page-intro">
        <h1>Publicar en Amazon KDP</h1>
        <p>
          Descarga tus archivos finales con márgenes espejo, lomo calculado a 300 DPI y formato oficial de Kindle.
        </p>
      </div>

      {busyExport && (
        <div className="cr-status-line" style={{ alignSelf: 'flex-start' }}>
          <Loader2 size={14} className="spin" />
          <span>{busyExport}</span>
        </div>
      )}

      {/* Clean 2x2 Download Grid */}
      <div className="cr-export-grid">
        <div className="cr-export-tile">
          <div>
            <div className="cr-export-tile-head">
              <h3>Interior impreso (PDF)</h3>
              <span className="cr-export-tag">Tapa blanda</span>
            </div>
            <p>
              {specs.pageWidthIn.toFixed(2)}" × {specs.pageHeightIn.toFixed(2)}" · Márgenes espejo · Índice paginado · Fuentes embebidas.
            </p>
          </div>
          <div>
            <button
              type="button"
              className="cr-btn cr-btn-ink"
              disabled={Boolean(busyExport)}
              onClick={handleExportPdf}
            >
              <Printer size={14} /> Descargar PDF interior
            </button>
          </div>
        </div>

        <div className="cr-export-tile">
          <div>
            <div className="cr-export-tile-head">
              <h3>Portada completa (PDF)</h3>
              <span className="cr-export-tag">300 DPI</span>
            </div>
            <p>
              {specs.coverTotalWidthIn}" × {specs.coverTotalHeightIn}" · Lomo exacto de {specs.spineWidthMm} mm + sangrado 0.125".
            </p>
          </div>
          <div>
            <button
              type="button"
              className="cr-btn cr-btn-crayon"
              disabled={Boolean(busyExport)}
              onClick={handleExportCover}
            >
              <Layers size={14} /> Descargar portada KDP
            </button>
          </div>
        </div>

        <div className="cr-export-tile">
          <div>
            <div className="cr-export-tile-head">
              <h3>Kindle eBook (EPUB 3)</h3>
              <span className="cr-export-tag">Digital</span>
            </div>
            <p>
              Formato oficial recomendado por Amazon Kindle con portada, tabla de contenidos navegable e imágenes.
            </p>
          </div>
          <div>
            <button
              type="button"
              className="cr-btn"
              disabled={Boolean(busyExport)}
              onClick={handleExportEpub}
            >
              <BookOpen size={14} /> Descargar .epub
            </button>
          </div>
        </div>

        <div className="cr-export-tile">
          <div>
            <div className="cr-export-tile-head">
              <h3>Manuscrito Word (DOCX)</h3>
              <span className="cr-export-tag">Editable</span>
            </div>
            <p>
              Documento limpio compatible con Microsoft Word, Google Docs y revisión editorial externa.
            </p>
          </div>
          <div>
            <button
              type="button"
              className="cr-btn"
              disabled={Boolean(busyExport)}
              onClick={handleExportDocx}
            >
              <FileText size={14} /> Descargar .docx
            </button>
          </div>
        </div>
      </div>

      {/* Clean 2-Column Technical Specs & Quiet Preflight */}
      <div className="cr-publish-columns">
        <div className="cr-card" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <div className="cr-sheet-eyebrow">Formato del libro</div>

          <div className="cr-field-grid">
            <div className="cr-field">
              <label>Tamaño de corte (KDP)</label>
              <select
                className="cr-select"
                value={project.kdp.trimSize}
                onChange={(e) => onUpdateKdp({ trimSize: e.target.value as KdpTrimId })}
              >
                {Object.values(KDP_TRIMS).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="cr-field">
              <label>Papel e interior</label>
              <select
                className="cr-select"
                value={project.kdp.paperType}
                onChange={(e) => onUpdateKdp({ paperType: e.target.value as KdpPaperType })}
              >
                {Object.entries(KDP_PAPER_SPECS).map(([id, p]) => (
                  <option key={id} value={id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="cr-field">
              <label>Tipografía</label>
              <select
                className="cr-select"
                value={project.kdp.typography}
                onChange={(e) => onUpdateKdp({ typography: e.target.value as TypographyPresetId })}
              >
                {Object.entries(TYPOGRAPHY_PRESETS).map(([id, t]) => (
                  <option key={id} value={id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="cr-field">
              <label>ISBN (opcional)</label>
              <input
                className="cr-input"
                placeholder="Amazon asigna uno gratis"
                value={project.isbn}
                onChange={(e) => onUpdateProject({ isbn: e.target.value })}
              />
            </div>

            <div className="cr-field">
              <label>Cuerpo de texto · {project.kdp.fontSizePt} pt</label>
              <input
                type="range"
                min={10}
                max={14}
                step={0.5}
                value={project.kdp.fontSizePt}
                onChange={(e) => onUpdateKdp({ fontSizePt: parseFloat(e.target.value) })}
                style={{ accentColor: 'var(--crayon)' }}
              />
            </div>

            <div className="cr-field">
              <label>Interlineado · {project.kdp.lineHeight.toFixed(2)}</label>
              <input
                type="range"
                min={1.3}
                max={1.75}
                step={0.05}
                value={project.kdp.lineHeight}
                onChange={(e) => onUpdateKdp({ lineHeight: parseFloat(e.target.value) })}
                style={{ accentColor: 'var(--crayon)' }}
              />
            </div>
          </div>

          <div className="cr-field">
            <label>Dedicatoria (opcional)</label>
            <input
              className="cr-input"
              value={project.dedication}
              onChange={(e) => onUpdateProject({ dedication: e.target.value })}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.9rem 1.25rem', paddingTop: '0.35rem' }}>
            <label className="cr-quiet-toggle">
              <input
                type="checkbox"
                checked={project.kdp.bleed}
                onChange={(e) => onUpdateKdp({ bleed: e.target.checked })}
              />
              <span>Sangrado (+0.125")</span>
            </label>
            <label className="cr-quiet-toggle">
              <input
                type="checkbox"
                checked={project.kdp.runningHeaders}
                onChange={(e) => onUpdateKdp({ runningHeaders: e.target.checked })}
              />
              <span>Encabezados</span>
            </label>
            <label className="cr-quiet-toggle">
              <input
                type="checkbox"
                checked={project.kdp.pageNumbers}
                onChange={(e) => onUpdateKdp({ pageNumbers: e.target.checked })}
              />
              <span>Numeración</span>
            </label>
            <label className="cr-quiet-toggle">
              <input
                type="checkbox"
                checked={project.kdp.dropCaps}
                onChange={(e) => onUpdateKdp({ dropCaps: e.target.checked })}
              />
              <span>Letras capitales</span>
            </label>
          </div>
        </div>

        <div className="cr-card">
          <div className="cr-sheet-eyebrow" style={{ marginBottom: '0.65rem' }}>Revisión Amazon KDP</div>
          <div>
            {specs.checks.map((c) => (
              <div className="cr-check-item" key={c.id}>
                <span
                  className="cr-status-dot"
                  style={{ backgroundColor: c.ok && !c.warn ? 'var(--sage)' : 'var(--amber)' }}
                />
                <div>
                  <div style={{ fontSize: '0.81rem', fontWeight: 600 }}>{c.label}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ink-2)', lineHeight: 1.45 }}>{c.detail}</div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--hairline)', fontSize: '0.74rem', color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Download size={13} /> Respaldo (.crayon.json) disponible en el menú ⋯ superior.
          </div>
        </div>
      </div>
    </div>
  );
};
