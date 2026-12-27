import { formatMoTag } from '../chemistry/moEvaluator';
import { convertEnergy, energyUnitLabel, HARTREE_TO_EV } from '../chemistry/units';
import { t } from '../i18n';
import type { ChemDataset, EnergyUnit, Lang } from '../types';

export type ChartExportKind = 'pes' | 'ir' | 'uv' | 'nmr' | 'mo' | 'convergence';

export interface ChartExportContext {
  kind: ChartExportKind;
  dataset: ChemDataset;
  frameIndex?: number;
  irFwhm?: number;
  nmrNucleus?: 'H' | 'C';
  tmsRef?: number;
  nmrWidthPpm?: number;
  moWindow?: number;
}

export interface ChartExportConfig {
  title: string;
  showTitle: boolean;
  xLabel: string;
  yLabel: string;
  energyUnit: EnergyUnit;
  showGrid: boolean;
  showArea: boolean;
  showMarkers: boolean;
  showFrame: boolean;
  transparentBg: boolean;
  bgColor: string;
  lineColor: string;
  accentColor: string;
  textColor: string;
  gridColor: string;
  fontSize: number;
  lineWidth: number;
  width: number;
  height: number;
  format: 'svg' | 'png';
  pngScale: 2 | 3 | 4;
}

export interface ChartStylePreset {
  id: string;
  nameEs: string;
  nameEn: string;
  patch: Partial<ChartExportConfig>;
}

export const CHART_STYLE_PRESETS: ChartStylePreset[] = [
  {
    id: 'acs',
    nameEs: 'Publicación ACS',
    nameEn: 'ACS Publication',
    patch: {
      bgColor: '#ffffff',
      transparentBg: false,
      lineColor: '#1d4ed8',
      accentColor: '#dc2626',
      textColor: '#111827',
      gridColor: '#e5e7eb',
      showFrame: true,
      showArea: false,
      showGrid: true,
      lineWidth: 2.2,
    },
  },
  {
    id: 'eigenblick',
    nameEs: 'Eigenblick Índigo',
    nameEn: 'Eigenblick Indigo',
    patch: {
      bgColor: '#ffffff',
      transparentBg: false,
      lineColor: '#4f46e5',
      accentColor: '#0ea5e9',
      textColor: '#1e293b',
      gridColor: '#e2e8f0',
      showFrame: false,
      showArea: true,
      showGrid: true,
      lineWidth: 2.4,
    },
  },
  {
    id: 'minimal-bw',
    nameEs: 'Monocromo',
    nameEn: 'Monochrome',
    patch: {
      bgColor: '#ffffff',
      transparentBg: false,
      lineColor: '#18181b',
      accentColor: '#71717a',
      textColor: '#18181b',
      gridColor: '#e4e4e7',
      showFrame: true,
      showArea: false,
      showGrid: false,
      lineWidth: 2.0,
    },
  },
  {
    id: 'dark-slide',
    nameEs: 'Diapositiva Oscura',
    nameEn: 'Dark Slide',
    patch: {
      bgColor: '#0f172a',
      transparentBg: false,
      lineColor: '#38bdf8',
      accentColor: '#f472b6',
      textColor: '#f1f5f9',
      gridColor: '#1e293b',
      showFrame: false,
      showArea: true,
      showGrid: true,
      lineWidth: 2.5,
    },
  },
];

export interface ChartLayoutMetrics {
  width: number;
  height: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
  plotW: number;
  plotH: number;
  yTitleX: number;
  yTickRightX: number;
  xTickY: number;
  xTitleY: number;
}

export interface ChartSvgResult {
  svg: string;
  layout: ChartLayoutMetrics;
  suggestedFilename: string;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Computes human-friendly rounded tick values and expanded bounds using
 * standard 1 / 2 / 2.5 / 5 × 10^n intervals.
 */
export function computeNiceTicks(
  rawMin: number,
  rawMax: number,
  targetCount = 5
): { min: number; max: number; step: number; ticks: number[] } {
  if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
    return { min: 0, max: 1, step: 0.25, ticks: [0, 0.25, 0.5, 0.75, 1] };
  }
  let lo = rawMin;
  let hi = rawMax;
  if (Math.abs(hi - lo) < 1e-10) {
    lo -= 1;
    hi += 1;
  }
  const range = hi - lo;
  const roughStep = range / Math.max(2, targetCount);
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  let niceNorm = 1;
  if (norm <= 1.2) niceNorm = 1;
  else if (norm <= 2.2) niceNorm = 2;
  else if (norm <= 3.2) niceNorm = 2.5;
  else if (norm <= 6.5) niceNorm = 5;
  else niceNorm = 10;

  const step = niceNorm * mag;
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;

  const ticks: number[] = [];
  const maxIter = 20;
  for (let i = 0; i <= maxIter; i += 1) {
    const v = min + i * step;
    if (v > max + step * 1e-6) break;
    // Eliminate -0.0000000001 floating noise
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  }
  return { min, max, step, ticks };
}

function formatTickValue(val: number, step: number, isHartree = false): string {
  if (!Number.isFinite(val)) return '0';
  if (isHartree) {
    const decimals = Math.min(6, Math.max(3, -Math.floor(Math.log10(Math.max(step, 1e-6))) + 1));
    return val.toFixed(decimals);
  }
  if (step >= 1 && Math.abs(val - Math.round(val)) < 1e-6) {
    return String(Math.round(val));
  }
  const decimals = Math.min(4, Math.max(0, -Math.floor(Math.log10(Math.max(step, 1e-6))) + (step < 1 ? 1 : 0)));
  // Avoid redundant trailing zeroes for nice halves unless decimals > 0
  return val.toFixed(decimals);
}

/**
 * Computes guaranteed non-overlapping margins given exact tick label strings,
 * axis labels, title, and typography scale.
 */
