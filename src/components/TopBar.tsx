import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Box,
  Camera,
  ChevronDown,
  Copy,
  Download,
  FilePlus2,
  FileText,
  Film,
  FolderOpen,
  Globe,
  HelpCircle,
  Moon,
  PanelLeft,
  PanelRight,
  Plane,
  Redo2,
  Settings,
  Sun,
  Terminal,
  Undo2,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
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
  activeView: 'viewer' | 'log';
  onChangeActiveView: (view: 'viewer' | 'log') => void;
  onNewMolecule: () => void;
  onOpenImport: () => void;
  onOpenCompChem: () => void;
  onOpenFile: (file: File) => void;
  onExportPng: (opts: ExportOptions) => void;
  onCopyPng: (opts: ExportOptions) => void;
  onExportGif: (mode: GifExportMode) => void;
  onExportXyz: () => void;
  onOpenInRadicraft?: () => void;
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
  leftToggleShortcut?: string;
  rightToggleShortcut?: string;
  offlineMode: boolean;
  onToggleOfflineMode: () => void;
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
}

export function TopBar({
  lang,
  onToggleLang,
  effectiveTheme,
  onToggleTheme,
  uiScale,
  onChangeUiScale,
  activeView,
  onChangeActiveView,
  onNewMolecule,
  onOpenImport,
  onOpenCompChem,
  onOpenFile,
  onExportPng,
  onCopyPng,
  onExportGif,
  onExportXyz,
  onOpenInRadicraft,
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
  leftToggleShortcut,
  rightToggleShortcut,
  offlineMode,
  onToggleOfflineMode,
  onOpenShortcuts,
  onOpenSettings,
}: TopBarProps) {
  const headerRef = useRef<HTMLElement | null>(null);
  const leftRef = useRef<HTMLDivElement | null>(null);
  const centerRef = useRef<HTMLDivElement | null>(null);
  const rightRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const exportWrapRef = useRef<HTMLDivElement | null>(null);
  const scaleWrapRef = useRef<HTMLDivElement | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const { isInstallable, isInstalled, install: installPwa } = usePWAInstall();
  const [scaleOpen, setScaleOpen] = useState(false);
  const [density, setDensity] = useState<'full' | 'compact' | 'tight'>('full');
  const [exportOpts, setExportOpts] = useState<ExportOptions>({
    scale: defaultPngScale,
    transparent: false,
    includeLabels: true,
    includeScaleBar: false,
  });

  useEffect(() => {
    setExportOpts((prev) => ({ ...prev, scale: defaultPngScale }));
  }, [defaultPngScale]);

  // Adapt TopBar density from width in rem AND real measured DOM widths so sections never overlap
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const measure = () => {
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const widthRem = el.clientWidth / rootPx;
      const next: 'full' | 'compact' | 'tight' =
        widthRem < 61 ? 'tight' : widthRem < 80 ? 'compact' : 'full';
      setDensity((prev) => (prev === next ? prev : next));
    };
    measure();
    const rafId = window.requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [uiScale, lang]);

  // Post-layout safety check: if real rendered children still exceed header width, step down a tier
  useLayoutEffect(() => {
    const header = headerRef.current;
    const left = leftRef.current;
    const center = centerRef.current;
    const right = rightRef.current;
    if (!header || !left || !center || !right) return;
    const needed = left.scrollWidth + center.scrollWidth + right.scrollWidth + 32;
    if (needed > header.clientWidth) {
      if (density === 'full') setDensity('compact');
      else if (density === 'compact') setDensity('tight');
    }
  }, [density, uiScale, lang, activeView]);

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
    <header
      ref={headerRef}
      className={`topbar ${density === 'compact' ? 'is-compact' : density === 'tight' ? 'is-compact is-tight' : ''}`}
    >
      <div className="topbar-left" ref={leftRef}>
        {activeView === 'viewer' && (
          <button
            type="button"
            className={`icon-btn ${leftOpen ? 'active' : ''}`}
            onClick={onToggleLeft}
            title={leftToggleShortcut ? `${t(lang, 'toolsPanel')} (${leftToggleShortcut})` : t(lang, 'toolsPanel')}
          >
            <PanelLeft size={17} />
          </button>
        )}

        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 256 256" fill="none">
              <rect x="8" y="8" width="240" height="240" rx="56" fill="var(--side)" stroke="var(--line)" strokeWidth="8" />
              <path
                d="M30 128C62 128 82 58 128 58C174 58 194 128 226 128"
                stroke="var(--accent)"
                strokeWidth="12.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M30 128C62 128 82 198 128 198C174 198 194 128 226 128"
                stroke="var(--ink)"
                strokeWidth="12.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <g transform="translate(128 128) rotate(45) scale(0.84) translate(-128 -128)">
                <path d="M128 128C118 114 108 98 112 84C115 74 122 69 128 69C134 69 141 74 144 84C148 98 138 114 128 128Z" fill="var(--accent)" />
                <path d="M128 128C118 142 108 158 112 172C115 182 122 187 128 187C134 187 141 182 144 172C148 158 138 142 128 128Z" fill="var(--accent)" />
                <path d="M128 128C114 118 98 108 84 112C74 115 69 122 69 128C69 134 74 141 84 144C98 148 114 138 128 128Z" fill="var(--ink)" />
                <path d="M128 128C142 118 158 108 172 112C182 115 187 122 187 128C187 134 182 141 172 144C158 148 142 138 128 128Z" fill="var(--ink)" />
              </g>
              <circle cx="30" cy="128" r="4.5" fill="var(--ink)" />
              <circle cx="226" cy="128" r="4.5" fill="var(--ink)" />
              <circle cx="128" cy="128" r="11.5" fill="var(--side)" />
              <circle cx="128" cy="128" r="4.5" fill="var(--ink)" />
            </svg>
          </div>
          <strong>Eigenblick</strong>
        </div>

        <div className="tb-sep" />

        <div className="view-switch" role="tablist" aria-label="Workspace view">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'viewer'}
            className={`view-switch-btn ${activeView === 'viewer' ? 'active' : ''}`}
            onClick={() => onChangeActiveView('viewer')}
            title={t(lang, 'tabView3D')}
          >
            <Box size={14} />
            <span>{t(lang, 'tabView3D')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'log'}
            className={`view-switch-btn ${activeView === 'log' ? 'active' : ''}`}
            onClick={() => onChangeActiveView('log')}
            title={t(lang, 'tabLogAnalysis')}
          >
            <FileText size={14} />
            <span>{t(lang, 'tabLogAnalysis')}</span>
          </button>
        </div>
      </div>

      <div className="topbar-center" ref={centerRef}>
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
          <span className="tb-label">{t(lang, 'newDoc')}</span>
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
          <span className="tb-label">{t(lang, 'openFile')}</span>
        </button>

        <button type="button" className="tb-btn" onClick={onOpenImport} title={`${t(lang, 'importTitle')} (Ctrl+K)`}>
          <Globe size={15} />
          <span className="tb-label">{t(lang, 'importBtn')}</span>
        </button>

        <button type="button" className="tb-btn" onClick={onOpenCompChem} title={t(lang, 'compChemTitle')}>
          <Terminal size={15} />
          <span className="tb-label">{t(lang, 'compChemBtn')}</span>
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

      <div className="topbar-right" ref={rightRef}>
        <div className="export-wrap" ref={exportWrapRef}>
          <button type="button" className="primary-btn" onClick={() => setExportOpen((o) => !o)} title={t(lang, 'exportPng')}>
            <Camera size={15} />
            <span className="tb-export-label">{t(lang, 'exportPng')}</span>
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
              <label className="pop-check">
                <input
                  type="checkbox"
                  checked={Boolean(exportOpts.includeScaleBar)}
                  onChange={(e) => setExportOpts((prev) => ({ ...prev, includeScaleBar: e.target.checked }))}
                />
                <span>{t(lang, 'exportScaleBar')}</span>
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
                  onCopyPng(exportOpts);
                  setExportOpen(false);
                }}
              >
                <Copy size={13} />
                <span>{t(lang, 'copyPng')} ({exportOpts.scale}x)</span>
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
                {onOpenInRadicraft && (
                  <>
                    <div className="export-divider" />
                    <button
                      type="button"
                      className="mini-btn full-w"
                      onClick={() => { onOpenInRadicraft(); setExportOpen(false); }}
                    >
                      {lang === 'es' ? 'Abrir en Radicraft (2D) ↗' : 'Open in Radicraft (2D) ↗'}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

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
          className={`icon-btn airplane-btn ${offlineMode ? 'active' : ''}`}
          onClick={onToggleOfflineMode}
          aria-pressed={offlineMode}
          title={offlineMode ? t(lang, 'offlineModeActiveTip') : t(lang, 'offlineModeInactiveTip')}
        >
          <Plane size={16} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={effectiveTheme === 'dark' ? t(lang, 'themeLight') : t(lang, 'themeDark')}
        >
          {effectiveTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>

        <button type="button" className="icon-btn" onClick={onOpenShortcuts} title={`${t(lang, 'shortcutsTitle')} (?)`}>
          <HelpCircle size={17} />
        </button>

        {!isInstalled && isInstallable && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => void installPwa()}
            title={t(lang, 'pwaInstallBtn')}
          >
            <Download size={16} />
          </button>
        )}

        <button type="button" className="icon-btn" onClick={onOpenSettings} title={t(lang, 'settings')}>
          <Settings size={17} />
        </button>

        {activeView === 'viewer' && (
          <button
            type="button"
            className={`icon-btn ${rightOpen ? 'active' : ''}`}
            onClick={onToggleRight}
            title={rightToggleShortcut ? `${t(lang, 'infoPanel')} (${rightToggleShortcut})` : t(lang, 'infoPanel')}
          >
            <PanelRight size={17} />
          </button>
        )}
      </div>
    </header>
  );
}
