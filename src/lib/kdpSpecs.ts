import type {
  BookProject,
  KdpComputedSpecs,
  KdpPaperType,
  KdpTrimDefinition,
  KdpTrimId,
  LiteraryStyleId,
  TypographyPresetId,
} from '../types/book';

export const KDP_TRIMS: Record<KdpTrimId, KdpTrimDefinition> = {
  '5x8': { id: '5x8', label: '5" × 8" (Bolsillo / Novela)', widthIn: 5, heightIn: 8, category: 'Ficción compacta' },
  '5.5x8.5': { id: '5.5x8.5', label: '5.5" × 8.5" (Digest / Ensayo)', widthIn: 5.5, heightIn: 8.5, category: 'Novela y memorias' },
  '6x9': { id: '6x9', label: '6" × 9" (Estándar Amazon KDP)', widthIn: 6, heightIn: 9, category: 'Estándar mundial' },
  '8.5x8.5': { id: '8.5x8.5', label: '8.5" × 8.5" (Infantil / Ilustrado)', widthIn: 8.5, heightIn: 8.5, category: 'Álbum ilustrado' },
  '8.5x11': { id: '8.5x11', label: '8.5" × 11" (Guía / Cuaderno)', widthIn: 8.5, heightIn: 11, category: 'Manuales y arte' },
};

// Official Amazon KDP per-page spine multipliers (inches per page)
export const KDP_PAPER_SPECS: Record<
  KdpPaperType,
  { label: string; multiplierIn: number; color: string; maxPages: number }
> = {
  white: { label: 'Papel blanco (B/N · 0.002252")', multiplierIn: 0.002252, color: '#ffffff', maxPages: 828 },
  cream: { label: 'Papel crema (B/N · 0.002500")', multiplierIn: 0.0025, color: '#f7f1e3', maxPages: 776 },
  standard_color: { label: 'Color estándar (0.002252")', multiplierIn: 0.002252, color: '#fdfdfd', maxPages: 600 },
  premium_color: { label: 'Color premium (0.002347")', multiplierIn: 0.002347, color: '#fcfcfc', maxPages: 828 },
};

export const TYPOGRAPHY_PRESETS: Record<
  TypographyPresetId,
  { label: string; fontFamilyCss: string; pdfStandard: 'TimesRoman' | 'Helvetica'; description: string }
> = {
  garamond: {
    label: 'EB Garamond · Clásico Editorial',
    fontFamilyCss: "'EB Garamond', Georgia, serif",
    pdfStandard: 'TimesRoman',
    description: 'Novela literaria y ediciones clásicas',
  },
  lora: {
    label: 'Lora · Narrativa Contemporánea',
    fontFamilyCss: "'Lora', Georgia, serif",
    pdfStandard: 'TimesRoman',
    description: 'Equilibrio cálido para ficción y memorias',
  },
  merriweather: {
    label: 'Merriweather · Ensayo & Lectura Alta',
    fontFamilyCss: "'Merriweather', Georgia, serif",
    pdfStandard: 'TimesRoman',
    description: 'Máxima legibilidad en no ficción',
  },
  modern: {
    label: 'Plus Jakarta · Infantil & Guía Moderna',
    fontFamilyCss: "'Plus Jakarta Sans', system-ui, sans-serif",
    pdfStandard: 'Helvetica',
    description: 'Limpio para libros ilustrados y manuales',
  },
};

export const LITERARY_STYLES: Record<LiteraryStyleId, { label: string; promptHint: string }> = {
  literario: {
    label: 'Literario cuidado',
    promptHint: 'narrativa literaria elegante, voz orgánica, ritmo preciso y diálogos naturales',
  },
  infantil: {
    label: 'Infantil / Fantasía mágica',
    promptHint: 'cuento infantil mágico, cálido, visual, lleno de asombro, ritmo ágil y valores positivos',
  },
  ensayo: {
    label: 'Ensayo / No ficción',
    promptHint: 'ensayo claro, profundo, persuasivo, con estructura lógica y ejemplos memorables',
  },
  memorias: {
    label: 'Memorias / Biografía',
    promptHint: 'tono íntimo en primera persona, honesto, evocador y cinematográfico',
  },
  cinematografico: {
    label: 'Cinematográfico / Thriller',
    promptHint: 'prosa visual, escenas vivas, tensión narrativa y cierres de capítulo con gancho',
  },
  poetico: {
    label: 'Poético / Evocador',
    promptHint: 'prosa lírica con imágenes sensoriales ricas, cadencia musical y sutileza emocional',
  },
  practico: {
    label: 'Guía práctica / Manual',
    promptHint: 'estilo didáctico, directo, estructurado con subtítulos claros y accionables',
  },
};