function computeLayout(
  cfg: ChartExportConfig,
  yTickLabels: string[],
  xTickLabels: string[],
  extraTop = 0
): ChartLayoutMetrics {
  const tickFs = Math.max(10, Math.round(cfg.fontSize * 0.92));
  const axisFs = Math.max(11, Math.round(cfg.fontSize * 1.06));
  const titleFs = Math.max(13, Math.round(cfg.fontSize * 1.25));

  const hasTitle = cfg.showTitle && cfg.title.trim().length > 0;
  const hasYLabel = cfg.yLabel.trim().length > 0;
  const hasXLabel = cfg.xLabel.trim().length > 0;

  // Estimate widest Y tick label in pixels (conservative monospace width factor 0.64)
  const maxYChars = Math.max(2, ...yTickLabels.map((s) => s.length));
  const yTickWidthPx = Math.ceil(maxYChars * tickFs * 0.64);
  const tickLen = 5;
  const tickGap = 9;
  const outerL = Math.max(18, Math.round(axisFs * 1.25));
  const yTitleGap = Math.max(18, Math.round(axisFs * 1.45));

  const yTitleX = Math.round(outerL + axisFs * 0.5);
  const padL = hasYLabel
    ? Math.ceil(yTitleX + axisFs * 0.5 + yTitleGap + yTickWidthPx + tickGap + tickLen)
    : Math.ceil(outerL + yTickWidthPx + tickGap + tickLen);

  // Estimate right padding so rightmost X tick label never clips
  const lastXChars = xTickLabels.length > 0 ? xTickLabels[xTickLabels.length - 1].length : 2;
  const padR = Math.max(30, Math.ceil(lastXChars * tickFs * 0.36) + 18);

  const padT = Math.ceil((hasTitle ? titleFs * 1.65 + 24 : 22) + extraTop);

  // Bottom spacing: tick mark (5) + gap (6) + tick baseline (tickFs) + gap (axisFs * 1.55) + bottom pad (14)
  const xTickOffset = tickLen + 6 + tickFs;
  const xTitleOffset = xTickOffset + Math.max(22, Math.round(axisFs * 1.65));
  const padB = hasXLabel ? Math.ceil(xTitleOffset + 14) : Math.ceil(xTickOffset + 14);

  const plotW = Math.max(120, cfg.width - padL - padR);
  const plotH = Math.max(100, cfg.height - padT - padB);

  return {
    width: cfg.width,
    height: cfg.height,
    padL,
    padR,
    padT,
    padB,
    plotW,
    plotH,
    yTitleX,
    yTickRightX: padL - tickLen - tickGap,
    xTickY: padT + plotH + xTickOffset,
    xTitleY: padT + plotH + xTitleOffset,
  };
}

export function getDefaultPesYLabel(unit: EnergyUnit, lang: Lang): string {
  if (unit === 'hartree') {
    return lang === 'es' ? 'Energía SCF (Ha)' : 'SCF Energy (Ha)';
  }
  return `${t(lang, 'relativeEnergy')} (${energyUnitLabel(unit)})`;
}

export function getDefaultChartExportConfig(
  ctx: ChartExportContext,
  lang: Lang,
  energyUnit: EnergyUnit = 'kcal'
): ChartExportConfig {
  const name = ctx.dataset.name;
  let title = name;
  let xLabel = '';
  let yLabel = '';

  if (ctx.kind === 'pes') {
    const isIrc = ctx.dataset.frames.some((f) => /irc/i.test(f.label ?? '') || /irc/i.test(f.scanLabel ?? ''));
    const profileLabel = isIrc ? t(lang, 'logProfileIrc') : t(lang, 'tabPes');
    title = `${name} — ${profileLabel}`;
    xLabel = ctx.dataset.scanAxisLabel ?? (isIrc ? t(lang, 'ircCoordAxis') : t(lang, 'step'));
    yLabel = getDefaultPesYLabel(energyUnit, lang);
  } else if (ctx.kind === 'ir') {
    const fwhm = ctx.irFwhm ?? 35;
    title = `${name} — ${t(lang, 'tabIr')} (FWHM ${fwhm} cm⁻¹)`;
    xLabel = t(lang, 'irWavenumber');
    yLabel = t(lang, 'irIntensity');
  } else if (ctx.kind === 'uv') {
    title = `${name} — ${t(lang, 'tabUv')}`;
    xLabel = t(lang, 'uvWavelength');
    yLabel = t(lang, 'uvOscStrength');
  } else if (ctx.kind === 'nmr') {
    const nuc = ctx.nmrNucleus === 'C' ? '¹³C' : '¹H';
    title = `${name} — ${nuc} NMR (GIAO)`;
    xLabel = t(lang, 'nmrShiftAxis');
    yLabel = t(lang, 'nmrIntensityAxis');
  } else if (ctx.kind === 'mo') {
    title = `${name} — ${t(lang, 'tabMo')}`;
    xLabel = lang === 'es' ? 'Orbitales Moleculares' : 'Molecular Orbitals';
    yLabel = t(lang, 'moEnergyAxis');
  } else if (ctx.kind === 'convergence') {
    title = `${name} — ${t(lang, 'convergenceTitle')}`;
    xLabel = t(lang, 'step');
    yLabel = lang === 'es' ? 'Criterio de convergencia (a.u.)' : 'Convergence Criterion (a.u.)';
  }

  return {
    title,
    showTitle: true,
    xLabel,
    yLabel,
    energyUnit,
    showGrid: true,
    showArea: ctx.kind === 'pes' || ctx.kind === 'ir' || ctx.kind === 'nmr',
    showMarkers: true,
    showFrame: true,
    transparentBg: false,
    bgColor: '#ffffff',
    lineColor: '#1d4ed8',
    accentColor: '#dc2626',
    textColor: '#111827',
    gridColor: '#e5e7eb',
    fontSize: 13,
    lineWidth: 2.2,
    width: 880,
    height: 460,
    format: 'svg',
    pngScale: 3,
  };
}

