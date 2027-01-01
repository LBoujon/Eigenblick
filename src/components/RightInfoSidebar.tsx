import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Atom as AtomIcon,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  GitCompareArrows,
  Layers,
  Orbit,
  Pause,
  Play,
  RotateCw,
  Ruler,
  Scale,
  Square,
  Trash2,
} from 'lucide-react';
import { formatFormula } from '../chemistry/elements';
import { computeMolecularAnalytics, formatAnalyticsClipboard } from '../chemistry/molecularAnalytics';
import { formatMoTag } from '../chemistry/moEvaluator';
import { detectPointGroup } from '../chemistry/symmetryAndRmsd';
import {
  analyzeStereochemistry,
  type IsomerRelation,
} from '../chemistry/stereochemistry';
import { convertEnergy, energyUnitLabel, formatEnergy, formatHartree, HARTREE_TO_EV } from '../chemistry/units';
import { t, type TranslationKey } from '../i18n';
import { NumericSlider } from './NumericSlider';
import type { Atom, Bond, ChemDataset, EnergyUnit, EspDisplayMode, Lang, Measurement, RenderSettings } from '../types';

const RELATION_LABEL_KEYS: Record<IsomerRelation, TranslationKey> = {
  identical: 'relIdentical',
  conformers: 'relConformers',
  enantiomers: 'relEnantiomers',
  diastereomers: 'relDiastereomers',
  constitutional: 'relConstitutional',
  different: 'relDifferent',
};

export interface OverlayTabOption {
  id: string;
  name: string;
}

export interface OverlayStats {
  rmsd: number;
  maxDeviation: number;
  matchedCount: number;
  relation?: IsomerRelation;
  mirrorRmsd?: number | null;
}

interface RightInfoSidebarProps {
  lang: Lang;
  dataset: ChemDataset;
  atoms: Atom[];
  customBonds?: Bond[] | null;
  frameIndex: number;
  onFocusAtom?: (idx: number) => void;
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
  onDihedralDragStart?: () => void;
  onDihedralDragMove?: (m: Measurement, valueDeg: number) => void;
  onDihedralDragEnd?: () => void;
  otherProjects?: OverlayTabOption[];
  overlayProjectId?: string | null;
  overlayHeavyOnly?: boolean;
  overlayColor?: string;
  overlayStats?: OverlayStats | null;
  onSelectOverlayProject?: (id: string | null) => void;
  onToggleOverlayHeavyOnly?: (heavyOnly: boolean) => void;
  onChangeOverlayColor?: (color: string) => void;
  onSelectMo?: (moIndex: number, gridSize: number) => void;
  onEvaluateEsp?: (gridSize: number, mode?: EspDisplayMode, forceRecompute?: boolean) => void;
  onEvaluateElf?: (gridSize: number, forceRecompute?: boolean) => void;
  onChangeEspMode?: (mode: EspDisplayMode, gridSize: number) => void;
  onDisplaceAlongMode?: (modeIdx: number, sign: 1 | -1) => void;
  onNotify?: (msg: string) => void;
  onCollapse: () => void;
  collapseShortcut?: string;
}

const OVERLAY_COLORS = ['#06b6d4', '#f97316', '#a855f7'] as const;
const DIHEDRAL_SNAPS = [0, 60, 120, 180] as const;

