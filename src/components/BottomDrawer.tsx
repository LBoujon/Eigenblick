import { useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Orbit,
  Pause,
  Play,
  Radio,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { formatMoTag } from '../chemistry/moEvaluator';
import { convertEnergy, energyUnitLabel, formatEnergy, HARTREE_TO_EV } from '../chemistry/units';
import { downloadCsv, downloadSvg, sanitizeFilename } from '../export/dataExport';
import { t } from '../i18n';
import type { ChemDataset, DrawerTab, EnergyUnit, Lang } from '../types';

interface BottomDrawerProps {
  lang: Lang;
  dataset: ChemDataset;
  open: boolean;
  onToggleOpen: () => void;
  tab: DrawerTab;
  onChangeTab: (tab: DrawerTab) => void;
  frameIndex: number;
  onSelectFrame: (idx: number) => void;
  trajPlaying: boolean;
  onToggleTrajPlay: () => void;
  energyUnit: EnergyUnit;
  onChangeEnergyUnit: (u: EnergyUnit) => void;
  activeModeIndex: number | null;
  onSelectMode: (idx: number | null) => void;
  selectedAtoms?: number[];
  onSelectAtom?: (atomIdx: number) => void;
  onSelectMo?: (moIndex: number) => void;
  onNotify?: (msg: string) => void;
}

const CHART_W = 840;
const CHART_H = 188;
const PAD = { left: 60, right: 24, top: 18, bottom: 34 };
const PLOT_W = CHART_W - PAD.left - PAD.right;
const PLOT_H = CHART_H - PAD.top - PAD.bottom;

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function niceTicks(minVal: number, maxVal: number, count = 4): number[] {
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return [0];
  if (Math.abs(maxVal - minVal) < 1e-9) return [minVal];
  const step = (maxVal - minVal) / Math.max(1, count);
  const ticks: number[] = [];
  for (let i = 0; i <= count; i += 1) {
    ticks.push(minVal + step * i);
  }
  return ticks;
}

export function BottomDrawer({
  lang,
  dataset,
  open,
  onToggleOpen,
  tab,
  onChangeTab,
  frameIndex,
  onSelectFrame,
  trajPlaying,
  onToggleTrajPlay,
  energyUnit,
  onChangeEnergyUnit,
  activeModeIndex,
  onSelectMode,
  selectedAtoms = [],
  onSelectAtom,
  onSelectMo,
  onNotify,
}: BottomDrawerProps) {
  const [hoverPesIdx, setHoverPesIdx] = useState<number | null>(null);
  const [hoverModeIdx, setHoverModeIdx] = useState<number | null>(null);
  const [hoverUvIdx, setHoverUvIdx] = useState<number | null>(null);
  const [hoverNmrIdx, setHoverNmrIdx] = useState<number | null>(null);
  const [hoverMoIdx, setHoverMoIdx] = useState<number | null>(null);
  const [irFwhm, setIrFwhm] = useState<number>(35);
  const [nmrNucleus, setNmrNucleus] = useState<'H' | 'C'>('H');
  const [tmsRefH, setTmsRefH] = useState<number>(31.88);
  const [tmsRefC, setTmsRefC] = useState<number>(182.4);
  const [nmrWidthPpm, setNmrWidthPpm] = useState<number>(0.15);
  const [moWindow, setMoWindow] = useState<number>(6);

  const hasPes = dataset.frames.length > 1;
  const hasIr = dataset.modes.length > 0;
  const hasUv = dataset.excitedStates.length > 0;
  const hasNmr = Boolean(dataset.nmrShieldings && dataset.nmrShieldings.length > 0);
  const hasMo = Boolean(dataset.orbitalBasis && dataset.orbitalBasis.mos.length > 0);

  // Compute effective tab so it always points to an available dataset section
  const activeTab: DrawerTab =
    tab === 'pes' && hasPes
      ? 'pes'
      : tab === 'ir' && hasIr
        ? 'ir'
        : tab === 'uv' && hasUv
          ? 'uv'
          : tab === 'nmr' && hasNmr
            ? 'nmr'
            : tab === 'mo' && hasMo
              ? 'mo'
              : hasPes
                ? 'pes'
                : hasIr
                  ? 'ir'
                  : hasUv
                    ? 'uv'
                    : hasNmr
                      ? 'nmr'
                      : 'mo';

  // ── PES Data ──────────────────────────────────────────────────────────
  const pesData = useMemo(() => {
    if (!hasPes) return null;
    const rawEnergies = dataset.frames.map((f) => f.energy);
    const validEnergies = rawEnergies.filter((e): e is number => e !== undefined && Number.isFinite(e));
    const hasEnergyValues = validEnergies.length > 0;
    const minE = hasEnergyValues ? Math.min(...validEnergies) : 0;

    const points = dataset.frames.map((f, idx) => {
      const xVal = f.scanCoordinate ?? idx + 1;
      const relVal =
        f.energy !== undefined
          ? energyUnit === 'hartree'
            ? f.energy
            : convertEnergy(f.energy - minE, energyUnit)
          : 0;
      return {
        idx,
        xVal,
        label: f.scanLabel ?? f.label ?? `${idx + 1}`,
        scf: f.energy,
        yVal: relVal,
      };
    });

    const xs = points.map((p) => p.xVal);
    const ys = points.map((p) => p.yVal);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    let yMin = Math.min(...ys);
    let yMax = Math.max(...ys);
    if (Math.abs(yMax - yMin) < 1e-6) {
      yMin -= 1;
      yMax += 1;
    } else {
      const padY = (yMax - yMin) * 0.12;
      yMin = energyUnit === 'hartree' ? yMin - padY : Math.max(0, yMin - padY * 0.4);
      yMax += padY;
    }

    const xToPx = (v: number) =>
      PAD.left + (xMax === xMin ? PLOT_W * 0.5 : ((v - xMin) / (xMax - xMin)) * PLOT_W);
    const yToPx = (v: number) =>
      PAD.top + PLOT_H - ((v - yMin) / (yMax - yMin)) * PLOT_H;

    const pathD = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xToPx(p.xVal).toFixed(2)} ${yToPx(p.yVal).toFixed(2)}`)
      .join(' ');
    const areaD = `${pathD} L ${xToPx(points[points.length - 1].xVal).toFixed(2)} ${(PAD.top + PLOT_H).toFixed(2)} L ${xToPx(points[0].xVal).toFixed(2)} ${(PAD.top + PLOT_H).toFixed(2)} Z`;

    return {
      points,
      hasEnergyValues,
      xMin,
      xMax,
      yMin,
      yMax,
      xToPx,
      yToPx,
      pathD,
      areaD,
      yTicks: niceTicks(yMin, yMax, 4),
    };
  }, [dataset.frames, energyUnit, hasPes]);

  // ── IR Spectrum Data (Lorentzian broadening, conventional 4000 -> 400 cm^-1) ──
  const irData = useMemo(() => {
    if (!hasIr) return null;
    const modesWithIdx = dataset.modes.map((m, idx) => ({ ...m, arrIdx: idx }));
    const imagModes = modesWithIdx.filter((m) => m.frequency < 0);
    const realModes = modesWithIdx.filter((m) => m.frequency >= 0);

    const maxReal = realModes.length > 0 ? Math.max(...realModes.map((m) => m.frequency)) : 3600;
    const minReal = realModes.length > 0 ? Math.min(...realModes.map((m) => m.frequency)) : 400;
    const xLeft = Math.max(4000, Math.ceil((maxReal + 200) / 500) * 500);
    const xRight = Math.min(400, Math.max(0, Math.floor((minReal - 150) / 200) * 200));

    const gamma = Math.max(8, irFwhm / 2);
    const samples = 260;
    const curvePts: { wn: number; val: number }[] = [];
    let maxCurve = 0;

    for (let i = 0; i <= samples; i += 1) {
      const wn = xLeft - ((xLeft - xRight) * i) / samples;
      let sum = 0;
      for (const m of realModes) {
        const intensity = Math.max(1, m.irIntensity);
        const diff = wn - m.frequency;
        sum += intensity * ((gamma * gamma) / (diff * diff + gamma * gamma));
      }
      if (sum > maxCurve) maxCurve = sum;
      curvePts.push({ wn, val: sum });
    }

    const maxStick = realModes.length > 0 ? Math.max(1, ...realModes.map((m) => m.irIntensity)) : 1;
    const yMax = Math.max(maxCurve, maxStick, 1) * 1.1;

    // Inverted X axis (high wavenumber left, low wavenumber right)
    const xToPx = (wn: number) =>
      PAD.left + ((xLeft - wn) / Math.max(1, xLeft - xRight)) * PLOT_W;
    const yToPx = (val: number) =>
      PAD.top + PLOT_H - (val / yMax) * PLOT_H;

    const pathD = curvePts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xToPx(p.wn).toFixed(2)} ${yToPx(p.val).toFixed(2)}`)
      .join(' ');
    const areaD = `${pathD} L ${xToPx(xRight).toFixed(2)} ${(PAD.top + PLOT_H).toFixed(2)} L ${xToPx(xLeft).toFixed(2)} ${(PAD.top + PLOT_H).toFixed(2)} Z`;

    const xTicks: number[] = [];
    for (let wn = xLeft; wn >= xRight; wn -= 600) {
      xTicks.push(wn);
    }
    if (xTicks[xTicks.length - 1] !== xRight) xTicks.push(xRight);

    return {
      imagModes,
      realModes,
      xLeft,
      xRight,
      yMax,
      xToPx,
      yToPx,
      pathD,
      areaD,
      xTicks,
      yTicks: niceTicks(0, yMax, 3),
    };
  }, [dataset.modes, hasIr, irFwhm]);

  // ── UV-Vis Spectrum Data (Gaussian broadening) ────────────────────────
  const uvData = useMemo(() => {
    if (!hasUv) return null;
    const states = dataset.excitedStates;
    const wls = states.map((s) => s.wavelengthNm);
    const xMin = Math.max(120, Math.floor((Math.min(...wls) - 60) / 50) * 50);
    const xMax = Math.ceil((Math.max(...wls) + 80) / 50) * 50;
    const sigma = 18;
    const samples = 220;
    const curvePts: { wl: number; val: number }[] = [];
    let maxCurve = 0;

    for (let i = 0; i <= samples; i += 1) {
      const wl = xMin + ((xMax - xMin) * i) / samples;
      let sum = 0;
      for (const s of states) {
        const f = Math.max(0.001, s.oscillatorStrength);
        const d = (wl - s.wavelengthNm) / sigma;
        sum += f * Math.exp(-0.5 * d * d);
      }
      if (sum > maxCurve) maxCurve = sum;
      curvePts.push({ wl, val: sum });
    }

    const maxF = Math.max(0.05, ...states.map((s) => s.oscillatorStrength));
    const yMax = Math.max(maxCurve, maxF) * 1.15;
    const xToPx = (wl: number) => PAD.left + ((wl - xMin) / Math.max(1, xMax - xMin)) * PLOT_W;
    const yToPx = (val: number) => PAD.top + PLOT_H - (val / yMax) * PLOT_H;

    const pathD = curvePts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xToPx(p.wl).toFixed(2)} ${yToPx(p.val).toFixed(2)}`)
      .join(' ');

    return {
      states,
      xMin,
      xMax,
      yMax,
      xToPx,
      yToPx,
      pathD,
      xTicks: niceTicks(xMin, xMax, 5),
      yTicks: niceTicks(0, yMax, 3),
    };
  }, [dataset.excitedStates, hasUv]);

  // ── GIAO NMR Spectrum Data (1H: 12 -> 0 ppm, 13C: 220 -> 0 ppm) ───────
  const nmrData = useMemo(() => {
    const shieldings = dataset.nmrShieldings ?? [];
    if (shieldings.length === 0) return null;
    const hasH = shieldings.some((s) => s.element === 'H');
    const hasC = shieldings.some((s) => s.element === 'C');
    const effectiveNucleus: 'H' | 'C' =
      nmrNucleus === 'H' && hasH ? 'H' : nmrNucleus === 'C' && hasC ? 'C' : hasH ? 'H' : 'C';
    const tmsRef = effectiveNucleus === 'H' ? tmsRefH : tmsRefC;
    const fwhm = effectiveNucleus === 'H' ? nmrWidthPpm : nmrWidthPpm * 10;
    const gamma = Math.max(0.02, fwhm / 2);

    const peaks = shieldings
      .filter((s) => s.element === effectiveNucleus)
      .map((s) => ({
        ...s,
        shiftPpm: tmsRef - s.isotropicPpm,
      }))
      .sort((a, b) => b.shiftPpm - a.shiftPpm);

    const shifts = peaks.map((p) => p.shiftPpm);
    const defaultLeft = effectiveNucleus === 'H' ? 12 : 220;
    const xLeft =
      shifts.length > 0
        ? Math.max(defaultLeft, Math.ceil((Math.max(...shifts) + (effectiveNucleus === 'H' ? 1 : 15)) / (effectiveNucleus === 'H' ? 2 : 20)) * (effectiveNucleus === 'H' ? 2 : 20))
        : defaultLeft;
    const xRight =
      shifts.length > 0 && Math.min(...shifts) < 0
        ? Math.floor((Math.min(...shifts) - (effectiveNucleus === 'H' ? 0.5 : 10)) / (effectiveNucleus === 'H' ? 1 : 10)) * (effectiveNucleus === 'H' ? 1 : 10)
        : 0;

    const samples = 300;
    const curvePts: { ppm: number; val: number }[] = [];
    let maxCurve = 1;
    for (let i = 0; i <= samples; i += 1) {
      const ppm = xLeft - ((xLeft - xRight) * i) / samples;
      let sum = 0;
      for (const p of peaks) {
        const d = ppm - p.shiftPpm;
        sum += (gamma * gamma) / (d * d + gamma * gamma);
      }
      if (sum > maxCurve) maxCurve = sum;
      curvePts.push({ ppm, val: sum });
    }

    const yMax = maxCurve * 1.15;
    const xToPx = (ppm: number) => PAD.left + ((xLeft - ppm) / Math.max(1e-3, xLeft - xRight)) * PLOT_W;
    const yToPx = (val: number) => PAD.top + PLOT_H - (val / yMax) * PLOT_H;

    const pathD = curvePts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xToPx(p.ppm).toFixed(2)} ${yToPx(p.val).toFixed(2)}`)
      .join(' ');
    const areaD = `${pathD} L ${xToPx(xRight).toFixed(2)} ${(PAD.top + PLOT_H).toFixed(2)} L ${xToPx(xLeft).toFixed(2)} ${(PAD.top + PLOT_H).toFixed(2)} Z`;

    const tickStep = effectiveNucleus === 'H' ? 2 : 20;
    const xTicks: number[] = [];
    for (let ppm = Math.floor(xLeft / tickStep) * tickStep; ppm >= xRight; ppm -= tickStep) {
      xTicks.push(ppm);
    }

    return {
      effectiveNucleus,
      hasH,
      hasC,
      tmsRef,
      fwhm,
      peaks,
      xLeft,
      xRight,
      yMax,
      xToPx,
      yToPx,
      pathD,
      areaD,
      xTicks,
    };
  }, [dataset.nmrShieldings, nmrNucleus, tmsRefH, tmsRefC, nmrWidthPpm]);

  // ── MO Energy-Level Diagram Data ──────────────────────────────────────
  const moData = useMemo(() => {
    const basis = dataset.orbitalBasis;
    if (!basis || basis.mos.length === 0) return null;
    const homoIdx = basis.homoIndex ?? basis.mos.reduce((acc, m, i) => (m.occ > 0 ? i : acc), -1);
    const total = basis.mos.length;
    const start = moWindow >= 999 || homoIdx < 0 ? 0 : Math.max(0, homoIdx - moWindow);
    const end = moWindow >= 999 || homoIdx < 0 ? total - 1 : Math.min(total - 1, homoIdx + 1 + moWindow);

    const slice = basis.mos.slice(start, end + 1).map((mo, localIdx) => {
      const arrIdx = start + localIdx;
      const eEv = mo.energyHa * HARTREE_TO_EV;
      const tag = formatMoTag(arrIdx, basis.homoIndex);
      return {
        arrIdx,
        mo,
        eEv,
        tag,
        isOcc: mo.occ > 0,
        isHomo: arrIdx === homoIdx,
        isLumo: homoIdx >= 0 && arrIdx === homoIdx + 1,
      };
    });

    const energies = slice.map((s) => s.eEv);
    let yMin = Math.min(...energies);
    let yMax = Math.max(...energies);
    const span = Math.max(1.5, yMax - yMin);
    yMin -= span * 0.14;
    yMax += span * 0.14;

    const yToPx = (ev: number) => PAD.top + PLOT_H - ((ev - yMin) / Math.max(1e-6, yMax - yMin)) * PLOT_H;

    // Group near-degenerate orbitals (within 0.18 eV) horizontally so bars never overlap
    const occLevels = slice.filter((s) => s.isOcc);
    const virtLevels = slice.filter((s) => !s.isOcc);
    const layoutColumn = (items: typeof slice, centerX: number, maxBarW: number) => {
      const groups: (typeof slice)[] = [];
      for (const item of items) {
        const last = groups[groups.length - 1];
        if (last && Math.abs(last[0].eEv - item.eEv) < 0.22 && last.length < 4) {
          last.push(item);
        } else {
          groups.push([item]);
        }
      }
      const positioned: Array<(typeof slice)[number] & { x1: number; x2: number; y: number }> = [];
      for (const grp of groups) {
        const gap = 10;
        const w = Math.min(maxBarW, (maxBarW * 1.45 - gap * (grp.length - 1)) / grp.length);
        const totalW = grp.length * w + (grp.length - 1) * gap;
        const left = centerX - totalW / 2;
        grp.forEach((item, gi) => {
          const x1 = left + gi * (w + gap);
          positioned.push({ ...item, x1, x2: x1 + w, y: yToPx(item.eEv) });
        });
      }
      return positioned;
    };

    const occPositioned = layoutColumn(occLevels, PAD.left + PLOT_W * 0.28, 120);
    const virtPositioned = layoutColumn(virtLevels, PAD.left + PLOT_W * 0.72, 120);
    const allLevels = [...occPositioned, ...virtPositioned];

    const homoItem = allLevels.find((l) => l.isHomo) ?? null;
    const lumoItem = allLevels.find((l) => l.isLumo) ?? null;
    const gapEv = homoItem && lumoItem ? lumoItem.eEv - homoItem.eEv : dataset.summary.homoLumoGapEv;

    return {
      allLevels,
      homoItem,
      lumoItem,
      gapEv,
      yMin,
      yMax,
      yToPx,
      yTicks: niceTicks(yMin, yMax, 4),
    };
  }, [dataset.orbitalBasis, dataset.summary.homoLumoGapEv, moWindow]);

  if (!hasPes && !hasIr && !hasUv && !hasNmr && !hasMo) {
    return null;
  }

  // ── Standalone Publication SVG Export ─────────────────────────────────
  const handleExportSvg = () => {
    const W = 840;
    const H = 300;
    const padL = 72;
    const padR = 28;
    const padT = 42;
    const padB = 50;
    const pw = W - padL - padR;
    const ph = H - padT - padB;
    const accent = '#4f46e5';
    const ink = '#1e293b';
    const muted = '#64748b';
    const grid = '#e2e8f0';
    const baseName = sanitizeFilename(dataset.name, 'eigenblick');

    if (activeTab === 'pes' && pesData) {
      const sx = (v: number) => padL + (pesData.xMax === pesData.xMin ? pw * 0.5 : ((v - pesData.xMin) / (pesData.xMax - pesData.xMin)) * pw);
      const sy = (v: number) => padT + ph - ((v - pesData.yMin) / (pesData.yMax - pesData.yMin)) * ph;
      const d = pesData.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.xVal).toFixed(2)} ${sy(p.yVal).toFixed(2)}`).join(' ');
      const yAxisTitle = energyUnit === 'hartree' ? 'SCF Energy (Ha)' : `${t(lang, 'relativeEnergy')} (${energyUnitLabel(energyUnit)})`;
      const xAxisTitle = dataset.scanAxisLabel ?? t(lang, 'step');

      const yGridSvg = pesData.yTicks.map((tick) => {
        const y = sy(tick);
        return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${grid}" stroke-width="1"/>
          <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${muted}" font-size="11" font-family="IBM Plex Mono, monospace">${formatEnergy(tick, energyUnit)}</text>`;
      }).join('');

      const dotsSvg = pesData.points.map((p) => {
        const cx = sx(p.xVal);
        const cy = sy(p.yVal);
        const isCur = p.idx === frameIndex;
        return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isCur ? 5 : 3.5}" fill="${isCur ? accent : '#ffffff'}" stroke="${accent}" stroke-width="2"/>`;
      }).join('');

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${padL}" y="24" fill="${ink}" font-size="14" font-weight="700" font-family="DM Sans, sans-serif">${escapeXml(dataset.name)} — ${escapeXml(t(lang, 'tabPes'))}</text>
  ${yGridSvg}
  <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + ph}" stroke="${muted}" stroke-width="1.2"/>
  <line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="${muted}" stroke-width="1.2"/>
  <path d="${d}" fill="none" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
  ${dotsSvg}
  <text x="${padL + pw / 2}" y="${H - 12}" text-anchor="middle" fill="${ink}" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(xAxisTitle)}</text>
  <text x="18" y="${padT + ph / 2}" text-anchor="middle" transform="rotate(-90 18 ${padT + ph / 2})" fill="${ink}" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(yAxisTitle)}</text>
