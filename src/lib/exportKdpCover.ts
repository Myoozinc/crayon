import { PDFDocument } from 'pdf-lib';
import type { BookProject } from '../types/book';
import { BLEED_IN, computeKdpSpecs } from './kdpSpecs';

const DPI = 300;
const PT_PER_IN = 72;

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function exportKdpCoverPdf(
  project: BookProject,
  overridePageCount?: number,
  onProgress?: (msg: string) => void
): Promise<Blob> {
  onProgress?.('Calculando dimensiones exactas de portada + lomo a 300 DPI...');
  const baseSpecs = computeKdpSpecs(project);
  const pages = overridePageCount ? Math.max(24, overridePageCount) : baseSpecs.estimatedPages;
  const paperMult =
    project.kdp.paperType === 'cream'
      ? 0.0025
      : project.kdp.paperType === 'premium_color'
        ? 0.002347
        : 0.002252;

  const spineWIn = pages * paperMult;
  const trimWIn = baseSpecs.trim.widthIn;
  const trimHIn = baseSpecs.trim.heightIn;
  const totalWIn = BLEED_IN + trimWIn + spineWIn + trimWIn + BLEED_IN;
  const totalHIn = BLEED_IN + trimHIn + BLEED_IN;

  const canvasW = Math.round(totalWIn * DPI);
  const canvasH = Math.round(totalHIn * DPI);

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el lienzo 300 DPI');

  const bleedPx = BLEED_IN * DPI;
  const trimWPx = trimWIn * DPI;
  const trimHPx = trimHIn * DPI;
  const spineWPx = spineWIn * DPI;

  const backX = bleedPx;
  const spineX = bleedPx + trimWPx;
  const frontX = spineX + spineWPx;

  // 1. Base background fill across entire cover (including bleed)
  ctx.fillStyle = project.cover.backBgColor || '#2a1d19';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // 2. Spine background
  ctx.fillStyle = project.cover.spineColor || '#A96852';
  ctx.fillRect(spineX, 0, spineWPx, canvasH);

  // Subtle crease shadows along spine hinges
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(spineX - 4, 0, 8, canvasH);
  ctx.fillRect(frontX - 4, 0, 8, canvasH);

  // 3. Front Cover Artwork (with bleed extending to top, bottom, and right edge)
  onProgress?.('Renderizando arte de portada y contraportada a 300 DPI...');
  const frontImg = await loadImage(project.cover.frontImageUrl);
  if (frontImg) {
    const destX = frontX;
    const destY = 0;
    const destW = trimWPx + bleedPx;
    const destH = canvasH;
    const imgRatio = frontImg.naturalWidth / frontImg.naturalHeight;
    const boxRatio = destW / destH;
    let sx = 0,
      sy = 0,
      sw = frontImg.naturalWidth,
      sh = frontImg.naturalHeight;
    if (imgRatio > boxRatio) {
      sw = frontImg.naturalHeight * boxRatio;
      sx = (frontImg.naturalWidth - sw) / 2;
    } else {
      sh = frontImg.naturalWidth / boxRatio;
      sy = (frontImg.naturalHeight - sh) / 2;
    }
    ctx.drawImage(frontImg, sx, sy, sw, sh, destX, destY, destW, destH);

    if (!project.cover.rawFrontArtOnly) {
      const grad = ctx.createLinearGradient(0, 0, 0, canvasH);
      grad.addColorStop(0, 'rgba(12, 9, 8, 0.56)');
      grad.addColorStop(0.35, 'rgba(12, 9, 8, 0.10)');
      grad.addColorStop(0.7, 'rgba(12, 9, 8, 0.14)');
      grad.addColorStop(1, 'rgba(12, 9, 8, 0.68)');
      ctx.fillStyle = grad;
      ctx.fillRect(destX, destY, destW, destH);
    }
  } else {
    // Clean modern editorial cover composition when no custom image is set
    const grad = ctx.createLinearGradient(frontX, 0, canvasW, canvasH);
    grad.addColorStop(0, project.cover.spineColor || '#A96852');
    grad.addColorStop(1, project.cover.backBgColor || '#2a1d19');
    ctx.fillStyle = grad;
    ctx.fillRect(frontX, 0, trimWPx + bleedPx, canvasH);

    // Subtle geometric editorial frame
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    const pad = DPI * 0.55;
    ctx.strokeRect(frontX + pad, bleedPx + pad, trimWPx - pad * 2, trimHPx - pad * 2);
  }

  // 4. Front Cover Typography (unless author chose raw full-art cover)
  if (!project.cover.rawFrontArtOnly) {
    const safePad = DPI * 0.55;
    const maxW = trimWPx - safePad * 2;
    const centerX = frontX + trimWPx / 2;

    ctx.textAlign = 'center';
    ctx.fillStyle = project.cover.textColor || '#FAF6F0';

    const titleSize = Math.round(DPI * 0.42);
    ctx.font = `700 ${titleSize}px "Bricolage Grotesque", Georgia, serif`;
    const titleLines = wrapCanvasLines(ctx, project.title || 'Sin título', maxW);
    let ty = bleedPx + DPI * 1.35;
    for (const ln of titleLines) {
      ctx.fillText(ln, centerX, ty);
      ty += titleSize * 1.18;
    }

    if (project.subtitle.trim()) {
      const subSize = Math.round(DPI * 0.18);
      ctx.font = `500 ${subSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = project.cover.accentColor || '#E8B8A2';
      const subLines = wrapCanvasLines(ctx, project.subtitle.trim(), maxW * 0.9);
      ty += DPI * 0.14;
      for (const ln of subLines) {
        ctx.fillText(ln, centerX, ty);
        ty += subSize * 1.35;
      }
    }

    if (project.author.trim()) {
      const authSize = Math.round(DPI * 0.21);
      ctx.font = `600 ${authSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = project.cover.textColor || '#FAF6F0';
      ctx.fillText(project.author.trim().toUpperCase(), centerX, bleedPx + trimHPx - DPI * 0.85);
    }
  }

  // 5. Spine Text (official KDP rule: >= 80 pages)
  if (project.cover.showSpineText && pages >= 80 && spineWPx >= 45) {
    ctx.save();
    ctx.translate(spineX + spineWPx / 2, canvasH / 2);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = project.cover.textColor || '#FAF6F0';
    const spSize = Math.min(Math.round(spineWPx * 0.46), Math.round(DPI * 0.16));
    ctx.font = `700 ${spSize}px "Bricolage Grotesque", sans-serif`;
    const spineLabel = project.author.trim()
      ? `${project.title}  ·  ${project.author}`
      : project.title;
    ctx.fillText(spineLabel.slice(0, 64), 0, 0);
    ctx.restore();
  }

  // 6. Back Cover Synopsis & Editorial Imprint (keeping 2"x1.2" barcode box clear at bottom-right!)
  {
    const safePad = DPI * 0.6;
    const textX = backX + safePad;
    const maxW = trimWPx - safePad * 2;
    ctx.textAlign = 'left';

    const headSize = Math.round(DPI * 0.22);
    ctx.font = `700 ${headSize}px "Bricolage Grotesque", Georgia, serif`;
    ctx.fillStyle = project.cover.accentColor || '#E8B8A2';
    const hLines = wrapCanvasLines(ctx, project.title || '', maxW);
    let by = bleedPx + DPI * 1.15;
    for (const ln of hLines) {
      ctx.fillText(ln, textX, by);
      by += headSize * 1.25;
    }

    by += DPI * 0.22;
    const synSize = Math.round(DPI * 0.145);
    ctx.font = `400 ${synSize}px "Lora", Georgia, serif`;
    ctx.fillStyle = project.cover.textColor || '#FAF6F0';
    const synLines = wrapCanvasLines(ctx, project.synopsis || '', maxW);
    const maxBackY = bleedPx + trimHPx - DPI * 1.95; // Leave safe space above KDP barcode box
    for (const ln of synLines) {
      if (by > maxBackY) break;
      ctx.fillText(ln, textX, by);
      by += synSize * 1.5;
    }

    // Imprint credit at bottom-left of back cover
    const impSize = Math.round(DPI * 0.12);
    ctx.font = `700 ${impSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = project.cover.accentColor || '#E8B8A2';
    ctx.fillText((project.imprint || 'Editorial MYOOZ InC').toUpperCase(), textX, bleedPx + trimHPx - DPI * 0.68);
  }

  onProgress?.('Empaquetando PDF de portada envolvente para Amazon KDP...');
  const jpgBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.94));
  if (!jpgBlob) throw new Error('Error generando imagen de portada 300 DPI');

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${project.title} — Portada KDP`);
  pdfDoc.setAuthor(project.author || 'MYOOZ InC');
  pdfDoc.setCreator('Crayon — MyoozLabs × Editorial MYOOZ InC');

  const page = pdfDoc.addPage([totalWIn * PT_PER_IN, totalHIn * PT_PER_IN]);
  const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
  const embedded = await pdfDoc.embedJpg(jpgBytes);
  page.drawImage(embedded, {
    x: 0,
    y: 0,
    width: totalWIn * PT_PER_IN,
    height: totalHIn * PT_PER_IN,
  });

  const pdfBytes = await pdfDoc.save();
  return new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
}
