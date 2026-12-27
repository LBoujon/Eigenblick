import { useMemo, useState } from 'react';
import {
  Activity,
  Atom as AtomIcon,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Orbit,
  Pause,
  Play,
  Ruler,
  Scale,
  Square,
  Trash2,
} from 'lucide-react';
import { formatFormula } from '../chemistry/elements';
import { computeMolecularAnalytics, formatAnalyticsClipboard } from '../chemistry/molecularAnalytics';
import { formatMoTag } from '../chemistry/moEvaluator';
import { convertEnergy, energyUnitLabel, formatEnergy, formatHartree, HARTREE_TO_EV } from '../chemistry/units';
import { t } from '../i18n';
import type { Atom, ChemDataset, EnergyUnit, EspDisplayMode, Lang, Measurement, RenderSettings } from '../types';

interface RightInfoSidebarProps {
  lang: Lang;
  dataset: ChemDataset;
  atoms: Atom[];
  frameIndex: number;
  onSelectFrame: (idx: number) => void;
  activeModeIndex: number | null;
  modePlaying: boolean;
  onSelectMode: (idx: number | null) => void;
  onToggleModePlay: () => void;
  energyUnit: EnergyUnit;
  settings: RenderSettings;
  onChangeSettings: (patch: Partial<RenderSettings>) => void;
  measurements: Measurement[];
  onToggleMeasurement: (id: string) => void;
  onEditMeasurementValue: (m: Measurement, value: number) => void;
  onDeleteMeasurement: (id: string) => void;
  onClearMeasurements: () => void;
  onSelectMo?: (moIndex: number, gridSize: number) => void;
  onEvaluateEsp?: (gridSize: number, mode?: EspDisplayMode) => void;
  onChangeEspMode?: (mode: EspDisplayMode, gridSize: number) => void;
  onDisplaceAlongMode?: (modeIdx: number, sign: 1 | -1) => void;
  onNotify?: (msg: string) => void;
  onCollapse: () => void;
}