</svg>`;
      downloadSvg(`${baseName}_pes.svg`, svg);
      onNotify?.(t(lang, 'exportedSvgToast'));
      return;
    }

    if (activeTab === 'ir' && irData) {
      const sx = (wn: number) => padL + ((irData.xLeft - wn) / Math.max(1, irData.xLeft - irData.xRight)) * pw;
      const sy = (val: number) => padT + ph - (val / irData.yMax) * ph;
      const gamma = Math.max(8, irFwhm / 2);
      const samples = 300;
      const pts: string[] = [];
      for (let i = 0; i <= samples; i += 1) {
        const wn = irData.xLeft - ((irData.xLeft - irData.xRight) * i) / samples;
        let sum = 0;
        for (const m of irData.realModes) {
          const intensity = Math.max(1, m.irIntensity);
          const diff = wn - m.frequency;
          sum += intensity * ((gamma * gamma) / (diff * diff + gamma * gamma));
        }
        pts.push(`${i === 0 ? 'M' : 'L'} ${sx(wn).toFixed(2)} ${sy(sum).toFixed(2)}`);
      }

      const xTicksSvg = irData.xTicks.map((wn) => {
        const x = sx(wn);
        return `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + ph}" stroke="${grid}" stroke-width="1"/>
          <text x="${x.toFixed(1)}" y="${padT + ph + 16}" text-anchor="middle" fill="${muted}" font-size="11" font-family="IBM Plex Mono, monospace">${Math.round(wn)}</text>`;
      }).join('');

      const sticksSvg = irData.realModes.map((m) => {
        const x = sx(m.frequency);
        const y = sy(Math.max(1, m.irIntensity));
        return `<line x1="${x.toFixed(1)}" y1="${(padT + ph).toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${accent}" stroke-opacity="0.5" stroke-width="1.3"/>`;
      }).join('');

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${padL}" y="24" fill="${ink}" font-size="14" font-weight="700" font-family="DM Sans, sans-serif">${escapeXml(dataset.name)} — ${escapeXml(t(lang, 'tabIr'))} (FWHM ${irFwhm} cm⁻¹)</text>
  ${xTicksSvg}
  <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + ph}" stroke="${muted}" stroke-width="1.2"/>
  <line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="${muted}" stroke-width="1.2"/>
  ${sticksSvg}
  <path d="${pts.join(' ')}" fill="none" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>
  <text x="${padL + pw / 2}" y="${H - 10}" text-anchor="middle" fill="${ink}" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(t(lang, 'irWavenumber'))}</text>
  <text x="18" y="${padT + ph / 2}" text-anchor="middle" transform="rotate(-90 18 ${padT + ph / 2})" fill="${ink}" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(t(lang, 'irIntensity'))}</text>
</svg>`;
      downloadSvg(`${baseName}_ir.svg`, svg);
      onNotify?.(t(lang, 'exportedSvgToast'));
      return;
    }

    if (activeTab === 'uv' && uvData) {
      const sx = (wl: number) => padL + ((wl - uvData.xMin) / Math.max(1, uvData.xMax - uvData.xMin)) * pw;
      const sy = (val: number) => padT + ph - (val / uvData.yMax) * ph;
      const sigma = 18;
      const samples = 240;
      const pts: string[] = [];
      for (let i = 0; i <= samples; i += 1) {
        const wl = uvData.xMin + ((uvData.xMax - uvData.xMin) * i) / samples;
        let sum = 0;
        for (const s of uvData.states) {
          const d = (wl - s.wavelengthNm) / sigma;
          sum += Math.max(0.001, s.oscillatorStrength) * Math.exp(-0.5 * d * d);
        }
        pts.push(`${i === 0 ? 'M' : 'L'} ${sx(wl).toFixed(2)} ${sy(sum).toFixed(2)}`);
      }

      const sticksSvg = uvData.states.map((s) => {
        const x = sx(s.wavelengthNm);
        const y = sy(s.oscillatorStrength);
        return `<line x1="${x.toFixed(1)}" y1="${(padT + ph).toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${accent}" stroke-width="1.6"/>`;
      }).join('');

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${padL}" y="24" fill="${ink}" font-size="14" font-weight="700" font-family="DM Sans, sans-serif">${escapeXml(dataset.name)} — ${escapeXml(t(lang, 'tabUv'))}</text>
  <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + ph}" stroke="${muted}" stroke-width="1.2"/>
  <line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="${muted}" stroke-width="1.2"/>
  ${sticksSvg}
  <path d="${pts.join(' ')}" fill="none" stroke="${accent}" stroke-width="2"/>
  <text x="${padL + pw / 2}" y="${H - 10}" text-anchor="middle" fill="${ink}" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(t(lang, 'uvWavelength'))}</text>
  <text x="18" y="${padT + ph / 2}" text-anchor="middle" transform="rotate(-90 18 ${padT + ph / 2})" fill="${ink}" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(t(lang, 'uvOscStrength'))}</text>
