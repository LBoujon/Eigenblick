import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  FilePlus2,
  Film,
  FolderOpen,
  Moon,
  PanelLeft,
  PanelRight,
  Redo2,
  Settings,
  Sun,
  Terminal,
  Undo2,
} from 'lucide-react';
import { t } from '../i18n';
import type { ExportOptions, GifExportMode, Lang } from '../types';

const UI_SCALE_OPTIONS = [85, 100, 115, 130, 145];

interface TopBarProps {
  lang: Lang;
  onToggleLang: () => void;
  effectiveTheme: 'dark' | 'light';
  onToggleTheme: () => void;
  uiScale: number;
  onChangeUiScale: (scale: number) => void;
  onNewMolecule: () => void;
  onOpenCompChem: () => void;
  onOpenFile: (file: File) => void;
  onExportPng: (opts: ExportOptions) => void;
  onExportGif: (mode: GifExportMode) => void;
  onExportXyz: () => void;
  defaultPngScale: 2 | 3 | 4;
  hasModes: boolean;
  hasTrajectory: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  leftOpen: boolean;
  onToggleLeft: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
  onOpenSettings: () => void;
}

export function TopBar({
  lang,
  onToggleLang,
  effectiveTheme,
  onToggleTheme,
  uiScale,
  onChangeUiScale,
  onNewMolecule,
  onOpenCompChem,
  onOpenFile,
  onExportPng,
  onExportGif,
  onExportXyz,
  defaultPngScale,
  hasModes,
  hasTrajectory,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  leftOpen,
  onToggleLeft,
  rightOpen,
  onToggleRight,
  onOpenSettings,
}: TopBarProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const exportWrapRef = useRef<HTMLDivElement | null>(null);
  const scaleWrapRef = useRef<HTMLDivElement | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [scaleOpen, setScaleOpen] = useState(false);
  const [exportOpts, setExportOpts] = useState<ExportOptions>({
    scale: defaultPngScale,
    transparent: false,
    includeLabels: true,
  });

  useEffect(() => {
    setExportOpts((prev) => ({ ...prev, scale: defaultPngScale }));
  }, [defaultPngScale]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (scaleWrapRef.current && !scaleWrapRef.current.contains(e.target as Node)) {
        setScaleOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className={`icon-btn ${leftOpen ? 'active' : ''}`}
          onClick={onToggleLeft}
          title={t(lang, 'toolsPanel')}
        >
          <PanelLeft size={17} />
        </button>

        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 36 36" fill="none">
              <rect x="2" y="2" width="32" height="32" rx="9" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeOpacity="0.38" strokeWidth="1.4" />
              <path
                d="M6.5 18C9.8 12.6 13.7 10.2 18 10.2C22.3 10.2 26.2 12.6 29.5 18C26.2 23.4 22.3 25.8 18 25.8C13.7 25.8 9.8 23.4 6.5 18Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path d="M18 18C15.5 15.5 13.5 13.2 14.3 12.4C15.1 11.6 17.4 13.6 18 18Z" fill="currentColor" fillOpacity="0.92" />
              <path d="M18 18C20.5 20.5 22.5 22.8 21.7 23.6C20.9 24.4 18.6 22.4 18 18Z" fill="currentColor" fillOpacity="0.92" />
              <path d="M18 18C20.5 15.5 22.8 13.5 23.6 14.3C24.4 15.1 22.4 17.4 18 18Z" fill="currentColor" fillOpacity="0.42" stroke="currentColor" strokeWidth="0.9" />
              <path d="M18 18C15.5 20.5 13.2 22.5 12.4 21.7C11.6 20.9 13.6 18.6 18 18Z" fill="currentColor" fillOpacity="0.42" stroke="currentColor" strokeWidth="0.9" />
              <circle cx="18" cy="18" r="1.45" fill="currentColor" />
            </svg>
          </div>
          <div>
            <strong>Eigenblick</strong>
            <small>{t(lang, 'tagline')}</small>
          </div>
        </div>
      </div>

      <div className="topbar-center">
        <input
          ref={fileRef}
          type="file"
          accept=".log,.out,.xyz,.cube,.cub,.g16,.g09,.mol,.sdf,.pdb,.ent,.cif,.molden,.fchk,.fch"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onOpenFile(file);
            e.target.value = '';
          }}
        />
        <button type="button" className="tb-btn" onClick={onNewMolecule} title={t(lang, 'newDoc')}>
          <FilePlus2 size={15} />
          <span>{t(lang, 'newDoc')}</span>
        </button>

        <button
          type="button"
          className="tb-btn"
          onClick={() => {
            const bridge = (window as {
              eigenblickDesktop?: {
                openFileDialog?: () => Promise<{ name: string; content: string } | null>;
              };
            }).eigenblickDesktop;
            if (bridge?.openFileDialog) {
              void bridge.openFileDialog().then((res) => {
                if (!res) return;
                onOpenFile(new File([res.content], res.name, { type: 'text/plain' }));
              });
              return;
            }
            fileRef.current?.click();
          }}
          title={t(lang, 'dropHint')}
        >
          <FolderOpen size={15} />
          <span>{t(lang, 'openFile')}</span>
        </button>

        <button type="button" className="tb-btn" onClick={onOpenCompChem} title={t(lang, 'compChemTitle')}>
          <Terminal size={15} />
          <span>{t(lang, 'compChemBtn')}</span>
        </button>

        <div className="tb-sep" />

        <button
          type="button"
          className="icon-btn"
          disabled={!canUndo}
          onClick={onUndo}
          title={t(lang, 'undo')}
        >
          <Undo2 size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={!canRedo}
          onClick={onRedo}
          title={t(lang, 'redo')}
        >
          <Redo2 size={16} />
        </button>
      </div>

      <div className="topbar-right">
        <div className="export-wrap" ref={exportWrapRef}>
          <button type="button" className="primary-btn" onClick={() => setExportOpen((o) => !o)}>
            <Camera size={15} />
            <span>{t(lang, 'exportPng')}</span>
            <ChevronDown size={14} />
          </button>

          {exportOpen && (
            <div className="export-popover">
              <div className="pop-row">
                <span>{t(lang, 'resolution')}</span>
                <div className="seg-group">
                  {([2, 3, 4] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`seg-btn ${exportOpts.scale === s ? 'active' : ''}`}
                      onClick={() => setExportOpts((prev) => ({ ...prev, scale: s }))}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>
              <label className="pop-check">
                <input
                  type="checkbox"
                  checked={exportOpts.transparent}
                  onChange={(e) => setExportOpts((prev) => ({ ...prev, transparent: e.target.checked }))}
                />
                <span>{t(lang, 'exportTransparent')}</span>
              </label>
              <label className="pop-check">
                <input
                  type="checkbox"
                  checked={exportOpts.includeLabels}
                  onChange={(e) => setExportOpts((prev) => ({ ...prev, includeLabels: e.target.checked }))}
                />
                <span>{t(lang, 'exportLabels')}</span>
              </label>
              <button
                type="button"
                className="primary-btn full-w"
                onClick={() => {
                  onExportPng(exportOpts);
                  setExportOpen(false);
                }}
              >
                {t(lang, 'downloadPng')} ({exportOpts.scale}x)
              </button>

              <button
                type="button"
                className="mini-btn full-w"
                onClick={() => {
                  onExportXyz();
                  setExportOpen(false);
                }}
              >
                {t(lang, 'exportXyz')}
              </button>

              <div className="pop-divider" />
              <div className="pop-section-label">
                <Film size={13} />
                <span>{t(lang, 'exportGif')}</span>
              </div>
              <div className="gif-btn-stack">
                <button
                  type="button"
                  className="mini-btn full-w"
                  onClick={() => { onExportGif('rotate'); setExportOpen(false); }}
                >
                  {t(lang, 'gifRotate')}
                </button>
                {hasModes && (
                  <button
                    type="button"
                    className="mini-btn full-w"
                    onClick={() => { onExportGif('mode'); setExportOpen(false); }}
                  >
                    {t(lang, 'gifMode')}
                  </button>
                )}
                {hasTrajectory && (
                  <button
                    type="button"
                    className="mini-btn full-w"
                    onClick={() => { onExportGif('trajectory'); setExportOpen(false); }}
                  >
                    {t(lang, 'gifTrajectory')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Font / UI Scale button Aa right beside language & theme (like Radicraft) */}
        <div className="export-wrap" ref={scaleWrapRef}>
          <button
            type="button"
            className={`tb-chip aa-btn ${scaleOpen ? 'active' : ''}`}
            onClick={() => setScaleOpen((o) => !o)}
            title={`${t(lang, 'uiScale')} (${uiScale}%)`}
          >
            Aa
          </button>
          {scaleOpen && (
            <div className="scale-popover">
              {UI_SCALE_OPTIONS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className={`scale-option ${uiScale === pct ? 'active' : ''}`}
                  onClick={() => {
                    onChangeUiScale(pct);
                    setScaleOpen(false);
                  }}
                >
                  <span>{t(lang, 'uiScaleMenu')} {pct}%</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button type="button" className="tb-chip" onClick={onToggleLang} title="Language / Idioma">
          {lang.toUpperCase()}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={effectiveTheme === 'dark' ? t(lang, 'themeLight') : t(lang, 'themeDark')}
        >
          {effectiveTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>

        <button type="button" className="icon-btn" onClick={onOpenSettings} title={t(lang, 'settings')}>
          <Settings size={17} />
        </button>

        <button
          type="button"
          className={`icon-btn ${rightOpen ? 'active' : ''}`}
          onClick={onToggleRight}
          title={t(lang, 'infoPanel')}
        >
          <PanelRight size={17} />
        </button>
      </div>
    </header>
  );
}
