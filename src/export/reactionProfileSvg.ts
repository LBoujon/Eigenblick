import { energyUnitSuffix } from '../chemistry/thermochemistry';
import type { EnergyUnit } from '../types';
import { computeNiceTicks } from './chartSvg';

export interface ReactionProfileState {
  id: string;
  label: string;
  /** Relative energy already in the selected `energyUnit` */
  energy: number;
  /** Reaction coordinate step column (0, 1, 2, ...) */
  stepIndex: number;
  /** Pathway index (0, 1, or 2) */
  pathway: number;
  /** Transition state marker (displays ‡ superscript if enabled) */
  isTs: boolean;
}

export interface ReactionPathwayStyle {
  name: string;
  color: string;
}

export interface ReactionProfileSvgOptions {
  width?: number;
  height?: number;
  title: string;
  yAxisLabel: string;
  xAxisLabel: string;
  energyUnit: EnergyUnit;
  energyMetric: 'G' | 'H' | 'E';
  showValues: boolean;
  showGrid: boolean;
  showLegend: boolean;
  connectorStyle: 'dashed' | 'curved';
  theme: 'light' | 'dark';
  transparentBg: boolean;
  decimals?: number;
}

export const DEFAULT_REACTION_PATHWAYS: ReactionPathwayStyle[] = [
  { name: 'Path A', color: '#4f46e5' },
  { name: 'Path B', color: '#ea580c' },
  { name: 'Path C', color: '#059669' },
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a publication-ready vector SVG reaction energy profile diagram
 * (Reactants -> TS -> Intermediate -> Products) supporting multiple competing pathways.
 */
export function buildReactionProfileSvg(
  states: ReactionProfileState[],
  pathways: ReactionPathwayStyle[],
  options: ReactionProfileSvgOptions
): string {
  const width = options.width ?? 820;
  const height = options.height ?? 440;
  const decimals = options.decimals ?? (options.energyUnit === 'hartree' ? 4 : 1);
  const dark = options.theme === 'dark';

  const bg = dark ? '#11141c' : '#ffffff';
  const ink = dark ? '#eef1f8' : '#111827';
  const muted = dark ? '#9ca3af' : '#4b5563';
  const axisColor = dark ? '#4b5563' : '#374151';
  const gridColor = dark ? '#252b3b' : '#e5e7eb';

  const hasTitle = options.title.trim().length > 0;
  const usedPathways = Array.from(new Set(states.map((s) => s.pathway))).sort((a, b) => a - b);
  const showLegend = options.showLegend && usedPathways.length > 1;

  const padL = 82;
  const padR = 32;
  const padT = (hasTitle ? 48 : 24) + (showLegend ? 22 : 0);
  const padB = options.xAxisLabel.trim() ? 56 : 34;
  const plotW = Math.max(200, width - padL - padR);
  const plotH = Math.max(140, height - padT - padB);

  const validStates = states.filter((s) => Number.isFinite(s.energy));
  const uniqueSteps = Array.from(new Set(validStates.map((s) => s.stepIndex))).sort((a, b) => a - b);
  const numCols = Math.max(1, uniqueSteps.length);

  const energies = validStates.map((s) => s.energy);
  const rawMin = energies.length > 0 ? Math.min(...energies, 0) : 0;
  const rawMax = energies.length > 0 ? Math.max(...energies, 1) : 10;
  const rawSpan = Math.max(1e-4, rawMax - rawMin);
  // Generous vertical headroom for level labels and values
  const yDomainMin = rawMin - rawSpan * 0.16;
  const yDomainMax = rawMax + rawSpan * 0.22;
  const tickInfo = computeNiceTicks(yDomainMin, yDomainMax, 6);
  const yTicks = tickInfo.ticks;
  const yMin = Math.min(yDomainMin, tickInfo.min);
  const yMax = Math.max(yDomainMax, tickInfo.max);
  const ySpan = Math.max(1e-6, yMax - yMin);

  const yOf = (val: number) => padT + (1 - (val - yMin) / ySpan) * plotH;

  const colSpacing = plotW / numCols;
  const levelW = Math.max(28, Math.min(64, colSpacing * 0.44));
  const halfLevel = levelW / 2;

  const colCenter = (stepIdx: number) => {
    const pos = uniqueSteps.indexOf(stepIdx);
    const idx = pos >= 0 ? pos : 0;
    return padL + colSpacing * (idx + 0.5);
  };

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="'DM Sans', system-ui, -apple-system, sans-serif">`
  );

  if (!options.transparentBg) {
    parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${bg}" />`);
  }

  // Title
  if (hasTitle) {
    parts.push(
      `<text x="${(padL + plotW / 2).toFixed(1)}" y="28" text-anchor="middle" fill="${ink}" font-size="16" font-weight="700">${escapeXml(options.title.trim())}</text>`
    );
  }

  // Multi-pathway legend
  if (showLegend) {
    const legY = hasTitle ? 50 : 22;
    const itemW = 112;
    const startX = padL + plotW / 2 - ((usedPathways.length - 1) * itemW) / 2;
    usedPathways.forEach((pIdx, idx) => {
      const style = pathways[pIdx] ?? DEFAULT_REACTION_PATHWAYS[pIdx % DEFAULT_REACTION_PATHWAYS.length];
      const lx = startX + idx * itemW;
      parts.push(
        `<line x1="${(lx - 32).toFixed(1)}" y1="${legY}" x2="${(lx - 10).toFixed(1)}" y2="${legY}" stroke="${escapeXml(style.color)}" stroke-width="3.5" stroke-linecap="round" />`
      );
      parts.push(
        `<text x="${(lx - 4).toFixed(1)}" y="${legY + 4}" text-anchor="start" fill="${ink}" font-size="11.5" font-weight="600">${escapeXml(style.name)}</text>`
      );
    });
  }

  // Horizontal grid lines & Y axis ticks
  for (const tk of yTicks) {
    const y = yOf(tk);
    if (y < padT - 2 || y > padT + plotH + 2) continue;
    if (options.showGrid) {
      parts.push(
        `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="${gridColor}" stroke-width="1" stroke-dasharray="${Math.abs(tk) < 1e-9 ? '' : '3 4'}" />`
      );
    }
    parts.push(
      `<line x1="${padL - 5}" y1="${y.toFixed(1)}" x2="${padL}" y2="${y.toFixed(1)}" stroke="${axisColor}" stroke-width="1.2" />`
    );
    const labelStr = Math.abs(tk) < 1e-9 ? '0' : Number(tk.toFixed(decimals)).toString();
    parts.push(
      `<text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${muted}" font-size="11" font-family="'IBM Plex Mono', monospace">${escapeXml(labelStr)}</text>`
    );
  }

  // Axes (clean L-frame)
  parts.push(
    `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="${axisColor}" stroke-width="1.5" />`
  );
  parts.push(
    `<line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="${axisColor}" stroke-width="1.5" />`
  );

  // Y-axis label (well separated from tick numbers)
  const yLabelText =
    options.yAxisLabel.trim() ||
    `Δ${options.energyMetric} (${energyUnitSuffix(options.energyUnit)})`;
  parts.push(
    `<text x="20" y="${(padT + plotH / 2).toFixed(1)}" text-anchor="middle" fill="${ink}" font-size="12.5" font-weight="600" transform="rotate(-90 20 ${(padT + plotH / 2).toFixed(1)})">${escapeXml(yLabelText)}</text>`
  );

  // X-axis label
  if (options.xAxisLabel.trim()) {
    parts.push(
      `<text x="${(padL + plotW / 2).toFixed(1)}" y="${height - 16}" text-anchor="middle" fill="${ink}" font-size="12.5" font-weight="600">${escapeXml(options.xAxisLabel.trim())}</text>`
    );
  }

  // Connectors per pathway
  for (const pIdx of usedPathways) {
    const style = pathways[pIdx] ?? DEFAULT_REACTION_PATHWAYS[pIdx % DEFAULT_REACTION_PATHWAYS.length];
    const pStates = validStates
      .filter((s) => s.pathway === pIdx)
      .sort((a, b) => a.stepIndex - b.stepIndex);

    for (let i = 0; i < pStates.length - 1; i += 1) {
      const a = pStates[i];
      const b = pStates[i + 1];
      const x1 = colCenter(a.stepIndex) + halfLevel;
      const y1 = yOf(a.energy);
      const x2 = colCenter(b.stepIndex) - halfLevel;
      const y2 = yOf(b.energy);
      if (x2 <= x1 + 1) continue;

      if (options.connectorStyle === 'curved') {
        const cx = (x1 + x2) / 2;
        parts.push(
          `<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx.toFixed(1)} ${y1.toFixed(1)}, ${cx.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${escapeXml(style.color)}" stroke-opacity="0.72" stroke-width="1.8" />`
        );
      } else {
        parts.push(
          `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${escapeXml(style.color)}" stroke-opacity="0.68" stroke-width="1.6" stroke-dasharray="5 4" />`
        );
      }
    }
  }

  // Group states by column to prevent overlapping labels when two pathways share a step
  const byCol = new Map<number, ReactionProfileState[]>();
  for (const s of validStates) {
    const arr = byCol.get(s.stepIndex) ?? [];
    arr.push(s);
    byCol.set(s.stepIndex, arr);
  }

  for (const [, colStates] of byCol.entries()) {
    // Sort top-to-bottom on screen (highest energy first)
    colStates.sort((a, b) => b.energy - a.energy);
    const placedLabelY: number[] = [];

    for (const s of colStates) {
      const style = pathways[s.pathway] ?? DEFAULT_REACTION_PATHWAYS[s.pathway % DEFAULT_REACTION_PATHWAYS.length];
      const cx = colCenter(s.stepIndex);
      const y = yOf(s.energy);

      // Horizontal energy level plateau
      parts.push(
        `<line x1="${(cx - halfLevel).toFixed(1)}" y1="${y.toFixed(1)}" x2="${(cx + halfLevel).toFixed(1)}" y2="${y.toFixed(1)}" stroke="${escapeXml(style.color)}" stroke-width="4.2" stroke-linecap="round" />`
      );

      // Value label above bar, state name below bar (with collision nudge)
      const valText = `${s.energy > 0 ? '+' : ''}${s.energy.toFixed(decimals)}`;
      const nameText = s.isTs && !s.label.includes('‡') ? `${s.label}‡` : s.label;

      let topY = y - 9;
      let botY = y + 16;
      for (const prevY of placedLabelY) {
        if (Math.abs(topY - prevY) < 13) topY = prevY - 13;
        if (Math.abs(botY - prevY) < 13) botY = prevY + 13;
      }

      if (options.showValues) {
        parts.push(
          `<text x="${cx.toFixed(1)}" y="${topY.toFixed(1)}" text-anchor="middle" fill="${escapeXml(style.color)}" font-size="11" font-weight="700" font-family="'IBM Plex Mono', monospace">${escapeXml(valText)}</text>`
        );
        placedLabelY.push(topY);
      }

      parts.push(
        `<text x="${cx.toFixed(1)}" y="${botY.toFixed(1)}" text-anchor="middle" fill="${ink}" font-size="11.5" font-weight="600">${escapeXml(nameText)}</text>`
      );
      placedLabelY.push(botY);
    }
  }

  parts.push('</svg>');
  return parts.join('');
}