function renderChrome(
  cfg: ChartExportConfig,
  layout: ChartLayoutMetrics,
  extraDefs = ''
): { openSvg: string; frameLines: string; titleAndLabels: string } {
  const { width, height, padL, padT, plotW, plotH, yTitleX, xTitleY } = layout;
  const titleFs = Math.max(13, Math.round(cfg.fontSize * 1.25));
  const axisFs = Math.max(11, Math.round(cfg.fontSize * 1.06));
  const sans = 'DM Sans, Inter, -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif';

  const bgRect = cfg.transparentBg
    ? ''
    : `<rect x="0" y="0" width="${width}" height="${height}" fill="${cfg.bgColor}" />`;

  const openSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <clipPath id="plot-clip"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" /></clipPath>
    ${extraDefs}
  </defs>
  ${bgRect}`;

  const frameLines = cfg.showFrame
    ? `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${cfg.textColor}" stroke-width="1.3" />`
    : `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="${cfg.textColor}" stroke-width="1.3" />
       <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="${cfg.textColor}" stroke-width="1.3" />`;

  const titleSvg =
    cfg.showTitle && cfg.title.trim()
      ? `<text x="${(padL + plotW / 2).toFixed(1)}" y="${Math.round(titleFs + 12)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${titleFs}" font-weight="700" font-family="${sans}">${escapeXml(cfg.title.trim())}</text>`
      : '';

  const xLabelSvg = cfg.xLabel.trim()
    ? `<text x="${(padL + plotW / 2).toFixed(1)}" y="${xTitleY.toFixed(1)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${axisFs}" font-weight="600" font-family="${sans}">${escapeXml(cfg.xLabel.trim())}</text>`
    : '';

  const yMid = padT + plotH / 2;
  const yLabelSvg = cfg.yLabel.trim()
    ? `<text x="${yTitleX}" y="${yMid.toFixed(1)}" text-anchor="middle" transform="rotate(-90 ${yTitleX} ${yMid.toFixed(1)})" fill="${cfg.textColor}" font-size="${axisFs}" font-weight="600" font-family="${sans}">${escapeXml(cfg.yLabel.trim())}</text>`
    : '';

  return {
    openSvg,
    frameLines,
    titleAndLabels: `${titleSvg}\n  ${xLabelSvg}\n  ${yLabelSvg}`,
  };
}

/**
 * Generates a standalone, publication-grade SVG with zero overlapping labels
 * for any of the 6 Eigenblick chart types.
 */
export function buildPublicationChartSvg(
  ctx: ChartExportContext,
  cfg: ChartExportConfig,
  lang: Lang
): ChartSvgResult {
  const tickFs = Math.max(10, Math.round(cfg.fontSize * 0.92));
  const mono = 'IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, monospace';
  const sans = 'DM Sans, Inter, -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif';
  const safeBase = (ctx.dataset.name || 'eigenblick').replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '') || 'eigenblick';

  // ── 1. PES / IRC / Optimization / Scan ────────────────────────────────
  if (ctx.kind === 'pes') {
    const frames = ctx.dataset.frames;
    const validE = frames.map((f) => f.energy).filter((e): e is number => e !== undefined && Number.isFinite(e));
    const minE = validE.length > 0 ? Math.min(...validE) : 0;
    const isHartree = cfg.energyUnit === 'hartree';
    const hasScanCoord = frames.some((f) => f.scanCoordinate !== undefined);

    const pts = frames.map((f, idx) => ({
      idx,
      xVal: hasScanCoord ? (f.scanCoordinate ?? idx + 1) : idx + 1,
      yVal:
        f.energy !== undefined
          ? isHartree
            ? f.energy
            : convertEnergy(f.energy - minE, cfg.energyUnit)
          : 0,
    }));

    const xs = pts.map((p) => p.xVal);
    const ys = pts.map((p) => p.yVal);
    const xMinRaw = xs.length > 0 ? Math.min(...xs) : 1;
    const xMaxRaw = xs.length > 0 ? Math.max(...xs) : 2;
    const yMinRaw = ys.length > 0 ? Math.min(...ys) : 0;
    const yMaxRaw = ys.length > 0 ? Math.max(...ys) : 1;
    const ySpan = Math.max(1e-6, yMaxRaw - yMinRaw);

    const yScale = computeNiceTicks(
      isHartree ? yMinRaw - ySpan * 0.08 : Math.max(0, yMinRaw - ySpan * 0.04),
      yMaxRaw + ySpan * 0.1,
      5
    );
    const xScale = hasScanCoord
      ? computeNiceTicks(xMinRaw, xMaxRaw, 6)
      : (() => {
          const n = Math.max(1, pts.length);
          const step = n <= 8 ? 1 : Math.ceil((n - 1) / 6);
          const ticks: number[] = [];
          for (let v = 1; v <= n; v += step) ticks.push(v);
          if (ticks[ticks.length - 1] !== n) ticks.push(n);
          return { min: 1, max: Math.max(2, n), step, ticks };
        })();

    const yLabels = yScale.ticks.map((v) => formatTickValue(v, yScale.step, isHartree));
    const xLabels = xScale.ticks.map((v) =>
      hasScanCoord ? formatTickValue(v, xScale.step, false) : String(Math.round(v))
    );

    const layout = computeLayout(cfg, yLabels, xLabels);
    const { padL, padT, plotW, plotH, yTickRightX, xTickY } = layout;

    const xLo = hasScanCoord ? xMinRaw : 1;
    const xHi = hasScanCoord ? xMaxRaw : Math.max(1, pts.length);
    const sx = (v: number) =>
      padL + (Math.abs(xHi - xLo) < 1e-9 ? plotW * 0.5 : ((v - xLo) / (xHi - xLo)) * plotW);
    const sy = (v: number) =>
      padT + plotH - ((v - yScale.min) / Math.max(1e-9, yScale.max - yScale.min)) * plotH;

    const extraDefs = cfg.showArea
      ? `<linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${cfg.lineColor}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${cfg.lineColor}" stop-opacity="0.01" />
        </linearGradient>`
      : '';
    const chrome = renderChrome(cfg, layout, extraDefs);

    const yGrid = yScale.ticks
      .map((tick, idx) => {
        const y = sy(tick);
        if (y < padT - 1 || y > padT + plotH + 1) return '';
        const gridLine = cfg.showGrid
          ? `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
          : '';
        return `${gridLine}
          <line x1="${padL - 5}" y1="${y.toFixed(1)}" x2="${padL}" y2="${y.toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
          <text x="${yTickRightX}" y="${(y + tickFs * 0.35).toFixed(1)}" text-anchor="end" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(yLabels[idx])}</text>`;
      })
      .join('\n  ');

    const xGrid = xScale.ticks
      .map((tick, idx) => {
        const x = sx(tick);
        if (x < padL - 1 || x > padL + plotW + 1) return '';
        const gridLine = cfg.showGrid
          ? `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
          : '';
        return `${gridLine}
          <line x1="${x.toFixed(1)}" y1="${(padT + plotH).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(padT + plotH + 5).toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
          <text x="${x.toFixed(1)}" y="${xTickY.toFixed(1)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(xLabels[idx])}</text>`;
      })
      .join('\n  ');

    const pathD = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.xVal).toFixed(2)} ${sy(p.yVal).toFixed(2)}`)
      .join(' ');
    const areaSvg =
      cfg.showArea && pts.length >= 2
        ? `<path d="${pathD} L ${sx(pts[pts.length - 1].xVal).toFixed(2)} ${(padT + plotH).toFixed(2)} L ${sx(pts[0].xVal).toFixed(2)} ${(padT + plotH).toFixed(2)} Z" fill="url(#area-grad)" clip-path="url(#plot-clip)" />`
        : '';

    const markersSvg = cfg.showMarkers
      ? pts
          .map((p) => {
            const cx = sx(p.xVal);
            const cy = sy(p.yVal);
            const isCur = ctx.frameIndex !== undefined && p.idx === ctx.frameIndex;
            const fill = isCur ? cfg.accentColor : cfg.transparentBg ? '#ffffff' : cfg.bgColor;
            const stroke = isCur ? cfg.accentColor : cfg.lineColor;
            return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isCur ? 5 : 3.6}" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
          })
          .join('\n  ')
      : '';

    const svg = `${chrome.openSvg}
  ${yGrid}
  ${xGrid}
  ${areaSvg}
  ${pts.length >= 2 ? `<path d="${pathD}" fill="none" stroke="${cfg.lineColor}" stroke-width="${cfg.lineWidth}" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#plot-clip)" />` : ''}
  ${markersSvg}
  ${chrome.frameLines}
  ${chrome.titleAndLabels}
