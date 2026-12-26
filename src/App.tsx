import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookMarked,
  BookOpen,
  Download,
  Image as ImageIcon,
  Mic,
  Moon,
  PenTool,
  Plus,
  RotateCcw,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import type { BookAsset, BookChapter, BookProject, CoverConfig, KdpSettings, UiLang, UserAiKeys } from './types/book';
import { computeKdpSpecs, countWordsInHtml } from './lib/kdpSpecs';
import { createStarterProject, loadProject, loadUserAiKeys, saveProject, saveUserAiKeys } from './lib/storage';
import { AudioStudio } from './components/AudioStudio';
import { BookEditor } from './components/BookEditor';
import { CoverAndImagesStudio } from './components/CoverAndImagesStudio';
import { ExportKdpPanel } from './components/ExportKdpPanel';
import { SettingsModal } from './components/SettingsModal';

type StageTab = 'audio' | 'write' | 'visual' | 'export';

const CHAPTER_COLORS = ['#c85a3f', '#2563eb', '#d97706', '#15803d', '#db2777', '#7c3aed'];

export function App() {
  const [project, setProject] = useState<BookProject | null>(null);
  const [activeChapterId, setActiveChapterId] = useState<string>('ch-1');
  const [stage, setStage] = useState<StageTab>('write');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('crayon_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [userKeys, setUserKeys] = useState<UserAiKeys>(() => loadUserAiKeys());
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('crayon_theme', theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    loadProject().then((loaded) => {
      setProject(loaded);
      if (loaded.chapters[0]) setActiveChapterId(loaded.chapters[0].id);
    });
  }, []);

  // Auto-save into IndexedDB cleanly
  useEffect(() => {
    if (!project) return;
    const t = window.setTimeout(() => {
      saveProject(project);
    }, 500);
    return () => clearTimeout(t);
  }, [project]);

  const notify = (msg: string) => {
    setToast(msg);
    window.clearTimeout((notify as any)._t);
    (notify as any)._t = window.setTimeout(() => setToast(''), 4400);
  };

  const specs = useMemo(() => (project ? computeKdpSpecs(project) : null), [project]);

  if (!project || !specs) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', fontWeight: 700 }}>
        Abriendo tu cuaderno Crayon...
      </div>
    );
  }

  const activeChapter = project.chapters.find((c) => c.id === activeChapterId) || project.chapters[0];

  const updateProject = (patch: Partial<BookProject>) => {
    setProject((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updateKdp = (patch: Partial<KdpSettings>) => {
    setProject((prev) => (prev ? { ...prev, kdp: { ...prev.kdp, ...patch } } : prev));
  };

  const updateCover = (patch: Partial<CoverConfig>) => {
    setProject((prev) => (prev ? { ...prev, cover: { ...prev.cover, ...patch } } : prev));
  };

  const updateActiveChapter = (patch: Partial<BookChapter>) => {
    setProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        chapters: prev.chapters.map((c) => (c.id === activeChapter.id ? { ...c, ...patch } : c)),
      };
    });
  };

  const addChapter = () => {
    const nextNum = project.chapters.length + 1;
    const newCh: BookChapter = {
      id: `ch-${Date.now()}`,
      title: `Capítulo ${nextNum}`,
      subtitle: '',
      html: '<p></p>',
      startOnRightPage: false,
    };
    setProject((prev) => (prev ? { ...prev, chapters: [...prev.chapters, newCh] } : prev));
    setActiveChapterId(newCh.id);
    setStage('write');
  };

  const removeChapter = (id: string) => {
    if (project.chapters.length <= 1) {
      notify('El libro debe conservar al menos un capítulo.');
      return;
    }
    const filtered = project.chapters.filter((c) => c.id !== id);
    setProject((prev) => (prev ? { ...prev, chapters: filtered } : prev));
    if (activeChapterId === id && filtered[0]) {
      setActiveChapterId(filtered[0].id);
    }
  };

  const moveChapter = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= project.chapters.length) return;
    const copy = [...project.chapters];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setProject((prev) => (prev ? { ...prev, chapters: copy } : prev));
  };

  const addAsset = (asset: BookAsset) => {
    setProject((prev) => (prev ? { ...prev, assets: [asset, ...prev.assets] } : prev));
  };

  const deleteAsset = (id: string) => {
    setProject((prev) => (prev ? { ...prev, assets: prev.assets.filter((a) => a.id !== id) } : prev));
  };

  const insertAssetIntoActiveChapter = (asset: BookAsset) => {
    const imgTag = `<img src="${asset.dataUrl}" alt="${asset.name.replace(/"/g, '')}" />`;
    updateActiveChapter({ html: `${activeChapter.html}${imgTag}` });
    setStage('write');
    notify(`Imagen insertada en "${activeChapter.title}".`);
  };

  return (
    <>
      <div className="crayon-ribbon" aria-hidden="true" />
      <div className="crayon-app">
        <header className="topbar">
          <div className="topbar-left">
            <a className="back-editorial" href="https://www.myoozinc.com/editorial/">
              <ArrowLeft size={13} /> Editorial
            </a>

            <div className="brand-mark">
              <div className="brand-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path d="M4 20L7.5 11.5L16.5 2.5L21.5 7.5L12.5 16.5L4 20Z" fill="#FAF6F0" />
                  <path d="M13.5 5.5L18.5 10.5" stroke="#c85a3f" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </div>
              <div>
                <div className="brand-name">Crayon</div>
                <div className="brand-sub">MyoozLabs × Editorial</div>
              </div>
            </div>

            <input
              aria-label="Título del libro"
              className="book-title-input"
              value={project.title}
              onChange={(e) => updateProject({ title: e.target.value })}
              placeholder="Título de tu libro"
            />
          </div>

          <div className="topbar-right">
            <span className="kdp-stat-chip" title="Cálculo oficial Amazon KDP en tiempo real">
              <span>{specs.trim.id}"</span>
              <span>·</span>
              <strong>{specs.wordCount.toLocaleString()} pal.</strong>
              <span>·</span>
              <span>~{specs.estimatedPages} pág</span>
              <span>·</span>
              <span>Lomo {specs.spineWidthMm} mm</span>
            </span>

            <select
              aria-label="Idioma del libro"
              className="select"
              style={{ width: 'auto', padding: '0.35rem 0.55rem', fontSize: '0.75rem', fontWeight: 700 }}
              value={project.language}
              onChange={(e) => updateProject({ language: e.target.value as UiLang })}
            >
              <option value="es">ES</option>
              <option value="en">EN</option>
              <option value="fr">FR</option>
              <option value="pt">PT</option>
            </select>

            <button
              type="button"
              className="btn btn-icon btn-soft"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              title={theme === 'light' ? 'Cambiar a modo estudio oscuro' : 'Cambiar a cuaderno claro'}
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            <button
              type="button"
              className="btn btn-icon btn-soft"
              onClick={() => setShowSettings(true)}
              title="Claves IA (opcional)"
            >
              <Settings size={15} />
            </button>

            <button type="button" className="btn btn-primary" onClick={() => setStage('export')}>
              <Download size={15} /> Exportar KDP
            </button>
          </div>
        </header>

        {/* Guided 4-Step School Crayon Navigation */}
        <nav className="stage-tabs" aria-label="Flujo de creación de libro">
          <button
            type="button"
            className={`stage-tab ${stage === 'audio' ? 'is-active' : ''}`}
            style={{ '--tab-color': 'var(--crayon-blue)', '--tab-bg': 'var(--crayon-blue-soft)' } as React.CSSProperties}
            onClick={() => setStage('audio')}
          >
            <span className="stage-num">1</span>
            <Mic size={15} /> Audio a Libro
          </button>

          <button
            type="button"
            className={`stage-tab ${stage === 'write' ? 'is-active' : ''}`}
            style={{ '--tab-color': 'var(--crayon-clay)', '--tab-bg': 'var(--crayon-clay-soft)' } as React.CSSProperties}
            onClick={() => setStage('write')}
          >
            <span className="stage-num">2</span>
            <PenTool size={15} /> Escribir &amp; Editar IA
          </button>

          <button
            type="button"
            className={`stage-tab ${stage === 'visual' ? 'is-active' : ''}`}
            style={{ '--tab-color': 'var(--crayon-berry)', '--tab-bg': 'var(--crayon-berry-soft)' } as React.CSSProperties}
            onClick={() => setStage('visual')}
          >
            <span className="stage-num">3</span>
            <ImageIcon size={15} /> Imágenes &amp; Portada
          </button>

          <button
            type="button"
            className={`stage-tab ${stage === 'export' ? 'is-active' : ''}`}
            style={{ '--tab-color': 'var(--crayon-green)', '--tab-bg': 'var(--crayon-green-soft)' } as React.CSSProperties}
            onClick={() => setStage('export')}
          >
            <span className="stage-num">4</span>
            <BookOpen size={15} /> Formato &amp; Exportar Amazon
          </button>
        </nav>

        <main className="workspace">
          {/* Left Notebook Sidebar: Chapters & Quick Actions */}
          <aside className="sidebar">
            <div className="paper-card">
              <div className="editor-header-row" style={{ marginBottom: '0.65rem' }}>
                <div className="section-title" style={{ marginBottom: 0 }}>
                  <BookMarked size={17} color="var(--crayon-clay)" />
                  <span>Capítulos ({project.chapters.length})</span>
                </div>
                <button type="button" className="btn btn-sm btn-primary" onClick={addChapter}>
                  <Plus size={13} /> Nuevo
                </button>
              </div>

              <div className="chapter-list">
                {project.chapters.map((ch, idx) => {
                  const swatch = CHAPTER_COLORS[idx % CHAPTER_COLORS.length];
                  const wc = countWordsInHtml(ch.html);
                  return (
                    <div
                      key={ch.id}
                      className={`chapter-item ${ch.id === activeChapter.id ? 'is-active' : ''}`}
                      onClick={() => {
                        setActiveChapterId(ch.id);
                        if (stage === 'audio') setStage('write');
                      }}
                    >
                      <span className="chapter-swatch" style={{ backgroundColor: swatch }} />
                      <div className="chapter-item-body">
                        <div className="chapter-item-title">{ch.title || `Capítulo ${idx + 1}`}</div>
                        <div className="chapter-item-meta">{wc} palabras</div>
                      </div>
                      <div className="chapter-item-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="mini-icon-btn"
                          title="Subir"
                          onClick={() => moveChapter(idx, -1)}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="mini-icon-btn"
                          title="Bajar"
                          onClick={() => moveChapter(idx, 1)}
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          className="mini-icon-btn"
                          title="Eliminar capítulo"
                          onClick={() => removeChapter(ch.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="paper-card" style={{ padding: '0.95rem' }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 800, marginBottom: '0.45rem', color: 'var(--ink-soft)' }}>
                Atajo rápido
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <button type="button" className="btn btn-sm btn-blue" onClick={() => setStage('audio')}>
                  <Mic size={13} /> Grabar o subir audio
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => {
                    if (window.confirm('¿Reiniciar a un proyecto nuevo vacío con la plantilla inicial?')) {
                      const fresh = createStarterProject();
                      setProject(fresh);
                      setActiveChapterId(fresh.chapters[0].id);
                      notify('Cuaderno reiniciado.');
                    }
                  }}
                >
                  <RotateCcw size={13} /> Nuevo libro en blanco
                </button>
              </div>
              <p style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', marginTop: '0.65rem' }}>
                Guardado automáticamente en tu navegador (IndexedDB).
              </p>
            </div>
          </aside>

          {/* Main Active Stage */}
          <section>
            {stage === 'audio' && (
              <AudioStudio
                project={project}
                userKeys={userKeys}
                onApplyChapters={({ title, subtitle, synopsis, chapters, replaceAll }) => {
                  setProject((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      title: title && prev.title === 'La Voz que Se Hizo Libro' ? title : prev.title,
                      subtitle: subtitle && !prev.subtitle ? subtitle : prev.subtitle,
                      synopsis: synopsis || prev.synopsis,
                      chapters: replaceAll ? chapters : [...prev.chapters, ...chapters],
                    };
                  });
                  if (chapters[0]) setActiveChapterId(chapters[0].id);
                  setStage('write');
                }}
                onNotify={notify}
              />
            )}

            {stage === 'write' && activeChapter && (
              <BookEditor
                project={project}
                chapter={activeChapter}
                userKeys={userKeys}
                onUpdateChapter={updateActiveChapter}
                onAddAsset={addAsset}
                onNotify={notify}
              />
            )}

            {stage === 'visual' && (
              <CoverAndImagesStudio
                project={project}
                activeChapterTitle={activeChapter?.title || 'Capítulo'}
                userKeys={userKeys}
                onUpdateProject={updateProject}
                onUpdateCover={updateCover}
                onAddAsset={addAsset}
                onDeleteAsset={deleteAsset}
                onInsertIntoChapter={insertAssetIntoActiveChapter}
                onNotify={notify}
              />
            )}

            {stage === 'export' && (
              <ExportKdpPanel
                project={project}
                onUpdateProject={updateProject}
                onUpdateKdp={updateKdp}
                onImportProject={(loaded) => {
                  setProject(loaded);
                  if (loaded.chapters[0]) setActiveChapterId(loaded.chapters[0].id);
                }}
                onNotify={notify}
              />
            )}
          </section>
        </main>
      </div>

      {showSettings && (
        <SettingsModal
          keys={userKeys}
          onSave={(k) => {
            setUserKeys(k);
            saveUserAiKeys(k);
            notify('Claves IA guardadas localmente.');
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}

export default App;
