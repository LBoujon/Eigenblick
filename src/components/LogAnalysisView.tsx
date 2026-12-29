import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Layers,
  Pencil,
  Plus,
  Radio,
  Search,
  Sparkles,
  Thermometer,
  Trash2,
  TrendingUp,
  X,
  XCircle,
} from 'lucide-react';
import { formatFormula } from '../chemistry/elements';
import {
  analyzeBoltzmannWarnings,
  computeBoltzmannComparison,
  convertHartreeDelta,
  energyUnitSuffix,
  formatComparisonCsv,
  formatComparisonLatex,
  formatSupportingInformation,
  type ComparisonInput,
} from '../chemistry/thermochemistry';
import { convertEnergy, energyUnitLabel, formatEnergy, formatHartree } from '../chemistry/units';
import { computeNiceTicks, type ChartExportContext } from '../export/chartSvg';
import { downloadCsv, sanitizeFilename } from '../export/dataExport';
import type { TableExportSpec } from '../export/tableExport';
import { t } from '../i18n';
import type { Atom, ChemDataset, EnergyUnit, Lang, OptimizationStep } from '../types';
import { ReactionProfilePanel } from './ReactionProfilePanel';

type AnalysisSection = 'overview' | 'profile' | 'coords' | 'convergence' | 'freqs' | 'tddft' | 'nmr' | 'compare' | 'raw';
type RawJumpCategory = 'all' | 'errors' | 'scf' | 'freqs' | 'convergence' | 'geometry';

const RAW_JUMP_PATTERNS: Record<Exclude<RawJumpCategory, 'all'>, RegExp> = {
  errors: /error termination|l\d{3}\s+error|convergence failure|aborting the run|orca finished by error|scf not converged|error\s*:|warning\s*:/i,
  scf: /scf done:|final single point energy|total energy\s+:/i,
  freqs: /frequencies --|vibrational frequencies|imaginary mode/i,
  convergence: /maximum force|rms\s+force|maximum displacement|geometry convergence|hurray|stationary point found/i,
  geometry: /standard orientation:|input orientation:|cartesian coordinates \(angstroem\)/i,
};

interface XyzDraftRow {
  element: string;
  x: string;
  y: string;
  z: string;
  charge?: number;
}