</svg>`;
    return { svg, layout, suggestedFilename: `${safeBase}_energy_profile` };
  }

  // ── 2. IR Spectrum ────────────────────────────────────────────────────
  if (ctx.kind === 'ir') {
    const realModes = ctx.dataset.modes.filter((m) => m.frequency >= 0);
    const maxReal = realModes.length > 0 ? Math.max(...realModes.map((m) => m.frequency)) : 3600;
    const minReal = realModes.length > 0 ? Math.min(...realModes.map((m) => m.frequency)) : 400;
    const xLeft = Math.max(4000, Math.ceil((maxReal + 200) / 500) * 500);
    const xRight = Math.min(400, Math.max(0, Math.floor((minReal - 150) / 200) * 200));

    const gamma = Math.max(8, (ctx.irFwhm ?? 35) / 2);
    const samples = 320;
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
    const yScale = computeNiceTicks(0, Math.max(maxCurve, maxStick, 1) * 1.12, 4);
    const xTicks: number[] = [];
    const xStep = xLeft - xRight > 3000 ? 500 : 400;
    for (let wn = Math.floor(xLeft / xStep) * xStep; wn >= xRight; wn -= xStep) {
      xTicks.push(wn);
    }

    const yLabels = yScale.ticks.map((v) => formatTickValue(v, yScale.step));
    const xLabels = xTicks.map((v) => String(Math.round(v)));
    const layout = computeLayout(cfg, yLabels, xLabels);
    const { padL, padT, plotW, plotH, yTickRightX, xTickY } = layout;

    const sx = (wn: number) => padL + ((xLeft - wn) / Math.max(1, xLeft - xRight)) * plotW;
    const sy = (val: number) => padT + plotH - (val / Math.max(1e-9, yScale.max)) * plotH;

    const extraDefs = cfg.showArea
      ? `<linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${cfg.lineColor}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${cfg.lineColor}" stop-opacity="0.01" />
        </linearGradient>`
      : '';
    const chrome = renderChrome(cfg, layout, extraDefs);

    const yGrid = yScale.ticks
      .map((tick, idx) => {
        const y = sy(tick);
        const gridLine = cfg.showGrid
          ? `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
          : '';
        return `${gridLine}
          <line x1="${padL - 5}" y1="${y.toFixed(1)}" x2="${padL}" y2="${y.toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
          <text x="${yTickRightX}" y="${(y + tickFs * 0.35).toFixed(1)}" text-anchor="end" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(yLabels[idx])}</text>`;
      })
      .join('\n  ');

    const xGrid = xTicks
      .map((wn, idx) => {
        const x = sx(wn);
        const gridLine = cfg.showGrid
          ? `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
          : '';
        return `${gridLine}
          <line x1="${x.toFixed(1)}" y1="${(padT + plotH).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(padT + plotH + 5).toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
          <text x="${x.toFixed(1)}" y="${xTickY.toFixed(1)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(xLabels[idx])}</text>`;
      })
      .join('\n  ');

    const pathD = curvePts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.wn).toFixed(2)} ${sy(p.val).toFixed(2)}`)
      .join(' ');
    const areaSvg = cfg.showArea
      ? `<path d="${pathD} L ${sx(xRight).toFixed(2)} ${(padT + plotH).toFixed(2)} L ${sx(xLeft).toFixed(2)} ${(padT + plotH).toFixed(2)} Z" fill="url(#area-grad)" clip-path="url(#plot-clip)" />`
      : '';
    const sticksSvg = cfg.showMarkers
      ? realModes
          .map((m) => {
            const x = sx(m.frequency);
            const y = sy(Math.max(1, m.irIntensity));
            return `<line x1="${x.toFixed(1)}" y1="${(padT + plotH).toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${cfg.accentColor}" stroke-opacity="0.65" stroke-width="1.4" />`;
          })
          .join('\n  ')
      : '';

    const svg = `${chrome.openSvg}
  ${yGrid}
  ${xGrid}
  ${areaSvg}
  ${sticksSvg}
  <path d="${pathD}" fill="none" stroke="${cfg.lineColor}" stroke-width="${cfg.lineWidth}" stroke-linejoin="round" clip-path="url(#plot-clip)" />
  ${chrome.frameLines}
  ${chrome.titleAndLabels}
