import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Download,
  FileJson,
  KeyRound,
  Moon,
  MoreHorizontal,
  PanelLeft,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BookAsset, BookChapter, BookProject, CoverConfig, KdpSettings, UiLang, UserAiKeys } from './types/book';
import { computeKdpSpecs, countWordsInHtml } from './lib/kdpSpecs';
import {
  createStarterProject,
  downloadBlob,
  loadProject,
  loadUserAiKeys,
  saveProject,
  saveUserAiKeys,
  slugifyFilename,
} from './lib/storage';
import { AudioStudio } from './components/AudioStudio';
import { BookEditor } from './components/BookEditor';
import { CoverAndImagesStudio } from './components/CoverAndImagesStudio';
import { ExportKdpPanel } from './components/ExportKdpPanel';
import { SettingsModal } from './components/SettingsModal';

type StageTab = 'audio' | 'write' | 'visual' | 'export';

const WAX_DOTS = ['#b8543b', '#3b5b8a', '#3f6e56', '#a47435', '#7d4e6d', '#5d6b7a'];

const NAV_ITEMS: { id: StageTab; label: string }[] = [
  { id: 'audio', label: 'Voz' },
  { id: 'write', label: 'Manuscrito' },
  { id: 'visual', label: 'Portada' },
  { id: 'export', label: 'Publicar' },
];

const HASH_TO_STAGE: Record<string, StageTab> = {
  '#voz': 'audio',
  '#manuscrito': 'write',
  '#portada': 'visual',
  '#publicar': 'export',
};