export function RightInfoSidebar({
  lang,
  dataset,
  atoms,
  frameIndex,
  onSelectFrame,
  activeModeIndex,
  modePlaying,
  onSelectMode,
  onToggleModePlay,
  energyUnit,
  settings,
  onChangeSettings,
  measurements,
  onToggleMeasurement,
  onEditMeasurementValue,
  onDeleteMeasurement,
  onClearMeasurements,
  onSelectMo,
  onEvaluateEsp,
  onChangeEspMode,
  onDisplaceAlongMode,
  onNotify,
  onCollapse,
}: RightInfoSidebarProps) {
  const [editingMeasId, setEditingMeasId] = useState<string | null>(null);
  const [editingMeasText, setEditingMeasText] = useState('');
  const [moGridSize, setMoGridSize] = useState<number>(28);
  const [openSec, setOpenSec] = useState({
    summary: true,
    analytics: false,
    orbitals: true,
    measurements: true,
    modes: true,
    frames: true,
  });

  const toggleSec = (k: keyof typeof openSec) =>
    setOpenSec((prev) => ({ ...prev, [k]: !prev[k] }));

  const { summary, frames, modes, orbitalBasis } = dataset;
  const analytics = useMemo(() => computeMolecularAnalytics(atoms), [atoms]);
  const hasCharges = atoms.some((a) => a.charge !== undefined && Number.isFinite(a.charge) && a.charge !== 0);
  const hasOrbitalsOrEsp = Boolean((orbitalBasis && orbitalBasis.mos.length > 0) || hasCharges);
  const espActive = Boolean(
    settings.showIso &&
      (dataset.cube?.kind === 'esp-mapped' ||
        dataset.cube?.kind === 'esp-lobes' ||
        dataset.cube?.title.startsWith('ESP ('))
  );
  const energies = frames.map((f) => f.energy).filter((e): e is number => e !== undefined);
  const minEnergy = energies.length > 0 ? Math.min(...energies) : 0;

  const formatMeasValue = (m: Measurement) =>
    m.kind === 'distance' ? `${m.value.toFixed(3)} Å` : `${m.value.toFixed(1)}°`;

  const formatMeasAtoms = (m: Measurement) =>
    m.atoms.map((i) => `${atoms[i]?.element ?? '?'}${i + 1}`).join('–');

  return (
    <aside className="sidebar sidebar-right">
      <div className="sidebar-head">
        <button type="button" className="icon-xs" onClick={onCollapse} title={t(lang, 'collapsePanel')}>
          <ChevronRight size={15} />
        </button>
        <span>{t(lang, 'infoPanel')}</span>
      </div>
      <div className="sidebar-scroll">
        {/* Dataset Title */}
        <section className="panel-section">
          <div className="dataset-header">
            <div className="dataset-title">{dataset.name}</div>
            <span className="source-badge">{dataset.source.toUpperCase()}</span>
          </div>
          {dataset.description && <p className="dataset-desc">{dataset.description}</p>}
        </section>

        {/* Summary Energies */}
        <section className="panel-section">
          <button type="button" className="section-toggle" onClick={() => toggleSec('summary')}>
            <span className="section-title">
              <AtomIcon size={14} />
              <span>{t(lang, 'summary')}</span>
            </span>
            {openSec.summary ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>

          {openSec.summary && (
            <div className="summary-grid">
              {summary.formula && (
                <div className="kv-row">
                  <span>{t(lang, 'formula')}</span>
                  <strong>{formatFormula(summary.formula, summary.charge)}</strong>
                </div>
              )}
              {summary.method && (
                <div className="kv-row">
                  <span>{t(lang, 'method')}</span>
                  <strong className="mono-sm">{summary.method}</strong>
                </div>
              )}
              {summary.charge !== undefined && (
                <div className="kv-row">
                  <span>{t(lang, 'chargeMult')}</span>
                  <strong>{summary.charge} / {summary.multiplicity ?? 1}</strong>
                </div>
              )}
              {summary.scfEnergy !== undefined && (
                <div className="kv-row">
                  <span>{t(lang, 'scfEnergy')}</span>
                  <strong className="mono-sm">{formatHartree(summary.scfEnergy)}</strong>
                </div>
              )}
              {summary.zpe !== undefined && (
                <div className="kv-row">
                  <span>{t(lang, 'zpe')}</span>
                  <strong className="mono-sm">{formatHartree(summary.zpe)}</strong>
                </div>
              )}
              {summary.gibbsFreeEnergy !== undefined && (
                <div className="kv-row">
                  <span>{t(lang, 'gibbs')}</span>
                  <strong className="mono-sm">{formatHartree(summary.gibbsFreeEnergy)}</strong>
                </div>
              )}
              {summary.homoLumoGapEv !== undefined && (
                <div className="kv-row">
                  <span>{t(lang, 'homoLumo')}</span>
                  <strong>{summary.homoLumoGapEv.toFixed(2)} eV</strong>
                </div>
              )}
              {summary.dipoleDebye !== undefined && (
                <div className="kv-row">
                  <span>{t(lang, 'dipoleMoment')}</span>
                  <strong>{summary.dipoleDebye.toFixed(2)} D</strong>
                </div>
              )}
              {modes.length > 0 && (
                <div className="kv-row">
                  <span>{t(lang, 'imagFreqs')}</span>
                  <strong className={(summary.imaginaryCount ?? 0) > 0 ? 'text-danger' : 'text-ok'}>
                    {summary.imaginaryCount ?? 0}
                  </strong>
                </div>
              )}
              {dataset.nmrShieldings && dataset.nmrShieldings.length > 0 && (
                <div className="kv-row">
                  <span>{t(lang, 'tabNmr')}</span>
                  <strong className="mono-sm">{dataset.nmrShieldings.length} GIAO</strong>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Offline Molecular Analytics (MW, Exact Mass, ESI-MS, Elemental Analysis) */}
        {analytics && (
          <section className="panel-section">
            <button type="button" className="section-toggle" onClick={() => toggleSec('analytics')}>
              <span className="section-title">
                <Scale size={14} />
                <span>{t(lang, 'analyticsSection')}</span>
              </span>
              {openSec.analytics ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            {openSec.analytics && (
              <div className="section-body analytics-body">
                <div className="summary-grid">
                  <div className="kv-row">
                    <span>{t(lang, 'molWeight')}</span>
                    <strong className="mono-sm">{analytics.molecularWeight.toFixed(2)} g/mol</strong>
                  </div>
                  <div className="kv-row">
                    <span>{t(lang, 'exactMass')}</span>
                    <strong className="mono-sm">{analytics.exactMass.toFixed(4)} Da</strong>
                  </div>
                </div>

                <div className="analytics-subblock">
                  <div className="analytics-subtitle">{t(lang, 'esiMsAdducts')}</div>
                  <div className="summary-grid">
                    <div className="kv-row">
                      <span>[M+H]⁺</span>
                      <strong className="mono-sm">{analytics.esiPlusH.toFixed(4)}</strong>
                    </div>
                    <div className="kv-row">
                      <span>[M+Na]⁺</span>
                      <strong className="mono-sm">{analytics.esiPlusNa.toFixed(4)}</strong>
                    </div>
                    <div className="kv-row">
                      <span>[M−H]⁻</span>
                      <strong className="mono-sm">{analytics.esiMinusH.toFixed(4)}</strong>
                    </div>
                  </div>
                </div>

                <div className="analytics-subblock">
                  <div className="analytics-subtitle">{t(lang, 'elementalAnalysis')}</div>
                  <div className="ea-inline-list mono-sm">
                    {analytics.elementalComposition.map((entry, idx) => (
                      <span key={entry.element}>
                        {idx > 0 && <span className="ea-sep"> · </span>}
                        <strong>{entry.element}</strong> {entry.percent.toFixed(2)}%
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className="mini-btn full-w"
                  onClick={() => {
                    const text = formatAnalyticsClipboard(summary.formula ?? '', analytics, lang);
                    void navigator.clipboard?.writeText(text).then(() => {
                      onNotify?.(t(lang, 'analyticsCopiedToast'));
                    });
                  }}
                >
                  <Copy size={12} />
                  <span>{t(lang, 'copyAnalytics')}</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* Measurements */}
        <section className="panel-section">
          <button type="button" className="section-toggle" onClick={() => toggleSec('measurements')}>
            <span className="section-title">
              <Ruler size={14} />
              <span>{t(lang, 'measurements')}</span>
              {measurements.length > 0 && <span className="count-pill">{measurements.length}</span>}
            </span>
            {openSec.measurements ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>

          {openSec.measurements && (
            <div className="section-body">
              {measurements.length > 0 && (
                <button type="button" className="link-btn" onClick={onClearMeasurements}>
                  {t(lang, 'clearAll')}
                </button>
              )}
              {measurements.length === 0 ? (
                <p className="hint-text">{t(lang, 'noMeasurements')}</p>
              ) : (
                <div className="meas-list">
                  {measurements.map((m) => (
                    <div key={m.id} className={`meas-row ${m.visible ? '' : 'dim'}`}>
                      <div className="meas-meta">
                        <span className="meas-kind">{t(lang, m.kind)}</span>
                        <span className="meas-atoms mono-sm">{formatMeasAtoms(m)}</span>
                      </div>
                      {editingMeasId === m.id ? (
                        <input
                          type="number"
                          step={m.kind === 'distance' ? 0.05 : 1}
                          className="meas-inline-input mono-sm"
                          value={editingMeasText}
                          autoFocus
                          onChange={(e) => setEditingMeasText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const v = Number(editingMeasText);
                              if (Number.isFinite(v)) onEditMeasurementValue(m, v);
                              setEditingMeasId(null);
                            } else if (e.key === 'Escape') {
                              setEditingMeasId(null);
                            }
                          }}
                          onBlur={() => {
                            const v = Number(editingMeasText);
                            if (Number.isFinite(v)) onEditMeasurementValue(m, v);
                            setEditingMeasId(null);
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className="meas-val-btn mono-sm"
                          title={t(lang, 'editMeasHint')}
                          onClick={() => {
                            setEditingMeasId(m.id);
                            setEditingMeasText(m.kind === 'distance' ? m.value.toFixed(3) : m.value.toFixed(1));
                          }}
                        >
                          {formatMeasValue(m)}
                        </button>
                      )}
                      <div className="meas-actions">
                        <button type="button" className="icon-xs" onClick={() => onToggleMeasurement(m.id)}>
                          {m.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                        </button>
                        <button type="button" className="icon-xs danger" onClick={() => onDeleteMeasurement(m.id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>


        {/* Vibrational Modes */}
        {modes.length > 0 && (
          <section className="panel-section">
            <button type="button" className="section-toggle" onClick={() => toggleSec('modes')}>
              <span className="section-title">
                <Activity size={14} />
                <span>{t(lang, 'modes')}</span>
                <span className="count-pill">{modes.length}</span>
              </span>
              {openSec.modes ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            {openSec.modes && (
              <div className="section-body">
                <div className="mode-controls">
                  <button type="button" className="mini-btn" disabled={activeModeIndex === null} onClick={onToggleModePlay}>
                    {modePlaying ? <Pause size={13} /> : <Play size={13} />}
                    <span>{modePlaying ? t(lang, 'pause') : t(lang, 'play')}</span>
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    disabled={activeModeIndex === null}
                    onClick={() => onSelectMode(null)}
                    title={t(lang, 'stopMode')}
                  >
                    <Square size={12} />
                  </button>
                  <label className="mini-check">
                    <input
                      type="checkbox"
                      checked={settings.showModeVectors}
                      onChange={(e) => onChangeSettings({ showModeVectors: e.target.checked })}
                    />
                    <span>{t(lang, 'modeVectors')}</span>
                  </label>
                </div>

                {activeModeIndex !== null && modes[activeModeIndex]?.frequency < 0 && onDisplaceAlongMode && (
                  <div className="ts-fixer-bar" title={t(lang, 'tsFixerHint')}>
                    <span className="ts-fixer-label">{t(lang, 'tsFixerTitle')}</span>
                    <div className="ts-fixer-actions">
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => onDisplaceAlongMode(activeModeIndex, -1)}
                      >
                        −Mode
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => onDisplaceAlongMode(activeModeIndex, 1)}
                      >
                        +Mode
                      </button>
                    </div>
                  </div>
                )}

                <div className="slider-field">
                  <div className="slider-head">
                    <span>{t(lang, 'modeAmp')}</span>
                    <span className="mono-sm">{settings.modeAmplitude.toFixed(1)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.4}
                    step={0.1}
                    value={settings.modeAmplitude}
                    onChange={(e) => onChangeSettings({ modeAmplitude: Number(e.target.value) })}
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-head">
                    <span>{t(lang, 'modeSpeed')}</span>
                    <span className="mono-sm">{settings.modeSpeed.toFixed(1)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.5}
                    step={0.1}
                    value={settings.modeSpeed}
                    onChange={(e) => onChangeSettings({ modeSpeed: Number(e.target.value) })}
                  />
                </div>

                <div className="item-list">
                  {modes.map((m, idx) => {
                    const isImag = m.frequency < 0;
                    const active = activeModeIndex === idx;
                    return (
                      <button
                        key={m.index}
                        type="button"
                        className={`list-row ${active ? 'active' : ''} ${isImag ? 'imag' : ''}`}
                        onClick={() => onSelectMode(active ? null : idx)}
                      >
                        <span className="row-idx">#{m.index}</span>
                        <span className={`row-freq ${isImag ? 'text-danger' : ''}`}>
                          {m.frequency.toFixed(1)} cm⁻¹
                          {isImag && <em className="imag-tag">{t(lang, 'imaginary')}</em>}
                        </span>
                        <span className="row-sub">{Math.round(m.irIntensity)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Orbitals & ESP (Molden / FCHK / Mulliken ESP) */}
        {hasOrbitalsOrEsp && (
          <section className="panel-section">
            <button type="button" className="section-toggle" onClick={() => toggleSec('orbitals')}>
              <span className="section-title">
                <Orbit size={14} />
                <span>{t(lang, 'orbitalsEsp')}</span>
                {orbitalBasis && orbitalBasis.mos.length > 0 && (
                  <span className="count-pill">{orbitalBasis.mos.length}</span>
                )}
              </span>
              {openSec.orbitals ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {openSec.orbitals && (
              <div className="section-body">
                <div className="mode-controls">
                  {hasCharges && onEvaluateEsp && (
                    <button
                      type="button"
                      className={`btn-soft sm${espActive ? ' active' : ''}`}
                      aria-pressed={espActive}
                      onClick={() => onEvaluateEsp(moGridSize, settings.espDisplayMode)}
                    >
                      {t(lang, 'evaluateEsp')}
                    </button>
                  )}
                  <label className="mini-check" style={{ marginLeft: 'auto', gap: 6 }}>
                    <span>{t(lang, 'moResolution')}</span>
                    <select
                      className="tool-select"
                      style={{ height: 24, padding: '0 6px', fontSize: '0.72rem' }}
                      value={moGridSize}
                      onChange={(e) => setMoGridSize(Number(e.target.value))}
                    >
                      <option value={22}>22³</option>
                      <option value={28}>28³</option>
                      <option value={36}>36³</option>
                    </select>
                  </label>
                </div>

                {hasCharges && (
                  <div className="kv-row esp-mode-row">
                    <span>{t(lang, 'espModeLabel')}</span>
                    <div className="seg-group">
                      <button
                        type="button"
                        className={`seg-btn ${settings.espDisplayMode === 'mapped' ? 'active' : ''}`}
                        onClick={() => onChangeEspMode?.('mapped', moGridSize)}
                      >
                        {t(lang, 'espModeMapped')}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${settings.espDisplayMode === 'lobes' ? 'active' : ''}`}
                        onClick={() => onChangeEspMode?.('lobes', moGridSize)}
                      >
                        {t(lang, 'espModeLobes')}
                      </button>
                    </div>
                  </div>
                )}

                {orbitalBasis && orbitalBasis.mos.length > 0 && onSelectMo && (
                  <div className="item-list" style={{ maxHeight: 190 }}>
                    {orbitalBasis.mos.map((mo, idx) => {
                      const tag = formatMoTag(idx, orbitalBasis.homoIndex);
                      const isFrontier = tag === 'HOMO' || tag === 'LUMO';
                      const active = dataset.cube?.title.startsWith(`${tag} (MO ${mo.index},`);
                      const eEv = mo.energyHa * HARTREE_TO_EV;
                      return (
                        <button
                          key={`${mo.index}-${mo.spin ?? 'A'}`}
                          type="button"
                          className={`list-row ${active ? 'active' : ''}`}
                          onClick={() => onSelectMo(idx, moGridSize)}
                        >
                          <span className="row-idx" style={isFrontier ? { color: 'var(--accent)', fontWeight: 700 } : undefined}>
                            {tag}
                          </span>
                          <span className="row-freq">{eEv.toFixed(2)} eV</span>
                          <span className="row-sub">occ {mo.occ.toFixed(0)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Frames / Trajectory */}
        {frames.length > 1 && (
          <section className="panel-section">
            <button type="button" className="section-toggle" onClick={() => toggleSec('frames')}>
              <span className="section-title">
                <Layers size={14} />
                <span>{t(lang, 'frames')}</span>
                <span className="count-pill">{frames.length}</span>
              </span>
              {openSec.frames ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            {openSec.frames && (
              <div className="item-list">
                {frames.map((f, idx) => {
                  const rel = f.energy !== undefined ? convertEnergy(f.energy - minEnergy, energyUnit) : undefined;
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`list-row ${idx === frameIndex ? 'active' : ''}`}
                      onClick={() => onSelectFrame(idx)}
                    >
                      <span className="row-idx">{idx + 1}</span>
                      <span className="row-label">{f.label ?? `${t(lang, 'step')} ${idx + 1}`}</span>
                      {rel !== undefined && (
                        <span className="row-sub mono-sm">
                          {rel >= 0 ? '+' : ''}{formatEnergy(rel, energyUnit)} {energyUnitLabel(energyUnit)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

      </div>
    </aside>
  );
}