interface LogAnalysisViewProps {
  lang: Lang;
  dataset: ChemDataset;
  frameIndex: number;
  energyUnit: EnergyUnit;
  onChangeEnergyUnit?: (u: EnergyUnit) => void;
  onOpenChartExport?: (ctx: ChartExportContext) => void;
  onOpenTableExport?: (spec: TableExportSpec) => void;
  allProjects?: ComparisonInput[];
  activeProjectId?: string;
  onSwitchProject?: (id: string) => void;
  onUpdateAtoms?: (atoms: Atom[]) => void;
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

function EnergyProfileSvgChart({
  dataset,
  frameIndex,
  energyUnit,
  lang,
  tall = false,
  onJumpToFrame,
}: {
  dataset: ChemDataset;
  frameIndex: number;
  energyUnit: EnergyUnit;
  lang: Lang;
  tall?: boolean;
  onJumpToFrame: (idx: number) => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const frames = dataset.frames;
  const validEnergies = frames.map((f) => f.energy).filter((e): e is number => e !== undefined && Number.isFinite(e));
  if (frames.length < 2 || validEnergies.length === 0) return null;

  const isHartree = energyUnit === 'hartree';
  const minE = Math.min(...validEnergies);
  const hasScanCoord = frames.some((f) => f.scanCoordinate !== undefined);

  const points = frames.map((f, idx) => ({
    idx,
    xVal: hasScanCoord ? (f.scanCoordinate ?? idx + 1) : idx + 1,
    label: f.scanLabel ?? f.label ?? `${t(lang, 'step')} ${idx + 1}`,
    scf: f.energy,
    yVal:
      f.energy !== undefined
        ? isHartree
          ? f.energy
          : convertEnergy(f.energy - minE, energyUnit)
        : 0,
  }));

  const xs = points.map((p) => p.xVal);
  const ys = points.map((p) => p.yVal);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMinRaw = Math.min(...ys);
  const yMaxRaw = Math.max(...ys);
  const ySpan = Math.max(1e-6, yMaxRaw - yMinRaw);

  const yScale = computeNiceTicks(
    isHartree ? yMinRaw - ySpan * 0.08 : Math.max(0, yMinRaw - ySpan * 0.04),
    yMaxRaw + ySpan * 0.1,
    4
  );
  const formatY = (val: number) => {
    if (isHartree) {
      const dec = Math.min(5, Math.max(3, -Math.floor(Math.log10(Math.max(yScale.step, 1e-6))) + 1));
      return val.toFixed(dec);
    }
    return formatEnergy(val, energyUnit);
  };
  const yLabels = yScale.ticks.map(formatY);
  const maxYChars = Math.max(3, ...yLabels.map((s) => s.length));

  const width = 760;
  const height = tall ? 290 : 225;
  const padL = Math.max(76, 36 + Math.ceil(maxYChars * 7.2));
  const padR = 24;
  const padT = 18;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xOf = (v: number) =>
    padL + (Math.abs(xMax - xMin) < 1e-9 ? plotW * 0.5 : ((v - xMin) / (xMax - xMin)) * plotW);
  const yOf = (v: number) =>
    padT + plotH - ((v - yScale.min) / Math.max(1e-9, yScale.max - yScale.min)) * plotH;

  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.xVal).toFixed(2)} ${yOf(p.yVal).toFixed(2)}`)
    .join(' ');
  const areaD = `${pathD} L ${xOf(points[points.length - 1].xVal).toFixed(2)} ${(padT + plotH).toFixed(2)} L ${xOf(points[0].xVal).toFixed(2)} ${(padT + plotH).toFixed(2)} Z`;

  const xTickStep = points.length <= 8 ? 1 : Math.ceil((points.length - 1) / 6);
  const xTickIndices: number[] = [];
  for (let i = 0; i < points.length; i += xTickStep) xTickIndices.push(i);
  if (xTickIndices[xTickIndices.length - 1] !== points.length - 1) xTickIndices.push(points.length - 1);

  const activePt = points[hoverIdx !== null ? hoverIdx : Math.min(frameIndex, points.length - 1)];
  const xAxisTitle =
    dataset.scanAxisLabel ??
    (frames.some((f) => /irc/i.test(f.label ?? '') || /irc/i.test(f.scanLabel ?? ''))
      ? t(lang, 'ircCoordAxis')
      : t(lang, 'step'));
  const yAxisTitle = isHartree ? 'SCF (Ha)' : `ΔE (${energyUnitLabel(energyUnit)})`;

  return (
    <div className="log-pes-wrap">
      <div className="log-pes-readout">
        {activePt && (
          <span className="mono-sm">
            <strong>{activePt.label}</strong>
            {' · '}
            {isHartree
              ? formatHartree(activePt.scf)
              : `ΔE = ${formatEnergy(activePt.yVal, energyUnit)} ${energyUnitLabel(energyUnit)}`}
            {!isHartree && activePt.scf !== undefined ? ` (${formatHartree(activePt.scf)})` : ''}
          </span>
        )}
        <span className="chart-hint">{t(lang, 'pesClickFrameHint')}</span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="log-pes-svg"
        role="img"
        aria-label={t(lang, 'tabPes')}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="logPesFillGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yScale.ticks.map((tick, idx) => {
          const y = yOf(tick);
          if (y < padT - 1 || y > padT + plotH + 1) return null;
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} className="conv-grid-line" />
              <text x={padL - 9} y={y + 3.5} textAnchor="end" className="conv-axis-label">
                {yLabels[idx]}
              </text>
            </g>
          );
        })}

        {xTickIndices.map((pIdx) => {
          const p = points[pIdx];
          const x = xOf(p.xVal);
          return (
            <g key={pIdx}>
              <line x1={x} y1={padT + plotH} x2={x} y2={padT + plotH + 4} className="chart-axis" />
              <text x={x} y={padT + plotH + 17} textAnchor="middle" className="conv-axis-label">
                {hasScanCoord ? p.xVal.toFixed(2) : pIdx + 1}
              </text>
            </g>
          );
        })}

        <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} className="chart-axis" />
        <line x1={padL} y1={padT + plotH} x2={width - padR} y2={padT + plotH} className="chart-axis" />

        <path d={areaD} fill="url(#logPesFillGrad)" />
        <path d={pathD} fill="none" stroke="var(--accent)" strokeWidth={2.2} strokeLinejoin="round" />

        {hoverIdx !== null && points[hoverIdx] && (
          <line
            x1={xOf(points[hoverIdx].xVal)}
            y1={padT}
            x2={xOf(points[hoverIdx].xVal)}
            y2={padT + plotH}
            className="chart-crosshair"
          />
        )}

        {points.map((p) => {
          const cx = xOf(p.xVal);
          const cy = yOf(p.yVal);
          const isCur = p.idx === frameIndex;
          const isHov = p.idx === hoverIdx;
          return (
            <g
              key={p.idx}
              className="chart-point-hit"
              onMouseEnter={() => setHoverIdx(p.idx)}
              onClick={() => onJumpToFrame(p.idx)}
            >
              <circle cx={cx} cy={cy} r={11} fill="transparent" />
              <circle
                cx={cx}
                cy={cy}
                r={isCur ? 5 : isHov ? 4.5 : 3.2}
                className={`chart-node ${isCur ? 'active' : ''}`}
              />
            </g>
          );
        })}

        <text x={padL + plotW / 2} y={height - 6} textAnchor="middle" className="log-pes-axis-title">
          {xAxisTitle}
        </text>
        <text
          x={14}
          y={padT + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${padT + plotH / 2})`}
          className="log-pes-axis-title"
        >
          {yAxisTitle}
        </text>
      </svg>
    </div>
  );
}

