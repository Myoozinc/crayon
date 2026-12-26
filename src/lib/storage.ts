import type { BookDesignBrief, BookProject, UserAiKeys } from '../types/book';

const DB_NAME = 'crayon_myooz_editorial_v1';
const STORE_NAME = 'projects';
const ACTIVE_KEY = 'active_book_project';
const KEYS_STORAGE = 'crayon_ai_keys_v1';

export const DEFAULT_BRIEF: BookDesignBrief = {
  genre: 'novela',
  audience: 'adultos',
  targetPages: 80,
  aesthetic: 'clasico',
  illustrationLevel: 'balanced',
  artStyleId: 'editorial_watercolor',
  customNotes: '',
};

export function createStarterProject(): BookProject {
  const now = Date.now();
  return {
    id: 'book-starter-1',
    title: 'La Voz que Se Hizo Libro',
    subtitle: 'Crónicas y relatos nacidos desde tus ideas',
    author: 'Tu Nombre de Autor',
    imprint: 'Editorial MYOOZ InC',
    isbn: '',
    language: 'es',
    dedication: 'A quienes tienen una historia esperando salir de la mente al papel.',
    synopsis:
      'Una obra concebida con oficio editorial. Cada capítulo nace de notas, grabaciones, documentos o recuerdos capturados, transformados en páginas ilustradas listas para recorrer las librerías del mundo en papel y formato digital.',
    literaryStyle: 'literario',
    sources: [],
    sourceAnalysis: null,
    brief: { ...DEFAULT_BRIEF },
    chapters: [
      {
        id: 'ch-1',
        title: 'Capítulo I · El primer trazo',
        subtitle: 'Donde la idea toma forma',
        summary: 'Introducción a la historia y presentación de la voz narrativa.',
        startOnRightPage: true,
        html: `<p>Toda historia memorable comienza como un murmullo: una grabación breve al final del día, una foto de un cuaderno antiguo, un documento olvidado o un video que guardaba una memoria irrepetible.</p><p>En <strong>Crayon</strong> puedes reunir cualquier archivo en el paso <em>Capturar</em>, definir el público, la extensión y la estética en <em>Diseñar</em>, y observar cómo tu libro cobra vida en tiempo real justo al lado mientras lo editas.</p><blockquote>«Escribir un libro no consiste en esperar la perfección, sino en darle a tu voz el espacio y el cuidado que merece.»</blockquote><p>Haz clic en cualquier imagen para editarla o regenerarla, o usa el botón <em>Asistente</em> abajo para reescribir un capítulo desde tu material original.</p>`,
      },
      {
        id: 'ch-2',
        title: 'Capítulo II · Del manuscrito a Amazon',
        subtitle: 'Márgenes, lomo e ilustraciones exactas',
        summary: 'Transformación del texto en un libro físico y digital con especificaciones KDP.',
        startOnRightPage: false,
        html: `<p>Un libro profesional se reconoce antes de leer la primera línea: en el equilibrio de sus márgenes espejo, en el aire alrededor de cada capítulo y en la precisión milimétrica de su portada.</p><p>Crayon calcula automáticamente el margen interior según la extensión de tu obra, genera el PDF de impresión listo para Amazon KDP, arma la portada envolvente a 300 DPI con el ancho exacto de lomo y empaqueta tu versión digital en EPUB 3.</p>`,
      },
    ],
    assets: [],
    kdp: {
      trimSize: '6x9',
      paperType: 'cream',
      bleed: false,
      typography: 'garamond',
      fontSizePt: 11.5,
      lineHeight: 1.52,
      dropCaps: true,
      runningHeaders: true,
      pageNumbers: true,
    },
    cover: {
      frontImageUrl: '',
      backBgColor: '#2a1d19',
      spineColor: '#A96852',
      textColor: '#FAF6F0',
      accentColor: '#E8B8A2',
      showSpineText: true,
      showBarcodeZone: true,
      rawFrontArtOnly: false,
    },
    updatedAt: now,
  };
}

function normalizeProject(raw: any): BookProject {
  const starter = createStarterProject();
  if (!raw || !Array.isArray(raw.chapters)) return starter;
  return {
    ...starter,
    ...raw,
    sources: Array.isArray(raw.sources) ? raw.sources : [],
    sourceAnalysis: raw.sourceAnalysis || null,
    brief: { ...DEFAULT_BRIEF, ...(raw.brief || {}) },
    kdp: { ...starter.kdp, ...(raw.kdp || {}) },
    cover: { ...starter.cover, ...(raw.cover || {}) },
    assets: Array.isArray(raw.assets) ? raw.assets : [],
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadProject(): Promise<BookProject> {
  try {
    const db = await openDb();
    return await new Promise<BookProject>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_KEY);
      req.onsuccess = () => resolve(normalizeProject(req.result));
      req.onerror = () => resolve(createStarterProject());
    });
  } catch {
    return createStarterProject();
  }
}

export async function saveProject(project: BookProject): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put({ ...project, updatedAt: Date.now() }, ACTIVE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore private mode / quota errors
  }
}

export function loadUserAiKeys(): UserAiKeys {
  try {
    const raw = localStorage.getItem(KEYS_STORAGE);
    if (!raw) return { groq: '', gemini: '', hf: '', pollinations: '' };
    const parsed = JSON.parse(raw);
    return {
      groq: String(parsed.groq || ''),
      gemini: String(parsed.gemini || ''),
      hf: String(parsed.hf || ''),
      pollinations: String(parsed.pollinations || ''),
    };
  } catch {
    return { groq: '', gemini: '', hf: '', pollinations: '' };
  }
}

export function saveUserAiKeys(keys: UserAiKeys): void {
  try {
    localStorage.setItem(KEYS_STORAGE, JSON.stringify(keys));
  } catch {
    // Ignore
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function slugifyFilename(title: string): string {
  return (
    title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'libro-crayon'
  );
}
