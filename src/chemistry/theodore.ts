import type { MolecularOrbital, OrbitalBasis } from '../types';
import { shellBasisCount } from './moEvaluator';

export type ExcitationCharacter = 'LE(A)' | 'LE(B)' | 'CT(A->B)' | 'CT(B->A)' | 'deloc';

export interface FragmentTransitionInput {
  /** 1-based excited state index. */
  state: number;
  energyEv: number;
  /** Transition contributions: hole MO index (0-based), particle MO index (0-based), CI weight (|c|^2). */
  pairs: Array<{ holeMoIdx: number; particleMoIdx: number; weight: number }>;
}

export interface OmegaMatrix2x2 {
  /** Hole on A, electron on A (local excitation on Donor/A). */
  aa: number;
  /** Hole on A, electron on B (charge transfer A -> B). */
  ab: number;
  /** Hole on B, electron on A (charge transfer B -> A). */
  ba: number;
  /** Hole on B, electron on B (local excitation on Acceptor/B). */
  bb: number;
}

export interface TheodoreStateAnalysis {
  state: number;
  energyEv: number;
  omega: OmegaMatrix2x2;
  /** Total charge-transfer character CT = Ω_AB + Ω_BA in [0, 1]. */
  ctIndex: number;
  /** Net transferred charge q_CT = Ω_AB - Ω_BA in [-1, 1] (>0 means A -> B). */
  netChargeTransfer: number;
  /** Mean fragment position POS in [1, 2] (1 = A, 2 = B). */
  pos: number;
  /** Fragment participation ratio PR in [1, 2]. */
  pr: number;
  character: ExcitationCharacter;
}

/**
 * Computes approximate Mulliken/Löwdin-free (squared-coefficient) fragment A weight
 * for every molecular orbital given the set of 0-based atom indices belonging to Fragment A.
 */
export function computeMoFragmentWeights(
  basis: OrbitalBasis,
  fragmentAAtoms: ReadonlySet<number>,
): number[] {
  const bfIsA: boolean[] = [];
  for (const sh of basis.shells) {
    const count = shellBasisCount(sh);
    const inA = fragmentAAtoms.has(sh.atomIndex);
    for (let k = 0; k < count; k += 1) bfIsA.push(inA);
  }
  return basis.mos.map((mo: MolecularOrbital) => {
    let wA = 0;
    let wTot = 0;
    const lim = Math.min(mo.coeffs.length, bfIsA.length);
    for (let i = 0; i < lim; i += 1) {
      const c2 = mo.coeffs[i] * mo.coeffs[i];
      wTot += c2;
      if (bfIsA[i]) wA += c2;
    }
    return wTot > 1e-12 ? wA / wTot : 0.5;
  });
}

/**
 * Classifies a normalized 2x2 charge-transfer matrix Ω into LE(A), LE(B), CT(A->B), CT(B->A), or deloc.
 */
export function classifyOmegaCharacter(omega: OmegaMatrix2x2): ExcitationCharacter {
  const { aa, ab, ba, bb } = omega;
  const ct = ab + ba;
  if (aa >= 0.65) return 'LE(A)';
  if (bb >= 0.65) return 'LE(B)';
  if (ab >= 0.5 && ab > ba + 0.15) return 'CT(A->B)';
  if (ba >= 0.5 && ba > ab + 0.15) return 'CT(B->A)';
  if (ct >= 0.65) return ab >= ba ? 'CT(A->B)' : 'CT(B->A)';
  return 'deloc';
}

/**
 * Performs TheoDORE-style two-fragment (Donor A / Acceptor B) TD-DFT excitation analysis.
 * Produces the normalized 2x2 Ω charge-transfer matrix, CT index, net q_CT, POS, PR, and character.
 */
export function analyzeTheodoreTransitions(
  moWeightsA: readonly number[],
  transitions: readonly FragmentTransitionInput[],
): TheodoreStateAnalysis[] {
  return transitions.map((tr) => {
    let aa = 0;
    let ab = 0;
    let ba = 0;
    let bb = 0;
    let wSum = 0;

    for (const p of tr.pairs) {
      const w = Math.max(0, p.weight);
      if (w <= 0) continue;
      const hA = Math.max(0, Math.min(1, moWeightsA[p.holeMoIdx] ?? 0.5));
      const hB = 1 - hA;
      const eA = Math.max(0, Math.min(1, moWeightsA[p.particleMoIdx] ?? 0.5));
      const eB = 1 - eA;
      aa += w * hA * eA;
      ab += w * hA * eB;
      ba += w * hB * eA;
      bb += w * hB * eB;
      wSum += w;
    }

    const norm = wSum > 1e-12 ? 1 / wSum : 0;
    const omega: OmegaMatrix2x2 = {
      aa: aa * norm,
      ab: ab * norm,
      ba: ba * norm,
      bb: bb * norm,
    };

    const ctIndex = omega.ab + omega.ba;
    const netChargeTransfer = omega.ab - omega.ba;
    const hA_tot = omega.aa + omega.ab;
    const eA_tot = omega.aa + omega.ba;
    const pos = 0.5 * ((1 + (1 - hA_tot)) + (1 + (1 - eA_tot)));

    const prH = 1 / Math.max(1e-12, hA_tot * hA_tot + (1 - hA_tot) * (1 - hA_tot));
    const prE = 1 / Math.max(1e-12, eA_tot * eA_tot + (1 - eA_tot) * (1 - eA_tot));
    const pr = 0.5 * (prH + prE);

    return {
      state: tr.state,
      energyEv: tr.energyEv,
      omega,
      ctIndex,
      netChargeTransfer,
      pos,
      pr,
      character: classifyOmegaCharacter(omega),
    };
  });
}
