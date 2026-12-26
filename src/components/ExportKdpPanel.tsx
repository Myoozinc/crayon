import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookDown,
  CheckCircle2,
  Download,
  FileJson,
  FileText,
  Layers,
  Loader2,
  Printer,
  Upload,
} from 'lucide-react';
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
  onImportProject,
  onNotify,
}) => {
  const specs = useMemo(() => computeKdpSpecs(project), [project]);
  const [busyExport, setBusyExport] = useState('');
  const [lastRealPages, setLastRealPages] = useState<number | null>(null);

  const slug = slugifyFilename(project.title);

  const handleExportPdf = async () => {
    setBusyExport('Generando PDF Interior Amazon KDP...');
    try {
      const { blob, actualPages } = await exportKdpInteriorPdf(project, (s) => setBusyExport(s));
      setLastRealPages(actualPages);
      downloadBlob(blob, `${slug}-interior-KDP-${specs.trim.id}.pdf`);
      onNotify(`PDF Interior listo (${actualPages} páginas exactas para Amazon KDP).`);
    } catch (err: any) {
      onNotify(err?.message || 'Error exportando el PDF Interior.');
    } finally {
      setBusyExport('');
    }
  };

  const handleExportCover = async () => {
    setBusyExport('Renderizando portada envolvente 300 DPI...');
    try {
      const blob = await exportKdpCoverPdf(project, lastRealPages || undefined, (s) => setBusyExport(s));
      downloadBlob(blob, `${slug}-portada-KDP-300dpi.pdf`);
      onNotify('PDF de Portada completa (contraportada + lomo + portada a 300 DPI) descargado.');
    } catch (err: any) {
      onNotify(err?.message || 'Error exportando la portada PDF.');
    } finally {
      setBusyExport('');
    }
  };

  const handleExportEpub = async () => {
    setBusyExport('Empaquetando EPUB 3 oficial...');
    try {
      const blob = await exportEpub3(project, (s) => setBusyExport(s));
      downloadBlob(blob, `${slug}-kindle.epub`);
      onNotify('Archivo EPUB 3 listo para subir directamente a Amazon Kindle KDP.');
    } catch (err: any) {
      onNotify(err?.message || 'Error generando EPUB 3.');
    } finally {
      setBusyExport('');
    }
  };

  const handleExportDocx = async () => {
    setBusyExport('Generando manuscrito Word (.docx)...');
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

  const handleBackupJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${slug}.crayon.json`);
    onNotify('Proyecto respaldado en archivo .crayon.json.');
  };

  const handleRestoreJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as BookProject;
        if (!parsed.chapters || !Array.isArray(parsed.chapters)) {
          throw new Error('Archivo de proyecto inválido');
        }
        onImportProject(parsed);
        onNotify(`Proyecto "${parsed.title}" cargado correctamente.`);
      } catch (err: any) {
        onNotify(err?.message || 'No se pudo leer el archivo .crayon.json.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="editor-shell">
      {/* KDP Specifications Selector */}
      <div className="paper-card">
        <div className="section-title">
          <Layers size={19} color="var(--crayon-green)" />
          <span>Especificaciones oficiales de Amazon KDP</span>
        </div>
        <p className="section-sub">
          Ajusta el formato físico y la tipografía. Crayon recalcula automáticamente el gutter, el sangrado y el ancho exacto del lomo.
        </p>

        <div className="field-grid" style={{ marginBottom: '0.9rem' }}>
          <div className="field">
            <label>Tamaño de corte (Trim Size)</label>
            <select
              className="select"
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

          <div className="field">
            <label>Tipo de papel e interior</label>
            <select
              className="select"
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

          <div className="field">
            <label>Tipografía del interior</label>
            <select
              className="select"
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

          <div className="field">
            <label>ISBN (opcional — Amazon puede asignar uno gratis)</label>
            <input
              className="input"
              placeholder="Ej.: 979-8-..."
              value={project.isbn}
              onChange={(e) => onUpdateProject({ isbn: e.target.value })}
            />
          </div>

          <div className="field">
            <label>Tamaño de letra: {project.kdp.fontSizePt} pt</label>
            <input
              type="range"
              min={10}
              max={14}
              step={0.5}
              value={project.kdp.fontSizePt}
              onChange={(e) => onUpdateKdp({ fontSizePt: parseFloat(e.target.value) })}
            />
          </div>

          <div className="field">
            <label>Interlineado: {project.kdp.lineHeight.toFixed(2)}</label>
            <input
              type="range"
              min={1.3}
              max={1.75}
              step={0.05}
              value={project.kdp.lineHeight}
              onChange={(e) => onUpdateKdp({ lineHeight: parseFloat(e.target.value) })}
            />
          </div>
        </div>

        <div className="field" style={{ marginBottom: '0.85rem' }}>
          <label>Dedicatoria (opcional — se coloca en página impar tras los créditos)</label>
          <input
            className="input"
            value={project.dedication}
            onChange={(e) => onUpdateProject({ dedication: e.target.value })}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.1rem', fontSize: '0.82rem' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={project.kdp.bleed}
              onChange={(e) => onUpdateKdp({ bleed: e.target.checked })}
            />
            <span>Con sangrado (+0.125" para ilustraciones al borde)</span>
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={project.kdp.runningHeaders}
              onChange={(e) => onUpdateKdp({ runningHeaders: e.target.checked })}
            />
            <span>Encabezados corridos</span>
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={project.kdp.pageNumbers}
              onChange={(e) => onUpdateKdp({ pageNumbers: e.target.checked })}
            />
            <span>Numeración de páginas</span>
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={project.kdp.dropCaps}
              onChange={(e) => onUpdateKdp({ dropCaps: e.target.checked })}
            />
            <span>Letras capitales al inicio de capítulo</span>
          </label>
        </div>
      </div>

      {/* Live Preflight Checklist */}
      <div className="paper-card">
        <div className="section-title">
          <CheckCircle2 size={18} color="var(--crayon-green)" />
          <span>Verificación técnica Amazon KDP (Preflight)</span>
        </div>
        <div className="check-list">
          {specs.checks.map((c) => (
            <div className="check-row" key={c.id}>
              {c.ok && !c.warn ? (
                <CheckCircle2 size={17} color="var(--crayon-green)" style={{ flex: 'none', marginTop: '2px' }} />
              ) : (
                <AlertTriangle size={17} color="var(--crayon-gold)" style={{ flex: 'none', marginTop: '2px' }} />
              )}
              <div>
                <strong style={{ display: 'block', fontSize: '0.82rem' }}>{c.label}</strong>
                <span style={{ fontSize: '0.77rem', color: 'var(--ink-soft)' }}>{c.detail}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {busyExport && (
        <div
          className="paper-card"
          style={{
            background: 'var(--crayon-green-soft)',
            borderColor: 'var(--crayon-green)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            fontWeight: 700,
          }}
        >
          <Loader2 size={18} className="spin" color="var(--crayon-green)" />
          <span>{busyExport}</span>
        </div>
      )}

      {/* 4 Real Export Cards */}
      <div className="export-grid">
        <div className="export-card">
          <div>
            <span className="export-badge" style={{ background: 'var(--crayon-green-soft)', color: 'var(--crayon-green)' }}>
              Tapa Blanda · Impresión
            </span>
            <h3 className="section-title" style={{ marginTop: '0.5rem' }}>
              <Printer size={17} /> PDF Interior KDP
            </h3>
            <p className="section-sub" style={{ marginBottom: 0 }}>
              {specs.pageWidthIn.toFixed(3)}" × {specs.pageHeightIn.toFixed(3)}" · Márgenes espejo · Índice con números reales · Fuentes embebidas · Mín. 24 páginas.
            </p>
          </div>
          <button type="button" className="btn btn-green" disabled={Boolean(busyExport)} onClick={handleExportPdf}>
            <Download size={15} /> Descargar PDF Interior
          </button>
        </div>

        <div className="export-card">
          <div>
            <span className="export-badge" style={{ background: 'var(--crayon-berry-soft)', color: 'var(--crayon-berry)' }}>
              300 DPI · Lomo Exacto
            </span>
            <h3 className="section-title" style={{ marginTop: '0.5rem' }}>
              <BookDown size={17} /> PDF Portada Completa
            </h3>
            <p className="section-sub" style={{ marginBottom: 0 }}>
              Spread {specs.coverTotalWidthIn}" × {specs.coverTotalHeightIn}" ({specs.coverWidthPx300}×{specs.coverHeightPx300} px) con lomo de {specs.spineWidthMm} mm y sangrado 0.125".
            </p>
          </div>
          <button type="button" className="btn btn-berry" disabled={Boolean(busyExport)} onClick={handleExportCover}>
            <Download size={15} /> Descargar Portada KDP
          </button>
        </div>

        <div className="export-card">
          <div>
            <span className="export-badge" style={{ background: 'var(--crayon-blue-soft)', color: 'var(--crayon-blue)' }}>
              Kindle eBook Oficial
            </span>
            <h3 className="section-title" style={{ marginTop: '0.5rem' }}>
              <BookDown size={17} /> eBook EPUB 3
            </h3>
            <p className="section-sub" style={{ marginBottom: 0 }}>
              Formato oficial preferido por Amazon Kindle con portada, índice navegable (nav.xhtml + NCX) e imágenes incrustadas.
            </p>
          </div>
          <button type="button" className="btn btn-blue" disabled={Boolean(busyExport)} onClick={handleExportEpub}>
            <Download size={15} /> Descargar .epub
          </button>
        </div>

        <div className="export-card">
          <div>
            <span className="export-badge" style={{ background: 'var(--crayon-clay-soft)', color: 'var(--crayon-clay)' }}>
              Editable · Respaldo
            </span>
            <h3 className="section-title" style={{ marginTop: '0.5rem' }}>
              <FileText size={17} /> Word (.docx) y Respaldo
            </h3>
            <p className="section-sub" style={{ marginBottom: 0 }}>
              Descarga tu manuscrito editable en Word o guarda el proyecto completo (.crayon.json) para continuarlo en otro equipo.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={Boolean(busyExport)} onClick={handleExportDocx}>
              <Download size={14} /> .docx
            </button>
            <button type="button" className="btn btn-sm" onClick={handleBackupJson}>
              <FileJson size={14} /> Guardar
            </button>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Cargar
              <input type="file" accept=".json" hidden onChange={handleRestoreJson} />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
