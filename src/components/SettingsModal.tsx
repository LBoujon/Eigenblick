import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Keyboard,
  Maximize,
  Minimize,
  Monitor,
  Plane,
  RotateCcw,
  Search,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { t, type TranslationKey } from '../i18n';
import { NumericSlider } from './NumericSlider';
import { OutputPresetsGrid } from './OutputPresetsGrid';
import type { CustomOutputPreset } from '../renderer/customOutputPresets';
import {
  CANVAS_BG_ORDER,
  CANVAS_BGS,
  OUTPUT_PRESETS,
  PRESET_ORDER,
  RENDER_PRESETS,
  resolveCanvasBgHex,
} from '../renderer/presets';
import {
  formatShortcutKey,
  normalizeKeyEvent,
  SHORTCUT_CATALOG,
  type ShortcutAction,
  type ShortcutCategory,
  type ShortcutMap,
} from '../shortcuts';
import {
  DARK_DEFAULTS,
  DARK_THEME_PRESETS,
  LIGHT_DEFAULTS,
  LIGHT_THEME_PRESETS,
  resolveEffectiveTheme,
  type CustomThemes,
  type ThemePalette,
} from '../themes';
import type {
  CameraProjection,
  CanvasBgId,
  EnergyUnit,
  Lang,
  OutputPresetId,
  RenderPresetId,
  RenderSettings,
  SphereQuality,
  ThemeMode,
} from '../types';

type SettingsTab = 'appearance' | 'canvas' | 'graphics' | 'shortcuts' | 'workflow';

interface DesktopWindowState {
  width: number;
  height: number;
  maximized: boolean;
  fullScreen: boolean;
  alwaysOnTop: boolean;
}

interface EigenblickDesktopBridge {
  getWindowState?: () => Promise<DesktopWindowState | null>;
  setWindowSize?: (width: number, height: number) => Promise<DesktopWindowState | null>;
  setWindowMode?: (mode: 'normal' | 'maximized' | 'fullscreen') => Promise<DesktopWindowState | null>;
  setAlwaysOnTop?: (flag: boolean) => Promise<DesktopWindowState | null>;
}

const WINDOW_PRESETS = [
  { label: '1280 × 800', w: 1280, h: 800 },
  { label: '1440 × 920', w: 1440, h: 920 },
  { label: '1680 × 1020', w: 1680, h: 1020 },
  { label: '1920 × 1080', w: 1920, h: 1080 },
];

const SHORTCUT_CATEGORIES: { id: ShortcutCategory; titleKey: TranslationKey }[] = [
  { id: 'nav', titleKey: 'scGroupNav' },
  { id: 'build', titleKey: 'scGroupBuild' },
  { id: 'actions', titleKey: 'scGroupActions' },
];

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  onChangeLang: (l: Lang) => void;
  themeMode: ThemeMode;
  onChangeThemeMode: (m: ThemeMode) => void;
  customThemes: CustomThemes;
  onChangeCustomThemes: (ct: CustomThemes) => void;
  uiScale: number;
  onChangeUiScale: (scale: number) => void;
  settings: RenderSettings;
  onChangeSettings: (patch: Partial<RenderSettings>) => void;
  onSelectOutputPreset: (op: OutputPresetId) => void;
  onSelectCanvasBg: (bg: CanvasBgId, customHex?: string) => void;
  onSelectPreset: (p: RenderPresetId) => void;
  customPresets: CustomOutputPreset[];
  activeCustomPresetId: string | null;
  onSaveCustomPreset: (name: string) => void;
  onApplyCustomPreset: (id: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  projection: CameraProjection;
  onChangeProjection: (p: CameraProjection) => void;
  energyUnit: EnergyUnit;
  onChangeEnergyUnit: (u: EnergyUnit) => void;
  offlineMode: boolean;
  onChangeOfflineMode: (v: boolean) => void;
  shortcuts: ShortcutMap;
  onChangeShortcut: (action: ShortcutAction, key: string) => void;
  onResetShortcuts: () => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  onResetDefaults: () => void;
}