function DihedralWheel({
  valueDeg,
  onDragStart,
  onDragMove,
  onDragEnd,
  onSnap,
}: {
  valueDeg: number;
  onDragStart?: () => void;
  onDragMove?: (deg: number) => void;
  onDragEnd?: () => void;
  onSnap: (deg: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const angleFromPointer = (clientX: number, clientY: number): number => {
    const svg = svgRef.current;
    if (!svg) return valueDeg;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    return Math.round(deg * 10) / 10;
  };

  const rad = (valueDeg * Math.PI) / 180;
  const cx = 54;
  const cy = 54;
  const r = 38;
  const hx = cx + Math.sin(rad) * r;
  const hy = cy - Math.cos(rad) * r;

  return (
    <div className="dihedral-wheel-box">
      <svg
        ref={svgRef}
        className="dihedral-wheel-svg"
        viewBox="0 0 108 108"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          onDragStart?.();
          onDragMove?.(angleFromPointer(e.clientX, e.clientY));
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          onDragMove?.(angleFromPointer(e.clientX, e.clientY));
        }}
        onPointerUp={(e) => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          onDragEnd?.();
        }}
        onPointerCancel={() => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          onDragEnd?.();
        }}
      >
        <circle cx={cx} cy={cy} r={r} className="dw-ring" />
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => {
          const ar = (a * Math.PI) / 180;
          const major = a % 90 === 0;
          const rIn = major ? r - 6 : r - 3;
          return (
            <line
              key={a}
              x1={cx + Math.sin(ar) * rIn}
              y1={cy - Math.cos(ar) * rIn}
              x2={cx + Math.sin(ar) * r}
              y2={cy - Math.cos(ar) * r}
              className={major ? 'dw-tick-major' : 'dw-tick'}
            />
          );
        })}
        {/* Fixed reference ray (0 deg) */}
        <line x1={cx} y1={cy} x2={cx} y2={cy - r + 4} className="dw-ref-ray" />
        {/* Active dihedral ray */}
        <line x1={cx} y1={cy} x2={hx} y2={hy} className="dw-active-ray" />
        <circle cx={cx} cy={cy} r={16} className="dw-hub" />
        <circle cx={hx} cy={hy} r={5.5} className="dw-knob" />
        <text x={cx} y={cy + 3.5} textAnchor="middle" className="dw-label">
          {valueDeg.toFixed(0)}°
        </text>
      </svg>
      <div className="dw-snaps">
        {DIHEDRAL_SNAPS.map((deg) => (
          <button
            key={deg}
            type="button"
            className={`dw-snap-btn mono-sm ${Math.abs(Math.abs(valueDeg) - deg) < 1.5 ? 'active' : ''}`}
            onClick={() => onSnap(deg)}
          >
            {deg}°
          </button>
        ))}
      </div>
    </div>
  );
}