</svg>`;
      downloadSvg(`${baseName}_uvvis.svg`, svg);
      onNotify?.(t(lang, 'exportedSvgToast'));
      return;
    }

    if (activeTab === 'nmr' && nmrData) {
      const sx = (ppm: number) => padL + ((nmrData.xLeft - ppm) / Math.max(1e-3, nmrData.xLeft - nmrData.xRight)) * pw;
      const sy = (val: number) => padT + ph - (val / nmrData.yMax) * ph;
      const gamma = Math.max(0.02, nmrData.fwhm / 2);
      const samples = 300;
      const pts: string[] = [];
      for (let i = 0; i <= samples; i += 1) {
        const ppm = nmrData.xLeft - ((nmrData.xLeft - nmrData.xRight) * i) / samples;
        let sum = 0;
        for (const p of nmrData.peaks) {
          const d = ppm - p.shiftPpm;
          sum += (gamma * gamma) / (d * d + gamma * gamma);
        }
        pts.push(`${i === 0 ? 'M' : 'L'} ${sx(ppm).toFixed(2)} ${sy(sum).toFixed(2)}`);
      }
      const xTicksSvg = nmrData.xTicks.map((ppm) => {
        const x = sx(ppm);
        return `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + ph}" stroke="${grid}" stroke-width="1"/>
          <text x="${x.toFixed(1)}" y="${padT + ph + 16}" text-anchor="middle" fill="${muted}" font-size="11" font-family="IBM Plex Mono, monospace">${ppm}</text>`;
      }).join('');
      const sticksSvg = nmrData.peaks.map((p) => {
        const x = sx(p.shiftPpm);
        const y = sy(1);
        return `<line x1="${x.toFixed(1)}" y1="${(padT + ph).toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${accent}" stroke-opacity="0.55" stroke-width="1.4"/>`;
      }).join('');
      const nucLabel = nmrData.effectiveNucleus === 'H' ? '¹H' : '¹³C';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${padL}" y="24" fill="${ink}" font-size="14" font-weight="700" font-family="DM Sans, sans-serif">${escapeXml(dataset.name)} — ${nucLabel} NMR (GIAO, TMS = ${nmrData.tmsRef.toFixed(2)} ppm)</text>
  ${xTicksSvg}
  <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + ph}" stroke="${muted}" stroke-width="1.2"/>
  <line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="${muted}" stroke-width="1.2"/>
  ${sticksSvg}
  <path d="${pts.join(' ')}" fill="none" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>
  <text x="${padL + pw / 2}" y="${H - 10}" text-anchor="middle" fill="${ink}" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(t(lang, 'nmrShiftAxis'))}</text>
  <text x="18" y="${padT + ph / 2}" text-anchor="middle" transform="rotate(-90 18 ${padT + ph / 2})" fill="${ink}" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(t(lang, 'nmrIntensityAxis'))}</text>
</svg>`;
      downloadSvg(`${baseName}_${nmrData.effectiveNucleus === 'H' ? '1H' : '13C'}_nmr.svg`, svg);
      onNotify?.(t(lang, 'exportedSvgToast'));
      return;
    }

    if (activeTab === 'mo' && moData) {
      const sy = (ev: number) => padT + ph - ((ev - moData.yMin) / Math.max(1e-6, moData.yMax - moData.yMin)) * ph;
      const scaleX = (px: number) => padL + ((px - PAD.left) / PLOT_W) * pw;
      const yTicksSvg = moData.yTicks.map((tick) => {
        const y = sy(tick);
        return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${grid}" stroke-width="1"/>
          <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${muted}" font-size="11" font-family="IBM Plex Mono, monospace">${tick.toFixed(1)}</text>`;
      }).join('');
      const levelsSvg = moData.allLevels.map((lvl) => {
        const x1 = scaleX(lvl.x1);
        const x2 = scaleX(lvl.x2);
        const y = sy(lvl.eEv);
        const col = lvl.isOcc ? accent : '#64748b';
        const dash = lvl.isOcc ? '' : ' stroke-dasharray="5 3"';
        const label = (lvl.isHomo || lvl.isLumo)
          ? `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" fill="${col}" font-size="10.5" font-weight="700" font-family="IBM Plex Mono, monospace">${escapeXml(lvl.tag)} (${lvl.eEv.toFixed(2)} eV)</text>`
          : '';
        return `<line x1="${x1.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${col}" stroke-width="${lvl.isHomo || lvl.isLumo ? 3 : 2}"${dash}/>${label}`;
      }).join('');
      const gapText = moData.gapEv !== undefined ? ` (ΔE = ${moData.gapEv.toFixed(2)} eV)` : '';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${padL}" y="24" fill="${ink}" font-size="14" font-weight="700" font-family="DM Sans, sans-serif">${escapeXml(dataset.name)} — ${escapeXml(t(lang, 'tabMo'))}${escapeXml(gapText)}</text>
  ${yTicksSvg}
  <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + ph}" stroke="${muted}" stroke-width="1.2"/>
  ${levelsSvg}
  <text x="18" y="${padT + ph / 2}" text-anchor="middle" transform="rotate(-90 18 ${padT + ph / 2})" fill="${ink}" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(t(lang, 'moEnergyAxis'))}</text>