export function LogAnalysisView({
  lang,
  dataset,
  frameIndex,
  energyUnit,
  onChangeEnergyUnit,
  onOpenChartExport,
  onOpenTableExport,
  allProjects = [],
  activeProjectId,
  onSwitchProject,
  onUpdateAtoms,
  onJumpToFrame,
  onJumpToMode,
  onNotify,
}: LogAnalysisViewProps) {
  const [section, setSection] = useState<AnalysisSection>('overview');
  const [rawQuery, setRawQuery] = useState('');
  const [rawJump, setRawJump] = useState<RawJumpCategory>('all');
  const [rawMatchIdx, setRawMatchIdx] = useState(0);
  const [rawShowContext, setRawShowContext] = useState(true);
  const [rawTailMode, setRawTailMode] = useState(false);
  const [editingXyz, setEditingXyz] = useState(false);
  const [xyzDraft, setXyzDraft] = useState<XyzDraftRow[]>([]);
  const [compareTempK, setCompareTempK] = useState(298.15);
  const [compareViewMode, setCompareViewMode] = useState<'table' | 'diagram'>('table');
  const [nmrNucleus, setNmrNucleus] = useState<'H' | 'C' | 'all'>('H');
  const [tmsRefH, setTmsRefH] = useState(31.882);
  const [tmsRefC, setTmsRefC] = useState(182.466);
  const activeRawLineRef = useRef<HTMLDivElement | null>(null);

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

  const hasProfile = frames.length > 1;
  const maxEnergy = energies.length > 0 ? Math.max(...energies) : 0;
  const energySpanRel = energies.length > 1 ? convertEnergy(maxEnergy - minEnergy, energyUnit) : undefined;
  const isIrcProfile = frames.some((f) => /irc/i.test(f.label ?? '') || /irc/i.test(f.scanLabel ?? ''));

  // Keep section valid when switching datasets
  useEffect(() => {
    if (section === 'profile' && !hasProfile) setSection('overview');
    else if (section === 'convergence' && convSteps.length === 0) setSection('overview');
    else if (section === 'freqs' && modes.length === 0) setSection('overview');
    else if (section === 'tddft' && excitedStates.length === 0) setSection('overview');
    else if (section === 'nmr' && !hasNmr) setSection('overview');
    else if (section === 'compare' && !canCompare) setSection('overview');
  }, [section, hasProfile, convSteps.length, modes.length, excitedStates.length, hasNmr, canCompare]);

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
  const boltzmannWarnings = useMemo(
    () => analyzeBoltzmannWarnings(comparisonRows, compareTempK),
    [comparisonRows, compareTempK]
  );

  // Reset inline XYZ edit & raw jump index when dataset/frame changes
  useEffect(() => {
    setEditingXyz(false);
  }, [dataset.id, frameIndex]);

  useEffect(() => {
    setRawMatchIdx(0);
  }, [rawQuery, rawJump, dataset.id]);

  const rawLines = useMemo(() => (rawText ? rawText.split(/\r?\n/) : []), [rawText]);

  const rawCategoryCounts = useMemo(() => {
    const counts: Record<Exclude<RawJumpCategory, 'all'>, number> = {
      errors: 0,
      scf: 0,
      freqs: 0,
      convergence: 0,
      geometry: 0,
    };
    for (let i = 0; i < rawLines.length; i += 1) {
      const line = rawLines[i];
      if (RAW_JUMP_PATTERNS.errors.test(line)) counts.errors += 1;
      if (RAW_JUMP_PATTERNS.scf.test(line)) counts.scf += 1;
      if (RAW_JUMP_PATTERNS.freqs.test(line)) counts.freqs += 1;
      if (RAW_JUMP_PATTERNS.convergence.test(line)) counts.convergence += 1;
      if (RAW_JUMP_PATTERNS.geometry.test(line)) counts.geometry += 1;
    }
    return counts;
  }, [rawLines]);

  const rawMatchIndices = useMemo(() => {
    if (rawLines.length === 0) return [] as number[];
    const q = rawQuery.trim().toLowerCase();
    const rx = rawJump === 'all' ? null : RAW_JUMP_PATTERNS[rawJump];
    if (!q && !rx) return [] as number[];
    const hits: number[] = [];
    for (let i = 0; i < rawLines.length; i += 1) {
      const line = rawLines[i];
      if (rx && !rx.test(line)) continue;
      if (q && !line.toLowerCase().includes(q)) continue;
      hits.push(i);
    }
    return hits;
  }, [rawLines, rawQuery, rawJump]);

  const rawMatchSet = useMemo(() => new Set(rawMatchIndices), [rawMatchIndices]);
  const safeMatchIdx = rawMatchIndices.length > 0 ? Math.min(rawMatchIdx, rawMatchIndices.length - 1) : 0;
  const activeMatchLineIdx = rawMatchIndices.length > 0 ? rawMatchIndices[safeMatchIdx] : -1;

  const displayedRawLines = useMemo(() => {
    if (rawLines.length === 0) return [] as { line: number; text: string; isMatch: boolean; isActive: boolean; isError: boolean }[];
    const hasFilter = rawQuery.trim().length > 0 || rawJump !== 'all';
    if (!hasFilter) {
      const start = rawTailMode ? Math.max(0, rawLines.length - 600) : 0;
      const end = rawTailMode ? rawLines.length : Math.min(rawLines.length, 600);
      const out = [];
      for (let i = start; i < end; i += 1) {
        out.push({
          line: i + 1,
          text: rawLines[i],
          isMatch: false,
          isActive: false,
          isError: RAW_JUMP_PATTERNS.errors.test(rawLines[i]),
        });
      }
      return out;
    }
    if (rawMatchIndices.length === 0) return [];
    if (rawShowContext && activeMatchLineIdx >= 0) {
      const start = Math.max(0, activeMatchLineIdx - 28);
      const end = Math.min(rawLines.length, activeMatchLineIdx + 29);
      const out = [];
      for (let i = start; i < end; i += 1) {
        out.push({
          line: i + 1,
          text: rawLines[i],
          isMatch: rawMatchSet.has(i),
          isActive: i === activeMatchLineIdx,
          isError: RAW_JUMP_PATTERNS.errors.test(rawLines[i]),
        });
      }
      return out;
    }
    return rawMatchIndices.slice(0, 400).map((idx) => ({
      line: idx + 1,
      text: rawLines[idx],
      isMatch: true,
      isActive: idx === activeMatchLineIdx,
      isError: RAW_JUMP_PATTERNS.errors.test(rawLines[idx]),
    }));
  }, [rawLines, rawQuery, rawJump, rawTailMode, rawMatchIndices, rawMatchSet, rawShowContext, activeMatchLineIdx]);

  useEffect(() => {
    if (section === 'raw' && activeRawLineRef.current) {
      activeRawLineRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [section, activeMatchLineIdx, rawShowContext]);

  const startEditingXyz = () => {
    setXyzDraft(
      currentAtoms.map((a) => ({
        element: a.element,
        x: a.x.toFixed(6),
        y: a.y.toFixed(6),
        z: a.z.toFixed(6),
        charge: a.charge,
      }))
    );
    setEditingXyz(true);
  };

  const applyEditingXyz = () => {
    if (!onUpdateAtoms) return;
    const next: Atom[] = [];
    for (const row of xyzDraft) {
      const cleanEl = row.element.trim();
      const x = Number(row.x);
      const y = Number(row.y);
      const z = Number(row.z);
      if (!cleanEl || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        onNotify(t(lang, 'xyzInvalidToast'));
        return;
      }
      const normEl = cleanEl.slice(0, 1).toUpperCase() + cleanEl.slice(1).toLowerCase();
      next.push({
        element: normEl,
        x,
        y,
        z,
        ...(row.charge !== undefined ? { charge: row.charge } : {}),
      });
    }
    if (next.length === 0) {
      onNotify(t(lang, 'xyzInvalidToast'));
      return;
    }
    onUpdateAtoms(next);
    setEditingXyz(false);
  };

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

  const openTableOrFallback = (spec: TableExportSpec, fallbackCsv: () => void) => {
    if (onOpenTableExport) {
      onOpenTableExport(spec);
    } else {
      fallbackCsv();
    }
  };

  const exportThermoTable = () => {
    const rows: (string | number)[][] = [];
    if (summary.scfEnergy !== undefined) rows.push(['E(SCF)', summary.scfEnergy, summary.scfEnergy * 627.509474]);
    if (summary.zpe !== undefined) rows.push([t(lang, 'zpe'), summary.zpe, summary.zpe * 627.509474]);
    if (summary.thermalEnergy !== undefined) rows.push([`${t(lang, 'thermalEnergyLabel')} (U)`, summary.thermalEnergy, summary.thermalEnergy * 627.509474]);
    if (summary.enthalpy !== undefined) rows.push([`${t(lang, 'enthalpyLabel')} (H)`, summary.enthalpy, summary.enthalpy * 627.509474]);
    if (summary.gibbsFreeEnergy !== undefined) rows.push([`${t(lang, 'gibbs')} (G)`, summary.gibbsFreeEnergy, summary.gibbsFreeEnergy * 627.509474]);
    if (summary.entropyCalMolK !== undefined) rows.push([`${t(lang, 'entropyLabel')} (S, cal/(mol·K))`, '', summary.entropyCalMolK]);
    openTableOrFallback(
      {
        id: 'thermochemistry',
        title: t(lang, 'thermoTitle'),
        filenameBase: `${baseName}_thermochemistry`,
        sheetName: 'Thermochemistry',
        caption: `${t(lang, 'thermoTitle')} — ${dataset.name} (T = ${(summary.temperatureK ?? 298.15).toFixed(2)} K)`,
        latexLabel: `tab:${baseName}_thermo`,
        columns: [
          { key: 'prop', label: t(lang, 'thermoProperty'), align: 'l' },
          { key: 'ha', label: 'Hartree (a.u.)', numeric: true, decimals: 6 },
          { key: 'kcal', label: 'kcal/mol', numeric: true, decimals: 2 },
        ],
        rows,
      },
      () => {
        downloadCsv(`${baseName}_thermochemistry.csv`, [t(lang, 'thermoProperty'), 'Hartree', 'kcal_mol'], rows);
        onNotify(t(lang, 'exportedCsvToast'));
      }
    );
  };

  const exportEnergiesCsv = () => {
    const spec: TableExportSpec = {
      id: 'energies',
      title: isIrcProfile ? t(lang, 'logProfileIrc') : t(lang, 'energiesTable'),
      filenameBase: `${baseName}_energies`,
      sheetName: 'Energies',
      caption: `${dataset.name} — ${isIrcProfile ? t(lang, 'logProfileIrc') : t(lang, 'energiesTable')}`,
      latexLabel: `tab:${baseName}_energies`,
      columns: [
        { key: 'frame', label: '#', numeric: true, decimals: 0 },
        { key: 'label', label: t(lang, 'step'), align: 'l' },
        { key: 'scf', label: 'SCF (Ha)', numeric: true, decimals: 6 },
        { key: 'delta', label: `ΔE (${energyUnitLabel(energyUnit)})`, numeric: true, decimals: 3 },
      ],
      rows: frames.map((f, idx) => [
        idx + 1,
        f.scanLabel ?? f.label ?? `Step ${idx + 1}`,
        f.energy !== undefined ? f.energy : '',
        f.energy !== undefined ? convertEnergy(f.energy - minEnergy, energyUnit) : '',
      ]),
    };
    openTableOrFallback(spec, () => {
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
    });
  };

  const exportMullikenCsv = () => {
    const spec: TableExportSpec = {
      id: 'mulliken',
      title: t(lang, 'mullikenTitle'),
      filenameBase: `${baseName}_mulliken`,
      sheetName: 'Charges',
      caption: `${t(lang, 'mullikenTitle')} — ${dataset.name}`,
      latexLabel: `tab:${baseName}_charges`,
      columns: [
        { key: 'idx', label: '#', numeric: true, decimals: 0 },
        { key: 'el', label: 'Atom', align: 'l' },
        { key: 'q', label: 'q (e)', numeric: true, decimals: 4 },
      ],
      rows: currentAtoms.map((a, idx) => [idx + 1, a.element, a.charge ?? '']),
    };
    openTableOrFallback(spec, () => {
      downloadCsv(
        `${baseName}_mulliken.csv`,
        ['Index', 'Element', 'Mulliken_Charge_e'],
        currentAtoms.map((a, idx) => [idx + 1, a.element, a.charge !== undefined ? a.charge.toFixed(5) : ''])
      );
      onNotify(t(lang, 'exportedCsvToast'));
    });
  };

  const exportCoordsCsv = () => {
    const columns = hasCharges
      ? [
          { key: 'idx', label: '#', numeric: true, decimals: 0 },
          { key: 'el', label: 'El.', align: 'l' as const },
          { key: 'x', label: 'X (Å)', numeric: true, decimals: 6 },
          { key: 'y', label: 'Y (Å)', numeric: true, decimals: 6 },
          { key: 'z', label: 'Z (Å)', numeric: true, decimals: 6 },
          { key: 'q', label: 'q (e)', numeric: true, decimals: 4 },
        ]
      : [
          { key: 'idx', label: '#', numeric: true, decimals: 0 },
          { key: 'el', label: 'El.', align: 'l' as const },
          { key: 'x', label: 'X (Å)', numeric: true, decimals: 6 },
          { key: 'y', label: 'Y (Å)', numeric: true, decimals: 6 },
          { key: 'z', label: 'Z (Å)', numeric: true, decimals: 6 },
        ];
    const spec: TableExportSpec = {
      id: 'coordinates',
      title: t(lang, 'coordsTitle'),
      filenameBase: `${baseName}_coordinates`,
      sheetName: 'Coordinates',
      caption: `${t(lang, 'coordsTitle')} — ${dataset.name}`,
      latexLabel: `tab:${baseName}_xyz`,
      columns,
      rows: currentAtoms.map((a, idx) =>
        hasCharges ? [idx + 1, a.element, a.x, a.y, a.z, a.charge ?? ''] : [idx + 1, a.element, a.x, a.y, a.z]
      ),
    };
    openTableOrFallback(spec, () => {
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
    });
  };

  const exportConvergenceCsv = () => {
    const spec: TableExportSpec = {
      id: 'convergence',
      title: t(lang, 'convergenceTitle'),
      filenameBase: `${baseName}_convergence`,
      sheetName: 'Convergence',
      caption: `${t(lang, 'convergenceTitle')} — ${dataset.name}`,
      latexLabel: `tab:${baseName}_conv`,
      columns: [
        { key: 'step', label: '#', numeric: true, decimals: 0 },
        { key: 'maxF', label: t(lang, 'convMaxForce'), numeric: true, decimals: 6 },
        { key: 'rmsF', label: t(lang, 'convRmsForce'), numeric: true, decimals: 6 },
        { key: 'maxD', label: t(lang, 'convMaxDisp'), numeric: true, decimals: 6 },
        { key: 'rmsD', label: t(lang, 'convRmsDisp'), numeric: true, decimals: 6 },
        { key: 'dE', label: 'ΔE (Ha)', numeric: true, decimals: 6 },
      ],
      rows: convSteps.map((c) => [
        c.step,
        c.maxForce ?? '',
        c.rmsForce ?? '',
        c.maxDisp ?? '',
        c.rmsDisp ?? '',
        c.energyChange ?? '',
      ]),
    };
    openTableOrFallback(spec, () => {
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
    });
  };

  const exportModesCsv = () => {
    const spec: TableExportSpec = {
      id: 'frequencies',
      title: t(lang, 'modes'),
      filenameBase: `${baseName}_frequencies`,
      sheetName: 'Frequencies',
      caption: `${t(lang, 'modes')} — ${dataset.name}`,
      latexLabel: `tab:${baseName}_freqs`,
      columns: [
        { key: 'mode', label: '#', numeric: true, decimals: 0 },
        { key: 'freq', label: 'ν (cm⁻¹)', numeric: true, decimals: 2 },
        { key: 'ir', label: 'IR (km/mol)', numeric: true, decimals: 2 },
        { key: 'imag', label: t(lang, 'imaginary'), align: 'c' },
      ],
      rows: modes.map((m) => [m.index, m.frequency, m.irIntensity, m.frequency < 0]),
    };
    openTableOrFallback(spec, () => {
      downloadCsv(
        `${baseName}_frequencies.csv`,
        ['Mode', 'Frequency_cm-1', 'Imaginary', 'IR_Intensity_km_mol'],
        modes.map((m) => [m.index, m.frequency.toFixed(2), m.frequency < 0, m.irIntensity.toFixed(4)])
      );
      onNotify(t(lang, 'exportedCsvToast'));
    });
  };

  const exportTddftCsv = () => {
    const spec: TableExportSpec = {
      id: 'tddft',
      title: t(lang, 'excitedStatesTitle'),
      filenameBase: `${baseName}_tddft`,
      sheetName: 'TD-DFT',
      caption: `${t(lang, 'excitedStatesTitle')} — ${dataset.name}`,
      latexLabel: `tab:${baseName}_tddft`,
      columns: [
        { key: 'state', label: 'State', align: 'l' },
        { key: 'ev', label: 'E (eV)', numeric: true, decimals: 3 },
        { key: 'nm', label: 'λ (nm)', numeric: true, decimals: 1 },
        { key: 'f', label: 'f (osc.)', numeric: true, decimals: 4 },
        { key: 'label', label: 'Label', align: 'l' },
      ],
      rows: excitedStates.map((st) => [
        `S${st.state}`,
        st.energyEv,
        st.wavelengthNm,
        st.oscillatorStrength,
        st.label ?? '',
      ]),
    };
    openTableOrFallback(spec, () => {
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
    });
  };

  const exportNmrCsv = () => {
    const spec: TableExportSpec = {
      id: 'nmr',
      title: t(lang, 'nmrTableTitle'),
      filenameBase: `${baseName}_nmr_giao`,
      sheetName: 'NMR',
      caption: `${t(lang, 'nmrTableTitle')} — ${dataset.name}`,
      latexLabel: `tab:${baseName}_nmr`,
      columns: [
        { key: 'atom', label: t(lang, 'atomLabel'), align: 'l' },
        { key: 'iso', label: 'σ_iso (ppm)', numeric: true, decimals: 3 },
        { key: 'shift', label: 'δ (ppm)', numeric: true, decimals: 2 },
        { key: 'aniso', label: 'Aniso (ppm)', numeric: true, decimals: 3 },
      ],
      rows: filteredNmr.map((n) => [
        `${n.element}${n.atomIndex + 1}`,
        n.isotropicPpm,
        n.shift ?? '',
        n.anisotropyPpm ?? '',
      ]),
    };
    openTableOrFallback(spec, () => {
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
    });
  };

  const exportCompareCsv = () => {
    const unitLbl = energyUnitSuffix(energyUnit);
    const spec: TableExportSpec = {
      id: 'boltzmann_compare',
      title: t(lang, 'logCompareTitle'),
      filenameBase: `eigenblick_boltzmann_${Math.round(compareTempK)}K`,
      sheetName: 'Boltzmann',
      caption: `${t(lang, 'logCompareTitle')} (T = ${compareTempK.toFixed(2)} K)`,
      latexLabel: 'tab:boltzmann_comparison',
      columns: [
        { key: 'name', label: t(lang, 'compareStructure'), align: 'l' },
        { key: 'formula', label: t(lang, 'formula'), align: 'l' },
        { key: 'scf', label: 'E_SCF (Ha)', numeric: true, decimals: 6 },
        { key: 'dE', label: `ΔE (${unitLbl})`, numeric: true, decimals: 2 },
        { key: 'dH', label: `ΔH (${unitLbl})`, numeric: true, decimals: 2 },
        { key: 'dG', label: `ΔG (${unitLbl})`, numeric: true, decimals: 2 },
        { key: 'boltz', label: 'Boltzmann (%)', numeric: true, decimals: 1 },
        { key: 'nimag', label: 'N_imag', numeric: true, decimals: 0 },
      ],
      rows: comparisonRows.map((row) => [
        row.name,
        row.formula,
        row.scfEnergy ?? '',
        row.deltaEHa !== undefined ? convertHartreeDelta(row.deltaEHa, energyUnit) : '',
        row.deltaHHa !== undefined ? convertHartreeDelta(row.deltaHHa, energyUnit) : '',
        row.deltaGHa !== undefined ? convertHartreeDelta(row.deltaGHa, energyUnit) : '',
        row.boltzmannPct ?? '',
        row.imaginaryCount,
      ]),
    };
    openTableOrFallback(spec, () => {
      const csv = formatComparisonCsv(comparisonRows, energyUnit, compareTempK);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `eigenblick_boltzmann_${Math.round(compareTempK)}K.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 500);
      onNotify(t(lang, 'exportedCsvToast'));
    });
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
          {hasProfile && (
            <button type="button" className={`log-pill ${section === 'profile' ? 'active' : ''}`} onClick={() => setSection('profile')}>
              <TrendingUp size={13} />
              <span>{isIrcProfile ? t(lang, 'logProfileIrc') : t(lang, 'logProfileTab')} ({frames.length})</span>
            </button>
          )}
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
                  <div className="log-head-actions">
                    <span className="mono-sm muted-meta">
                      T = {(summary.temperatureK ?? 298.15).toFixed(2)} K
                    </span>
                    <button type="button" className="mini-btn" onClick={exportThermoTable}>
                      <FileSpreadsheet size={12} />
                      <span>{t(lang, 'exportTableBtn')}</span>
                    </button>
                  </div>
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
                  <h3>{isIrcProfile ? t(lang, 'logProfileIrc') : t(lang, 'energiesTable')}</h3>
                  <div className="log-head-actions">
                    {onChangeEnergyUnit && (
                      <select
                        className="drawer-select"
                        aria-label={t(lang, 'defaultEnergyUnit')}
                        value={energyUnit}
                        onChange={(e) => onChangeEnergyUnit(e.target.value as EnergyUnit)}
                      >
                        <option value="kcal">kcal/mol</option>
                        <option value="kj">kJ/mol</option>
                        <option value="ev">eV</option>
                        <option value="hartree">Hartree</option>
                      </select>
                    )}
                    {onOpenChartExport && energies.length > 0 && (
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => onOpenChartExport({ kind: 'pes', dataset, frameIndex })}
                      >
                        <Download size={12} />
                        <span>{t(lang, 'exportChartBtn')}</span>
                      </button>
                    )}
                    <button type="button" className="mini-btn" onClick={exportEnergiesCsv}>
                      <FileSpreadsheet size={12} />
                      <span>{t(lang, 'exportTableBtn')}</span>
                    </button>
                  </div>
                </div>
                {energies.length > 0 && (
                  <EnergyProfileSvgChart
                    dataset={dataset}
                    frameIndex={frameIndex}
                    energyUnit={energyUnit}
                    lang={lang}
                    onJumpToFrame={onJumpToFrame}
                  />
                )}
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
                    <span>{t(lang, 'exportTableBtn')}</span>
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

        {section === 'profile' && hasProfile && (
          <div className="log-grid">
            <div className="log-kpi-grid">
              <div className="log-kpi">
                <span>{t(lang, 'frames')}</span>
                <strong className="mono-sm">{frames.length}</strong>
              </div>
              <div className="log-kpi">
                <span>E<sub>min</sub> (Ha)</span>
                <strong className="mono-sm">{energies.length > 0 ? formatHartree(minEnergy) : '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>E<sub>max</sub> (Ha)</span>
                <strong className="mono-sm">{energies.length > 0 ? formatHartree(maxEnergy) : '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>ΔE<sub>span</sub> ({energyUnitLabel(energyUnit)})</span>
                <strong className="mono-sm">
                  {energySpanRel !== undefined ? formatEnergy(energySpanRel, energyUnit) : '—'}
                </strong>
              </div>
            </div>

            <div className="log-card">
              <div className="log-card-head">
                <h3>{isIrcProfile ? t(lang, 'logProfileIrc') : t(lang, 'logProfileTab')}</h3>
                <div className="log-head-actions">
                  {onChangeEnergyUnit && (
                    <select
                      className="drawer-select"
                      aria-label={t(lang, 'defaultEnergyUnit')}
                      value={energyUnit}
                      onChange={(e) => onChangeEnergyUnit(e.target.value as EnergyUnit)}
                    >
                      <option value="kcal">kcal/mol</option>
                      <option value="kj">kJ/mol</option>
                      <option value="ev">eV</option>
                      <option value="hartree">Hartree</option>
                    </select>
                  )}
                  {onOpenChartExport && energies.length > 0 && (
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => onOpenChartExport({ kind: 'pes', dataset, frameIndex })}
                    >
                      <Download size={12} />
                      <span>{t(lang, 'exportChartBtn')}</span>
                    </button>
                  )}
                  <button type="button" className="mini-btn" onClick={exportEnergiesCsv}>
                    <FileSpreadsheet size={12} />
                    <span>{t(lang, 'exportTableBtn')}</span>
                  </button>
                </div>
              </div>
              <EnergyProfileSvgChart
                dataset={dataset}
                frameIndex={frameIndex}
                energyUnit={energyUnit}
                lang={lang}
                tall
                onJumpToFrame={onJumpToFrame}
              />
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
                        <td>{f.scanLabel ?? f.label ?? `${t(lang, 'step')} ${idx + 1}`}</td>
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
          </div>
        )}

        {section === 'coords' && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'coordsTitle')}</h3>
              <div className="log-head-actions">
                {editingXyz ? (
                  <>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() =>
                        setXyzDraft((prev) => [
                          ...prev,
                          { element: 'C', x: '0.000000', y: '0.000000', z: '0.000000' },
                        ])
                      }
                    >
                      <Plus size={12} />
                      <span>{t(lang, 'xyzAddAtom')}</span>
                    </button>
                    <button type="button" className="mini-btn active" onClick={applyEditingXyz}>
                      <Check size={12} />
                      <span>{t(lang, 'xyzApply')}</span>
                    </button>
                    <button type="button" className="mini-btn" onClick={() => setEditingXyz(false)}>
                      <X size={12} />
                      <span>{t(lang, 'cancel')}</span>
                    </button>
                  </>
                ) : (
                  <>
                    {onUpdateAtoms && (
                      <button type="button" className="mini-btn" onClick={startEditingXyz}>
                        <Pencil size={12} />
                        <span>{t(lang, 'xyzEditBtn')}</span>
                      </button>
                    )}
                    <button type="button" className="mini-btn" onClick={handleCopyXyz}>
                      <Copy size={12} />
                      <span>{t(lang, 'copyXyz')}</span>
                    </button>
                    <button type="button" className="mini-btn" onClick={exportCoordsCsv}>
                      <FileSpreadsheet size={12} />
                      <span>{t(lang, 'exportTableBtn')}</span>
                    </button>
                  </>
                )}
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
                  {!editingXyz && hasCharges && <th>q (Mulliken)</th>}
                  {editingXyz && <th />}
                </tr>
              </thead>
              <tbody>
                {editingXyz
                  ? xyzDraft.map((row, idx) => (
                      <tr key={idx}>
                        <td className="mono-sm">{idx + 1}</td>
                        <td>
                          <input
                            type="text"
                            maxLength={3}
                            className="xyz-cell-input xyz-el-input mono-sm"
                            value={row.element}
                            onChange={(e) => {
                              const val = e.target.value;
                              setXyzDraft((prev) => prev.map((r, i) => (i === idx ? { ...r, element: val } : r)));
                            }}
                          />
                        </td>
                        {(['x', 'y', 'z'] as const).map((axis) => (
                          <td key={axis}>
                            <input
                              type="number"
                              step="0.01"
                              className="xyz-cell-input mono-sm"
                              value={row[axis]}
                              onChange={(e) => {
                                const val = e.target.value;
                                setXyzDraft((prev) => prev.map((r, i) => (i === idx ? { ...r, [axis]: val } : r)));
                              }}
                            />
                          </td>
                        ))}
                        <td className="ta-right">
                          <button
                            type="button"
                            className="icon-xs danger"
                            disabled={xyzDraft.length <= 1}
                            onClick={() => setXyzDraft((prev) => prev.filter((_, i) => i !== idx))}
                            title={t(lang, 'deleteSelected')}
                          >
                            <Trash2 size={12} />
                          </button>
                        </td>
                      </tr>
                    ))
                  : currentAtoms.map((a, idx) => (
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
                {onOpenChartExport && convSteps.length >= 2 && (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => onOpenChartExport({ kind: 'convergence', dataset })}
                  >
                    <Download size={12} />
                    <span>{t(lang, 'exportChartBtn')}</span>
                  </button>
                )}
                <button type="button" className="mini-btn" onClick={exportConvergenceCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportTableBtn')}</span>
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
              <div className="log-head-actions">
                {onOpenChartExport && (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => onOpenChartExport({ kind: 'ir', dataset, irFwhm: 35 })}
                  >
                    <Download size={12} />
                    <span>{t(lang, 'exportChartBtn')}</span>
                  </button>
                )}
                <button type="button" className="mini-btn" onClick={exportModesCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportTableBtn')}</span>
                </button>
              </div>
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
              <div className="log-head-actions">
                {onOpenChartExport && (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => onOpenChartExport({ kind: 'uv', dataset })}
                  >
                    <Download size={12} />
                    <span>{t(lang, 'exportChartBtn')}</span>
                  </button>
                )}
                <button type="button" className="mini-btn" onClick={exportTddftCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportTableBtn')}</span>
                </button>
              </div>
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
                {onOpenChartExport && (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() =>
                      onOpenChartExport({
                        kind: 'nmr',
                        dataset,
                        nmrNucleus: nmrNucleus === 'C' ? 'C' : 'H',
                        tmsRef: nmrNucleus === 'C' ? tmsRefC : tmsRefH,
                      })
                    }
                  >
                    <Download size={12} />
                    <span>{t(lang, 'exportChartBtn')}</span>
                  </button>
                )}
                <button type="button" className="mini-btn" onClick={exportNmrCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportTableBtn')}</span>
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
                <div className="seg-group">
                  <button
                    type="button"
                    className={`seg-btn ${compareViewMode === 'table' ? 'active' : ''}`}
                    onClick={() => setCompareViewMode('table')}
                  >
                    {t(lang, 'compareViewTable')}
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${compareViewMode === 'diagram' ? 'active' : ''}`}
                    onClick={() => setCompareViewMode('diagram')}
                  >
                    {t(lang, 'compareViewDiagram')}
                  </button>
                </div>
                {compareViewMode === 'table' && (
                  <>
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
                      <span>{t(lang, 'exportTableBtn')}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            {boltzmannWarnings.length > 0 && (
              <div className="boltz-warn-list" role="alert">
                {boltzmannWarnings.map((w) => (
                  <div key={w.code} className="boltz-warn-item">
                    <AlertTriangle size={14} />
                    <span>
                      {w.code === 'formula-mismatch'
                        ? `${t(lang, 'boltzWarnFormula')} (${w.details.join(' vs ')})`
                        : w.code === 'method-mismatch'
                          ? `${t(lang, 'boltzWarnMethod')} (${w.details.join(' vs ')})`
                          : t(lang, 'boltzWarnGibbsTemp')}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {compareViewMode === 'diagram' ? (
              <ReactionProfilePanel
                lang={lang}
                comparisonRows={comparisonRows}
                energyUnit={energyUnit}
                onNotify={onNotify}
              />
            ) : (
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
            )}
          </div>
        )}

        {section === 'raw' && (
          <div className="log-card raw-card">
            <div className="log-card-head">
              <h3>{t(lang, 'rawLogTitle')}</h3>
              {rawText && (
                <div className="log-head-actions raw-toolbar-right">
                  {(rawQuery.trim() || rawJump !== 'all') && (
                    <div className="raw-nav-group">
                      <span className="mono-sm muted-meta">
                        {rawMatchIndices.length > 0
                          ? `${safeMatchIdx + 1} / ${rawMatchIndices.length}`
                          : '0 / 0'}
                      </span>
                      <button
                        type="button"
                        className="icon-xs"
                        disabled={rawMatchIndices.length <= 1}
                        onClick={() =>
                          setRawMatchIdx((prev) => (prev - 1 + rawMatchIndices.length) % rawMatchIndices.length)
                        }
                        title={t(lang, 'rawPrevMatch')}
                      >
                        <ChevronLeft size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-xs"
                        disabled={rawMatchIndices.length <= 1}
                        onClick={() => setRawMatchIdx((prev) => (prev + 1) % rawMatchIndices.length)}
                        title={t(lang, 'rawNextMatch')}
                      >
                        <ChevronRight size={13} />
                      </button>
                      <button
                        type="button"
                        className={`mini-btn ${rawShowContext ? 'active' : ''}`}
                        onClick={() => setRawShowContext((v) => !v)}
                        title={t(lang, 'rawContextHint')}
                      >
                        {rawShowContext ? t(lang, 'rawModeContext') : t(lang, 'rawModeMatches')}
                      </button>
                    </div>
                  )}
                  {!rawQuery.trim() && rawJump === 'all' && rawLines.length > 600 && (
                    <button
                      type="button"
                      className={`mini-btn ${rawTailMode ? 'active' : ''}`}
                      onClick={() => setRawTailMode((v) => !v)}
                    >
                      {rawTailMode ? t(lang, 'rawShowStart') : t(lang, 'rawShowEnd')}
                    </button>
                  )}
                  <label className="raw-search">
                    <Search size={13} />
                    <input
                      type="text"
                      value={rawQuery}
                      onChange={(e) => setRawQuery(e.target.value)}
                      placeholder={t(lang, 'searchLog')}
                    />
                    {rawQuery && (
                      <button type="button" className="icon-xs" onClick={() => setRawQuery('')}>
                        <X size={12} />
                      </button>
                    )}
                  </label>
                </div>
              )}
            </div>
            {rawText && (
              <div className="raw-jump-bar">
                {(
                  [
                    { id: 'all' as const, label: t(lang, 'rawJumpAll'), count: rawLines.length },
                    { id: 'errors' as const, label: t(lang, 'rawJumpErrors'), count: rawCategoryCounts.errors },
                    { id: 'scf' as const, label: 'SCF', count: rawCategoryCounts.scf },
                    { id: 'convergence' as const, label: t(lang, 'convergenceTitle'), count: rawCategoryCounts.convergence },
                    { id: 'freqs' as const, label: t(lang, 'modes'), count: rawCategoryCounts.freqs },
                    { id: 'geometry' as const, label: t(lang, 'rawJumpGeom'), count: rawCategoryCounts.geometry },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`raw-jump-btn ${rawJump === item.id ? 'active' : ''} ${
                      item.id === 'errors' && item.count > 0 ? 'has-err' : ''
                    }`}
                    onClick={() => {
                      setRawJump(item.id);
                      setRawMatchIdx(0);
                    }}
                  >
                    <span>{item.label}</span>
                    {item.id !== 'all' && <span className="mono-sm raw-jump-cnt">{item.count}</span>}
                  </button>
                ))}
              </div>
            )}
            {!rawText ? (
              <p className="hint-text">{t(lang, 'noRawLog')}</p>
            ) : displayedRawLines.length === 0 ? (
              <p className="hint-text raw-empty">{t(lang, 'rawNoMatches')}</p>
            ) : (
              <pre className="raw-pre">
                {displayedRawLines.map((l) => (
                  <div
                    key={l.line}
                    ref={l.isActive ? activeRawLineRef : undefined}
                    className={`raw-line ${l.isActive ? 'is-active' : l.isMatch ? 'is-match' : ''} ${
                      l.isError ? 'is-error' : ''
                    }`}
                    onClick={() => {
                      if (!rawShowContext && l.isMatch) {
                        const mIdx = rawMatchIndices.indexOf(l.line - 1);
                        if (mIdx >= 0) {
                          setRawMatchIdx(mIdx);
                          setRawShowContext(true);
                        }
                      }
                    }}
                  >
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
