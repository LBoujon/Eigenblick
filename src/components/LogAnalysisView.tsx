import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Layers,
  Radio,
  Search,
  Sparkles,
  Thermometer,
  XCircle,
} from 'lucide-react';
import { formatFormula } from '../chemistry/elements';
import {
  computeBoltzmannComparison,
  convertHartreeDelta,
  energyUnitSuffix,
  formatComparisonCsv,
  formatComparisonLatex,
  formatSupportingInformation,
  type ComparisonInput,
} from '../chemistry/thermochemistry';
import { convertEnergy, energyUnitLabel, formatEnergy, formatHartree } from '../chemistry/units';
import { downloadCsv, sanitizeFilename } from '../export/dataExport';
import { t } from '../i18n';
import type { ChemDataset, EnergyUnit, Lang, OptimizationStep } from '../types';

type AnalysisSection = 'overview' | 'coords' | 'convergence' | 'freqs' | 'tddft' | 'nmr' | 'compare' | 'raw';

interface LogAnalysisViewProps {
  lang: Lang;
  dataset: ChemDataset;
  frameIndex: number;
  energyUnit: EnergyUnit;
  allProjects?: ComparisonInput[];
  activeProjectId?: string;
  onSwitchProject?: (id: string) => void;
  onJumpToFrame: (idx: number) => void;
  onJumpToMode: (idx: number) => void;
  onNotify: (msg: string) => void;
}