export function SettingsModal({
  open,
  onClose,
  lang,
  onChangeLang,
  themeMode,
  onChangeThemeMode,
  customThemes,
  onChangeCustomThemes,
  uiScale,
  onChangeUiScale,
  settings,
  onChangeSettings,
  onSelectOutputPreset,
  onSelectCanvasBg,
  onSelectPreset,
  customPresets,
  activeCustomPresetId,
  onSaveCustomPreset,
  onApplyCustomPreset,
  onDeleteCustomPreset,
  projection,
  onChangeProjection,
  energyUnit,
  onChangeEnergyUnit,
  offlineMode,
  onChangeOfflineMode,
  shortcuts,
  onChangeShortcut,
  onResetShortcuts,
  onExportBackup,
  onImportBackup,
  onResetDefaults,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('appearance');
  const { isInstallable, isInstalled, isIOS, install: installPwa } = usePWAInstall();
  const [recordingAction, setRecordingAction] = useState<ShortcutAction | null>(null);
  const [shortcutFilter, setShortcutFilter] = useState('');
  const [isWebFullscreen, setIsWebFullscreen] = useState(false);
  const [viewportDims, setViewportDims] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
    dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
  }));

  const desktopBridge =
    typeof window !== 'undefined'
      ? ((window as unknown as { eigenblickDesktop?: EigenblickDesktopBridge }).eigenblickDesktop ?? null)
      : null;
  const hasDesktopWindowApi = Boolean(desktopBridge?.setWindowSize && desktopBridge?.setWindowMode);

  const [winState, setWinState] = useState<DesktopWindowState>({
    width: viewportDims.w,
    height: viewportDims.h,
    maximized: false,
    fullScreen: false,
    alwaysOnTop: false,
  });
  const [customW, setCustomW] = useState(viewportDims.w);
  const [customH, setCustomH] = useState(viewportDims.h);

  const backupFileRef = useRef<HTMLInputElement | null>(null);
  const [newProjectBehavior, setNewProjectBehavior] = useState<'blank' | 'example'>(() => {
    try {
      const v = window.localStorage.getItem('eigenblick:newProjectBehavior');
      return v === 'example' ? 'example' : 'blank';
    } catch {
      return 'blank';
    }
  });

  useEffect(() => {
    if (!open) {
      setRecordingAction(null);
      return;
    }
    const syncDims = () => {
      setViewportDims({
        w: window.innerWidth,
        h: window.innerHeight,
        dpr: window.devicePixelRatio || 1,
      });
      setIsWebFullscreen(Boolean(document.fullscreenElement));
    };
    syncDims();
    window.addEventListener('resize', syncDims);
    document.addEventListener('fullscreenchange', syncDims);

    if (desktopBridge?.getWindowState) {
      void desktopBridge.getWindowState().then((st) => {
        if (st) {
          setWinState(st);
          setCustomW(st.width);
          setCustomH(st.height);
        }
      });
    }
    return () => {
      window.removeEventListener('resize', syncDims);
      document.removeEventListener('fullscreenchange', syncDims);
    };
  }, [open, desktopBridge]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (recordingAction) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setRecordingAction(null);
          return;
        }
        if (e.key === 'Backspace' || e.key === 'Delete') {
          onChangeShortcut(recordingAction, '');
          setRecordingAction(null);
          return;
        }
        const normalized = normalizeKeyEvent(e);
        if (normalized) {
          onChangeShortcut(recordingAction, normalized);
          setRecordingAction(null);
        }
        return;
      }
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose, recordingAction, onChangeShortcut]);

  if (!open) return null;

  const effective = resolveEffectiveTheme(themeMode);
  const presets = effective === 'dark' ? DARK_THEME_PRESETS : LIGHT_THEME_PRESETS;
  const defaults = effective === 'dark' ? DARK_DEFAULTS : LIGHT_DEFAULTS;
  const activePal = customThemes[effective];
  const hasCustom = Object.values(activePal).some(Boolean);

  const updateToken = (k: keyof ThemePalette, val: string) => {
    onChangeCustomThemes({
      ...customThemes,
      [effective]: { ...activePal, [k]: val },
    });
  };

  const tokenFields: { key: keyof ThemePalette; labelKey: 'tokAccent' | 'tokSide' | 'tokSoft' | 'tokInk' | 'tokLine' }[] = [
    { key: 'accent', labelKey: 'tokAccent' },
    { key: 'side', labelKey: 'tokSide' },
    { key: 'soft', labelKey: 'tokSoft' },
    { key: 'ink', labelKey: 'tokInk' },
    { key: 'line', labelKey: 'tokLine' },
  ];

  const isPresetActive = (p: ThemePalette) =>
    Object.keys(p).length === 0
      ? !hasCustom
      : (Object.keys(p) as (keyof ThemePalette)[]).every((k) => activePal[k] === p[k]);

  const applyWinMode = async (mode: 'normal' | 'maximized' | 'fullscreen') => {
    if (!desktopBridge?.setWindowMode) return;
    const st = await desktopBridge.setWindowMode(mode);
    if (st) {
      setWinState(st);
      setCustomW(st.width);
      setCustomH(st.height);
    }
  };

  const applyWinSize = async (w: number, h: number) => {
    const safeW = Math.max(960, Math.min(3840, Math.round(w)));
    const safeH = Math.max(640, Math.min(2400, Math.round(h)));
    setCustomW(safeW);
    setCustomH(safeH);
    if (!desktopBridge?.setWindowSize) return;
    const st = await desktopBridge.setWindowSize(safeW, safeH);
    if (st) setWinState(st);
  };

  const toggleAlwaysOnTop = async (flag: boolean) => {
    if (!desktopBridge?.setAlwaysOnTop) return;
    const st = await desktopBridge.setAlwaysOnTop(flag);
    if (st) setWinState(st);
  };

  const toggleWebFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // ignore if browser blocks fullscreen inside embedded iframe
    }
  };

  const activePngScale: 2 | 3 | 4 =
    settings.defaultPngScale ??
    (OUTPUT_PRESETS[settings.outputPreset] ?? OUTPUT_PRESETS.standard).recommendedPngScale;

  const qFilter = shortcutFilter.trim().toLowerCase();

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'settings')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="settings-header">
          <h2>{t(lang, 'settings')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} title={t(lang, 'close')}>
            <X size={17} />
          </button>
        </div>

        <div className="settings-tabs">
          <button type="button" className={`settings-tab ${tab === 'appearance' ? 'active' : ''}`} onClick={() => setTab('appearance')}>
            {t(lang, 'tabAppearance')}
          </button>
          <button type="button" className={`settings-tab ${tab === 'canvas' ? 'active' : ''}`} onClick={() => setTab('canvas')}>
            {t(lang, 'tabCanvas')}
          </button>
          <button type="button" className={`settings-tab ${tab === 'graphics' ? 'active' : ''}`} onClick={() => setTab('graphics')}>
            {t(lang, 'tabGraphics')}
          </button>
          <button type="button" className={`settings-tab ${tab === 'shortcuts' ? 'active' : ''}`} onClick={() => setTab('shortcuts')}>
            {t(lang, 'tabShortcuts')}
          </button>
          <button type="button" className={`settings-tab ${tab === 'workflow' ? 'active' : ''}`} onClick={() => setTab('workflow')}>
            {t(lang, 'tabWorkflow')}
          </button>
        </div>

        <div className="settings-body">
          {tab === 'appearance' && (
            <>
              <div className="settings-card">
                <div className="kv-row">
                  <span className="settings-card-title">{t(lang, 'language')}</span>
                  <div className="seg-group">
                    <button type="button" className={`seg-btn ${lang === 'es' ? 'active' : ''}`} onClick={() => onChangeLang('es')}>
                      Español
                    </button>
                    <button type="button" className={`seg-btn ${lang === 'en' ? 'active' : ''}`} onClick={() => onChangeLang('en')}>
                      English
                    </button>
                  </div>
                </div>
                <div className="kv-row">
                  <span className="settings-card-title">{t(lang, 'theme')}</span>
                  <div className="seg-group">
                    {(['dark', 'light', 'system'] as ThemeMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`seg-btn ${themeMode === m ? 'active' : ''}`}
                        onClick={() => onChangeThemeMode(m)}
                      >
                        {t(lang, m === 'dark' ? 'themeDark' : m === 'light' ? 'themeLight' : 'themeSystem')}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="settings-card">
                <div className="slider-head">
                  <span className="settings-card-title">{t(lang, 'paletteTitle')}</span>
                  {hasCustom && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onChangeCustomThemes({ ...customThemes, [effective]: {} })}
                    >
                      {t(lang, 'resetPalette')}
                    </button>
                  )}
                </div>

                <div className="theme-grid">
                  {presets.map((tp) => {
                    const side = tp.palette.side ?? defaults.side;
                    const accent = tp.palette.accent ?? defaults.accent;
                    const line = tp.palette.line ?? defaults.line;
                    return (
                      <button
                        key={tp.id}
                        type="button"
                        className={`theme-card ${isPresetActive(tp.palette) ? 'active' : ''}`}
                        onClick={() => onChangeCustomThemes({ ...customThemes, [effective]: { ...tp.palette } })}
                      >
                        <span className="theme-preview" aria-hidden="true">
                          <span
                            className="theme-preview-base"
                            style={{ background: side, borderColor: line }}
                          />
                          <span
                            className="theme-preview-accent"
                            style={{ background: accent, borderColor: side }}
                          />
                        </span>
                        <span>{lang === 'es' ? tp.nameEs : tp.nameEn}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="theme-token-list">
                  {tokenFields.map(({ key, labelKey }) => {
                    const val = activePal[key] || defaults[key];
                    const safeColor = /^#[0-9a-fA-F]{6}$/.test(val) ? val : defaults[key];
                    return (
                      <div key={key} className="theme-token-row">
                        <span>{t(lang, labelKey)}</span>
                        <div className="theme-token-inputs">
                          <input
                            type="color"
                            value={safeColor}
                            onChange={(e) => updateToken(key, e.target.value)}
                            title={t(lang, labelKey)}
                          />
                          <input
                            type="text"
                            className="hex-input mono-sm"
                            value={val}
                            maxLength={7}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const norm = raw && !raw.startsWith('#') ? `#${raw}` : raw;
                              if (/^#[0-9a-fA-F]{0,6}$/.test(norm)) updateToken(key, norm);
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <NumericSlider
                className="settings-card"
                labelClassName="settings-card-title"
                label={t(lang, 'uiScale')}
                value={uiScale}
                min={85}
                max={145}
                step={5}
                decimals={0}
                maxDecimals={0}
                suffix="%"
                inputMin={70}
                inputMax={160}
                onChange={(val) => onChangeUiScale(Math.round(val))}
              />
            </>
          )}

          {tab === 'canvas' && (
            <>
              <div className="settings-card">
                <div className="settings-card-title">{t(lang, 'outputPreset')}</div>
                <OutputPresetsGrid
                  lang={lang}
                  gridClassName="preset-grid-3"
                  activeOutputPreset={settings.outputPreset}
                  onSelectOutputPreset={onSelectOutputPreset}
                  customPresets={customPresets}
                  activeCustomPresetId={activeCustomPresetId}
                  onSaveCustomPreset={onSaveCustomPreset}
                  onApplyCustomPreset={onApplyCustomPreset}
                  onDeleteCustomPreset={onDeleteCustomPreset}
                />
              </div>

              <div className="settings-card">
                <div className="settings-card-title">{t(lang, 'canvasBgTitle')}</div>
                <div className="preset-grid">
                  {CANVAS_BG_ORDER.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`preset-btn bg-btn ${settings.canvasBgId === id ? 'active' : ''}`}
                      onClick={() => onSelectCanvasBg(id)}
                    >
                      <span className="bg-dot" style={{ background: CANVAS_BGS[id].hex }} />
                      <span>{t(lang, CANVAS_BGS[id].labelKey)}</span>
                    </button>
                  ))}
                </div>
                <div className="theme-token-row">
                  <span>{t(lang, 'canvasBg')}</span>
                  <div className="theme-token-inputs">
                    <input
                      type="color"
                      value={resolveCanvasBgHex(settings.canvasBgId, settings.canvasBgOverride)}
                      onChange={(e) => onSelectCanvasBg('custom', e.target.value)}
                    />
                    <input
                      type="text"
                      className="hex-input mono-sm"
                      value={resolveCanvasBgHex(settings.canvasBgId, settings.canvasBgOverride)}
                      maxLength={7}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const norm = raw && !raw.startsWith('#') ? `#${raw}` : raw;
                        if (/^#[0-9a-fA-F]{6}$/.test(norm)) onSelectCanvasBg('custom', norm);
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="settings-card">
                <div className="settings-card-title">{t(lang, 'style')}</div>
                <div className="preset-grid-3">
                  {PRESET_ORDER.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`preset-btn ${settings.preset === id ? 'active' : ''}`}
                      onClick={() => onSelectPreset(id)}
                    >
                      {t(lang, RENDER_PRESETS[id].labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-card settings-checks">
                <label className="switch-row">
                  <span>{t(lang, 'showAxes')}</span>
                  <input type="checkbox" checked={settings.showAxes} onChange={(e) => onChangeSettings({ showAxes: e.target.checked })} />
                </label>
                <label className="switch-row">
                  <span>{t(lang, 'showGrid')}</span>
                  <input type="checkbox" checked={settings.showGrid} onChange={(e) => onChangeSettings({ showGrid: e.target.checked })} />
                </label>
                <label className="switch-row">
                  <span>{t(lang, 'showPartialBonds')}</span>
                  <input type="checkbox" checked={settings.showPartialBonds} onChange={(e) => onChangeSettings({ showPartialBonds: e.target.checked })} />
                </label>
                <label className="switch-row">
                  <span>{t(lang, 'showHBonds')}</span>
                  <input type="checkbox" checked={settings.showHBonds} onChange={(e) => onChangeSettings({ showHBonds: e.target.checked })} />
                </label>
                <label className="switch-row">
                  <span>{t(lang, 'labels')}</span>
                  <input type="checkbox" checked={settings.showLabels} onChange={(e) => onChangeSettings({ showLabels: e.target.checked })} />
                </label>
              </div>
            </>
          )}

          {tab === 'graphics' && (
            <>
              {/* Window Size & Display Mode (Radicraft-style desktop + web fullscreen) */}
              <div className="settings-card">
                <div className="slider-head">
                  <span className="settings-card-title settings-inline-icon">
                    <Monitor size={13} />
                    <span>{t(lang, 'gfxWindowTitle')}</span>
                  </span>
                  <span className="mono-sm muted-meta">
                    {viewportDims.w} × {viewportDims.h} px · {viewportDims.dpr.toFixed(1)}× DPR
                  </span>
                </div>

                {hasDesktopWindowApi ? (
                  <>
                    <div className="seg-group full-w">
                      <button
                        type="button"
                        className={`seg-btn ${!winState.maximized && !winState.fullScreen ? 'active' : ''}`}
                        onClick={() => void applyWinMode('normal')}
                      >
                        {t(lang, 'gfxWinNormal')}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${winState.maximized && !winState.fullScreen ? 'active' : ''}`}
                        onClick={() => void applyWinMode('maximized')}
                      >
                        {t(lang, 'gfxWinMaximized')}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${winState.fullScreen ? 'active' : ''}`}
                        onClick={() => void applyWinMode('fullscreen')}
                      >
                        {t(lang, 'gfxWinFullscreen')}
                      </button>
                    </div>

                    <div className="settings-win-presets">
                      {WINDOW_PRESETS.map((p) => {
                        const isActive =
                          !winState.maximized &&
                          !winState.fullScreen &&
                          Math.abs(winState.width - p.w) < 12 &&
                          Math.abs(winState.height - p.h) < 12;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            className={`preset-btn ${isActive ? 'active' : ''}`}
                            onClick={() => void applyWinSize(p.w, p.h)}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="settings-win-custom">
                      <span>{t(lang, 'gfxCustomSize')}</span>
                      <input
                        type="number"
                        min={960}
                        max={3840}
                        step={10}
                        className="log-inline-input mono-sm"
                        value={customW}
                        onChange={(e) => setCustomW(Number(e.target.value))}
                      />
                      <span>×</span>
                      <input
                        type="number"
                        min={640}
                        max={2400}
                        step={10}
                        className="log-inline-input mono-sm"
                        value={customH}
                        onChange={(e) => setCustomH(Number(e.target.value))}
                      />
                      <button type="button" className="mini-btn" onClick={() => void applyWinSize(customW, customH)}>
                        {t(lang, 'gfxApplyResize')}
                      </button>
                    </div>

                    <label className="switch-row">
                      <span>{t(lang, 'gfxAlwaysOnTop')}</span>
                      <input
                        type="checkbox"
                        checked={winState.alwaysOnTop}
                        onChange={(e) => void toggleAlwaysOnTop(e.target.checked)}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <div className="kv-row">
                      <span>{t(lang, 'gfxFullscreenWeb')}</span>
                      <button type="button" className="mini-btn" onClick={() => void toggleWebFullscreen()}>
                        {isWebFullscreen ? <Minimize size={13} /> : <Maximize size={13} />}
                        <span>{isWebFullscreen ? t(lang, 'gfxExitFullscreen') : t(lang, 'gfxEnterFullscreen')}</span>
                      </button>
                    </div>
                    {!isInstalled && isInstallable && (
                      <div className="kv-row">
                        <span>{t(lang, 'pwaInstallRow')}</span>
                        <button type="button" className="primary-btn" onClick={() => void installPwa()}>
                          <Download size={13} />
                          <span>{t(lang, 'pwaInstallBtn')}</span>
                        </button>
                      </div>
                    )}
                    {!isInstalled && !isInstallable && isIOS && (
                      <p className="hint-text">{t(lang, 'pwaInstallIosHint')}</p>
                    )}
                    <p className="hint-text">{t(lang, 'gfxDesktopNote')}</p>
                  </>
                )}
              </div>

              {/* 3D Viewport Aspect Ratio / Framing */}
              <div className="settings-card">
                <div className="settings-card-title">{t(lang, 'gfxAspectTitle')}</div>
                <p className="hint-text">{t(lang, 'gfxAspectHint')}</p>
                <div className="seg-group full-w">
                  {(
                    [
                      ['free', t(lang, 'gfxAspectFree')],
                      ['16:9', '16:9'],
                      ['4:3', '4:3'],
                      ['1:1', '1:1'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${(settings.viewportAspect ?? 'free') === val ? 'active' : ''}`}
                      onClick={() => onChangeSettings({ viewportAspect: val })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3D Render Resolution, Geometry Quality, Shadows & Export Scale */}
              <div className="settings-card">
                <div className="settings-card-title">{t(lang, 'gfxQualityTitle')}</div>

                <div className="kv-row">
                  <span>{t(lang, 'gfxRenderRes')}</span>
                  <div className="seg-group">
                    {(
                      [
                        ['auto', 'Auto'],
                        [1, '1×'],
                        [1.5, '1.5×'],
                        [2, '2×'],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={String(val)}
                        type="button"
                        className={`seg-btn ${(settings.renderPixelRatio ?? 'auto') === val ? 'active' : ''}`}
                        onClick={() => onChangeSettings({ renderPixelRatio: val })}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="kv-row">
                  <span>{t(lang, 'sphereQuality')}</span>
                  <div className="seg-group">
                    {([
                      ['low', 'qualityLow'],
                      ['medium', 'qualityMed'],
                      ['high', 'qualityHigh'],
                    ] as const).map(([val, lk]) => (
                      <button
                        key={val}
                        type="button"
                        className={`seg-btn ${settings.sphereQuality === val ? 'active' : ''}`}
                        onClick={() => onChangeSettings({ sphereQuality: val as SphereQuality })}
                      >
                        {t(lang, lk)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="kv-row">
                  <span>{t(lang, 'gfxDefaultPngScale')}</span>
                  <div className="seg-group">
                    {([2, 3, 4] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        className={`seg-btn ${activePngScale === sc ? 'active' : ''}`}
                        onClick={() => onChangeSettings({ defaultPngScale: sc })}
                      >
                        {sc}×
                      </button>
                    ))}
                  </div>
                </div>

                <label className="switch-row">
                  <span>{t(lang, 'studioShadows')}</span>
                  <input
                    type="checkbox"
                    checked={settings.studioShadows !== false}
                    onChange={(e) => onChangeSettings({ studioShadows: e.target.checked })}
                  />
                </label>
                <label className="switch-row">
                  <span>{t(lang, 'depthCueing')}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.depthCueing)}
                    onChange={(e) => onChangeSettings({ depthCueing: e.target.checked })}
                  />
                </label>
              </div>
            </>
          )}

          {tab === 'shortcuts' && (
            <div className="settings-card">
              <div className="slider-head">
                <span className="settings-card-title settings-inline-icon">
                  <Keyboard size={13} />
                  <span>{t(lang, 'shortcutsTitle')}</span>
                </span>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => {
                    setRecordingAction(null);
                    onResetShortcuts();
                  }}
                >
                  <RotateCcw size={12} />
                  <span>{t(lang, 'scResetShortcuts')}</span>
                </button>
              </div>
              <p className="hint-text">{t(lang, 'scSettingsHint')}</p>

              <label className="raw-search full-w">
                <Search size={13} />
                <input
                  type="text"
                  value={shortcutFilter}
                  onChange={(e) => setShortcutFilter(e.target.value)}
                  placeholder={t(lang, 'scFilterPlaceholder')}
                />
                {shortcutFilter && (
                  <button type="button" className="icon-xs" onClick={() => setShortcutFilter('')}>
                    <X size={12} />
                  </button>
                )}
              </label>

              <div className="settings-shortcuts-list">
                {SHORTCUT_CATEGORIES.map((cat) => {
                  const items = SHORTCUT_CATALOG.filter((entry) => {
                    if (entry.category !== cat.id) return false;
                    if (!qFilter) return true;
                    const label = t(lang, entry.labelKey).toLowerCase();
                    const keyLabel = formatShortcutKey(shortcuts[entry.action] ?? '').toLowerCase();
                    return label.includes(qFilter) || keyLabel.includes(qFilter);
                  });
                  if (items.length === 0) return null;
                  return (
                    <div key={cat.id} className="settings-sc-cat">
                      <div className="settings-sc-cat-title">{t(lang, cat.titleKey)}</div>
                      {items.map((entry) => {
                        const isRec = recordingAction === entry.action;
                        const bound = shortcuts[entry.action] ?? '';
                        return (
                          <div key={entry.action} className="shortcut-row">
                            <span className="shortcut-desc">{t(lang, entry.labelKey)}</span>
                            <div className="shortcut-key-controls">
                              <button
                                type="button"
                                className={`kbd-key kbd-editable ${isRec ? 'is-recording' : ''} ${!bound && !isRec ? 'is-empty' : ''}`}
                                onClick={() => setRecordingAction(isRec ? null : entry.action)}
                                title={t(lang, 'scClickToRebind')}
                              >
                                {isRec
                                  ? t(lang, 'scPressKey')
                                  : bound
                                    ? formatShortcutKey(bound)
                                    : t(lang, 'scUnassigned')}
                              </button>
                              {bound && !isRec && (
                                <button
                                  type="button"
                                  className="shortcut-clear-btn"
                                  title={t(lang, 'scClearShortcut')}
                                  onClick={() => onChangeShortcut(entry.action, '')}
                                >
                                  <X size={11} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'workflow' && (
            <>
              <div className="settings-card">
                <div className="kv-row">
                  <span>{t(lang, 'defaultProjection')}</span>
                  <div className="seg-group">
                    <button type="button" className={`seg-btn ${projection === 'perspective' ? 'active' : ''}`} onClick={() => onChangeProjection('perspective')}>
                      {t(lang, 'perspective')}
                    </button>
                    <button type="button" className={`seg-btn ${projection === 'orthographic' ? 'active' : ''}`} onClick={() => onChangeProjection('orthographic')}>
                      {t(lang, 'orthographic')}
                    </button>
                  </div>
                </div>
                <div className="kv-row compact-select">
                  <span>{t(lang, 'defaultEnergyUnit')}</span>
                  <select value={energyUnit} onChange={(e) => onChangeEnergyUnit(e.target.value as EnergyUnit)}>
                    <option value="kcal">kcal/mol</option>
                    <option value="kj">kJ/mol</option>
                    <option value="hartree">Hartree</option>
                    <option value="ev">eV</option>
                  </select>
                </div>
              </div>

              <div className="settings-card">
                <label className="switch-row">
                  <span className="settings-inline-icon">
                    <Plane size={14} />
                    <span>{t(lang, 'offlineModeLabel')}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={offlineMode}
                    onChange={(e) => onChangeOfflineMode(e.target.checked)}
                  />
                </label>
                <p className="hint-text">{t(lang, 'offlineModeDesc')}</p>
              </div>

              <div className="settings-card">
                <div className="settings-card-title">{t(lang, 'backupTitle')}</div>
                <p className="hint-text">{t(lang, 'backupDesc')}</p>
                <div className="backup-actions">
                  <button type="button" className="mini-btn" onClick={onExportBackup}>
                    <Download size={13} />
                    <span>{t(lang, 'exportSettingsBtn')}</span>
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => backupFileRef.current?.click()}
                  >
                    <Upload size={13} />
                    <span>{t(lang, 'importSettingsBtn')}</span>
                  </button>
                  <input
                    ref={backupFileRef}
                    type="file"
                    accept=".json,application/json"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void file.text().then((txt) => onImportBackup(txt));
                      }
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              <div className="settings-card local-note-card">
                <ShieldCheck size={16} className="text-ok" />
                <span>{t(lang, 'localSavedNote')}</span>
              </div>

              <div className="settings-card">
                <label className="switch-row" title={t(lang, 'newProjectBehaviorDesc')}>
                  <span>{t(lang, 'openExample')}</span>
                  <input
                    type="checkbox"
                    checked={newProjectBehavior === 'example'}
                    onChange={(e) => {
                      const next = e.target.checked ? 'example' : 'blank';
                      setNewProjectBehavior(next);
                      try {
                        window.localStorage.setItem('eigenblick:newProjectBehavior', next);
                      } catch {}
                    }}
                  />
                </label>
                <p className="hint-text">{t(lang, 'newProjectBehaviorDesc')}</p>
              </div>
            </>
          )}
        </div>

        <div className="settings-footer">
          <button type="button" className="mini-btn" onClick={onResetDefaults}>
            <RotateCcw size={13} />
            <span>{t(lang, 'resetDefaults')}</span>
          </button>
          <button type="button" className="primary-btn" onClick={onClose}>
            {t(lang, 'close')}
          </button>
        </div>
      </div>
    </div>
  );
}