export function App() {
  const [project, setProject] = useState<BookProject>(() => createStarterProject());
  const [activeChapterId, setActiveChapterId] = useState<string>('ch-1');
  const [stage, setStage] = useState<StageTab>(() => {
    if (typeof window !== 'undefined' && HASH_TO_STAGE[window.location.hash]) {
      return HASH_TO_STAGE[window.location.hash];
    }
    return 'write';
  });
  const [writeMode, setWriteMode] = useState<'edit' | 'book'>('edit');
  const [railOpen, setRailOpen] = useState<boolean>(true);
  const [mobileRailOpen, setMobileRailOpen] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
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

  const menuRef = useRef<HTMLDivElement | null>(null);
  const hydratedRef = useRef(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('crayon_theme', theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    loadProject().then((loaded) => {
      hydratedRef.current = true;
      setProject(loaded);
      if (loaded.chapters[0]) setActiveChapterId(loaded.chapters[0].id);
    });
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const t = window.setTimeout(() => {
      saveProject(project);
    }, 500);
    return () => clearTimeout(t);
  }, [project]);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const notify = (msg: string) => {
    setToast(msg);
    window.clearTimeout((notify as any)._t);
    (notify as any)._t = window.setTimeout(() => setToast(''), 4000);
  };

  const specs = useMemo(() => computeKdpSpecs(project), [project]);

  const activeChapter = project.chapters.find((c) => c.id === activeChapterId) || project.chapters[0];
  const activeChapterIndex = Math.max(0, project.chapters.findIndex((c) => c.id === activeChapter.id));

  const updateProject = (patch: Partial<BookProject>) => {
    setProject((prev) => ({ ...prev, ...patch }));
  };

  const updateKdp = (patch: Partial<KdpSettings>) => {
    setProject((prev) => ({ ...prev, kdp: { ...prev.kdp, ...patch } }));
  };

  const updateCover = (patch: Partial<CoverConfig>) => {
    setProject((prev) => ({ ...prev, cover: { ...prev.cover, ...patch } }));
  };

  const updateActiveChapter = (patch: Partial<BookChapter>) => {
    setProject((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) => (c.id === activeChapter.id ? { ...c, ...patch } : c)),
    }));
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
    setProject((prev) => ({ ...prev, chapters: [...prev.chapters, newCh] }));
    setActiveChapterId(newCh.id);
    setWriteMode('edit');
    setMobileRailOpen(false);
  };

  const removeChapter = (id: string) => {
    if (project.chapters.length <= 1) {
      notify('El libro necesita al menos un capítulo.');
      return;
    }
    const filtered = project.chapters.filter((c) => c.id !== id);
    setProject((prev) => ({ ...prev, chapters: filtered }));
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
    setProject((prev) => ({ ...prev, chapters: copy }));
  };

  const addAsset = (asset: BookAsset) => {
    setProject((prev) => ({ ...prev, assets: [asset, ...prev.assets] }));
  };

  const deleteAsset = (id: string) => {
    setProject((prev) => ({ ...prev, assets: prev.assets.filter((a) => a.id !== id) }));
  };

  const insertAssetIntoActiveChapter = (asset: BookAsset) => {
    const imgTag = `<img src="${asset.dataUrl}" alt="${asset.name.replace(/"/g, '')}" />`;
    updateActiveChapter({ html: `${activeChapter.html}${imgTag}` });
    setStage('write');
    setWriteMode('edit');
    notify(`Imagen añadida a «${activeChapter.title}».`);
  };

  const handleBackupJson = () => {
    const slug = slugifyFilename(project.title);
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${slug}.crayon.json`);
    setMenuOpen(false);
    notify('Respaldo .crayon.json descargado.');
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
        setProject(parsed);
        if (parsed.chapters[0]) setActiveChapterId(parsed.chapters[0].id);
        setMenuOpen(false);
        notify(`Libro «${parsed.title}» cargado.`);
      } catch (err: any) {
        notify(err?.message || 'No se pudo abrir el respaldo.');
      }
    };
    reader.readAsText(file);
  };

  const handleToggleSidebar = () => {
    if (window.innerWidth <= 960) {
      setMobileRailOpen((o) => !o);
    } else {
      setRailOpen((o) => !o);
    }
  };

  return (
    <div className="cr-shell">
      <header className="cr-header">
        <div className="cr-header-left">
          <a
            className="cr-icon-btn"
            href="https://www.myoozinc.com/editorial/"
            title="Volver a Editorial MYOOZ InC"
            aria-label="Volver a Editorial"
          >
            <ArrowLeft size={16} />
          </a>

          <a
            className="cr-brand"
            href="#manuscrito"
            onClick={(e) => {
              e.preventDefault();
              setStage('write');
            }}
          >
            <span className="cr-brand-nib" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4.5 19.5L7.6 12.1L16.4 3.3C17.2 2.5 18.5 2.5 19.3 3.3L20.7 4.7C21.5 5.5 21.5 6.8 20.7 7.6L11.9 16.4L4.5 19.5Z"
                  fill="var(--crayon)"
                />
                <path d="M13.5 6.2L17.8 10.5" stroke="var(--sheet)" strokeWidth="1.7" strokeLinecap="round" />
                <path d="M11.1 8.6L15.4 12.9" stroke="var(--sheet)" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
              </svg>
            </span>
            <span className="cr-brand-name">Crayon</span>
          </a>

          {stage === 'write' && (
            <>
              <span className="cr-divider-v" aria-hidden="true" />
              <button
                type="button"
                className={`cr-icon-btn ${railOpen ? 'is-active' : ''}`}
                onClick={handleToggleSidebar}
                title="Índice de capítulos"
                aria-label="Mostrar u ocultar capítulos"
              >
                <PanelLeft size={16} />
              </button>
            </>
          )}
        </div>

        {/* Minimal 4-Word Navigation with Hand-Drawn Wax Crayon Underline */}
        <nav className="cr-nav" aria-label="Etapas del libro">
          {NAV_ITEMS.map((item) => {
            const active = stage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`cr-nav-item ${active ? 'is-active' : ''}`}
                onClick={() => setStage(item.id)}
              >
                {item.label}
                {active && (
                  <svg className="cr-nav-stroke" viewBox="0 0 72 8" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M2 5.5 C 20 2.8, 52 3.2, 70 5" />
                  </svg>
                )}
              </button>
            );
          })}
        </nav>

        <div className="cr-header-right">
          {stage === 'write' && (
            <div className="cr-segmented" role="tablist" aria-label="Vista del manuscrito">
              <button
                type="button"
                className={writeMode === 'edit' ? 'is-active' : ''}
                onClick={() => setWriteMode('edit')}
              >
                Editar
              </button>
              <button
                type="button"
                className={writeMode === 'book' ? 'is-active' : ''}
                onClick={() => setWriteMode('book')}
              >
                Libro
              </button>
            </div>
          )}

          <button
            type="button"
            className="cr-icon-btn cr-hide-sm"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            title={theme === 'light' ? 'Modo noche' : 'Modo papel claro'}
            aria-label="Cambiar tema"
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>

          <div className="cr-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className={`cr-icon-btn ${menuOpen ? 'is-active' : ''}`}
              onClick={() => setMenuOpen((o) => !o)}
              title="Opciones del libro"
              aria-label="Más opciones"
            >
              <MoreHorizontal size={17} />
            </button>

            {menuOpen && (
              <div className="cr-popover-menu" role="menu">
                <div className="cr-menu-section">
                  <div className="cr-menu-label">Idioma del libro</div>
                  <div className="cr-lang-row">
                    {(['es', 'en', 'fr', 'pt'] as UiLang[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        className={`cr-lang-pill ${project.language === lang ? 'is-active' : ''}`}
                        onClick={() => {
                          updateProject({ language: lang });
                          setMenuOpen(false);
                        }}
                      >
                        {lang.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cr-menu-sep" />

                <button
                  type="button"
                  className="cr-menu-item"
                  onClick={() => {
                    setTheme((t) => (t === 'light' ? 'dark' : 'light'));
                    setMenuOpen(false);
                  }}
                >
                  {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
                  {theme === 'light' ? 'Modo noche' : 'Modo papel claro'}
                </button>

                <button
                  type="button"
                  className="cr-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    setShowSettings(true);
                  }}
                >
                  <KeyRound size={15} /> Motores IA (claves)
                </button>

                <button type="button" className="cr-menu-item" onClick={handleBackupJson}>
                  <FileJson size={15} /> Guardar respaldo
                </button>

                <label className="cr-menu-item" style={{ cursor: 'pointer' }}>
                  <Upload size={15} /> Abrir respaldo
                  <input type="file" accept=".json" hidden onChange={handleRestoreJson} />
                </label>

                <div className="cr-menu-sep" />

                <button
                  type="button"
                  className="cr-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    if (window.confirm('¿Empezar un nuevo libro desde la plantilla limpia?')) {
                      const fresh = createStarterProject();
                      setProject(fresh);
                      setActiveChapterId(fresh.chapters[0].id);
                      notify('Nuevo cuaderno creado.');
                    }
                  }}
                >
                  <RotateCcw size={15} /> Nuevo libro
                </button>
              </div>
            )}
          </div>

          {stage !== 'export' && (
            <button
              type="button"
              className="cr-btn cr-btn-ink cr-hide-mobile"
              onClick={() => setStage('export')}
            >
              <Download size={14} /> Exportar
            </button>
          )}
        </div>
      </header>

      <main className="cr-main">
        {stage === 'write' && activeChapter && (
          <div className={`cr-write-layout cr-stage-enter ${!railOpen ? 'is-rail-hidden' : ''}`}>
            <div
              className={`cr-rail-backdrop ${mobileRailOpen ? 'is-open' : ''}`}
              onClick={() => setMobileRailOpen(false)}
            />

            {(railOpen || mobileRailOpen) && (
              <aside className={`cr-rail ${mobileRailOpen ? 'is-mobile-open' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cr-rail-book-label">Libro</div>
                    <input
                      aria-label="Título del libro"
                      className="cr-rail-title-input"
                      value={project.title}
                      onChange={(e) => updateProject({ title: e.target.value })}
                      placeholder="Título sin definir"
                    />
                  </div>
                  {mobileRailOpen && (
                    <button
                      type="button"
                      className="cr-icon-btn"
                      onClick={() => setMobileRailOpen(false)}
                      aria-label="Cerrar capítulos"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>

                <div>
                  <div className="cr-rail-book-label" style={{ marginBottom: '0.45rem' }}>
                    Capítulos · {project.chapters.length}
                  </div>
                  <div className="cr-chapter-list">
                    {project.chapters.map((ch, idx) => {
                      const dotColor = WAX_DOTS[idx % WAX_DOTS.length];
                      const wc = countWordsInHtml(ch.html);
                      return (
                        <div
                          key={ch.id}
                          className={`cr-chapter-row ${ch.id === activeChapter.id ? 'is-active' : ''}`}
                          onClick={() => {
                            setActiveChapterId(ch.id);
                            setMobileRailOpen(false);
                          }}
                        >
                          <span className="cr-wax-dot" style={{ backgroundColor: dotColor }} />
                          <div className="cr-chapter-row-text">
                            <div className="cr-chapter-row-title">{ch.title || `Capítulo ${idx + 1}`}</div>
                            <div className="cr-chapter-row-meta">{wc} pal.</div>
                          </div>
                          <div className="cr-chapter-hover-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="cr-tiny-btn"
                              title="Subir"
                              onClick={() => moveChapter(idx, -1)}
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              className="cr-tiny-btn"
                              title="Bajar"
                              onClick={() => moveChapter(idx, 1)}
                            >
                              <ArrowDown size={12} />
                            </button>
                            <button
                              type="button"
                              className="cr-tiny-btn"
                              title="Eliminar"
                              onClick={() => removeChapter(ch.id)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button type="button" className="cr-add-chapter" style={{ marginTop: '0.35rem' }} onClick={addChapter}>
                    <Plus size={14} /> Nuevo capítulo
                  </button>
                </div>

                <div className="cr-rail-foot">
                  <span>{specs.trim.id}" · ~{specs.estimatedPages} páginas · Lomo {specs.spineWidthMm} mm</span>
                  <span>{specs.wordCount.toLocaleString()} palabras en total</span>
                </div>
              </aside>
            )}

            <div className="cr-page-column">
              <BookEditor
                project={project}
                chapter={activeChapter}
                chapterIndex={activeChapterIndex}
                viewMode={writeMode}
                userKeys={userKeys}
                onUpdateChapter={updateActiveChapter}
                onAddAsset={addAsset}
                onGoToVoice={() => setStage('audio')}
                onNotify={notify}
              />
            </div>
          </div>
        )}

        {stage === 'audio' && (
          <div className="cr-stage-enter">
            <AudioStudio
              project={project}
              userKeys={userKeys}
              onApplyChapters={({ title, subtitle, synopsis, chapters, replaceAll }) => {
                setProject((prev) => ({
                  ...prev,
                  title: title && prev.title === 'La Voz que Se Hizo Libro' ? title : prev.title,
                  subtitle: subtitle && !prev.subtitle ? subtitle : prev.subtitle,
                  synopsis: synopsis || prev.synopsis,
                  chapters: replaceAll ? chapters : [...prev.chapters, ...chapters],
                }));
                if (chapters[0]) setActiveChapterId(chapters[0].id);
                setStage('write');
                setWriteMode('edit');
              }}
              onNotify={notify}
            />
          </div>
        )}

        {stage === 'visual' && (
          <div className="cr-stage-enter">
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
          </div>
        )}

        {stage === 'export' && (
          <div className="cr-stage-enter">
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
          </div>
        )}
      </main>

      {showSettings && (
        <SettingsModal
          keys={userKeys}
          onSave={(k) => {
            setUserKeys(k);
            saveUserAiKeys(k);
            notify('Claves guardadas en este navegador.');
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {toast && (
        <div className="cr-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