</svg>`;
      downloadSvg(`${baseName}_mo_levels.svg`, svg);
      onNotify?.(t(lang, 'exportedSvgToast'));
    }
  };

  // ── CSV Export ────────────────────────────────────────────────────────
  const handleExportCsv = () => {
    const baseName = sanitizeFilename(dataset.name, 'eigenblick');
    if (activeTab === 'pes' && pesData) {
      downloadCsv(
        `${baseName}_pes.csv`,
        ['Frame', 'Label', 'Coordinate', 'SCF_Energy_Ha', `Delta_E_${energyUnit}`],
        pesData.points.map((p) => [
          p.idx + 1,
          p.label,
          p.xVal,
          p.scf !== undefined ? p.scf.toFixed(8) : '',
          p.yVal.toFixed(6),
        ])
      );
      onNotify?.(t(lang, 'exportedCsvToast'));
      return;
    }
    if (activeTab === 'ir' && irData) {
      downloadCsv(
        `${baseName}_ir.csv`,
        ['Mode', 'Frequency_cm-1', 'Imaginary', 'IR_Intensity_km_mol'],
        dataset.modes.map((m) => [
          m.index,
          m.frequency.toFixed(2),
          m.frequency < 0 ? 'true' : 'false',
          m.irIntensity.toFixed(4),
        ])
      );
      onNotify?.(t(lang, 'exportedCsvToast'));
      return;
    }
    if (activeTab === 'uv' && uvData) {
      downloadCsv(
        `${baseName}_uvvis.csv`,
        ['State', 'Energy_eV', 'Wavelength_nm', 'Oscillator_Strength', 'Label'],
        dataset.excitedStates.map((s) => [
          `S${s.state}`,
          s.energyEv.toFixed(4),
          s.wavelengthNm.toFixed(2),
          s.oscillatorStrength.toFixed(5),
          s.label ?? '',
        ])
      );
      onNotify?.(t(lang, 'exportedCsvToast'));
      return;
    }
    if (activeTab === 'nmr' && nmrData) {
      downloadCsv(
        `${baseName}_${nmrData.effectiveNucleus === 'H' ? '1H' : '13C'}_nmr.csv`,
        ['Atom_Index', 'Element', 'Isotropic_Shielding_ppm', 'Anisotropy_ppm', 'TMS_Ref_ppm', 'Chemical_Shift_ppm'],
        nmrData.peaks.map((p) => [
          p.atomIndex + 1,
          p.element,
          p.isotropicPpm.toFixed(4),
          p.anisotropyPpm !== undefined ? p.anisotropyPpm.toFixed(4) : '',
          nmrData.tmsRef.toFixed(2),
          p.shiftPpm.toFixed(4),
        ])
      );
      onNotify?.(t(lang, 'exportedCsvToast'));
      return;
    }
    if (activeTab === 'mo' && dataset.orbitalBasis) {
      const basis = dataset.orbitalBasis;
      downloadCsv(
        `${baseName}_mo_levels.csv`,
        ['MO_Index', 'Tag', 'Spin', 'Occupancy', 'Energy_Ha', 'Energy_eV'],
        basis.mos.map((mo, idx) => [
          mo.index,
          formatMoTag(idx, basis.homoIndex),
          mo.spin ?? 'Alpha',
          mo.occ.toFixed(2),
          mo.energyHa.toFixed(6),
          (mo.energyHa * HARTREE_TO_EV).toFixed(4),
        ])
      );
      onNotify?.(t(lang, 'exportedCsvToast'));
    }
  };

  const activePesPoint = pesData
    ? pesData.points[hoverPesIdx !== null ? hoverPesIdx : Math.min(frameIndex, pesData.points.length - 1)]
    : null;

  const activeIrMode =
    hoverModeIdx !== null
      ? dataset.modes[hoverModeIdx]
      : activeModeIndex !== null
        ? dataset.modes[activeModeIndex]
        : null;

  return (
    <section className={`bottom-drawer ${open ? 'is-open' : 'is-collapsed'}`}>
      <div className="drawer-bar">
        <div className="drawer-tabs" role="tablist">
          {hasPes && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pes'}
              className={`drawer-tab ${activeTab === 'pes' ? 'active' : ''}`}
              onClick={() => {
                onChangeTab('pes');
                if (!open) onToggleOpen();
              }}
            >
              <TrendingUp size={13} />
              <span>{t(lang, 'tabPes')}</span>
            </button>
          )}
          {hasIr && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ir'}
              className={`drawer-tab ${activeTab === 'ir' ? 'active' : ''}`}
              onClick={() => {
                onChangeTab('ir');
                if (!open) onToggleOpen();
              }}
            >
              <Activity size={13} />
              <span>{t(lang, 'tabIr')}</span>
            </button>
          )}
          {hasUv && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'uv'}
              className={`drawer-tab ${activeTab === 'uv' ? 'active' : ''}`}
              onClick={() => {
                onChangeTab('uv');
                if (!open) onToggleOpen();
              }}
            >
              <Sparkles size={13} />
              <span>{t(lang, 'tabUv')}</span>
            </button>
          )}
          {hasNmr && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'nmr'}
              className={`drawer-tab ${activeTab === 'nmr' ? 'active' : ''}`}
              onClick={() => {
                onChangeTab('nmr');
                if (!open) onToggleOpen();
              }}
            >
              <Radio size={13} />
              <span>{t(lang, 'tabNmr')}</span>
            </button>
          )}
          {hasMo && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'mo'}
              className={`drawer-tab ${activeTab === 'mo' ? 'active' : ''}`}
              onClick={() => {
                onChangeTab('mo');
                if (!open) onToggleOpen();
              }}
            >
              <Orbit size={13} />
              <span>{t(lang, 'tabMo')}</span>
            </button>
          )}
        </div>

        <div className="drawer-controls">
          {activeTab === 'pes' && hasPes && (
            <>
              <div className="drawer-transport">
                <button
                  type="button"
                  className="icon-xs"
                  onClick={() => onSelectFrame((frameIndex - 1 + dataset.frames.length) % dataset.frames.length)}
                  title={t(lang, 'prevFrame')}
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className={`icon-xs ${trajPlaying ? 'active-chip' : ''}`}
                  onClick={onToggleTrajPlay}
                  title={trajPlaying ? t(lang, 'pause') : t(lang, 'play')}
                >
                  {trajPlaying ? <Pause size={13} /> : <Play size={13} />}
                </button>
                <button
                  type="button"
                  className="icon-xs"
                  onClick={() => onSelectFrame((frameIndex + 1) % dataset.frames.length)}
                  title={t(lang, 'nextFrame')}
                >
                  <ChevronRight size={14} />
                </button>
                <span className="mono-sm drawer-counter">
                  {frameIndex + 1}/{dataset.frames.length}
                </span>
              </div>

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
            </>
          )}

          {activeTab === 'ir' && hasIr && (
            <label className="drawer-inline-ctrl">
              <span>{t(lang, 'irFwhm')}</span>
              <select
                className="drawer-select"
                value={irFwhm}
                onChange={(e) => setIrFwhm(Number(e.target.value))}
              >
                <option value={18}>18 cm⁻¹</option>
                <option value={35}>35 cm⁻¹</option>
                <option value={60}>60 cm⁻¹</option>
              </select>
            </label>
          )}

          {activeTab === 'nmr' && nmrData && (
            <>
              <div className="seg-group">
                <button
                  type="button"
                  className={`seg-btn ${nmrData.effectiveNucleus === 'H' ? 'active' : ''}`}
                  disabled={!nmrData.hasH}
                  onClick={() => setNmrNucleus('H')}
                >
                  ¹H
                </button>
                <button
                  type="button"
                  className={`seg-btn ${nmrData.effectiveNucleus === 'C' ? 'active' : ''}`}
                  disabled={!nmrData.hasC}
                  onClick={() => setNmrNucleus('C')}
                >
                  ¹³C
                </button>
              </div>
              <label className="drawer-inline-ctrl" title={t(lang, 'nmrTmsRefHint')}>
                <span>TMS σ</span>
                <input
                  type="number"
                  step={0.1}
                  className="drawer-num-input mono-sm"
                  value={nmrData.effectiveNucleus === 'H' ? tmsRefH : tmsRefC}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isFinite(v)) return;
                    if (nmrData.effectiveNucleus === 'H') setTmsRefH(v);
                    else setTmsRefC(v);
                  }}
                />
              </label>
              <select
                className="drawer-select"
                aria-label={t(lang, 'irFwhm')}
                value={nmrWidthPpm}
                onChange={(e) => setNmrWidthPpm(Number(e.target.value))}
              >
                <option value={0.08}>{nmrData.effectiveNucleus === 'H' ? '0.08 ppm' : '0.8 ppm'}</option>
                <option value={0.15}>{nmrData.effectiveNucleus === 'H' ? '0.15 ppm' : '1.5 ppm'}</option>
                <option value={0.3}>{nmrData.effectiveNucleus === 'H' ? '0.30 ppm' : '3.0 ppm'}</option>
              </select>
            </>
          )}

          {activeTab === 'mo' && moData && (
            <label className="drawer-inline-ctrl">
              <span>{t(lang, 'moWindowLabel')}</span>
              <select
                className="drawer-select"
                value={moWindow}
                onChange={(e) => setMoWindow(Number(e.target.value))}
              >
                <option value={4}>±4</option>
                <option value={6}>±6</option>
                <option value={10}>±10</option>
                <option value={999}>{t(lang, 'moWindowAll')}</option>
              </select>
            </label>
          )}

          <button type="button" className="drawer-export-btn" onClick={handleExportSvg} title={t(lang, 'exportSvg')}>
            <Download size={12} />
            <span>SVG</span>
          </button>
          <button type="button" className="drawer-export-btn" onClick={handleExportCsv} title={t(lang, 'exportCsv')}>
            <FileSpreadsheet size={12} />
            <span>CSV</span>
          </button>

          <button
            type="button"
            className="icon-xs"
            onClick={onToggleOpen}
            title={open ? t(lang, 'collapsePanel') : t(lang, 'expandPanel')}
          >
            {open ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="drawer-body">
          {/* PES / Energy Profile SVG */}
          {activeTab === 'pes' && pesData && (
            <div className="chart-stage">
              <div className="chart-readout">
                {activePesPoint && (
                  <span className="mono-sm">
                    {activePesPoint.label} · {formatEnergy(activePesPoint.yVal, energyUnit)} {energyUnitLabel(energyUnit)}
                  </span>
                )}
                <span className="chart-hint">{t(lang, 'pesClickFrameHint')}</span>
              </div>

              <svg
                className="chart-svg"
                viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                preserveAspectRatio="none"
                onMouseLeave={() => setHoverPesIdx(null)}
              >
                <defs>
                  <linearGradient id="pesFillGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {pesData.yTicks.map((tick, i) => {
                  const y = pesData.yToPx(tick);
                  return (
                    <g key={i}>
                      <line x1={PAD.left} y1={y} x2={CHART_W - PAD.right} y2={y} className="chart-grid-line" />
                      <text x={PAD.left - 8} y={y + 4} textAnchor="end" className="chart-tick">
                        {formatEnergy(tick, energyUnit)}
                      </text>
                    </g>
                  );
                })}

                <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + PLOT_H} className="chart-axis" />
                <line x1={PAD.left} y1={PAD.top + PLOT_H} x2={CHART_W - PAD.right} y2={PAD.top + PLOT_H} className="chart-axis" />

                <path d={pesData.areaD} fill="url(#pesFillGrad)" />
                <path d={pesData.pathD} fill="none" stroke="var(--accent)" strokeWidth={2.2} strokeLinejoin="round" />

                {hoverPesIdx !== null && pesData.points[hoverPesIdx] && (
                  <line
                    x1={pesData.xToPx(pesData.points[hoverPesIdx].xVal)}
                    y1={PAD.top}
                    x2={pesData.xToPx(pesData.points[hoverPesIdx].xVal)}
                    y2={PAD.top + PLOT_H}
                    className="chart-crosshair"
                  />
                )}

                {pesData.points.map((p) => {
                  const cx = pesData.xToPx(p.xVal);
                  const cy = pesData.yToPx(p.yVal);
                  const isActive = p.idx === frameIndex;
                  const isHovered = p.idx === hoverPesIdx;
                  return (
                    <g
                      key={p.idx}
                      className="chart-point-hit"
                      onMouseEnter={() => setHoverPesIdx(p.idx)}
                      onClick={() => onSelectFrame(p.idx)}
                    >
                      <circle cx={cx} cy={cy} r={11} fill="transparent" />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isActive ? 5 : isHovered ? 4.5 : 3.2}
                        className={`chart-node ${isActive ? 'active' : ''}`}
                      />
                    </g>
                  );
                })}

                {/* X-axis end & mid labels */}
                {[0, Math.floor((pesData.points.length - 1) / 2), pesData.points.length - 1]
                  .filter((v, i, arr) => arr.indexOf(v) === i)
                  .map((pIdx) => {
                    const p = pesData.points[pIdx];
                    if (!p) return null;
                    return (
                      <text
                        key={pIdx}
                        x={pesData.xToPx(p.xVal)}
                        y={PAD.top + PLOT_H + 17}
                        textAnchor="middle"
                        className="chart-tick"
                      >
                        {p.label}
                      </text>
                    );
                  })}
              </svg>
            </div>
          )}

          {/* IR Spectrum SVG */}
          {activeTab === 'ir' && irData && (
            <div className="chart-stage">
              <div className="chart-readout">
                <div className="ir-imag-inline">
                  {irData.imagModes.map((m) => {
                    const active = activeModeIndex === m.arrIdx;
                    return (
                      <button
                        key={m.index}
                        type="button"
                        className={`ir-imag-btn ${active ? 'active' : ''}`}
                        onClick={() => onSelectMode(active ? null : m.arrIdx)}
                      >
                        #{m.index} · {m.frequency.toFixed(1)} cm⁻¹ ({t(lang, 'imaginary')})
                      </button>
                    );
                  })}
                  {activeIrMode && (
                    <span className="mono-sm">
                      #{activeIrMode.index} · {activeIrMode.frequency.toFixed(1)} cm⁻¹ · {activeIrMode.irIntensity.toFixed(1)} km/mol
                    </span>
                  )}
                </div>
                <span className="chart-hint">{t(lang, 'irClickPeakHint')}</span>
              </div>

              <svg
                className="chart-svg"
                viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                preserveAspectRatio="none"
                onMouseLeave={() => setHoverModeIdx(null)}
              >
                <defs>
                  <linearGradient id="irFillGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {irData.xTicks.map((wn, i) => {
                  const x = irData.xToPx(wn);
                  return (
                    <g key={i}>
                      <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + PLOT_H} className="chart-grid-line" />
                      <text x={x} y={PAD.top + PLOT_H + 17} textAnchor="middle" className="chart-tick">
                        {Math.round(wn)}
                      </text>
                    </g>
                  );
                })}

                {irData.yTicks.map((tick, i) => {
                  const y = irData.yToPx(tick);
                  return (
                    <text key={i} x={PAD.left - 8} y={y + 4} textAnchor="end" className="chart-tick">
                      {Math.round(tick)}
                    </text>
                  );
                })}

                <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + PLOT_H} className="chart-axis" />
                <line x1={PAD.left} y1={PAD.top + PLOT_H} x2={CHART_W - PAD.right} y2={PAD.top + PLOT_H} className="chart-axis" />

                <path d={irData.areaD} fill="url(#irFillGrad)" />
                <path d={irData.pathD} fill="none" stroke="var(--accent)" strokeWidth={1.8} strokeLinejoin="round" />

                {irData.realModes.map((m) => {
                  const x = irData.xToPx(m.frequency);
                  const y = irData.yToPx(Math.max(1, m.irIntensity));
                  const isActive = activeModeIndex === m.arrIdx;
                  const isHovered = hoverModeIdx === m.arrIdx;
                  return (
                    <g
                      key={m.index}
                      className="chart-point-hit"
                      onMouseEnter={() => setHoverModeIdx(m.arrIdx)}
                      onClick={() => onSelectMode(isActive ? null : m.arrIdx)}
                    >
                      <rect x={x - 7} y={PAD.top} width={14} height={PLOT_H} fill="transparent" />
                      <line
                        x1={x}
                        y1={PAD.top + PLOT_H}
                        x2={x}
                        y2={y}
                        className={`ir-stick ${isActive ? 'active' : isHovered ? 'hovered' : ''}`}
                      />
                      {(isActive || isHovered) && (
                        <circle cx={x} cy={y} r={3.5} fill="var(--accent)" />
                      )}
                    </g>
                  );
                })}

                <text x={PAD.left + PLOT_W / 2} y={CHART_H - 4} textAnchor="middle" className="chart-axis-label">
                  {t(lang, 'irWavenumber')}
                </text>
              </svg>
            </div>
          )}

          {/* UV-Vis TD-DFT SVG */}
          {activeTab === 'uv' && uvData && (
            <div className="chart-stage">
              <div className="chart-readout">
                {hoverUvIdx !== null && uvData.states[hoverUvIdx] && (
                  <span className="mono-sm">
                    S{uvData.states[hoverUvIdx].state} · {uvData.states[hoverUvIdx].wavelengthNm.toFixed(1)} nm · f = {uvData.states[hoverUvIdx].oscillatorStrength.toFixed(4)}
                  </span>
                )}
              </div>

              <svg
                className="chart-svg"
                viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                preserveAspectRatio="none"
                onMouseLeave={() => setHoverUvIdx(null)}
              >
                {uvData.xTicks.map((wl, i) => {
                  const x = uvData.xToPx(wl);
                  return (
                    <g key={i}>
                      <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + PLOT_H} className="chart-grid-line" />
                      <text x={x} y={PAD.top + PLOT_H + 17} textAnchor="middle" className="chart-tick">
                        {Math.round(wl)} nm
                      </text>
                    </g>
                  );
                })}

                <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + PLOT_H} className="chart-axis" />
                <line x1={PAD.left} y1={PAD.top + PLOT_H} x2={CHART_W - PAD.right} y2={PAD.top + PLOT_H} className="chart-axis" />

                <path d={uvData.pathD} fill="none" stroke="var(--accent)" strokeWidth={2} />

                {uvData.states.map((s, idx) => {
                  const x = uvData.xToPx(s.wavelengthNm);
                  const y = uvData.yToPx(s.oscillatorStrength);
                  const isHovered = hoverUvIdx === idx;
                  return (
                    <g key={s.state} onMouseEnter={() => setHoverUvIdx(idx)}>
                      <rect x={x - 7} y={PAD.top} width={14} height={PLOT_H} fill="transparent" />
                      <line
                        x1={x}
                        y1={PAD.top + PLOT_H}
                        x2={x}
                        y2={y}
                        className={`ir-stick ${isHovered ? 'active' : ''}`}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {/* GIAO NMR Spectrum SVG */}
          {activeTab === 'nmr' && nmrData && (
            <div className="chart-stage">
              <div className="chart-readout">
                <span className="mono-sm">
                  {hoverNmrIdx !== null && nmrData.peaks[hoverNmrIdx]
                    ? `${nmrData.peaks[hoverNmrIdx].element}${nmrData.peaks[hoverNmrIdx].atomIndex + 1} · δ = ${nmrData.peaks[hoverNmrIdx].shiftPpm.toFixed(2)} ppm · σ = ${nmrData.peaks[hoverNmrIdx].isotropicPpm.toFixed(2)} ppm`
                    : `${nmrData.effectiveNucleus === 'H' ? '¹H' : '¹³C'} NMR · ${nmrData.peaks.length} ${t(lang, 'nmrSignalsCount')}`}
                </span>
                <span className="chart-hint">{t(lang, 'nmrClickPeakHint')}</span>
              </div>

              {nmrData.peaks.length === 0 ? (
                <div className="chart-empty-state">{t(lang, 'nmrNoSignals')}</div>
              ) : (
                <svg
                  className="chart-svg"
                  viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                  preserveAspectRatio="none"
                  onMouseLeave={() => setHoverNmrIdx(null)}
                >
                  <defs>
                    <linearGradient id="nmrFillGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.2" />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {nmrData.xTicks.map((ppm, i) => {
                    const x = nmrData.xToPx(ppm);
                    return (
                      <g key={i}>
                        <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + PLOT_H} className="chart-grid-line" />
                        <text x={x} y={PAD.top + PLOT_H + 17} textAnchor="middle" className="chart-tick">
                          {ppm}
                        </text>
                      </g>
                    );
                  })}

                  <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + PLOT_H} className="chart-axis" />
                  <line x1={PAD.left} y1={PAD.top + PLOT_H} x2={CHART_W - PAD.right} y2={PAD.top + PLOT_H} className="chart-axis" />

                  <path d={nmrData.areaD} fill="url(#nmrFillGrad)" />
                  <path d={nmrData.pathD} fill="none" stroke="var(--accent)" strokeWidth={1.8} strokeLinejoin="round" />

                  {nmrData.peaks.map((p, idx) => {
                    const x = nmrData.xToPx(p.shiftPpm);
                    const y = nmrData.yToPx(1);
                    const isSelected = selectedAtoms.includes(p.atomIndex);
                    const isHovered = hoverNmrIdx === idx;
                    return (
                      <g
                        key={`${p.atomIndex}-${idx}`}
                        className="chart-point-hit"
                        onMouseEnter={() => setHoverNmrIdx(idx)}
                        onClick={() => onSelectAtom?.(p.atomIndex)}
                      >
                        <rect x={x - 7} y={PAD.top} width={14} height={PLOT_H} fill="transparent" />
                        <line
                          x1={x}
                          y1={PAD.top + PLOT_H}
                          x2={x}
                          y2={y}
                          className={`ir-stick ${isSelected ? 'active' : isHovered ? 'hovered' : ''}`}
                        />
                        {(isSelected || isHovered) && (
                          <>
                            <circle cx={x} cy={y} r={3.5} fill="var(--accent)" />
                            <text x={x} y={Math.max(PAD.top + 10, y - 6)} textAnchor="middle" className="chart-tick">
                              {p.element}{p.atomIndex + 1}
                            </text>
                          </>
                        )}
                      </g>
                    );
                  })}

                  <text x={PAD.left + PLOT_W / 2} y={CHART_H - 4} textAnchor="middle" className="chart-axis-label">
                    {t(lang, 'nmrShiftAxis')}
                  </text>
                </svg>
              )}
            </div>
          )}

          {/* Interactive MO Energy-Level Diagram */}
          {activeTab === 'mo' && moData && (
            <div className="chart-stage">
              <div className="chart-readout">
                <span className="mono-sm">
                  {hoverMoIdx !== null && moData.allLevels[hoverMoIdx]
                    ? `${moData.allLevels[hoverMoIdx].tag} · MO ${moData.allLevels[hoverMoIdx].mo.index} · ${moData.allLevels[hoverMoIdx].eEv.toFixed(2)} eV · occ ${moData.allLevels[hoverMoIdx].mo.occ.toFixed(0)}`
                    : moData.gapEv !== undefined
                      ? `ΔE (HOMO–LUMO) = ${moData.gapEv.toFixed(2)} eV`
                      : `${dataset.orbitalBasis?.mos.length ?? 0} MOs`}
                </span>
                <span className="chart-hint">{t(lang, 'moClickLevelHint')}</span>
              </div>

              <svg
                className="chart-svg"
                viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                preserveAspectRatio="none"
                onMouseLeave={() => setHoverMoIdx(null)}
              >
                {moData.yTicks.map((tick, i) => {
                  const y = moData.yToPx(tick);
                  return (
                    <g key={i}>
                      <line x1={PAD.left} y1={y} x2={CHART_W - PAD.right} y2={y} className="chart-grid-line" />
                      <text x={PAD.left - 8} y={y + 4} textAnchor="end" className="chart-tick">
                        {tick.toFixed(1)}
                      </text>
                    </g>
                  );
                })}

                <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + PLOT_H} className="chart-axis" />

                {/* Column headers */}
                <text x={PAD.left + PLOT_W * 0.28} y={PAD.top + PLOT_H + 17} textAnchor="middle" className="chart-axis-label">
                  {t(lang, 'moOccupied')}
                </text>
                <text x={PAD.left + PLOT_W * 0.72} y={PAD.top + PLOT_H + 17} textAnchor="middle" className="chart-axis-label">
                  {t(lang, 'moVirtual')}
                </text>

                {/* HOMO-LUMO gap indicator */}
                {moData.homoItem && moData.lumoItem && moData.gapEv !== undefined && (
                  <g className="mo-gap-indicator">
                    <line
                      x1={PAD.left + PLOT_W * 0.5}
                      y1={moData.homoItem.y}
                      x2={PAD.left + PLOT_W * 0.5}
                      y2={moData.lumoItem.y}
                      className="chart-crosshair"
                    />
                    <text
                      x={PAD.left + PLOT_W * 0.5}
                      y={(moData.homoItem.y + moData.lumoItem.y) / 2 + 4}
                      textAnchor="middle"
                      className="chart-tick"
                    >
                      ΔE {moData.gapEv.toFixed(2)} eV
                    </text>
                  </g>
                )}

                {moData.allLevels.map((lvl, idx) => {
                  const isActiveCube = Boolean(
                    dataset.cube?.title.startsWith(`${lvl.tag} (MO ${lvl.mo.index},`)
                  );
                  const isHovered = hoverMoIdx === idx;
                  const midX = (lvl.x1 + lvl.x2) / 2;
                  return (
                    <g
                      key={`${lvl.mo.index}-${lvl.arrIdx}`}
                      className="chart-point-hit"
                      onMouseEnter={() => setHoverMoIdx(idx)}
                      onClick={() => onSelectMo?.(lvl.arrIdx)}
                    >
                      <rect x={lvl.x1 - 4} y={lvl.y - 8} width={lvl.x2 - lvl.x1 + 8} height={16} fill="transparent" />
                      <line
                        x1={lvl.x1}
                        y1={lvl.y}
                        x2={lvl.x2}
                        y2={lvl.y}
                        className={`mo-level-bar ${lvl.isOcc ? 'occ' : 'virt'} ${isActiveCube ? 'active' : isHovered ? 'hovered' : ''}`}
                      />
                      {lvl.isOcc && (
                        <text x={midX} y={lvl.y - 3} textAnchor="middle" className="mo-occ-arrow">
                          {lvl.mo.occ >= 1.5 ? '↑↓' : '↑'}
                        </text>
                      )}
                      {(lvl.isHomo || lvl.isLumo || isActiveCube || isHovered) && (
                        <text
                          x={lvl.isOcc ? lvl.x1 - 6 : lvl.x2 + 6}
                          y={lvl.y + 3.5}
                          textAnchor={lvl.isOcc ? 'end' : 'start'}
                          className={`chart-tick ${lvl.isHomo || lvl.isLumo ? 'mo-frontier-lbl' : ''}`}
                        >
                          {lvl.tag}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
