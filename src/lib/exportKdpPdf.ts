import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { BookProject } from '../types/book';
import { computeKdpSpecs } from './kdpSpecs';
import { imageSrcToJpegOrPngBytes, parseChapterHtmlToBlocks } from './htmlParser';

const PT_PER_IN = 72;

// Reliable Google Fonts TTF URLs via jsDelivr fontsource/google-fonts mirror for full ES/FR/PT Unicode
const FONT_URLS: Record<string, { regular: string; bold: string; italic: string }> = {
  garamond: {
    regular: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/ebgaramond/static/EBGaramond-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/ebgaramond/static/EBGaramond-Bold.ttf',
    italic: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/ebgaramond/static/EBGaramond-Italic.ttf',
  },
  lora: {
    regular: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/lora/static/Lora-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/lora/static/Lora-Bold.ttf',
    italic: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/lora/static/Lora-Italic.ttf',
  },
  merriweather: {
    regular: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/merriweather/static/Merriweather-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/merriweather/static/Merriweather-Bold.ttf',
    italic: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/merriweather/static/Merriweather-Italic.ttf',
  },
  modern: {
    regular: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/plusjakartasans/static/PlusJakartaSans-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/plusjakartasans/static/PlusJakartaSans-Bold.ttf',
    italic: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/plusjakartasans/static/PlusJakartaSans-Italic.ttf',
  },
};

function sanitizeForWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2014/g, ' - ')
    .replace(/\u2013/g, '-')
    .replace(/\u00AB/g, '"')
    .replace(/\u00BB/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

async function loadFonts(
  pdfDoc: PDFDocument,
  preset: string
): Promise<{ regular: PDFFont; bold: PDFFont; italic: PDFFont; unicode: boolean }> {
  const urls = FONT_URLS[preset] || FONT_URLS.garamond;
  try {
    pdfDoc.registerFontkit(fontkit);
    const [rRes, bRes, iRes] = await Promise.all([
      fetch(urls.regular),
      fetch(urls.bold),
      fetch(urls.italic),
    ]);
    if (rRes.ok && bRes.ok && iRes.ok) {
      const [rBuf, bBuf, iBuf] = await Promise.all([
        rRes.arrayBuffer(),
        bRes.arrayBuffer(),
        iRes.arrayBuffer(),
      ]);
      const [regular, bold, italic] = await Promise.all([
        pdfDoc.embedFont(rBuf, { subset: true }),
        pdfDoc.embedFont(bBuf, { subset: true }),
        pdfDoc.embedFont(iBuf, { subset: true }),
      ]);
      return { regular, bold, italic, unicode: true };
    }
  } catch {
    // Clean fallback to StandardFonts
  }
  const isSans = preset === 'modern';
  const [regular, bold, italic] = await Promise.all([
    pdfDoc.embedFont(isSans ? StandardFonts.Helvetica : StandardFonts.TimesRoman),
    pdfDoc.embedFont(isSans ? StandardFonts.HelveticaBold : StandardFonts.TimesRomanBold),
    pdfDoc.embedFont(isSans ? StandardFonts.HelveticaOblique : StandardFonts.TimesRomanItalic),
  ]);
  return { regular, bold, italic, unicode: false };
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${line} ${words[i]}`;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

export async function exportKdpInteriorPdf(
  project: BookProject,
  onProgress?: (step: string) => void
): Promise<{ blob: Blob; actualPages: number }> {
  onProgress?.('Calculando dimensiones oficiales Amazon KDP...');
  const specs = computeKdpSpecs(project);
  const pdfDoc = await PDFDocument.create();

  pdfDoc.setTitle(project.title || 'Libro sin título');
  pdfDoc.setAuthor(project.author || 'MYOOZ InC');
  pdfDoc.setCreator('Crayon — MyoozLabs × Editorial MYOOZ InC');
  pdfDoc.setProducer('Crayon KDP Print Engine');

  onProgress?.('Cargando tipografía editorial embebida...');
  const { regular, bold, italic, unicode } = await loadFonts(pdfDoc, project.kdp.typography);
  const safe = (s: string) => (unicode ? s : sanitizeForWinAnsi(s));

  const pageW = specs.pageWidthIn * PT_PER_IN;
  const pageH = specs.pageHeightIn * PT_PER_IN;
  const bleedPt = specs.bleedIn * PT_PER_IN;
  const insidePt = specs.insideMarginIn * PT_PER_IN;
  const outsidePt = specs.outsideMarginIn * PT_PER_IN;
  const topPt = specs.topMarginIn * PT_PER_IN;
  const bottomPt = specs.bottomMarginIn * PT_PER_IN;
  const contentW = pageW - insidePt - outsidePt;

  const inkDark = rgb(0.11, 0.1, 0.1);
  const inkMuted = rgb(0.38, 0.36, 0.34);
  const inkLine = rgb(0.76, 0.72, 0.68);

  const fontSize = project.kdp.fontSizePt;
  const lineH = fontSize * project.kdp.lineHeight;

  function getMargins(pageNumber1Based: number) {
    // Odd pages (recto / right-hand) have gutter on LEFT; even pages (verso / left-hand) have gutter on RIGHT
    const isOdd = pageNumber1Based % 2 === 1;
    const left = isOdd ? insidePt : outsidePt + bleedPt;
    const right = isOdd ? outsidePt + bleedPt : insidePt;
    return { left, right, width: pageW - left - right, isOdd };
  }

  function addBlankPage() {
    return pdfDoc.addPage([pageW, pageH]);
  }

  // 1. Half-Title / Title Page (Page 1 - Recto)
  onProgress?.('Maquetando portada interior y páginas legales...');
  const titlePage = addBlankPage();
  {
    const m = getMargins(1);
    const titleLines = wrapText(safe(project.title || 'Sin título'), bold, 26, m.width);
    let y = pageH * 0.64;
    for (const ln of titleLines) {
      const w = bold.widthOfTextAtSize(ln, 26);
      titlePage.drawText(ln, { x: m.left + (m.width - w) / 2, y, size: 26, font: bold, color: inkDark });
      y -= 34;
    }
    if (project.subtitle.trim()) {
      y -= 8;
      const subLines = wrapText(safe(project.subtitle), italic, 13.5, m.width * 0.88);
      for (const ln of subLines) {
        const w = italic.widthOfTextAtSize(ln, 13.5);
        titlePage.drawText(ln, { x: m.left + (m.width - w) / 2, y, size: 13.5, font: italic, color: inkMuted });
        y -= 20;
      }
    }
    const authorTxt = safe(project.author || '');
    if (authorTxt) {
      const aw = regular.widthOfTextAtSize(authorTxt, 13);
      titlePage.drawText(authorTxt, {
        x: m.left + (m.width - aw) / 2,
        y: pageH * 0.28,
        size: 13,
        font: regular,
        color: inkDark,
      });
    }
    const imprintTxt = safe((project.imprint || 'Editorial MYOOZ InC').toUpperCase());
    const iw = bold.widthOfTextAtSize(imprintTxt, 8.5);
    titlePage.drawText(imprintTxt, {
      x: m.left + (m.width - iw) / 2,
      y: bottomPt + 12,
      size: 8.5,
      font: bold,
      color: inkMuted,
    });
  }

  // 2. Copyright Page (Page 2 - Verso)
  const copyPage = addBlankPage();
  {
    const m = getMargins(2);
    const year = new Date().getFullYear();
    const lines = [
      safe(project.title || ''),
      safe(`© ${year} ${project.author || 'El Autor'}`),
      safe(`Publicado por ${project.imprint || 'Editorial MYOOZ InC'}`),
      ...(project.isbn.trim() ? [safe(`ISBN: ${project.isbn.trim()}`)] : []),
      safe('Todos los derechos reservados. Ninguna parte de esta publicación puede ser'),
      safe('reproducida sin autorización escrita del titular de los derechos.'),
      safe(`Edición maquetada en formato Amazon KDP (${specs.trim.widthIn}" × ${specs.trim.heightIn}").`),
    ];
    let y = bottomPt + 24 + lines.length * 14;
    for (const ln of lines) {
      copyPage.drawText(ln, { x: m.left, y, size: 8.5, font: regular, color: inkMuted });
      y -= 14;
    }
  }

  // 3. Optional Dedication (Page 3 - Recto + Page 4 blank Verso)
  if (project.dedication.trim()) {
    const dedPage = addBlankPage();
    const m = getMargins(pdfDoc.getPageCount());
    const dedLines = wrapText(safe(project.dedication.trim()), italic, 12, m.width * 0.78);
    let y = pageH * 0.58;
    for (const ln of dedLines) {
      const w = italic.widthOfTextAtSize(ln, 12);
      dedPage.drawText(ln, { x: m.left + (m.width - w) / 2, y, size: 12, font: italic, color: inkDark });
      y -= 19;
    }
    addBlankPage();
  }

  // 4. Reserve Table of Contents page (filled after chapters are laid out so page numbers are 100% exact!)
  const tocPageIndex = pdfDoc.getPageCount();
  addBlankPage();
  addBlankPage(); // Verso blank before Chapter 1

  const tocEntries: Array<{ title: string; pageNum: number }> = [];

  // 5. Render Chapters
  for (let cIdx = 0; cIdx < project.chapters.length; cIdx++) {
    const ch = project.chapters[cIdx];
    onProgress?.(`Maquetando ${ch.title} (${cIdx + 1}/${project.chapters.length})...`);

    if (ch.startOnRightPage && pdfDoc.getPageCount() % 2 === 1) {
      addBlankPage();
    }

    let page = addBlankPage();
    let pageNum = pdfDoc.getPageCount();
    let m = getMargins(pageNum);
    tocEntries.push({ title: ch.title, pageNum });

    const drawFooter = (p: typeof page, pNum: number, margins: ReturnType<typeof getMargins>) => {
      if (!project.kdp.pageNumbers) return;
      const numStr = String(pNum);
      const nw = regular.widthOfTextAtSize(numStr, 9.5);
      p.drawText(numStr, {
        x: margins.left + (margins.width - nw) / 2,
        y: bottomPt * 0.54,
        size: 9.5,
        font: regular,
        color: inkMuted,
      });
    };

    const drawHeader = (p: typeof page, margins: ReturnType<typeof getMargins>) => {
      if (!project.kdp.runningHeaders) return;
      const headerTxt = safe(margins.isOdd ? ch.title : project.title).slice(0, 56);
      const hw = italic.widthOfTextAtSize(headerTxt, 8.5);
      p.drawText(headerTxt, {
        x: margins.left + (margins.width - hw) / 2,
        y: pageH - topPt * 0.58,
        size: 8.5,
        font: italic,
        color: inkMuted,
      });
    };

    const nextPage = () => {
      page = addBlankPage();
      pageNum = pdfDoc.getPageCount();
      m = getMargins(pageNum);
      drawHeader(page, m);
      drawFooter(page, pageNum, m);
      return pageH - topPt - 10;
    };

    // Chapter opener header (no running header on opener page per traditional typography)
    drawFooter(page, pageNum, m);
    let y = pageH - topPt - 56;
    const chTitleLines = wrapText(safe(ch.title), bold, 19, m.width);
    for (const ln of chTitleLines) {
      const w = bold.widthOfTextAtSize(ln, 19);
      page.drawText(ln, { x: m.left + (m.width - w) / 2, y, size: 19, font: bold, color: inkDark });
      y -= 25;
    }
    if (ch.subtitle?.trim()) {
      y -= 4;
      const subLines = wrapText(safe(ch.subtitle.trim()), italic, 11, m.width * 0.86);
      for (const ln of subLines) {
        const w = italic.widthOfTextAtSize(ln, 11);
        page.drawText(ln, { x: m.left + (m.width - w) / 2, y, size: 11, font: italic, color: inkMuted });
        y -= 16;
      }
    }
    // Clean minimal rule under chapter heading
    y -= 10;
    page.drawLine({
      start: { x: m.left + m.width * 0.36, y },
      end: { x: m.left + m.width * 0.64, y },
      thickness: 0.6,
      color: inkLine,
    });
    y -= 26;

    const blocks = parseChapterHtmlToBlocks(ch.html);
    let firstParagraph = true;

    for (const block of blocks) {
      if (block.type === 'divider') {
        if (y - 26 < bottomPt) y = nextPage();
        const star = '*   *   *';
        const sw = regular.widthOfTextAtSize(star, 11);
        page.drawText(star, { x: m.left + (m.width - sw) / 2, y: y - 4, size: 11, font: regular, color: inkMuted });
        y -= 24;
        firstParagraph = true;
        continue;
      }

      if (block.type === 'heading') {
        const hSize = block.level === 2 ? 14 : 12;
        const lines = wrapText(safe(block.text), bold, hSize, m.width);
        const needed = lines.length * (hSize + 5) + 14;
        if (y - needed < bottomPt) y = nextPage();
        y -= 8;
        for (const ln of lines) {
          page.drawText(ln, { x: m.left, y, size: hSize, font: bold, color: inkDark });
          y -= hSize + 5;
        }
        y -= 6;
        firstParagraph = true;
        continue;
      }

      if (block.type === 'blockquote') {
        const indent = 22;
        const lines = wrapText(safe(block.text), italic, fontSize * 0.96, m.width - indent * 1.6);
        y -= 4;
        const startY = y;
        for (const ln of lines) {
          if (y - lineH < bottomPt) {
            y = nextPage();
          }
          page.drawText(ln, { x: m.left + indent, y, size: fontSize * 0.96, font: italic, color: inkMuted });
          y -= lineH * 0.96;
        }
        if (startY - y > 4) {
          page.drawLine({
            start: { x: m.left + 8, y: Math.min(startY + 8, pageH - topPt) },
            end: { x: m.left + 8, y: y + 6 },
            thickness: 1.2,
            color: inkLine,
          });
        }
        y -= 10;
        firstParagraph = true;
        continue;
      }

      if (block.type === 'image') {
        const imgData = await imageSrcToJpegOrPngBytes(block.src);
        if (imgData) {
          const embedded =
            imgData.format === 'png'
              ? await pdfDoc.embedPng(imgData.bytes)
              : await pdfDoc.embedJpg(imgData.bytes);
          const maxImgW = m.width;
          const maxImgH = (pageH - topPt - bottomPt) * 0.58;
          const ratio = Math.min(maxImgW / imgData.width, maxImgH / imgData.height);
          const drawW = imgData.width * ratio;
          const drawH = imgData.height * ratio;

          if (y - drawH - 22 < bottomPt) {
            y = nextPage();
          }
          page.drawImage(embedded, {
            x: m.left + (m.width - drawW) / 2,
            y: y - drawH,
            width: drawW,
            height: drawH,
          });
          y -= drawH + 10;
          if (block.alt.trim()) {
            const capLines = wrapText(safe(block.alt.trim()), italic, 8.8, m.width * 0.9);
            for (const ln of capLines) {
              if (y - 12 < bottomPt) y = nextPage();
              const cw = italic.widthOfTextAtSize(ln, 8.8);
              page.drawText(ln, { x: m.left + (m.width - cw) / 2, y, size: 8.8, font: italic, color: inkMuted });
              y -= 12;
            }
          }
          y -= 12;
        }
        continue;
      }

      // Paragraph
      const indent = firstParagraph ? 0 : 14;
      const cleanText = safe(block.text);
      const words = cleanText.split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let current = '';
      let isFirstLine = true;

      for (const word of words) {
        const avail = isFirstLine ? m.width - indent : m.width;
        const candidate = current ? `${current} ${word}` : word;
        if (regular.widthOfTextAtSize(candidate, fontSize) <= avail) {
          current = candidate;
        } else {
          if (current) lines.push(current);
          current = word;
          isFirstLine = false;
        }
      }
      if (current) lines.push(current);

      for (let li = 0; li < lines.length; li++) {
        if (y - lineH < bottomPt) {
          y = nextPage();
        }
        const xPos = li === 0 ? m.left + indent : m.left;
        page.drawText(lines[li], { x: xPos, y, size: fontSize, font: regular, color: inkDark });
        y -= lineH;
      }
      y -= 4;
      firstParagraph = false;
    }
  }

  // Fill Table of Contents with exact chapter page numbers
  {
    const tocPage = pdfDoc.getPage(tocPageIndex);
    const m = getMargins(tocPageIndex + 1);
    const tocTitle = project.language === 'en' ? 'Contents' : project.language === 'fr' ? 'Sommaire' : project.language === 'pt' ? 'Sumário' : 'Índice';
    const tw = bold.widthOfTextAtSize(tocTitle, 17);
    let y = pageH - topPt - 34;
    tocPage.drawText(tocTitle, { x: m.left + (m.width - tw) / 2, y, size: 17, font: bold, color: inkDark });
    y -= 32;

    for (const item of tocEntries) {
      if (y < bottomPt + 24) break;
      const label = safe(item.title).slice(0, 52);
      const pStr = String(item.pageNum);
      const pw = regular.widthOfTextAtSize(pStr, 10.5);
      tocPage.drawText(label, { x: m.left, y, size: 10.5, font: regular, color: inkDark });
      tocPage.drawText(pStr, { x: m.left + m.width - pw, y, size: 10.5, font: regular, color: inkMuted });
      y -= 20;
    }
  }

  // Enforce KDP minimum 24 pages & even page count
  while (pdfDoc.getPageCount() < 24 || pdfDoc.getPageCount() % 2 !== 0) {
    addBlankPage();
  }

  onProgress?.('Compilando PDF final listo para imprenta Amazon KDP...');
  const pdfBytes = await pdfDoc.save();
  const safeBytes = new Uint8Array(pdfBytes);
  return {
    blob: new Blob([safeBytes], { type: 'application/pdf' }),
    actualPages: pdfDoc.getPageCount(),
  };
}
