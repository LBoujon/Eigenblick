import { computeFormula } from './elements';
import type { ChemDataset, EnergyUnit, Lang } from '../types';

export const HARTREE_TO_KCAL = 627.509474;
export const HARTREE_TO_KJ = 2625.499639;
export const HARTREE_TO_EV = 27.211386245;
/** Boltzmann constant in Hartree / K */
export const KB_HARTREE_PER_K = 3.1668115634556e-6;

export function convertHartreeDelta(deltaHa: number, unit: EnergyUnit): number {
  if (unit === 'kcal') return deltaHa * HARTREE_TO_KCAL;
  if (unit === 'kj') return deltaHa * HARTREE_TO_KJ;
  if (unit === 'ev') return deltaHa * HARTREE_TO_EV;
  return deltaHa;
}

export function energyUnitSuffix(unit: EnergyUnit): string {
  if (unit === 'kcal') return 'kcal/mol';
  if (unit === 'kj') return 'kJ/mol';
  if (unit === 'ev') return 'eV';
  return 'Ha';
}

export interface ComparisonInput {
  id: string;
  name: string;
  dataset: ChemDataset;
}

export interface ComparisonRow {
  id: string;
  name: string;
  formula: string;
  method: string;
  scfEnergy?: number;
  enthalpy?: number;
  gibbsFreeEnergy?: number;
  deltaEHa?: number;
  deltaHHa?: number;
  deltaGHa?: number;
  boltzmannPct?: number;
  boltzmannSource: 'G' | 'E' | 'none';
  imaginaryCount: number;
  /** True when excluded from equilibrium Boltzmann populations (imaginaryCount > 0). */
  excludedFromEquilibrium?: boolean;
  /** Reference temperature (K) at which the log's fixed Gibbs free energy G was evaluated. */
  logTemperatureK?: number;
}

/**
 * Computes relative energies (ΔE, ΔH, ΔG) and equilibrium Boltzmann populations (%)
 * across multiple open tabs / conformers at a given temperature (default 298.15 K).
 *
 * Physical limits:
 * - Structures with `imaginaryCount > 0` (TS / saddle points) are marked `excludedFromEquilibrium: true`
 *   and excluded from equilibrium Boltzmann populations.
 * - When `boltzmannSource` falls back to `'E'` (not all equilibrium structures have G), partial `deltaGHa`
 *   values are omitted (`undefined`) to avoid mixing inconsistent energy references.
 * - When `boltzmannSource === 'G'`, fixed G values parsed from logs are re-weighted at `temperatureK`
 *   without recomputing G(T) from vibrational frequencies (flagged by `analyzeBoltzmannWarnings`).
 */
