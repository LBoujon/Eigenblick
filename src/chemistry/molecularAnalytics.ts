import { getElement } from './elements';
import type { Atom, Lang } from '../types';

const ELECTRON_MASS = 0.00054858;
const PROTON_MASS = 1.00782503223 - ELECTRON_MASS;
const SODIUM_ION_MASS = 22.989769282 - ELECTRON_MASS;

/** Monoisotopic exact atomic masses (most abundant stable isotope, Da). */
const MONOISOTOPIC_MASS: Record<string, number> = {
  H: 1.00782503223,
  He: 4.00260325413,
  Li: 7.0160034366,
  Be: 9.012183065,
  B: 11.00930536,
  C: 12.0,
  N: 14.00307400443,
  O: 15.99491461957,
  F: 18.99840316273,
  Ne: 19.9924401762,
  Na: 22.989769282,
  Mg: 23.985041697,
  Al: 26.98153853,
  Si: 27.97692653465,
  P: 30.97376199842,
  S: 31.9720711744,
  Cl: 34.968852682,
  Ar: 39.9623831237,
  K: 38.9637064864,
  Ca: 39.962590863,
  Sc: 44.95590828,
  Ti: 47.94794198,
  V: 50.94395704,
  Cr: 51.94050623,
  Mn: 54.93804391,
  Fe: 55.93493633,
  Co: 58.93319429,
  Ni: 57.93534241,
  Cu: 62.92959772,
  Zn: 63.92914201,
  Ga: 68.9255735,
  Ge: 73.921177761,
  As: 74.92159457,
  Se: 79.9165218,
  Br: 78.9183376,
  Kr: 83.9114977282,
  Rb: 84.9117897379,
  Sr: 87.9056125,
  Y: 88.9058403,
  Zr: 89.9046977,
  Nb: 92.906373,
  Mo: 97.90540482,
  Ru: 101.9043441,
  Rh: 102.905498,
  Pd: 105.9034804,
  Ag: 106.9050916,
  Cd: 113.90336509,
  In: 114.903878776,
  Sn: 119.90220163,
  Sb: 120.903812,
  Te: 129.906222748,
  I: 126.9044719,
  Xe: 131.9041550856,
  Cs: 132.905451961,
  Ba: 137.905247,
  La: 138.9063563,
  Ce: 139.9054431,
  W: 183.95093092,
  Re: 186.9557501,
  Os: 191.9614807,
  Ir: 192.9629216,
  Pt: 194.9647917,
  Au: 196.96656879,
  Hg: 201.9706434,
  Pb: 207.9766525,
  Bi: 208.9803991,
};

export interface ElementalEntry {
  element: string;
  count: number;
  percent: number;
}

export interface MolecularAnalytics {
  atomCount: number;
  heavyAtomCount: number;
  molecularWeight: number;
  exactMass: number;
  esiPlusH: number;
  esiPlusNa: number;
  esiMinusH: number;
  elementalComposition: ElementalEntry[];
}

export function getMonoisotopicMass(symbol: string): number {
  const exact = MONOISOTOPIC_MASS[symbol];
  if (exact !== undefined) return exact;
  return getElement(symbol).mass;
}

/**
 * Computes 100% offline analytical properties: average MW, monoisotopic exact mass,
 * common ESI-MS adduct m/z values, and elemental weight percentages (Hill-ordered).
 */
export function computeMolecularAnalytics(atoms: Atom[]): MolecularAnalytics | null {
  if (atoms.length === 0) return null;

  const counts = new Map<string, number>();
  let molecularWeight = 0;
  let exactMass = 0;
  let heavyAtomCount = 0;

  for (const a of atoms) {
    const info = getElement(a.element);
    const sym = info.symbol;
    counts.set(sym, (counts.get(sym) ?? 0) + 1);
    molecularWeight += info.mass;
    exactMass += getMonoisotopicMass(sym);
    if (sym !== 'H') heavyAtomCount += 1;
  }

  // Order keys in Hill notation: C, H, then alphabetical
  const orderedKeys = Array.from(counts.keys()).sort((a, b) => {
    if (a === 'C') return -1;
    if (b === 'C') return 1;
    if (a === 'H') return -1;
    if (b === 'H') return 1;
    return a.localeCompare(b);
  });

  const elementalComposition: ElementalEntry[] = orderedKeys.map((element) => {
    const count = counts.get(element) ?? 0;
    const totalElMass = count * getElement(element).mass;
    const percent = molecularWeight > 0 ? (totalElMass / molecularWeight) * 100 : 0;
    return { element, count, percent };
  });

  return {
    atomCount: atoms.length,
    heavyAtomCount,
    molecularWeight,
    exactMass,
    esiPlusH: exactMass + PROTON_MASS,
    esiPlusNa: exactMass + SODIUM_ION_MASS,
    esiMinusH: Math.max(0, exactMass - PROTON_MASS),
    elementalComposition,
  };
}

/** Formats an experimental-section-ready analytical string for clipboard copy. */
export function formatAnalyticsClipboard(
  formula: string,
  analytics: MolecularAnalytics,
  lang: Lang,
): string {
  const ea = analytics.elementalComposition
    .map((e) => `${e.element}, ${e.percent.toFixed(2)}`)
    .join('; ');
  if (lang === 'es') {
    return [
      formula ? `Fórmula: ${formula}` : null,
      `Peso molecular: ${analytics.molecularWeight.toFixed(2)} g/mol`,
      `Masa exacta: ${analytics.exactMass.toFixed(4)} Da`,
      `ESI-MS m/z: [M+H]+ ${analytics.esiPlusH.toFixed(4)}, [M+Na]+ ${analytics.esiPlusNa.toFixed(4)}, [M-H]- ${analytics.esiMinusH.toFixed(4)}`,
      `Análisis elemental calc. (%): ${ea}`,
    ]
      .filter(Boolean)
      .join(' | ');
  }
  return [
    formula ? `Formula: ${formula}` : null,
    `MW: ${analytics.molecularWeight.toFixed(2)} g/mol`,
    `Exact Mass: ${analytics.exactMass.toFixed(4)} Da`,
    `ESI-MS m/z: [M+H]+ ${analytics.esiPlusH.toFixed(4)}, [M+Na]+ ${analytics.esiPlusNa.toFixed(4)}, [M-H]- ${analytics.esiMinusH.toFixed(4)}`,
    `Anal. Calcd (%): ${ea}`,
  ]
    .filter(Boolean)
    .join(' | ');
}