export function RightInfoSidebar({
  lang,
  dataset,
  atoms,
  customBonds = null,
  frameIndex,
  onFocusAtom,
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
  onDihedralDragStart,
  onDihedralDragMove,
  onDihedralDragEnd,
  otherProjects = [],
  overlayProjectId = null,
  overlayHeavyOnly = false,
  overlayColor = '#06b6d4',
  overlayStats = null,
  onSelectOverlayProject,
  onToggleOverlayHeavyOnly,
  onChangeOverlayColor,
  onSelectMo,
  onEvaluateEsp,
  onEvaluateElf,
  onChangeEspMode,
  onDisplaceAlongMode,
  onNotify,
  onCollapse,
  collapseShortcut,
}: RightInfoSidebarProps) {
  const [editingMeasId, setEditingMeasId] = useState<string | null>(null);
  const [editingMeasText, setEditingMeasText] = useState('');
  const [openWheelMeasId, setOpenWheelMeasId] = useState<string | null>(null);
  const [moGridSize, setMoGridSize] = useState<number>(36);
  const [moSpinFilter, setMoSpinFilter] = useState<'all' | 'Alpha' | 'Beta'>('all');
  const [openSec, setOpenSec] = useState({
    summary: true,
    analytics: false,
    superpose: false,
    orbitals: true,
    measurements: true,
    modes: true,
    frames: true,
  });

  const toggleSec = (k: keyof typeof openSec) =>
    setOpenSec((prev) => ({ ...prev, [k]: !prev[k] }));

  const { summary, frames, modes, orbitalBasis } = dataset;
  const analytics = useMemo(() => computeMolecularAnalytics(atoms), [atoms]);
  const symmetry = useMemo(() => detectPointGroup(atoms), [atoms]);
  const stereo = useMemo(() => analyzeStereochemistry(atoms, customBonds), [atoms, customBonds]);
  const hasStereo = stereo.chiralCenters.length > 0 || stereo.doubleBonds.length > 0;
  const hasCharges = atoms.some((a) => a.charge !== undefined && Number.isFinite(a.charge) && a.charge !== 0);
  const canEvaluateEsp = hasCharges || (atoms.length >= 2 && Boolean(orbitalBasis && orbitalBasis.mos.length > 0));
  const hasOrbitalsOrEsp = Boolean((orbitalBasis && orbitalBasis.mos.length > 0) || hasCharges);
  const espActive = Boolean(
    settings.showIso &&
      (dataset.cube?.kind === 'esp-mapped' ||
        dataset.cube?.kind === 'esp-lobes' ||
        dataset.cube?.title.startsWith('ESP'))
  );
  const elfActive = Boolean(settings.showIso && dataset.cube?.kind === 'elf');
  const moEspGridSize = Math.min(64, moGridSize);
  const displayGridSize = elfActive ? moGridSize : moEspGridSize;
  const energies = frames.map((f) => f.energy).filter((e): e is number => e !== undefined);
  const minEnergy = energies.length > 0 ? Math.min(...energies) : 0;

  const formatMeasValue = (m: Measurement) =>
    m.kind === 'distance' ? `${m.value.toFixed(3)} Å` : `${m.value.toFixed(1)}°`;

  const formatMeasAtoms = (m: Measurement) =>
    m.atoms.map((i) => `${atoms[i]?.element ?? '?'}${i + 1}`).join('–');

  return (
    <aside className="sidebar sidebar-right">
      <div className="sidebar-head">
        <button
          type="button"
          className="icon-xs"
          onClick={onCollapse}
          title={collapseShortcut ? `${t(lang, 'collapsePanel')} (${collapseShortcut})` : t(lang, 'collapsePanel')}
        >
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
              {atoms.length > 0 && (
                <div className="kv-row" title={symmetry.elements.join(', ')}>
                  <span>{t(lang, 'pointGroup')}</span>
                  <strong className="mono-sm">{symmetry.pointGroup}</strong>
                </div>
              )}
              {hasStereo && (
                <div className="kv-row stereo-kv-row">
                  <span>{t(lang, 'stereoLabel')}</span>
                  <div className="stereo-chip-list">
                    {stereo.chiralCenters.map((c) => (
                      <button
                        key={`c-${c.atomIndex}`}
                        type="button"
                        className="stereo-chip mono-sm"
                        onClick={() => onFocusAtom?.(c.atomIndex)}
                      >
                        {c.element}{c.atomIndex + 1}({c.label})
                      </button>
                    ))}
                    {stereo.doubleBonds.map((db) => (
                      <button
                        key={`db-${db.a}-${db.b}`}
                        type="button"
                        className="stereo-chip mono-sm"
                        onClick={() => onFocusAtom?.(db.a)}
                      >
                        {db.a + 1}={db.b + 1}({db.label})
                      </button>
                    ))}
                  </div>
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
                    }).catch(() => {});
                  }}
                >
                  <Copy size={12} />
                  <span>{t(lang, 'copyAnalytics')}</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* Contextual 3D Superposition & Kabsch RMSD (visible when >= 2 tabs open) */}
        {otherProjects.length > 0 && onSelectOverlayProject && (
          <section className="panel-section">
            <button type="button" className="section-toggle" onClick={() => toggleSec('superpose')}>
              <span className="section-title">
                <GitCompareArrows size={14} />
                <span>{t(lang, 'superposeSection')}</span>
                {overlayProjectId && <span className="count-pill">3D</span>}
              </span>
              {openSec.superpose ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            {openSec.superpose && (
              <div className="section-body">
                <div className="superpose-select-row">
                  <select
                    className="tool-select superpose-select"
                    value={overlayProjectId ?? ''}
                    onChange={(e) => onSelectOverlayProject(e.target.value || null)}
                    aria-label={t(lang, 'superposeTarget')}
                  >
                    <option value="">{t(lang, 'superposeNone')}</option>
                    {otherProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {overlayProjectId && (
                  <>
                    <div className="superpose-controls-row">
                      <label className="mini-check">
                        <input
                          type="checkbox"
                          checked={overlayHeavyOnly}
                          onChange={(e) => onToggleOverlayHeavyOnly?.(e.target.checked)}
                        />
                        <span>{t(lang, 'superposeHeavyOnly')}</span>
                      </label>
                      <div className="superpose-colors">
                        {OVERLAY_COLORS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            className={`swatch-dot ${overlayColor === hex ? 'active' : ''}`}
                            style={{ background: hex }}
                            onClick={() => onChangeOverlayColor?.(hex)}
                            aria-label={hex}
                          />
                        ))}
                      </div>
                    </div>

                    {overlayStats ? (
                      <div className="summary-grid superpose-metrics">
                        {overlayStats.relation && (
                          <div className="kv-row">
                            <span>{t(lang, 'stereoRelation')}</span>
                            <strong
                              className={`mono-sm ${
                                overlayStats.relation === 'enantiomers' ||
                                overlayStats.relation === 'diastereomers'
                                  ? 'text-accent'
                                  : ''
                              }`}
                            >
                              {t(lang, RELATION_LABEL_KEYS[overlayStats.relation])}
                            </strong>
                          </div>
                        )}
                        <div className="kv-row">
                          <span>RMSD</span>
                          <strong className="mono-sm">{overlayStats.rmsd.toFixed(3)} Å</strong>
                        </div>
                        {overlayStats.relation === 'enantiomers' &&
                          overlayStats.mirrorRmsd !== null &&
                          overlayStats.mirrorRmsd !== undefined && (
                            <div className="kv-row">
                              <span>{t(lang, 'stereoMirrorRmsd')}</span>
                              <strong className="mono-sm">{overlayStats.mirrorRmsd.toFixed(3)} Å</strong>
                            </div>
                          )}
                        <div className="kv-row">
                          <span>{t(lang, 'superposeMaxDev')}</span>
                          <strong className="mono-sm">{overlayStats.maxDeviation.toFixed(3)} Å</strong>
                        </div>
                        <div className="kv-row">
                          <span>{t(lang, 'superposeMatched')}</span>
                          <strong className="mono-sm">{overlayStats.matchedCount}</strong>
                        </div>
                      </div>
                    ) : (
                      <p className="hint-text">{t(lang, 'superposeMismatch')}</p>
                    )}

                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onSelectOverlayProject(null)}
                    >
                      {t(lang, 'superposeClear')}
                    </button>
                  </>
                )}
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
                    <div key={m.id} className="meas-item-wrap">
                      <div className={`meas-row ${m.visible ? '' : 'dim'}`}>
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
                          {m.kind === 'dihedral' && (
                            <button
                              type="button"
                              className={`icon-xs ${openWheelMeasId === m.id ? 'pinned-active' : ''}`}
                              onClick={() => setOpenWheelMeasId((prev) => (prev === m.id ? null : m.id))}
                              title={t(lang, 'dihedralWheelHint')}
                            >
                              <RotateCw size={12} />
                            </button>
                          )}
                          <button type="button" className="icon-xs" onClick={() => onToggleMeasurement(m.id)}>
                            {m.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                          </button>
                          <button type="button" className="icon-xs danger" onClick={() => onDeleteMeasurement(m.id)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      {m.kind === 'dihedral' && openWheelMeasId === m.id && (
                        <DihedralWheel
                          valueDeg={m.value}
                          onDragStart={onDihedralDragStart}
                          onDragMove={(deg) =>
                            onDihedralDragMove ? onDihedralDragMove(m, deg) : onEditMeasurementValue(m, deg)
                          }
                          onDragEnd={onDihedralDragEnd}
                          onSnap={(deg) => onEditMeasurementValue(m, deg)}
                        />
                      )}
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

                <NumericSlider
                  label={t(lang, 'modeAmp')}
                  value={settings.modeAmplitude}
                  min={0.3}
                  max={2.4}
                  step={0.1}
                  decimals={1}
                  maxDecimals={2}
                  suffix="×"
                  inputMin={0.05}
                  inputMax={10}
                  onChange={(modeAmplitude) => onChangeSettings({ modeAmplitude })}
                />

                <NumericSlider
                  label={t(lang, 'modeSpeed')}
                  value={settings.modeSpeed}
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  decimals={1}
                  maxDecimals={2}
                  suffix="×"
                  inputMin={0.05}
                  inputMax={10}
                  onChange={(modeSpeed) => onChangeSettings({ modeSpeed })}
                />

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
                  {canEvaluateEsp && onEvaluateEsp && (
                    <button
                      type="button"
                      className={`btn-soft sm${espActive ? ' active' : ''}`}
                      aria-pressed={espActive}
                      onClick={() => onEvaluateEsp(moEspGridSize, settings.espDisplayMode)}
                    >
                      {t(lang, 'evaluateEsp')}
                    </button>
                  )}
                  {orbitalBasis && orbitalBasis.mos.length > 0 && onEvaluateElf && (
                    <button
                      type="button"
                      className={`btn-soft sm${elfActive ? ' active' : ''}`}
                      aria-pressed={elfActive}
                      onClick={() => onEvaluateElf(moGridSize)}
                    >
                      {t(lang, 'evaluateElf')}
                    </button>
                  )}
                  <label className="mini-check" style={{ marginLeft: 'auto', gap: 6 }}>
                    <span>{t(lang, 'moResolution')}</span>
                    <select
                      className="tool-select"
                      style={{ height: 24, padding: '0 6px', fontSize: '0.72rem' }}
                      value={displayGridSize}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        const next = elfActive ? raw : Math.min(64, raw);
                        setMoGridSize(next);
                        if (elfActive && onEvaluateElf) {
                          onEvaluateElf(next, true);
                        } else if (espActive && onEvaluateEsp) {
                          onEvaluateEsp(Math.min(64, next), settings.espDisplayMode, true);
                        } else if (
                          settings.showIso &&
                          dataset.cube?.kind === 'mo' &&
                          orbitalBasis &&
                          onSelectMo
                        ) {
                          const activeMoIdx = orbitalBasis.mos.findIndex((mo, idx) => {
                            const tag = formatMoTag(idx, orbitalBasis.homoIndex, orbitalBasis.mos);
                            return dataset.cube?.title.startsWith(`${tag} (MO ${mo.index},`);
                          });
                          if (activeMoIdx >= 0) onSelectMo(activeMoIdx, Math.min(64, next));
                        }
                      }}
                    >
                      <option value={22}>22³</option>
                      <option value={28}>28³</option>
                      <option value={36}>36³</option>
                      <option value={48}>48³</option>
                      <option value={64}>64³</option>
                      {elfActive && <option value={96}>96³</option>}
                      {elfActive && <option value={128}>128³</option>}
                    </select>
                  </label>
                </div>

                {canEvaluateEsp && (
                  <div className="kv-row esp-mode-row">
                    <span>{t(lang, 'espModeLabel')}</span>
                    <div className="seg-group">
                      <button
                        type="button"
                        className={`seg-btn ${settings.espDisplayMode === 'mapped' ? 'active' : ''}`}
                        onClick={() => onChangeEspMode?.('mapped', moEspGridSize)}
                      >
                        {t(lang, 'espModeMapped')}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${settings.espDisplayMode === 'lobes' ? 'active' : ''}`}
                        onClick={() => onChangeEspMode?.('lobes', moEspGridSize)}
                      >
                        {t(lang, 'espModeLobes')}
                      </button>
                    </div>
                  </div>
                )}

                {orbitalBasis && orbitalBasis.mos.length > 0 && onSelectMo && (() => {
                  const hasBetaMos = orbitalBasis.mos.some((m) => m.spin === 'Beta');
                  const indexedMos = orbitalBasis.mos
                    .map((mo, idx) => ({ mo, idx }))
                    .filter(({ mo }) => {
                      if (!hasBetaMos || moSpinFilter === 'all') return true;
                      return (mo.spin === 'Beta' ? 'Beta' : 'Alpha') === moSpinFilter;
                    });
                  return (
                    <>
                      {hasBetaMos && (
                        <div className="kv-row esp-mode-row">
                          <span>Spin (UHF)</span>
                          <div className="seg-group">
                            {(['all', 'Alpha', 'Beta'] as const).map((sp) => (
                              <button
                                key={sp}
                                type="button"
                                className={`seg-btn ${moSpinFilter === sp ? 'active' : ''}`}
                                onClick={() => setMoSpinFilter(sp)}
                              >
                                {sp === 'all' ? 'α+β' : sp === 'Alpha' ? 'α' : 'β'}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="item-list" style={{ maxHeight: 190 }}>
                        {indexedMos.map(({ mo, idx }) => {
                          const tag = formatMoTag(idx, orbitalBasis.homoIndex, orbitalBasis.mos);
                          const isFrontier = tag === 'HOMO' || tag === 'LUMO' || tag === 'HOMOα' || tag === 'LUMOα' || tag === 'HOMOβ' || tag === 'LUMOβ';
                          const active = dataset.cube?.title.startsWith(`${tag} (MO ${mo.index},`);
                          const eEv = mo.energyHa * HARTREE_TO_EV;
                          return (
                            <button
                              key={`${mo.index}-${mo.spin ?? 'A'}-${idx}`}
                              type="button"
                              className={`list-row mo-row ${active ? 'active' : ''}`}
                              onClick={() => onSelectMo(idx, moEspGridSize)}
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
                    </>
                  );
                })()}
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