</svg>`;
    return { svg, layout, suggestedFilename: `${safeBase}_ir_spectrum` };
  }

  // ── 3. UV-Vis TD-DFT Spectrum ─────────────────────────────────────────
  if (ctx.kind === 'uv') {
    const states = ctx.dataset.excitedStates;
    const wls = states.length > 0 ? states.map((s) => s.wavelengthNm) : [250, 500];
    const xMin = Math.max(120, Math.floor((Math.min(...wls) - 60) / 50) * 50);
    const xMax = Math.ceil((Math.max(...wls) + 80) / 50) * 50;
    const sigma = 18;
    const samples = 260;
    const curvePts: { wl: number; val: number }[] = [];
    let maxCurve = 0;
    for (let i = 0; i <= samples; i += 1) {
      const wl = xMin + ((xMax - xMin) * i) / samples;
      let sum = 0;
      for (const s of states) {
        const d = (wl - s.wavelengthNm) / sigma;
        sum += Math.max(0.001, s.oscillatorStrength) * Math.exp(-0.5 * d * d);
      }
      if (sum > maxCurve) maxCurve = sum;
      curvePts.push({ wl, val: sum });
    }
    const maxF = Math.max(0.05, ...states.map((s) => s.oscillatorStrength));
    const yScale = computeNiceTicks(0, Math.max(maxCurve, maxF) * 1.15, 4);
    const xScale = computeNiceTicks(xMin, xMax, 6);

    const yLabels = yScale.ticks.map((v) => formatTickValue(v, yScale.step));
    const xLabels = xScale.ticks.map((v) => String(Math.round(v)));
    const layout = computeLayout(cfg, yLabels, xLabels);
    const { padL, padT, plotW, plotH, yTickRightX, xTickY } = layout;

    const sx = (wl: number) => padL + ((wl - xMin) / Math.max(1, xMax - xMin)) * plotW;
    const sy = (val: number) => padT + plotH - (val / Math.max(1e-9, yScale.max)) * plotH;

    const extraDefs = cfg.showArea
      ? `<linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${cfg.lineColor}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${cfg.lineColor}" stop-opacity="0.01" />
        </linearGradient>`
      : '';
    const chrome = renderChrome(cfg, layout, extraDefs);

    const yGrid = yScale.ticks
      .map((tick, idx) => {
        const y = sy(tick);
        const gridLine = cfg.showGrid
          ? `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
          : '';
        return `${gridLine}
          <line x1="${padL - 5}" y1="${y.toFixed(1)}" x2="${padL}" y2="${y.toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
          <text x="${yTickRightX}" y="${(y + tickFs * 0.35).toFixed(1)}" text-anchor="end" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(yLabels[idx])}</text>`;
      })
      .join('\n  ');

    const xGrid = xScale.ticks
      .filter((v) => v >= xMin - 1e-6 && v <= xMax + 1e-6)
      .map((wl) => {
        const x = sx(wl);
        const gridLine = cfg.showGrid
          ? `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
          : '';
        return `${gridLine}
          <line x1="${x.toFixed(1)}" y1="${(padT + plotH).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(padT + plotH + 5).toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
          <text x="${x.toFixed(1)}" y="${xTickY.toFixed(1)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${Math.round(wl)}</text>`;
      })
      .join('\n  ');

    const pathD = curvePts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.wl).toFixed(2)} ${sy(p.val).toFixed(2)}`)
      .join(' ');
    const areaSvg = cfg.showArea
      ? `<path d="${pathD} L ${sx(xMax).toFixed(2)} ${(padT + plotH).toFixed(2)} L ${sx(xMin).toFixed(2)} ${(padT + plotH).toFixed(2)} Z" fill="url(#area-grad)" clip-path="url(#plot-clip)" />`
      : '';
    const sticksSvg = cfg.showMarkers
      ? states
          .map((s) => {
            const x = sx(s.wavelengthNm);
            const y = sy(s.oscillatorStrength);
            return `<line x1="${x.toFixed(1)}" y1="${(padT + plotH).toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${cfg.accentColor}" stroke-opacity="0.72" stroke-width="1.6" />`;
          })
          .join('\n  ')
      : '';

    const svg = `${chrome.openSvg}
  ${yGrid}
  ${xGrid}
  ${areaSvg}
  ${sticksSvg}
  <path d="${pathD}" fill="none" stroke="${cfg.lineColor}" stroke-width="${cfg.lineWidth}" stroke-linejoin="round" clip-path="url(#plot-clip)" />
  ${chrome.frameLines}
  ${chrome.titleAndLabels}