export const ART_STYLES = [
  { id: 'editorial_watercolor', label: 'Acuarela editorial', prompt: 'warm hand-painted editorial watercolor book illustration, delicate ink linework, paper texture' },
  { id: 'pixar_3d', label: 'Animación 3D infantil', prompt: 'cinematic stylized 3D animated storybook illustration, soft volumetric rim lighting, charming detailed characters' },
  { id: 'classic_engraving', label: 'Grabado clásico', prompt: 'fine vintage botanical and literary etching engraving illustration, crisp monochrome ink lines on cream paper' },
  { id: 'cinematic_oil', label: 'Óleo cinematográfico', prompt: 'luminous atmospheric oil painting book cover illustration, rich depth, dramatic storytelling light' },
  { id: 'minimal_ink', label: 'Minimalista en tinta', prompt: 'minimalist modern editorial ink and terracotta wash illustration, negative space, gallery quality' },
  { id: 'fantasy_glow', label: 'Fantasía luminosa', prompt: 'magical twilight fantasy book illustration, soft glowing atmosphere, intricate worldbuilding' },
];

export const BLEED_IN = 0.125;

export function getKdpInsideMarginIn(pageCount: number): number {
  if (pageCount <= 150) return 0.375;
  if (pageCount <= 300) return 0.5;
  if (pageCount <= 500) return 0.625;
  if (pageCount <= 700) return 0.75;
  return 0.875;
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWordsInHtml(html: string): number {
  const txt = stripHtmlToText(html);
  if (!txt) return 0;
  return txt.split(/\s+/).filter(Boolean).length;
}

export function countImagesInHtml(html: string): number {
  const matches = html.match(/<img\b/gi);
  return matches ? matches.length : 0;
}

export function computeKdpSpecs(project: BookProject): KdpComputedSpecs {
  const trim = KDP_TRIMS[project.kdp.trimSize] || KDP_TRIMS['6x9'];
  const paper = KDP_PAPER_SPECS[project.kdp.paperType] || KDP_PAPER_SPECS.cream;
  const bleedIn = project.kdp.bleed ? BLEED_IN : 0;

  let wordCount = 0;
  let imageCount = 0;
  for (const ch of project.chapters) {
    wordCount += countWordsInHtml(ch.html);
    imageCount += countImagesInHtml(ch.html);
  }

  // Estimate printed pages based on trim area, font size, chapter openers & images
  const areaScale = (trim.widthIn * trim.heightIn) / (6 * 9);
  const fontScale = (11.5 / Math.max(9, project.kdp.fontSizePt)) * (1.5 / Math.max(1.2, project.kdp.lineHeight));
  const wordsPerPage = Math.max(140, Math.round(285 * areaScale * fontScale));
  const frontMatterPages = 4 + (project.dedication.trim() ? 2 : 0);
  let chapterPages = 0;
  for (const ch of project.chapters) {
    const chWords = countWordsInHtml(ch.html);
    const chImgs = countImagesInHtml(ch.html);
    const raw = Math.max(1, Math.ceil(chWords / wordsPerPage + chImgs * 0.65));
    chapterPages += raw;
  }
  const rawTotal = frontMatterPages + chapterPages;
  // KDP interior PDFs always have an even page count; minimum printable is 24
  const estimatedPages = Math.max(24, rawTotal % 2 === 0 ? rawTotal : rawTotal + 1);

  // Comfortable publishing margins >= KDP legal minimum
  const minInside = getKdpInsideMarginIn(estimatedPages);
  const insideMarginIn = Math.max(minInside + 0.125, 0.625);
  const minOutside = project.kdp.bleed ? 0.375 : 0.25;
  const outsideMarginIn = Math.max(minOutside + 0.25, 0.625);
  const topMarginIn = Math.max(minOutside + 0.35, 0.72);
  const bottomMarginIn = Math.max(minOutside + 0.35, 0.72);

  const pageWidthIn = trim.widthIn + bleedIn;
  const pageHeightIn = trim.heightIn + bleedIn * 2;

  const spineWidthIn = Number((estimatedPages * paper.multiplierIn).toFixed(4));
  const spineWidthMm = Number((spineWidthIn * 25.4).toFixed(2));
  const canHaveSpineText = estimatedPages >= 80;

  // Full paperback wrap cover always includes 0.125" bleed on all 4 outer edges
  const coverTotalWidthIn = Number((BLEED_IN + trim.widthIn + spineWidthIn + trim.widthIn + BLEED_IN).toFixed(4));
  const coverTotalHeightIn = Number((BLEED_IN + trim.heightIn + BLEED_IN).toFixed(4));
  const coverWidthPx300 = Math.round(coverTotalWidthIn * 300);
  const coverHeightPx300 = Math.round(coverTotalHeightIn * 300);

  const checks: KdpComputedSpecs['checks'] = [
    {
      id: 'pages',
      ok: rawTotal >= 24 && estimatedPages <= paper.maxPages,
      warn: rawTotal < 24,
      label: 'Extensión mínima/máxima KDP',
      detail:
        rawTotal < 24
          ? `~${rawTotal} pág. reales (KDP exige mín. 24; el PDF añade páginas de cortesía automáticamente)`
          : `${estimatedPages} páginas estimadas (rango KDP: 24–${paper.maxPages})`,
    },
    {
      id: 'margins',
      ok: insideMarginIn >= minInside && outsideMarginIn >= minOutside,
      label: 'Márgenes espejo y gutter',
      detail: `Interior ${insideMarginIn.toFixed(3)}" (mín. ${minInside}") · Exterior ${outsideMarginIn.toFixed(3)}"`,
    },
    {
      id: 'spine',
      ok: true,
      warn: !canHaveSpineText,
      label: 'Cálculo de lomo KDP',
      detail: canHaveSpineText
        ? `${spineWidthIn.toFixed(3)}" (${spineWidthMm} mm) · Texto en lomo habilitado`
        : `${spineWidthIn.toFixed(3)}" (${spineWidthMm} mm) · KDP exige ≥ 80 pág. para imprimir texto en el lomo`,
    },
    {
      id: 'cover',
      ok: Boolean(project.cover.frontImageUrl),
      warn: !project.cover.frontImageUrl,
      label: 'Portada 300 DPI',
      detail: project.cover.frontImageUrl
        ? `Arte cargado · Spread ${coverWidthPx300}×${coverHeightPx300} px`
        : `Portada tipográfica lista (${coverWidthPx300}×${coverHeightPx300} px) — puedes generar o subir una ilustración`,
    },
    {
      id: 'meta',
      ok: Boolean(project.title.trim() && project.author.trim() && project.synopsis.trim()),
      warn: !(project.title.trim() && project.author.trim() && project.synopsis.trim()),
      label: 'Metadatos y contraportada',
      detail:
        project.title.trim() && project.author.trim() && project.synopsis.trim()
          ? 'Título, autor y sinopsis listos para EPUB 3 y contraportada'
          : 'Completa título, autor y sinopsis en la pestaña Portada',
    },
  ];

  return {
    trim,
    pageWidthIn,
    pageHeightIn,
    insideMarginIn,
    outsideMarginIn,
    topMarginIn,
    bottomMarginIn,
    estimatedPages,
    wordCount,
    imageCount,
    spineWidthIn,
    spineWidthMm,
    canHaveSpineText,
    coverTotalWidthIn,
    coverTotalHeightIn,
    coverWidthPx300,
    coverHeightPx300,
    bleedIn,
    checks,
  };
}
