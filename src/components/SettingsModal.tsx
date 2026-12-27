import { useEffect, useState } from 'react';
import { RotateCcw, ShieldCheck, X } from 'lucide-react';
import { t } from '../i18n';
import {
  CANVAS_BG_ORDER,
  CANVAS_BGS,
  OUTPUT_PRESET_ORDER,
  OUTPUT_PRESETS,
  PRESET_ORDER,
  RENDER_PRESETS,
  resolveCanvasBgHex,
} from '../renderer/presets';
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

type SettingsTab = 'appearance' | 'canvas' | 'workflow';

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
  projection: CameraProjection;
  onChangeProjection: (p: CameraProjection) => void;
  energyUnit: EnergyUnit;
  onChangeEnergyUnit: (u: EnergyUnit) => void;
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
  projection,
  onChangeProjection,
  energyUnit,
  onChangeEnergyUnit,
  onResetDefaults,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('appearance');
  const newProjectBehavior = (() => {
    try {
      const v = window.localStorage.getItem('eigenblick:newProjectBehavior');
      return v === 'example' ? 'example' : 'blank';
    } catch {
      return 'blank';
    }
  })();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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

              {/* Radicraft-exact Theme Presets + Token Color + Editable HEX + Reset */}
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
                    return (
                      <button
                        key={tp.id}
                        type="button"
                        className={`theme-card ${isPresetActive(tp.palette) ? 'active' : ''}`}
                        onClick={() => onChangeCustomThemes({ ...customThemes, [effective]: { ...tp.palette } })}
                      >
                        <span
                          className="theme-preview"
                          style={{ background: `linear-gradient(135deg, ${side} 0%, ${side} 58%, ${accent} 58%, ${accent} 100%)` }}
                        />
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

              <div className="settings-card">
                <div className="slider-head">
                  <span className="settings-card-title">{t(lang, 'uiScale')}</span>
                  <span className="mono-sm">{uiScale}%</span>
                </div>
                <input
                  type="range"
                  min={85}
                  max={145}
                  step={5}
                  value={uiScale}
                  onChange={(e) => onChangeUiScale(Number(e.target.value))}
                />
              </div>
            </>
          )}

          {tab === 'canvas' && (
            <>
              <div className="settings-card">
                <div className="settings-card-title">{t(lang, 'outputPreset')}</div>
                <div className="preset-grid-3">
                  {OUTPUT_PRESET_ORDER.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`preset-btn ${settings.outputPreset === id ? 'active' : ''}`}
                      onClick={() => onSelectOutputPreset(id)}
                    >
                      {t(lang, OUTPUT_PRESETS[id].labelKey)}
                    </button>
                  ))}
                </div>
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
                  <span>{t(lang, 'labels')}</span>
                  <input type="checkbox" checked={settings.showLabels} onChange={(e) => onChangeSettings({ showLabels: e.target.checked })} />
                </label>
              </div>

              <div className="settings-card">
                <div className="settings-card-title">{t(lang, 'sphereQuality')}</div>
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
            </>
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

              <div className="settings-card local-note-card">
                <ShieldCheck size={16} className="text-ok" />
                <span>{t(lang, 'localSavedNote')}</span>
              </div>

              <label className="switch-row" title={t(lang, 'newProjectBehaviorDesc')}>
                <input
                  type="checkbox"
                  checked={newProjectBehavior === 'example'}
                  onChange={(e) => {
                    try {
                      window.localStorage.setItem(
                        'eigenblick:newProjectBehavior',
                        e.target.checked ? 'example' : 'blank'
                      );
                      window.location.reload();
                    } catch {}
                  }}
                />
                <span>{t(lang, 'openExample')}</span>
              </label>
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