</svg>`;
    return { svg, layout, suggestedFilename: `${safeBase}_uvvis_spectrum` };
  }

  // ── 4. GIAO NMR Spectrum ──────────────────────────────────────────────
  if (ctx.kind === 'nmr') {
    const shieldings = ctx.dataset.nmrShieldings ?? [];
    const nuc = ctx.nmrNucleus ?? (shieldings.some((s) => s.element === 'H') ? 'H' : 'C');
    const tmsRef = ctx.tmsRef ?? (nuc === 'H' ? 31.88 : 182.4);
    const widthPpm = ctx.nmrWidthPpm ?? 0.15;
    const fwhm = nuc === 'H' ? widthPpm : widthPpm * 10;
    const gamma = Math.max(0.02, fwhm / 2);

    const peaks = shieldings
      .filter((s) => s.element === nuc)
      .map((s) => ({ ...s, shiftPpm: tmsRef - s.isotropicPpm }));
    const shifts = peaks.map((p) => p.shiftPpm);
    const defaultLeft = nuc === 'H' ? 12 : 220;
    const xLeft =
      shifts.length > 0
        ? Math.max(defaultLeft, Math.ceil((Math.max(...shifts) + (nuc === 'H' ? 1 : 15)) / (nuc === 'H' ? 2 : 20)) * (nuc === 'H' ? 2 : 20))
        : defaultLeft;
    const xRight =
      shifts.length > 0 && Math.min(...shifts) < 0
        ? Math.floor((Math.min(...shifts) - (nuc === 'H' ? 0.5 : 10)) / (nuc === 'H' ? 1 : 10)) * (nuc === 'H' ? 1 : 10)
        : 0;

    const samples = 320;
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
    const yScale = computeNiceTicks(0, maxCurve * 1.15, 4);
    const tickStep = nuc === 'H' ? 2 : 20;
    const xTicks: number[] = [];
    for (let ppm = Math.floor(xLeft / tickStep) * tickStep; ppm >= xRight; ppm -= tickStep) {
      xTicks.push(ppm);
    }

    const yLabels = yScale.ticks.map((v) => formatTickValue(v, yScale.step));
    const xLabels = xTicks.map((v) => String(v));
    const layout = computeLayout(cfg, yLabels, xLabels);
    const { padL, padT, plotW, plotH, yTickRightX, xTickY } = layout;

    const sx = (ppm: number) => padL + ((xLeft - ppm) / Math.max(1e-3, xLeft - xRight)) * plotW;
    const sy = (val: number) => padT + plotH - (val / Math.max(1e-9, yScale.max)) * plotH;

    const extraDefs = cfg.showArea
      ? `<linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${cfg.lineColor}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${cfg.lineColor}" stop-opacity="0.01" />
        </linearGradient>`
      : '';
    const chrome = renderChrome(cfg, layout, extraDefs);

    const yGrid = yScale.ticks
      .map((tick, idx) => {
        const y = sy(tick);
        const gridLine = cfg.showGrid
          ? `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
          : '';
        return `${gridLine}
          <line x1="${padL - 5}" y1="${y.toFixed(1)}" x2="${padL}" y2="${y.toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
          <text x="${yTickRightX}" y="${(y + tickFs * 0.35).toFixed(1)}" text-anchor="end" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(yLabels[idx])}</text>`;
      })
      .join('\n  ');

    const xGrid = xTicks
      .map((ppm, idx) => {
        const x = sx(ppm);
        const gridLine = cfg.showGrid
          ? `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
          : '';
        return `${gridLine}
          <line x1="${x.toFixed(1)}" y1="${(padT + plotH).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(padT + plotH + 5).toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
          <text x="${x.toFixed(1)}" y="${xTickY.toFixed(1)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(xLabels[idx])}</text>`;
      })
      .join('\n  ');

    const pathD = curvePts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.ppm).toFixed(2)} ${sy(p.val).toFixed(2)}`)
      .join(' ');
    const areaSvg = cfg.showArea
      ? `<path d="${pathD} L ${sx(xRight).toFixed(2)} ${(padT + plotH).toFixed(2)} L ${sx(xLeft).toFixed(2)} ${(padT + plotH).toFixed(2)} Z" fill="url(#area-grad)" clip-path="url(#plot-clip)" />`
      : '';
    const sticksSvg = cfg.showMarkers
      ? peaks
          .map((p) => {
            const x = sx(p.shiftPpm);
            const y = sy(1);
            return `<line x1="${x.toFixed(1)}" y1="${(padT + plotH).toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${cfg.accentColor}" stroke-opacity="0.6" stroke-width="1.4" />`;
          })
          .join('\n  ')
      : '';

    const svg = `${chrome.openSvg}
  ${yGrid}
  ${xGrid}
  ${areaSvg}
  ${sticksSvg}
  <path d="${pathD}" fill="none" stroke="${cfg.lineColor}" stroke-width="${cfg.lineWidth}" stroke-linejoin="round" clip-path="url(#plot-clip)" />
  ${chrome.frameLines}
  ${chrome.titleAndLabels}