export function computeBoltzmannComparison(
  items: ComparisonInput[],
  temperatureK = 298.15,
): ComparisonRow[] {
  const T = Number.isFinite(temperatureK) && temperatureK > 1 ? temperatureK : 298.15;
  const kT = KB_HARTREE_PER_K * T;

  const baseRows = items.map(({ id, name, dataset }) => {
    const s = dataset.summary;
    const atoms = dataset.frames[dataset.frames.length - 1]?.atoms ?? [];
    const scf = s.scfEnergy ?? dataset.frames[dataset.frames.length - 1]?.energy;
    const imaginaryCount = s.imaginaryCount ?? dataset.modes.filter((m) => m.frequency < 0).length;
    return {
      id,
      name,
      formula: s.formula || (atoms.length > 0 ? computeFormula(atoms) : '—'),
      method: s.method || '—',
      scfEnergy: scf,
      enthalpy: s.enthalpy,
      gibbsFreeEnergy: s.gibbsFreeEnergy,
      imaginaryCount,
      excludedFromEquilibrium: imaginaryCount > 0,
      logTemperatureK: s.temperatureK,
    };
  });

  const minE = baseRows.reduce<number | undefined>(
    (acc, r) => (r.scfEnergy !== undefined ? (acc === undefined ? r.scfEnergy : Math.min(acc, r.scfEnergy)) : acc),
    undefined,
  );
  const minH = baseRows.reduce<number | undefined>(
    (acc, r) => (r.enthalpy !== undefined ? (acc === undefined ? r.enthalpy : Math.min(acc, r.enthalpy)) : acc),
    undefined,
  );
  const minG = baseRows.reduce<number | undefined>(
    (acc, r) => (r.gibbsFreeEnergy !== undefined ? (acc === undefined ? r.gibbsFreeEnergy : Math.min(acc, r.gibbsFreeEnergy)) : acc),
    undefined,
  );

  // Only true minima (imaginaryCount === 0) participate in equilibrium Boltzmann populations
  const eqActiveRows = baseRows.filter(
    (r) => !r.excludedFromEquilibrium && (r.scfEnergy !== undefined || r.gibbsFreeEnergy !== undefined),
  );
  const allEqHaveG = eqActiveRows.length > 0 && eqActiveRows.every((r) => r.gibbsFreeEnergy !== undefined);
  const eqHasE = eqActiveRows.some((r) => r.scfEnergy !== undefined);
  const boltzSource: 'G' | 'E' | 'none' = allEqHaveG ? 'G' : eqHasE ? 'E' : 'none';

  const boltzMinE = eqActiveRows.reduce<number | undefined>(
    (acc, r) => (r.scfEnergy !== undefined ? (acc === undefined ? r.scfEnergy : Math.min(acc, r.scfEnergy)) : acc),
    undefined,
  );
  const boltzMinG = eqActiveRows.reduce<number | undefined>(
    (acc, r) => (r.gibbsFreeEnergy !== undefined ? (acc === undefined ? r.gibbsFreeEnergy : Math.min(acc, r.gibbsFreeEnergy)) : acc),
    undefined,
  );

  // Avoid mixing partial deltaGHa values when Boltzmann falls back to 'E', without letting
  // excluded non-minima without G suppress deltaGHa on equilibrium minima or requiring scfEnergy.
  const allActiveRows = baseRows.filter((r) => r.scfEnergy !== undefined || r.gibbsFreeEnergy !== undefined);
  const allowDeltaG =
    boltzSource === 'G' ||
    (boltzSource === 'none' && allActiveRows.length > 0 && allActiveRows.every((r) => r.gibbsFreeEnergy !== undefined));

  const weights = baseRows.map((r) => {
    if (r.excludedFromEquilibrium) return 0;
    if (boltzSource === 'G' && r.gibbsFreeEnergy !== undefined && boltzMinG !== undefined) {
      return Math.exp(-(r.gibbsFreeEnergy - boltzMinG) / kT);
    }
    if (boltzSource === 'E' && r.scfEnergy !== undefined && boltzMinE !== undefined) {
      return Math.exp(-(r.scfEnergy - boltzMinE) / kT);
    }
    return 0;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  return baseRows.map((r, idx) => ({
    ...r,
    deltaEHa: r.scfEnergy !== undefined && minE !== undefined ? r.scfEnergy - minE : undefined,
    deltaHHa: r.enthalpy !== undefined && minH !== undefined ? r.enthalpy - minH : undefined,
    deltaGHa: allowDeltaG && r.gibbsFreeEnergy !== undefined && minG !== undefined ? r.gibbsFreeEnergy - minG : undefined,
    boltzmannPct: !r.excludedFromEquilibrium && totalWeight > 0 && weights[idx] > 0 ? (weights[idx] / totalWeight) * 100 : undefined,
    boltzmannSource: boltzSource,
  }));
}

export type BoltzmannWarningCode =
  | 'formula-mismatch'
  | 'method-mismatch'
  | 'gibbs-temp-mismatch'
  | 'imaginary-excluded';

export interface BoltzmannWarning {
  code: BoltzmannWarningCode;
  details: string[];
}

/**
 * Checks physical validity of a multi-structure Boltzmann comparison:
 *  - Formula mismatch (structures are not isomers/conformers)
 *  - Level of theory / method mismatch (energies cannot be subtracted across different functionals/basis sets)
 *  - Temperature mismatch when fixed Gibbs free energies G from logs (at T_log, default 298.15 K)
 *    are re-weighted at a different temperatureK without recomputing G(T)
 *  - Exclusion of non-minimum structures (imaginaryCount > 0) from equilibrium Boltzmann populations
 */
export function analyzeBoltzmannWarnings(
  rows: ComparisonRow[],
  temperatureK = 298.15,
): BoltzmannWarning[] {
  const warnings: BoltzmannWarning[] = [];
  const activeRows = rows.filter((r) => r.scfEnergy !== undefined || r.gibbsFreeEnergy !== undefined);
  if (activeRows.length < 2) return warnings;

  const formulas = Array.from(new Set(activeRows.map((r) => r.formula).filter((f) => f && f !== '—')));
  if (formulas.length > 1) {
    warnings.push({ code: 'formula-mismatch', details: formulas });
  }

  const methods = Array.from(
    new Set(
      activeRows
        .map((r) => r.method.trim().replace(/\s+/g, ' '))
        .filter((m) => m && m !== '—'),
    ),
  );
  if (methods.length > 1) {
    warnings.push({ code: 'method-mismatch', details: methods });
  }

  const usesG = activeRows.some((r) => r.boltzmannSource === 'G');
  if (usesG) {
    const refTemps = activeRows
      .filter((r) => !r.excludedFromEquilibrium && r.gibbsFreeEnergy !== undefined)
      .map((r) => r.logTemperatureK ?? 298.15);
    const hasTempMismatch = refTemps.some((rt) => Math.abs(temperatureK - rt) > 0.5);
    const uniqueRefTemps = Array.from(new Set(refTemps.map((rt) => `${rt.toFixed(2)} K`)));
    if (hasTempMismatch || uniqueRefTemps.length > 1) {
      warnings.push({
        code: 'gibbs-temp-mismatch',
        details: [
          `T = ${temperatureK.toFixed(2)} K`,
          `log G @ ${uniqueRefTemps.join(', ')} (fixed G; G(T) not recomputed)`,
        ],
      });
    }
  }

  const excludedImag = activeRows.filter((r) => r.imaginaryCount > 0);
  if (excludedImag.length > 0) {
    warnings.push({
      code: 'imaginary-excluded',
      details: excludedImag.map((r) => `${r.name} (${r.imaginaryCount} imag)`),
    });
  }

  return warnings;
}

export function formatComparisonCsv(rows: ComparisonRow[], unit: EnergyUnit, temperatureK: number): string {
  const u = energyUnitSuffix(unit);
  const header = `Structure,Formula,Method,E_SCF (Ha),H (Ha),G (Ha),dE (${u}),dH (${u}),dG (${u}),Boltzmann @ ${temperatureK}K (%),Imaginary Freqs`;
  const lines = rows.map((r) => [
    `"${r.name.replace(/"/g, '""')}"`,
    r.formula,
    `"${r.method.replace(/"/g, '""')}"`,
    r.scfEnergy !== undefined ? r.scfEnergy.toFixed(6) : '',
    r.enthalpy !== undefined ? r.enthalpy.toFixed(6) : '',
    r.gibbsFreeEnergy !== undefined ? r.gibbsFreeEnergy.toFixed(6) : '',
    r.deltaEHa !== undefined ? convertHartreeDelta(r.deltaEHa, unit).toFixed(2) : '',
    r.deltaHHa !== undefined ? convertHartreeDelta(r.deltaHHa, unit).toFixed(2) : '',
    r.deltaGHa !== undefined ? convertHartreeDelta(r.deltaGHa, unit).toFixed(2) : '',
    r.boltzmannPct !== undefined ? r.boltzmannPct.toFixed(2) : '',
    String(r.imaginaryCount),
  ].join(','));
  return `${header}\n${lines.join('\n')}\n`;
}

function escapeLatex(s: string): string {
  return s.replace(/([_&#%$])/g, '\\$1');
}

export function formatComparisonLatex(rows: ComparisonRow[], unit: EnergyUnit, temperatureK: number): string {
  const u = energyUnitSuffix(unit);
  const lines: string[] = [
    '\\begin{table}[htbp]',
    '\\centering',
    `\\caption{Relative energies (${u}) and Boltzmann populations at ${temperatureK.toFixed(2)} K.}`,
    '\\begin{tabular}{l l r r r r c}',
    '\\hline',
    `Structure & Method & $E_{\\text{SCF}}$ (Ha) & $\\Delta E$ (${u}) & $\\Delta G$ (${u}) & Pop. (\\%) & $N_{\\text{imag}}$ \\\\`,
    '\\hline',
  ];
  for (const r of rows) {
    const eStr = r.scfEnergy !== undefined ? r.scfEnergy.toFixed(6) : '--';
    const dEStr = r.deltaEHa !== undefined ? convertHartreeDelta(r.deltaEHa, unit).toFixed(2) : '--';
    const dGStr = r.deltaGHa !== undefined ? convertHartreeDelta(r.deltaGHa, unit).toFixed(2) : '--';
    const pStr = r.boltzmannPct !== undefined ? r.boltzmannPct.toFixed(1) : '--';
    lines.push(
      `${escapeLatex(r.name)} & ${escapeLatex(r.method)} & ${eStr} & ${dEStr} & ${dGStr} & ${pStr} & ${r.imaginaryCount} \\\\`,
    );
  }
  lines.push('\\hline', '\\end{tabular}', '\\end{table}', '');
  return lines.join('\n');
}

/**
 * Formats a publication-ready Supporting Information (SI) block with energies,
 * thermochemistry, imaginary frequencies, and Cartesian coordinates.
 */
export function formatSupportingInformation(
  dataset: ChemDataset,
  format: 'markdown' | 'latex',
  lang: Lang,
): string {
  const s = dataset.summary;
  const frame = dataset.frames[dataset.frames.length - 1];
  const atoms = frame?.atoms ?? [];
  const formula = s.formula || (atoms.length > 0 ? computeFormula(atoms) : '—');
  const scf = s.scfEnergy ?? frame?.energy;
  const imagModes = dataset.modes.filter((m) => m.frequency < 0);
  const imagSummary = imagModes.length === 0
    ? (lang === 'es' ? '0 (mínimo estacionario)' : '0 (stationary minimum)')
    : `${imagModes.length} (${imagModes.map((m) => `${m.frequency.toFixed(1)} cm⁻¹`).join(', ')})`;

  const xyzLines = atoms.map(
    (a) => `${a.element.padEnd(2)}  ${a.x.toFixed(6).padStart(11)}  ${a.y.toFixed(6).padStart(11)}  ${a.z.toFixed(6).padStart(11)}`,
  );

  if (format === 'latex') {
    const lines: string[] = [
      `\\subsection*{${escapeLatex(dataset.name)} (${escapeLatex(formula)})}`,
      '\\begin{itemize}',
      s.method ? `  \\item Level of theory: \\texttt{${escapeLatex(s.method)}}` : '',
      s.charge !== undefined ? `  \\item Charge / Multiplicity: ${s.charge} / ${s.multiplicity ?? 1}` : '',
      scf !== undefined ? `  \\item Electronic Energy ($E_{\\text{SCF}}$): ${scf.toFixed(6)} Hartree` : '',
      s.zpe !== undefined ? `  \\item Zero-Point Correction (ZPE): ${s.zpe.toFixed(6)} Hartree` : '',
      s.thermalEnergy !== undefined ? `  \\item Thermal Energy ($U$): ${s.thermalEnergy.toFixed(6)} Hartree` : '',
      s.enthalpy !== undefined ? `  \\item Enthalpy ($H$): ${s.enthalpy.toFixed(6)} Hartree` : '',
      s.gibbsFreeEnergy !== undefined ? `  \\item Gibbs Free Energy ($G$): ${s.gibbsFreeEnergy.toFixed(6)} Hartree` : '',
      s.entropyCalMolK !== undefined ? `  \\item Entropy ($S$): ${s.entropyCalMolK.toFixed(2)} cal mol$^{-1}$ K$^{-1}$` : '',
      `  \\item Imaginary Frequencies: ${imagModes.length === 0 ? '0' : imagModes.map((m) => `${m.frequency.toFixed(1)}~cm$^{-1}$`).join(', ')}`,
      '\\end{itemize}',
      '\\begin{verbatim}',
      `${atoms.length}`,
      `${dataset.name}`,
      ...xyzLines,
      '\\end{verbatim}',
      '',
    ].filter(Boolean);
    return lines.join('\n');
  }

  const lines: string[] = [
    `### ${dataset.name} (${formula})`,
    s.method ? `- **${lang === 'es' ? 'Método' : 'Method'}:** ${s.method}` : '',
    s.charge !== undefined ? `- **${lang === 'es' ? 'Carga / Multiplicidad' : 'Charge / Multiplicity'}:** ${s.charge} / ${s.multiplicity ?? 1}` : '',
    scf !== undefined ? `- **E(SCF):** ${scf.toFixed(6)} Hartree` : '',
    s.zpe !== undefined ? `- **ZPE:** ${s.zpe.toFixed(6)} Hartree` : '',
    s.thermalEnergy !== undefined ? `- **Thermal Energy (U):** ${s.thermalEnergy.toFixed(6)} Hartree` : '',
    s.enthalpy !== undefined ? `- **Enthalpy (H):** ${s.enthalpy.toFixed(6)} Hartree` : '',
    s.gibbsFreeEnergy !== undefined ? `- **Gibbs Free Energy (G):** ${s.gibbsFreeEnergy.toFixed(6)} Hartree` : '',
    s.entropyCalMolK !== undefined ? `- **Entropy (S):** ${s.entropyCalMolK.toFixed(2)} cal/(mol·K)` : '',
    `- **${lang === 'es' ? 'Frecuencias imaginarias' : 'Imaginary frequencies'}:** ${imagSummary}`,
    '',
    '```xyz',
    String(atoms.length),
    dataset.name,
    ...xyzLines,
    '```',
    '',
  ].filter((l) => l !== '');
  return lines.join('\n');
}
