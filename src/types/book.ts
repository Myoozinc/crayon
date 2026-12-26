export type UiLang = 'es' | 'en' | 'fr' | 'pt';

export type KdpTrimId = '5x8' | '5.5x8.5' | '6x9' | '8.5x8.5' | '8.5x11';

export type KdpPaperType = 'white' | 'cream' | 'standard_color' | 'premium_color';

export type TypographyPresetId = 'garamond' | 'lora' | 'merriweather' | 'modern';

export type LiteraryStyleId =
  | 'literario'
  | 'infantil'
  | 'ensayo'
  | 'memorias'
  | 'cinematografico'
  | 'poetico'
  | 'practico';

export interface BookChapter {
  id: string;
  title: string;
  subtitle?: string;
  html: string;
  startOnRightPage?: boolean;
}

export interface BookAsset {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  prompt?: string;
  style?: string;
  createdAt: number;
}

export interface KdpSettings {
  trimSize: KdpTrimId;
  paperType: KdpPaperType;
  bleed: boolean;
  typography: TypographyPresetId;
  fontSizePt: number;
  lineHeight: number;
  dropCaps: boolean;
  runningHeaders: boolean;
  pageNumbers: boolean;
}

export interface CoverConfig {
  frontImageUrl: string;
  backBgColor: string;
  spineColor: string;
  textColor: string;
  accentColor: string;
  showSpineText: boolean;
  showBarcodeZone: boolean;
  rawFrontArtOnly: boolean;
}

export interface BookProject {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  imprint: string;
  isbn: string;
  language: UiLang;
  dedication: string;
  synopsis: string;
  literaryStyle: LiteraryStyleId;
  chapters: BookChapter[];
  assets: BookAsset[];
  kdp: KdpSettings;
  cover: CoverConfig;
  updatedAt: number;
}

export interface UserAiKeys {
  groq: string;
  gemini: string;
  hf: string;
}

export interface KdpTrimDefinition {
  id: KdpTrimId;
  label: string;
  widthIn: number;
  heightIn: number;
  category: string;
}

export interface KdpComputedSpecs {
  trim: KdpTrimDefinition;
  pageWidthIn: number;
  pageHeightIn: number;
  insideMarginIn: number;
  outsideMarginIn: number;
  topMarginIn: number;
  bottomMarginIn: number;
  estimatedPages: number;
  wordCount: number;
  imageCount: number;
  spineWidthIn: number;
  spineWidthMm: number;
  canHaveSpineText: boolean;
  coverTotalWidthIn: number;
  coverTotalHeightIn: number;
  coverWidthPx300: number;
  coverHeightPx300: number;
  bleedIn: number;
  checks: Array<{
    id: string;
    ok: boolean;
    warn?: boolean;
    label: string;
    detail: string;
  }>;
}