function ConvergenceSvgChart({ steps, lang }: { steps: OptimizationStep[]; lang: Lang }) {
  const width = 640;
  const height = 188;
  const padL = 58;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const seriesDefs = [
    {
      key: 'maxForce' as const,
      label: t(lang, 'convMaxForce'),
      color: '#ef4444',
      vals: steps.map((s) => s.maxForce),
      thresh: steps.find((s) => s.maxForceThresh !== undefined)?.maxForceThresh,
    },
    {
      key: 'rmsForce' as const,
      label: t(lang, 'convRmsForce'),
      color: '#3b82f6',
      vals: steps.map((s) => s.rmsForce),
      thresh: steps.find((s) => s.rmsForceThresh !== undefined)?.rmsForceThresh,
    },
    {
      key: 'maxDisp' as const,
      label: t(lang, 'convMaxDisp'),
      color: '#10b981',
      vals: steps.map((s) => s.maxDisp),
      thresh: steps.find((s) => s.maxDispThresh !== undefined)?.maxDispThresh,
    },
  ];

  const allPositive: number[] = [];
  for (const s of seriesDefs) {
    for (const v of s.vals) {
      if (v !== undefined && v > 0) allPositive.push(v);
    }
    if (s.thresh && s.thresh > 0) allPositive.push(s.thresh);
  }
  if (allPositive.length === 0) return null;

  const minLog = Math.floor(Math.log10(Math.min(...allPositive)));
  const maxLog = Math.ceil(Math.log10(Math.max(...allPositive)));
  const spanLog = Math.max(1, maxLog - minLog);

  const xOf = (idx: number) =>
    steps.length <= 1 ? padL + plotW * 0.5 : padL + (idx / (steps.length - 1)) * plotW;
  const yOf = (val: number) => {
    const lv = Math.log10(Math.max(val, 1e-8));
    const norm = (lv - minLog) / spanLog;
    return padT + (1 - Math.max(0, Math.min(1, norm))) * plotH;
  };

  const yTicks: number[] = [];
  for (let exp = minLog; exp <= maxLog; exp += 1) {
    yTicks.push(exp);
  }

  return (
    <div className="conv-chart-wrap">
      <div className="conv-chart-legend">
        {seriesDefs.map((s) => (
          <span key={s.key} className="conv-legend-item">
            <span className="conv-legend-dot" style={{ background: s.color }} />
            <span>{s.label}</span>
          </span>
        ))}
        <span className="conv-legend-note mono-sm">log₁₀</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="conv-svg" role="img" aria-label={t(lang, 'convergenceTitle')}>
        {yTicks.map((exp) => {
          const y = yOf(Math.pow(10, exp));
          return (
            <g key={exp}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} className="conv-grid-line" />
              <text x={padL - 8} y={y + 3.5} textAnchor="end" className="conv-axis-label">
                1e{exp}
              </text>
            </g>
          );
        })}

        {/* Dashed threshold reference lines */}
        {seriesDefs.map((s) =>
          s.thresh ? (
            <line
              key={`thr-${s.key}`}
              x1={padL}
              y1={yOf(s.thresh)}
              x2={width - padR}
              y2={yOf(s.thresh)}
              stroke={s.color}
              strokeOpacity={0.35}
              strokeDasharray="4 4"
              strokeWidth={1}
            />
          ) : null
        )}

        {/* Metric polylines */}
        {seriesDefs.map((s) => {
          const pts = s.vals
            .map((v, idx) => (v !== undefined && v > 0 ? `${xOf(idx).toFixed(1)},${yOf(v).toFixed(1)}` : null))
            .filter((p): p is string => p !== null);
          if (pts.length === 0) return null;
          return (
            <g key={s.key}>
              {pts.length >= 2 && (
                <polyline
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={pts.join(' ')}
                />
              )}
              {s.vals.map((v, idx) =>
                v !== undefined && v > 0 ? (
                  <circle
                    key={idx}
                    cx={xOf(idx)}
                    cy={yOf(v)}
                    r={2.8}
                    fill={s.color}
                  >
                    <title>{`${s.label} #${steps[idx].step}: ${v.toExponential(2)}`}</title>
                  </circle>
                ) : null
              )}
            </g>
          );
        })}

        {/* X axis step ticks */}
        {steps.map((s, idx) => {
          const show = steps.length <= 12 || idx === 0 || idx === steps.length - 1 || idx % Math.ceil(steps.length / 8) === 0;
          if (!show) return null;
          return (
            <text key={s.step} x={xOf(idx)} y={height - 8} textAnchor="middle" className="conv-axis-label">
              {s.step}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

export function LogAnalysisView({
  lang,
  dataset,
  frameIndex,
  energyUnit,
  allProjects = [],
  activeProjectId,
  onSwitchProject,
  onJumpToFrame,
  onJumpToMode,
  onNotify,
}: LogAnalysisViewProps) {
  const [section, setSection] = useState<AnalysisSection>('overview');
  const [rawQuery, setRawQuery] = useState('');
  const [compareTempK, setCompareTempK] = useState(298.15);
  const [nmrNucleus, setNmrNucleus] = useState<'H' | 'C' | 'all'>('H');
  const [tmsRefH, setTmsRefH] = useState(31.882);
  const [tmsRefC, setTmsRefC] = useState(182.466);

  const { summary, frames, modes, excitedStates, convergence, rawText, nmrShieldings } = dataset;
  const currentAtoms = frames[Math.min(frameIndex, Math.max(0, frames.length - 1))]?.atoms ?? [];
  const energies = frames.map((f) => f.energy).filter((e): e is number => e !== undefined);
  const minEnergy = energies.length > 0 ? Math.min(...energies) : 0;
  const hasCharges = currentAtoms.some((a) => a.charge !== undefined);
  const convSteps = convergence ?? [];
  const nmrList = nmrShieldings ?? [];
  const hasNmr = nmrList.length > 0;
  const canCompare = allProjects.length >= 2;
  const diagnostics = summary.diagnostics ?? [];
  const hasThermochem =
    summary.zpe !== undefined ||
    summary.thermalEnergy !== undefined ||
    summary.enthalpy !== undefined ||
    summary.gibbsFreeEnergy !== undefined ||
    summary.entropyCalMolK !== undefined;

  // Keep section valid when switching datasets
  useEffect(() => {
    if (section === 'convergence' && convSteps.length === 0) setSection('overview');
    else if (section === 'freqs' && modes.length === 0) setSection('overview');
    else if (section === 'tddft' && excitedStates.length === 0) setSection('overview');
    else if (section === 'nmr' && !hasNmr) setSection('overview');
    else if (section === 'compare' && !canCompare) setSection('overview');
  }, [section, convSteps.length, modes.length, excitedStates.length, hasNmr, canCompare]);

  // Auto-pick available NMR nucleus
  useEffect(() => {
    if (!hasNmr) return;
    const hasH = nmrList.some((n) => n.element === 'H');
    const hasC = nmrList.some((n) => n.element === 'C');
    if (nmrNucleus === 'H' && !hasH && hasC) setNmrNucleus('C');
    else if (nmrNucleus === 'C' && !hasC && hasH) setNmrNucleus('H');
  }, [hasNmr, nmrList, nmrNucleus]);

  const filteredNmr = useMemo(() => {
    const filtered = nmrNucleus === 'all' ? nmrList : nmrList.filter((n) => n.element === nmrNucleus);
    return filtered.map((n) => {
      const ref = n.element === 'H' ? tmsRefH : n.element === 'C' ? tmsRefC : undefined;
      const shift = ref !== undefined ? ref - n.isotropicPpm : undefined;
      return { ...n, shift };
    });
  }, [nmrList, nmrNucleus, tmsRefH, tmsRefC]);

  const comparisonRows = useMemo(
    () => (canCompare ? computeBoltzmannComparison(allProjects, compareTempK) : []),
    [canCompare, allProjects, compareTempK]
  );

  const filteredLines = useMemo(() => {
    if (!rawText) return [];
    const lines = rawText.split(/\r?\n/);
    const q = rawQuery.trim().toLowerCase();
    if (!q) return lines.slice(0, 600).map((text, idx) => ({ line: idx + 1, text }));
    const out: { line: number; text: string }[] = [];
    for (let i = 0; i < lines.length && out.length < 300; i += 1) {
      if (lines[i].toLowerCase().includes(q)) {
        out.push({ line: i + 1, text: lines[i] });
      }
    }
    return out;
  }, [rawText, rawQuery]);

  const copyText = async (text: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(toastMsg);
    } catch {
      onNotify(toastMsg);
    }
  };

  const handleCopyXyz = () => {
    const header = `${currentAtoms.length}\n${dataset.name} — Frame ${frameIndex + 1}`;
    const body = currentAtoms
      .map((a) => `${a.element.padEnd(3)} ${a.x.toFixed(6).padStart(12)} ${a.y.toFixed(6).padStart(12)} ${a.z.toFixed(6).padStart(12)}`)
      .join('\n');
    void copyText(`${header}\n${body}\n`, t(lang, 'copiedXyz'));
  };

  const handleCopySI = (format: 'markdown' | 'latex') => {
    const text = formatSupportingInformation(dataset, format, lang);
    void copyText(text, format === 'latex' ? t(lang, 'siLatexCopiedToast') : t(lang, 'siCopiedToast'));
  };

  const baseName = sanitizeFilename(dataset.name, 'eigenblick');

  const exportEnergiesCsv = () => {
    downloadCsv(
      `${baseName}_energies.csv`,
      ['Frame', 'Label', 'SCF_Ha', `Delta_E_${energyUnit}`],
      frames.map((f, idx) => {
        const rel = f.energy !== undefined ? convertEnergy(f.energy - minEnergy, energyUnit) : '';
        return [
          idx + 1,
          f.label ?? `Step ${idx + 1}`,
          f.energy !== undefined ? f.energy.toFixed(8) : '',
          typeof rel === 'number' ? rel.toFixed(6) : '',
        ];
      })
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportMullikenCsv = () => {
    downloadCsv(
      `${baseName}_mulliken.csv`,
      ['Index', 'Element', 'Mulliken_Charge_e'],
      currentAtoms.map((a, idx) => [idx + 1, a.element, a.charge !== undefined ? a.charge.toFixed(5) : ''])
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportCoordsCsv = () => {
    const headers = hasCharges
      ? ['Index', 'Element', 'X_Angstrom', 'Y_Angstrom', 'Z_Angstrom', 'Mulliken_Charge_e']
      : ['Index', 'Element', 'X_Angstrom', 'Y_Angstrom', 'Z_Angstrom'];
    downloadCsv(
      `${baseName}_coordinates.csv`,
      headers,
      currentAtoms.map((a, idx) =>
        hasCharges
          ? [idx + 1, a.element, a.x.toFixed(6), a.y.toFixed(6), a.z.toFixed(6), a.charge !== undefined ? a.charge.toFixed(5) : '']
          : [idx + 1, a.element, a.x.toFixed(6), a.y.toFixed(6), a.z.toFixed(6)]
      )
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportConvergenceCsv = () => {
    downloadCsv(
      `${baseName}_convergence.csv`,
      ['Step', 'Max_Force', 'Max_Force_OK', 'RMS_Force', 'RMS_Force_OK', 'Max_Disp', 'Max_Disp_OK', 'RMS_Disp', 'RMS_Disp_OK', 'Delta_E_Ha'],
      convSteps.map((c) => [
        c.step,
        c.maxForce ?? '',
        c.maxForceConverged ?? '',
        c.rmsForce ?? '',
        c.rmsForceConverged ?? '',
        c.maxDisp ?? '',
        c.maxDispConverged ?? '',
        c.rmsDisp ?? '',
        c.rmsDispConverged ?? '',
        c.energyChange ?? '',
      ])
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportModesCsv = () => {
    downloadCsv(
      `${baseName}_frequencies.csv`,
      ['Mode', 'Frequency_cm-1', 'Imaginary', 'IR_Intensity_km_mol'],
      modes.map((m) => [m.index, m.frequency.toFixed(2), m.frequency < 0, m.irIntensity.toFixed(4)])
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportTddftCsv = () => {
    downloadCsv(
      `${baseName}_tddft.csv`,
      ['State', 'Energy_eV', 'Wavelength_nm', 'Oscillator_Strength', 'Label'],
      excitedStates.map((st) => [
        `S${st.state}`,
        st.energyEv.toFixed(4),
        st.wavelengthNm.toFixed(2),
        st.oscillatorStrength.toFixed(5),
        st.label ?? '',
      ])
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportNmrCsv = () => {
    downloadCsv(
      `${baseName}_nmr_giao.csv`,
      ['Atom_Index', 'Element', 'Isotropic_Shielding_ppm', 'Chemical_Shift_ppm', 'Anisotropy_ppm'],
      filteredNmr.map((n) => [
        n.atomIndex + 1,
        n.element,
        n.isotropicPpm.toFixed(4),
        n.shift !== undefined ? n.shift.toFixed(3) : '',
        n.anisotropyPpm !== undefined ? n.anisotropyPpm.toFixed(4) : '',
      ])
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportCompareCsv = () => {
    const csv = formatComparisonCsv(comparisonRows, energyUnit, compareTempK);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eigenblick_boltzmann_${Math.round(compareTempK)}K.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const copyCompareLatex = () => {
    const tex = formatComparisonLatex(comparisonRows, energyUnit, compareTempK);
    void copyText(tex, t(lang, 'latexCopiedToast'));
  };

  return (
    <div className="log-view">
      {/* Sub-navigation inside Log Analysis */}
      <div className="log-subnav">
        <div className="log-subnav-title">
          <strong>{dataset.name}</strong>
          <span className="source-badge">{dataset.source.toUpperCase()}</span>
          {summary.termination && summary.termination !== 'unknown' && (
            <span
              className={`source-badge ${summary.termination === 'normal' ? 'text-ok' : 'text-danger'}`}
              title={summary.terminationMessage}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              {summary.termination === 'normal' ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
              {summary.termination === 'normal' ? t(lang, 'terminationNormal') : t(lang, 'terminationError')}
            </span>
          )}
        </div>
        <div className="log-pills">
          <button type="button" className={`log-pill ${section === 'overview' ? 'active' : ''}`} onClick={() => setSection('overview')}>
            <Sparkles size={13} />
            <span>{t(lang, 'summary')}</span>
          </button>
          <button type="button" className={`log-pill ${section === 'coords' ? 'active' : ''}`} onClick={() => setSection('coords')}>
            <Layers size={13} />
            <span>{t(lang, 'coordsTitle')}</span>
          </button>
          {convSteps.length > 0 && (
            <button type="button" className={`log-pill ${section === 'convergence' ? 'active' : ''}`} onClick={() => setSection('convergence')}>
              <CheckCircle2 size={13} />
              <span>{t(lang, 'convergenceTitle')} ({convSteps.length})</span>
            </button>
          )}
          {modes.length > 0 && (
            <button type="button" className={`log-pill ${section === 'freqs' ? 'active' : ''}`} onClick={() => setSection('freqs')}>
              <Activity size={13} />
              <span>{t(lang, 'modes')} ({modes.length})</span>
            </button>
          )}
          {excitedStates.length > 0 && (
            <button type="button" className={`log-pill ${section === 'tddft' ? 'active' : ''}`} onClick={() => setSection('tddft')}>
              <span>TD-DFT ({excitedStates.length})</span>
            </button>
          )}
          {hasNmr && (
            <button type="button" className={`log-pill ${section === 'nmr' ? 'active' : ''}`} onClick={() => setSection('nmr')}>
              <Radio size={13} />
              <span>{t(lang, 'tabNmr')} ({nmrList.length})</span>
            </button>
          )}
          {canCompare && (
            <button type="button" className={`log-pill ${section === 'compare' ? 'active' : ''}`} onClick={() => setSection('compare')}>
              <GitCompareArrows size={13} />
              <span>{t(lang, 'logCompareTab')} ({allProjects.length})</span>
            </button>
          )}
          <button type="button" className={`log-pill ${section === 'raw' ? 'active' : ''}`} onClick={() => setSection('raw')}>
            <FileText size={13} />
            <span>{t(lang, 'rawLogTitle')}</span>
          </button>
        </div>
      </div>

      <div className="log-content">
        {section === 'overview' && (
          <div className="log-grid">
            {/* Automated Log Diagnostics (only shown when errors/warnings exist) */}
            {diagnostics.length > 0 && (
              <div className="log-diagnostics">
                {diagnostics.map((d) => (
                  <div key={d.code} className={`log-diag-card sev-${d.severity}`}>
                    <AlertTriangle size={15} />
                    <div className="log-diag-body">
                      <strong>{lang === 'es' ? d.titleEs : d.titleEn}</strong>
                      <span>{lang === 'es' ? d.hintEs : d.hintEn}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Supporting Information (SI) quick copy toolbar */}
            <div className="log-si-bar">
              <span className="log-si-label">{t(lang, 'siExportLabel')}</span>
              <div className="log-head-actions">
                <button type="button" className="mini-btn" onClick={() => handleCopySI('markdown')}>
                  <Copy size={12} />
                  <span>{t(lang, 'copySiText')}</span>
                </button>
                <button type="button" className="mini-btn" onClick={() => handleCopySI('latex')}>
                  <FileCode2 size={12} />
                  <span>{t(lang, 'copySiLatex')}</span>
                </button>
              </div>
            </div>

            <div className="log-kpi-grid">
              <div className="log-kpi">
                <span>{t(lang, 'formula')}</span>
                <strong>{summary.formula ? formatFormula(summary.formula, summary.charge) : '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'method')}</span>
                <strong className="mono-sm">{summary.method ?? '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'scfEnergy')}</span>
                <strong className="mono-sm">{formatHartree(summary.scfEnergy)}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'gibbs')}</span>
                <strong className="mono-sm">{formatHartree(summary.gibbsFreeEnergy)}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'zpe')}</span>
                <strong className="mono-sm">{formatHartree(summary.zpe)}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'homoLumo')}</span>
                <strong>{summary.homoLumoGapEv !== undefined ? `${summary.homoLumoGapEv.toFixed(2)} eV` : '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'dipoleMoment')}</span>
                <strong>{summary.dipoleDebye !== undefined ? `${summary.dipoleDebye.toFixed(2)} D` : '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'imagFreqs')}</span>
                <strong className={(summary.imaginaryCount ?? 0) > 0 ? 'text-danger' : 'text-ok'}>
                  {summary.imaginaryCount ?? 0}
                </strong>
              </div>
            </div>

            {/* Complete Thermochemistry Table (only shown when thermal data exist) */}
            {hasThermochem && (
              <div className="log-card">
                <div className="log-card-head">
                  <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Thermometer size={14} />
                    <span>{t(lang, 'thermoTitle')}</span>
                  </h3>
                  <span className="mono-sm muted-meta">
                    T = {(summary.temperatureK ?? 298.15).toFixed(2)} K
                  </span>
                </div>
                <table className="log-table">
                  <thead>
                    <tr>
                      <th>{t(lang, 'thermoProperty')}</th>
                      <th>Hartree (a.u.)</th>
                      <th>kcal/mol</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.scfEnergy !== undefined && (
                      <tr>
                        <td>E(SCF)</td>
                        <td className="mono-sm">{summary.scfEnergy.toFixed(6)}</td>
                        <td className="mono-sm">{(summary.scfEnergy * 627.509474).toFixed(2)}</td>
                      </tr>
                    )}
                    {summary.zpe !== undefined && (
                      <tr>
                        <td>{t(lang, 'zpe')}</td>
                        <td className="mono-sm">{summary.zpe.toFixed(6)}</td>
                        <td className="mono-sm">{(summary.zpe * 627.509474).toFixed(2)}</td>
                      </tr>
                    )}
                    {summary.thermalEnergy !== undefined && (
                      <tr>
                        <td>{t(lang, 'thermalEnergyLabel')} (U)</td>
                        <td className="mono-sm">{summary.thermalEnergy.toFixed(6)}</td>
                        <td className="mono-sm">{(summary.thermalEnergy * 627.509474).toFixed(2)}</td>
                      </tr>
                    )}
                    {summary.enthalpy !== undefined && (
                      <tr>
                        <td>{t(lang, 'enthalpyLabel')} (H)</td>
                        <td className="mono-sm">{summary.enthalpy.toFixed(6)}</td>
                        <td className="mono-sm">{(summary.enthalpy * 627.509474).toFixed(2)}</td>
                      </tr>
                    )}
                    {summary.gibbsFreeEnergy !== undefined && (
                      <tr>
                        <td>{t(lang, 'gibbs')} (G)</td>
                        <td className="mono-sm">{summary.gibbsFreeEnergy.toFixed(6)}</td>
                        <td className="mono-sm">{(summary.gibbsFreeEnergy * 627.509474).toFixed(2)}</td>
                      </tr>
                    )}
                    {summary.entropyCalMolK !== undefined && (
                      <tr>
                        <td>{t(lang, 'entropyLabel')} (S)</td>
                        <td className="mono-sm">—</td>
                        <td className="mono-sm">{summary.entropyCalMolK.toFixed(2)} cal/(mol·K)</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {frames.length > 1 && (
              <div className="log-card">
                <div className="log-card-head">
                  <h3>{t(lang, 'energiesTable')}</h3>
                  <div className="log-head-actions">
                    <span className="mono-sm muted-meta">{frames.length}</span>
                    <button type="button" className="mini-btn" onClick={exportEnergiesCsv}>
                      <FileSpreadsheet size={12} />
                      <span>{t(lang, 'exportCsv')}</span>
                    </button>
                  </div>
                </div>
                <table className="log-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>{t(lang, 'step')}</th>
                      <th>SCF (Ha)</th>
                      <th>ΔE ({energyUnitLabel(energyUnit)})</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {frames.map((f, idx) => {
                      const rel = f.energy !== undefined ? convertEnergy(f.energy - minEnergy, energyUnit) : undefined;
                      return (
                        <tr key={idx} className={idx === frameIndex ? 'row-selected' : ''}>
                          <td className="mono-sm">{idx + 1}</td>
                          <td>{f.label ?? `${t(lang, 'step')} ${idx + 1}`}</td>
                          <td className="mono-sm">{formatHartree(f.energy)}</td>
                          <td className="mono-sm">{rel !== undefined ? `+${formatEnergy(rel, energyUnit)}` : '—'}</td>
                          <td className="ta-right">
                            <button type="button" className="mini-btn" onClick={() => onJumpToFrame(idx)}>
                              {t(lang, 'openIn3D')}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {hasCharges && (
              <div className="log-card">
                <div className="log-card-head">
                  <h3>{t(lang, 'mullikenTitle')}</h3>
                  <button type="button" className="mini-btn" onClick={exportMullikenCsv}>
                    <FileSpreadsheet size={12} />
                    <span>{t(lang, 'exportCsv')}</span>
                  </button>
                </div>
                <table className="log-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Atom</th>
                      <th>q (e)</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {currentAtoms.map((a, idx) => {
                      const q = a.charge ?? 0;
                      const pct = Math.min(100, Math.abs(q) * 100);
                      return (
                        <tr key={idx}>
                          <td className="mono-sm">{idx + 1}</td>
                          <td><strong>{a.element}</strong></td>
                          <td className={`mono-sm ${q < 0 ? 'text-danger' : 'text-ok'}`}>
                            {q >= 0 ? '+' : ''}{q.toFixed(3)}
                          </td>
                          <td style={{ width: '42%' }}>
                            <div className="charge-bar-track">
                              <div
                                className={`charge-bar-fill ${q < 0 ? 'neg' : 'pos'}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {section === 'coords' && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'coordsTitle')}</h3>
              <div className="log-head-actions">
                <button type="button" className="mini-btn" onClick={handleCopyXyz}>
                  <Copy size={12} />
                  <span>{t(lang, 'copyXyz')}</span>
                </button>
                <button type="button" className="mini-btn" onClick={exportCoordsCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportCsv')}</span>
                </button>
              </div>
            </div>
            <table className="log-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>El.</th>
                  <th>X (Å)</th>
                  <th>Y (Å)</th>
                  <th>Z (Å)</th>
                  {hasCharges && <th>q (Mulliken)</th>}
                </tr>
              </thead>
              <tbody>
                {currentAtoms.map((a, idx) => (
                  <tr key={idx}>
                    <td className="mono-sm">{idx + 1}</td>
                    <td><strong>{a.element}</strong></td>
                    <td className="mono-sm">{a.x.toFixed(6)}</td>
                    <td className="mono-sm">{a.y.toFixed(6)}</td>
                    <td className="mono-sm">{a.z.toFixed(6)}</td>
                    {hasCharges && (
                      <td className="mono-sm">
                        {a.charge !== undefined ? `${a.charge >= 0 ? '+' : ''}${a.charge.toFixed(3)}` : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {section === 'convergence' && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'convergenceTitle')}</h3>
              <div className="log-head-actions">
                <span className="mono-sm muted-meta">{convSteps.length}</span>
                <button type="button" className="mini-btn" onClick={exportConvergenceCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportCsv')}</span>
                </button>
              </div>
            </div>
            {convSteps.length >= 2 && <ConvergenceSvgChart steps={convSteps} lang={lang} />}
            <table className="log-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t(lang, 'convMaxForce')}</th>
                  <th>{t(lang, 'convRmsForce')}</th>
                  <th>{t(lang, 'convMaxDisp')}</th>
                  <th>{t(lang, 'convRmsDisp')}</th>
                  {convSteps.some((c) => c.energyChange !== undefined) && <th>{t(lang, 'convDeltaE')}</th>}
                </tr>
              </thead>
              <tbody>
                {convSteps.map((c) => {
                  const fmtCell = (val?: number, ok?: boolean, thr?: number) => {
                    if (val === undefined) return '—';
                    return (
                      <span
                        className={ok === undefined ? '' : ok ? 'text-ok' : 'text-danger'}
                        title={thr !== undefined ? `thr: ${thr}` : undefined}
                      >
                        {val.toExponential(2)}
                        {ok !== undefined ? ` ${ok ? '✓' : '×'}` : ''}
                      </span>
                    );
                  };
                  return (
                    <tr key={c.step}>
                      <td className="mono-sm">{c.step}</td>
                      <td className="mono-sm">{fmtCell(c.maxForce, c.maxForceConverged, c.maxForceThresh)}</td>
                      <td className="mono-sm">{fmtCell(c.rmsForce, c.rmsForceConverged, c.rmsForceThresh)}</td>
                      <td className="mono-sm">{fmtCell(c.maxDisp, c.maxDispConverged, c.maxDispThresh)}</td>
                      <td className="mono-sm">{fmtCell(c.rmsDisp, c.rmsDispConverged, c.rmsDispThresh)}</td>
                      {convSteps.some((s) => s.energyChange !== undefined) && (
                        <td className="mono-sm">{fmtCell(c.energyChange, c.energyChangeConverged)}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {section === 'freqs' && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'modes')}</h3>
              <button type="button" className="mini-btn" onClick={exportModesCsv}>
                <FileSpreadsheet size={12} />
                <span>{t(lang, 'exportCsv')}</span>
              </button>
            </div>
            <table className="log-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>ν (cm⁻¹)</th>
                  <th>IR (km/mol)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {modes.map((m, idx) => {
                  const isImag = m.frequency < 0;
                  return (
                    <tr key={m.index} className={isImag ? 'row-imag' : ''}>
                      <td className="mono-sm">{m.index}</td>
                      <td className={`mono-sm ${isImag ? 'text-danger' : ''}`}>
                        {m.frequency.toFixed(2)}
                        {isImag && <em className="imag-tag">{t(lang, 'imaginary')}</em>}
                      </td>
                      <td className="mono-sm">{m.irIntensity.toFixed(2)}</td>
                      <td className="ta-right">
                        <button type="button" className="mini-btn" onClick={() => onJumpToMode(idx)}>
                          {t(lang, 'openIn3D')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {section === 'tddft' && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'excitedStatesTitle')}</h3>
              <button type="button" className="mini-btn" onClick={exportTddftCsv}>
                <FileSpreadsheet size={12} />
                <span>{t(lang, 'exportCsv')}</span>
              </button>
            </div>
            <table className="log-table">
              <thead>
                <tr>
                  <th>State</th>
                  <th>E (eV)</th>
                  <th>λ (nm)</th>
                  <th>f (osc.)</th>
                  <th>Label</th>
                </tr>
              </thead>
              <tbody>
                {excitedStates.map((st) => (
                  <tr key={st.state}>
                    <td className="mono-sm">S{st.state}</td>
                    <td className="mono-sm">{st.energyEv.toFixed(3)}</td>
                    <td className="mono-sm">{st.wavelengthNm.toFixed(1)}</td>
                    <td className="mono-sm">{st.oscillatorStrength.toFixed(4)}</td>
                    <td>{st.label ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {section === 'nmr' && hasNmr && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'nmrTableTitle')}</h3>
              <div className="log-head-actions">
                <div className="seg-group">
                  <button type="button" className={`seg-btn ${nmrNucleus === 'H' ? 'active' : ''}`} onClick={() => setNmrNucleus('H')}>
                    ¹H
                  </button>
                  <button type="button" className={`seg-btn ${nmrNucleus === 'C' ? 'active' : ''}`} onClick={() => setNmrNucleus('C')}>
                    ¹³C
                  </button>
                  <button type="button" className={`seg-btn ${nmrNucleus === 'all' ? 'active' : ''}`} onClick={() => setNmrNucleus('all')}>
                    {t(lang, 'nmrAllNuclei')}
                  </button>
                </div>
                {nmrNucleus !== 'all' && (
                  <label className="log-inline-input">
                    <span>σ(TMS)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={nmrNucleus === 'H' ? tmsRefH : tmsRefC}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) {
                          if (nmrNucleus === 'H') setTmsRefH(v);
                          else setTmsRefC(v);
                        }
                      }}
                    />
                  </label>
                )}
                <button type="button" className="mini-btn" onClick={exportNmrCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportCsv')}</span>
                </button>
              </div>
            </div>
            <table className="log-table">
              <thead>
                <tr>
                  <th>{t(lang, 'atomLabel')}</th>
                  <th>σ<sub>iso</sub> (ppm)</th>
                  <th>δ (ppm)</th>
                  <th>Aniso (ppm)</th>
                </tr>
              </thead>
              <tbody>
                {filteredNmr.map((n) => (
                  <tr key={`${n.atomIndex}-${n.element}`}>
                    <td className="mono-sm"><strong>{n.element}{n.atomIndex + 1}</strong></td>
                    <td className="mono-sm">{n.isotropicPpm.toFixed(3)}</td>
                    <td className="mono-sm">{n.shift !== undefined ? n.shift.toFixed(2) : '—'}</td>
                    <td className="mono-sm">{n.anisotropyPpm !== undefined ? n.anisotropyPpm.toFixed(3) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {section === 'compare' && canCompare && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'logCompareTitle')}</h3>
              <div className="log-head-actions">
                <label className="log-inline-input">
                  <span>T (K)</span>
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    step={1}
                    value={compareTempK}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) setCompareTempK(v);
                    }}
                  />
                </label>
                <button type="button" className="mini-btn" onClick={copyCompareLatex}>
                  <FileCode2 size={12} />
                  <span>LaTeX</span>
                </button>
                <button type="button" className="mini-btn" onClick={exportCompareCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportCsv')}</span>
                </button>
              </div>
            </div>
            <div className="log-table-scroll">
              <table className="log-table">
                <thead>
                  <tr>
                    <th>{t(lang, 'compareStructure')}</th>
                    <th>{t(lang, 'formula')}</th>
                    <th>E<sub>SCF</sub> (Ha)</th>
                    <th>ΔE ({energyUnitSuffix(energyUnit)})</th>
                    <th>ΔH ({energyUnitSuffix(energyUnit)})</th>
                    <th>ΔG ({energyUnitSuffix(energyUnit)})</th>
                    <th>Boltzmann (%)</th>
                    <th>N<sub>imag</sub></th>
                  </tr>
                </thead>
                <tbody>
                  {comparisonRows.map((row) => (
                    <tr
                      key={row.id}
                      className={row.id === activeProjectId ? 'row-selected' : ''}
                      style={onSwitchProject ? { cursor: 'pointer' } : undefined}
                      onClick={() => onSwitchProject?.(row.id)}
                    >
                      <td>
                        <strong>{row.name}</strong>
                        {row.method !== '—' && <div className="mono-sm muted-meta">{row.method}</div>}
                      </td>
                      <td>{row.formula !== '—' ? formatFormula(row.formula) : '—'}</td>
                      <td className="mono-sm">{row.scfEnergy !== undefined ? row.scfEnergy.toFixed(6) : '—'}</td>
                      <td className="mono-sm">
                        {row.deltaEHa !== undefined ? convertHartreeDelta(row.deltaEHa, energyUnit).toFixed(2) : '—'}
                      </td>
                      <td className="mono-sm">
                        {row.deltaHHa !== undefined ? convertHartreeDelta(row.deltaHHa, energyUnit).toFixed(2) : '—'}
                      </td>
                      <td className="mono-sm">
                        {row.deltaGHa !== undefined ? convertHartreeDelta(row.deltaGHa, energyUnit).toFixed(2) : '—'}
                      </td>
                      <td className="mono-sm">
                        {row.boltzmannPct !== undefined ? `${row.boltzmannPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className={`mono-sm ${row.imaginaryCount > 0 ? 'text-danger' : 'text-ok'}`}>
                        {row.imaginaryCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'raw' && (
          <div className="log-card raw-card">
            <div className="log-card-head">
              <h3>{t(lang, 'rawLogTitle')}</h3>
              {rawText && (
                <label className="raw-search">
                  <Search size={13} />
                  <input
                    type="text"
                    value={rawQuery}
                    onChange={(e) => setRawQuery(e.target.value)}
                    placeholder={t(lang, 'searchLog')}
                  />
                </label>
              )}
            </div>
            {!rawText ? (
              <p className="hint-text">{t(lang, 'noRawLog')}</p>
            ) : (
              <pre className="raw-pre">
                {filteredLines.map((l) => (
                  <div key={l.line} className="raw-line">
                    <span className="raw-ln">{l.line}</span>
                    <span>{l.text || ' '}</span>
                  </div>
                ))}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