</svg>`;
    return { svg, layout, suggestedFilename: `${safeBase}_${nuc === 'H' ? '1H' : '13C'}_nmr` };
  }

  // ── 5. MO Energy-Level Diagram ────────────────────────────────────────
  if (ctx.kind === 'mo') {
    const basis = ctx.dataset.orbitalBasis;
    const mos = basis?.mos ?? [];
    const homoIdx = basis?.homoIndex ?? mos.reduce((acc, m, i) => (m.occ > 0 ? i : acc), -1);
    const win = ctx.moWindow ?? 6;
    const start = win >= 999 || homoIdx < 0 ? 0 : Math.max(0, homoIdx - win);
    const end = win >= 999 || homoIdx < 0 ? Math.max(0, mos.length - 1) : Math.min(mos.length - 1, homoIdx + 1 + win);

    const slice = mos.slice(start, end + 1).map((mo, localIdx) => {
      const arrIdx = start + localIdx;
      return {
        arrIdx,
        mo,
        eEv: mo.energyHa * HARTREE_TO_EV,
        tag: formatMoTag(arrIdx, basis?.homoIndex),
        isOcc: mo.occ > 0,
        isHomo: arrIdx === homoIdx,
        isLumo: homoIdx >= 0 && arrIdx === homoIdx + 1,
      };
    });

    const es = slice.length > 0 ? slice.map((s) => s.eEv) : [-10, 2];
    const span = Math.max(1.5, Math.max(...es) - Math.min(...es));
    const yScale = computeNiceTicks(Math.min(...es) - span * 0.14, Math.max(...es) + span * 0.14, 5);
    const yLabels = yScale.ticks.map((v) => formatTickValue(v, yScale.step));
    const xLabels = [t(lang, 'moOccupied'), t(lang, 'moVirtual')];
    const layout = computeLayout(cfg, yLabels, xLabels);
    const { padL, padT, plotW, plotH, yTickRightX, xTickY } = layout;

    const sy = (ev: number) =>
      padT + plotH - ((ev - yScale.min) / Math.max(1e-6, yScale.max - yScale.min)) * plotH;

    const layoutCol = (items: typeof slice, centerX: number, maxBarW: number) => {
      const groups: (typeof slice)[] = [];
      for (const item of items) {
        const last = groups[groups.length - 1];
        if (last && Math.abs(last[0].eEv - item.eEv) < 0.22 && last.length < 4) {
          last.push(item);
        } else {
          groups.push([item]);
        }
      }
      const out: Array<(typeof slice)[number] & { x1: number; x2: number; y: number }> = [];
      for (const grp of groups) {
        const gap = 12;
        const w = Math.min(maxBarW, (maxBarW * 1.45 - gap * (grp.length - 1)) / grp.length);
        const totalW = grp.length * w + (grp.length - 1) * gap;
        const left = centerX - totalW / 2;
        grp.forEach((item, gi) => {
          const x1 = left + gi * (w + gap);
          out.push({ ...item, x1, x2: x1 + w, y: sy(item.eEv) });
        });
      }
      return out;
    };

    const occPos = layoutCol(slice.filter((s) => s.isOcc), padL + plotW * 0.28, Math.min(130, plotW * 0.2));
    const virtPos = layoutCol(slice.filter((s) => !s.isOcc), padL + plotW * 0.72, Math.min(130, plotW * 0.2));
    const allLevels = [...occPos, ...virtPos];

    const chrome = renderChrome(cfg, layout);

    const yGrid = yScale.ticks
      .map((tick, idx) => {
        const y = sy(tick);
        const gridLine = cfg.showGrid
          ? `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
          : '';
        return `${gridLine}
          <line x1="${padL - 5}" y1="${y.toFixed(1)}" x2="${padL}" y2="${y.toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
          <text x="${yTickRightX}" y="${(y + tickFs * 0.35).toFixed(1)}" text-anchor="end" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(yLabels[idx])}</text>`;
      })
      .join('\n  ');

    const colHeaders = `
      <text x="${(padL + plotW * 0.28).toFixed(1)}" y="${xTickY.toFixed(1)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${tickFs}" font-weight="600" font-family="${sans}">${escapeXml(t(lang, 'moOccupied'))}</text>
      <text x="${(padL + plotW * 0.72).toFixed(1)}" y="${xTickY.toFixed(1)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${tickFs}" font-weight="600" font-family="${sans}">${escapeXml(t(lang, 'moVirtual'))}</text>`;

    const levelsSvg = allLevels
      .map((lvl) => {
        const col = lvl.isOcc ? cfg.lineColor : cfg.accentColor;
        const dash = lvl.isOcc ? '' : ' stroke-dasharray="6 3"';
        const mid = (lvl.x1 + lvl.x2) / 2;
        const arrow =
          cfg.showMarkers && lvl.isOcc
            ? `<text x="${mid.toFixed(1)}" y="${(lvl.y - 5).toFixed(1)}" text-anchor="middle" fill="${col}" font-size="${tickFs}" font-family="${mono}">${lvl.mo.occ >= 1.5 ? '↑↓' : '↑'}</text>`
            : '';
        const lbl =
          lvl.isHomo || lvl.isLumo
            ? `<text x="${(lvl.isOcc ? lvl.x1 - 8 : lvl.x2 + 8).toFixed(1)}" y="${(lvl.y + tickFs * 0.35).toFixed(1)}" text-anchor="${lvl.isOcc ? 'end' : 'start'}" fill="${col}" font-size="${tickFs}" font-weight="700" font-family="${mono}">${escapeXml(lvl.tag)} (${lvl.eEv.toFixed(2)} eV)</text>`
            : '';
        return `<line x1="${lvl.x1.toFixed(1)}" y1="${lvl.y.toFixed(1)}" x2="${lvl.x2.toFixed(1)}" y2="${lvl.y.toFixed(1)}" stroke="${col}" stroke-width="${lvl.isHomo || lvl.isLumo ? cfg.lineWidth + 1 : cfg.lineWidth}"${dash} />${arrow}${lbl}`;
      })
      .join('\n  ');

    const homoItem = allLevels.find((l) => l.isHomo);
    const lumoItem = allLevels.find((l) => l.isLumo);
    const gapSvg =
      homoItem && lumoItem
        ? `<line x1="${(padL + plotW * 0.5).toFixed(1)}" y1="${homoItem.y.toFixed(1)}" x2="${(padL + plotW * 0.5).toFixed(1)}" y2="${lumoItem.y.toFixed(1)}" stroke="${cfg.textColor}" stroke-opacity="0.45" stroke-dasharray="4 4" stroke-width="1.2" />
           <text x="${(padL + plotW * 0.5).toFixed(1)}" y="${((homoItem.y + lumoItem.y) / 2 + tickFs * 0.35).toFixed(1)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${tickFs}" font-weight="600" font-family="${mono}">ΔE = ${(lumoItem.eEv - homoItem.eEv).toFixed(2)} eV</text>`
        : '';

    const svg = `${chrome.openSvg}
  ${yGrid}
  ${colHeaders}
  ${gapSvg}
  ${levelsSvg}
  ${chrome.frameLines}
  ${chrome.titleAndLabels}
</svg>`;
    return { svg, layout, suggestedFilename: `${safeBase}_mo_levels` };
  }

  // ── 6. Optimization Convergence (log10) ───────────────────────────────
  const steps = ctx.dataset.convergence ?? [];
  const seriesDefs = [
    {
      key: 'maxForce',
      label: t(lang, 'convMaxForce'),
      color: cfg.accentColor,
      vals: steps.map((s) => s.maxForce),
      thresh: steps.find((s) => s.maxForceThresh !== undefined)?.maxForceThresh,
    },
    {
      key: 'rmsForce',
      label: t(lang, 'convRmsForce'),
      color: cfg.lineColor,
      vals: steps.map((s) => s.rmsForce),
      thresh: steps.find((s) => s.rmsForceThresh !== undefined)?.rmsForceThresh,
    },
    {
      key: 'maxDisp',
      label: t(lang, 'convMaxDisp'),
      color: '#10b981',
      vals: steps.map((s) => s.maxDisp),
      thresh: steps.find((s) => s.maxDispThresh !== undefined)?.maxDispThresh,
    },
  ];

  const positives: number[] = [];
  for (const s of seriesDefs) {
    for (const v of s.vals) {
      if (v !== undefined && v > 0) positives.push(v);
    }
    if (s.thresh && s.thresh > 0) positives.push(s.thresh);
  }
  const minLog = positives.length > 0 ? Math.floor(Math.log10(Math.min(...positives))) : -5;
  const maxLog = positives.length > 0 ? Math.ceil(Math.log10(Math.max(...positives))) : -1;
  const spanLog = Math.max(1, maxLog - minLog);
  const yExps: number[] = [];
  for (let exp = minLog; exp <= maxLog; exp += 1) yExps.push(exp);

  const yLabels = yExps.map((e) => `1e${e}`);
  const xStep = steps.length <= 10 ? 1 : Math.ceil((steps.length - 1) / 8);
  const xIndices: number[] = [];
  for (let i = 0; i < steps.length; i += xStep) xIndices.push(i);
  if (steps.length > 0 && xIndices[xIndices.length - 1] !== steps.length - 1) xIndices.push(steps.length - 1);
  const xLabels = xIndices.map((i) => String(steps[i]?.step ?? i + 1));

  // Extra top space for compact horizontal legend above plot
  const layout = computeLayout(cfg, yLabels, xLabels, 24);
  const { padL, padT, plotW, plotH, yTickRightX, xTickY } = layout;

  const sx = (idx: number) =>
    steps.length <= 1 ? padL + plotW * 0.5 : padL + (idx / (steps.length - 1)) * plotW;
  const sy = (val: number) => {
    const lv = Math.log10(Math.max(val, 1e-8));
    const norm = Math.max(0, Math.min(1, (lv - minLog) / spanLog));
    return padT + (1 - norm) * plotH;
  };

  const chrome = renderChrome(cfg, layout);

  const legendY = padT - 10;
  const legendSpacing = Math.min(185, plotW / 3);
  const legendStartX = padL + 6;
  const legendSvg = seriesDefs
    .map((s, idx) => {
      const lx = legendStartX + idx * legendSpacing;
      return `<line x1="${lx.toFixed(1)}" y1="${(legendY - 4).toFixed(1)}" x2="${(lx + 16).toFixed(1)}" y2="${(legendY - 4).toFixed(1)}" stroke="${s.color}" stroke-width="${cfg.lineWidth}" />
        <circle cx="${(lx + 8).toFixed(1)}" cy="${(legendY - 4).toFixed(1)}" r="3" fill="${s.color}" />
        <text x="${(lx + 22).toFixed(1)}" y="${legendY.toFixed(1)}" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${sans}">${escapeXml(s.label)}</text>`;
    })
    .join('\n  ');

  const yGrid = yExps
    .map((exp, idx) => {
      const y = sy(Math.pow(10, exp));
      const gridLine = cfg.showGrid
        ? `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
        : '';
      return `${gridLine}
        <line x1="${padL - 5}" y1="${y.toFixed(1)}" x2="${padL}" y2="${y.toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
        <text x="${yTickRightX}" y="${(y + tickFs * 0.35).toFixed(1)}" text-anchor="end" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(yLabels[idx])}</text>`;
    })
    .join('\n  ');

  const xGrid = xIndices
    .map((stepIdx, idx) => {
      const x = sx(stepIdx);
      const gridLine = cfg.showGrid
        ? `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="${cfg.gridColor}" stroke-width="1" stroke-dasharray="3 3" />`
        : '';
      return `${gridLine}
        <line x1="${x.toFixed(1)}" y1="${(padT + plotH).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(padT + plotH + 5).toFixed(1)}" stroke="${cfg.textColor}" stroke-width="1.2" />
        <text x="${x.toFixed(1)}" y="${xTickY.toFixed(1)}" text-anchor="middle" fill="${cfg.textColor}" font-size="${tickFs}" font-family="${mono}">${escapeXml(xLabels[idx])}</text>`;
    })
    .join('\n  ');

  const threshSvg = seriesDefs
    .map((s) =>
      s.thresh
        ? `<line x1="${padL}" y1="${sy(s.thresh).toFixed(1)}" x2="${padL + plotW}" y2="${sy(s.thresh).toFixed(1)}" stroke="${s.color}" stroke-opacity="0.4" stroke-dasharray="5 4" stroke-width="1.2" />`
        : ''
    )
    .join('\n  ');

  const curvesSvg = seriesDefs
    .map((s) => {
      const pts = s.vals
        .map((v, idx) => (v !== undefined && v > 0 ? `${sx(idx).toFixed(1)},${sy(v).toFixed(1)}` : null))
        .filter((p): p is string => p !== null);
      const poly =
        pts.length >= 2
          ? `<polyline fill="none" stroke="${s.color}" stroke-width="${cfg.lineWidth}" stroke-linejoin="round" stroke-linecap="round" points="${pts.join(' ')}" clip-path="url(#plot-clip)" />`
          : '';
      const dots = cfg.showMarkers
        ? s.vals
            .map((v, idx) =>
              v !== undefined && v > 0
                ? `<circle cx="${sx(idx).toFixed(1)}" cy="${sy(v).toFixed(1)}" r="3.4" fill="${s.color}" />`
                : ''
            )
            .join('')
        : '';
      return `${poly}${dots}`;
    })
    .join('\n  ');

  const svg = `${chrome.openSvg}
  ${legendSvg}
  ${yGrid}
  ${xGrid}
  ${threshSvg}
  ${curvesSvg}
  ${chrome.frameLines}
  ${chrome.titleAndLabels}
</svg>`;
  return { svg, layout, suggestedFilename: `${safeBase}_convergence` };
}

/**
 * Rasterizes an SVG markup string into a high-DPI PNG Blob for direct download.
 */
export function rasterizeSvgToPng(
  svgMarkup: string,
  width: number,
  height: number,
  scale: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('PNG export failed'));
          },
          'image/png',
          1.0
        );
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode SVG for PNG export'));
    };
    img.src = url;
  });
}
