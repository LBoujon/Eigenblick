import type { Atom, ChemDataset, ExcitedState, MolecularOrbital, OrbitalBasis } from '../types';
import { computeOverlapMatrix, symmetricMatrixSqrt } from './gtoIntegrals';
import { formatMoTag, shellBasisCount } from './moEvaluator';

export type ExcitationCharacter = 'LE(A)' | 'LE(B)' | 'CT(A->B)' | 'CT(B->A)' | 'deloc';

export interface FragmentTransitionInput {
  /** 1-based excited state index. */
  state: number;
  energyEv: number;
  /** Transition contributions: hole MO index (0-based), particle MO index (0-based), CI weight (|c|^2), and optional signed amplitude c. */
  pairs: Array<{ holeMoIdx: number; particleMoIdx: number; weight: number; coeff?: number }>;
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

export interface MoFragmentWeightsResult {
  weightsA: number[];
  method: 'lowdin' | 'c2';
}

export interface TheodoreBasisAnalysisResult {
  analysis: TheodoreStateAnalysis[];
  method: 'lowdin' | 'c2';
  /** True when at least one state was evaluated with the coherent signed-amplitude 1TDM formula. */
  coherent1Tdm: boolean;
}

const MAX_LOWDIN_AO = 280;

function finalizeOmegaAnalysis(state: number, energyEv: number, rawAa: number, rawAb: number, rawBa: number, rawBb: number): TheodoreStateAnalysis {
  const sum = rawAa + rawAb + rawBa + rawBb;
  const norm = sum > 1e-12 ? 1 / sum : 0;
  const omega: OmegaMatrix2x2 = {
    aa: Math.max(0, rawAa * norm),
    ab: Math.max(0, rawAb * norm),
    ba: Math.max(0, rawBa * norm),
    bb: Math.max(0, rawBb * norm),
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
    state,
    energyEv,
    omega,
    ctIndex,
    netChargeTransfer,
    pos,
    pr,
    character: classifyOmegaCharacter(omega),
  };
}

function buildBasisFragmentMask(basis: OrbitalBasis, fragmentAAtoms: ReadonlySet<number>): boolean[] {
  const bfIsA: boolean[] = [];
  for (const sh of basis.shells) {
    const count = shellBasisCount(sh);
    const inA = fragmentAAtoms.has(sh.atomIndex);
    for (let k = 0; k < count; k += 1) bfIsA.push(inA);
  }
  return bfIsA;
}

function buildNormalizedMoVectors(
  basis: OrbitalBasis,
  nBf: number,
  atoms?: readonly Atom[],
): { moVectors: Float64Array[]; method: 'lowdin' | 'c2' } {
  if (atoms && atoms.length > 0 && nBf > 0 && nBf <= MAX_LOWDIN_AO) {
    const { nAo, S } = computeOverlapMatrix(basis, atoms as Atom[]);
    if (nAo === nBf) {
      const sHalf = symmetricMatrixSqrt(S, nAo);
      if (sHalf) {
        const moVectors = basis.mos.map((mo: MolecularOrbital) => {
          const vec = new Float64Array(nAo);
          const lim = Math.min(mo.coeffs.length, nAo);
          let norm2 = 0;
          for (let i = 0; i < nAo; i += 1) {
            let cLowdin = 0;
            const rowOff = i * nAo;
            for (let j = 0; j < lim; j += 1) {
              const cj = mo.coeffs[j];
              if (cj !== 0) cLowdin += sHalf[rowOff + j] * cj;
            }
            vec[i] = cLowdin;
            norm2 += cLowdin * cLowdin;
          }
          if (norm2 > 1e-12) {
            const inv = 1 / Math.sqrt(norm2);
            for (let i = 0; i < nAo; i += 1) vec[i] *= inv;
          }
          return vec;
        });
        return { moVectors, method: 'lowdin' };
      }
    }
  }

  const moVectors = basis.mos.map((mo: MolecularOrbital) => {
    const vec = new Float64Array(nBf);
    const lim = Math.min(mo.coeffs.length, nBf);
    let norm2 = 0;
    for (let i = 0; i < lim; i += 1) {
      const ci = mo.coeffs[i];
      vec[i] = ci;
      norm2 += ci * ci;
    }
    if (norm2 > 1e-12) {
      const inv = 1 / Math.sqrt(norm2);
      for (let i = 0; i < lim; i += 1) vec[i] *= inv;
    }
    return vec;
  });
  return { moVectors, method: 'c2' };
}

/**
 * Computes Löwdin-orthogonalized (C' = S^{1/2} C) fragment A weights for every MO
 * when molecular coordinates are supplied and the AO basis size is tractable (<= 280 AOs),
 * falling back cleanly to squared-coefficient (C^2) weights otherwise.
 */
export function computeMoFragmentWeightsDetailed(
  basis: OrbitalBasis,
  fragmentAAtoms: ReadonlySet<number>,
  atoms?: readonly Atom[],
): MoFragmentWeightsResult {
  const bfIsA = buildBasisFragmentMask(basis, fragmentAAtoms);
  const nBf = bfIsA.length;
  const { moVectors, method } = buildNormalizedMoVectors(basis, nBf, atoms);

  const weightsA = moVectors.map((vec) => {
    let wA = 0;
    let wTot = 0;
    for (let i = 0; i < nBf; i += 1) {
      const c2 = vec[i] * vec[i];
      wTot += c2;
      if (bfIsA[i]) wA += c2;
    }
    return wTot > 1e-12 ? wA / wTot : 0.5;
  });

  return { weightsA, method };
}

/**
 * Computes fragment A weight in [0, 1] for every molecular orbital.
 * Uses exact GTO Löwdin (S^{1/2} C) weighting when `atoms` is provided.
 */
export function computeMoFragmentWeights(
  basis: OrbitalBasis,
  fragmentAAtoms: ReadonlySet<number>,
  atoms?: readonly Atom[],
): number[] {
  return computeMoFragmentWeightsDetailed(basis, fragmentAAtoms, atoms).weightsA;
}

/**
 * Builds TheoDORE transition input directly from parsed Gaussian / ORCA excited states
 * that carry MO transition pairs, paired with a loaded OrbitalBasis (.fchk / .molden).
 */
export function buildTheodoreDataFromExcitedStates(
  excitedStates: readonly ExcitedState[],
  basis: OrbitalBasis,
  atoms: readonly Atom[],
): NonNullable<ChemDataset['theodoreData']> | undefined {
  const validStates = excitedStates.filter((es) => es.transitions && es.transitions.length > 0);
  if (validStates.length === 0 || basis.mos.length === 0) return undefined;

  const transitions = validStates.map((es) => ({
    state: es.state,
    energyEv: es.energyEv,
    oscillatorStrength: es.oscillatorStrength,
    pairs: es.transitions!.filter(
      (p) => p.holeMoIdx >= 0 && p.holeMoIdx < basis.mos.length && p.particleMoIdx >= 0 && p.particleMoIdx < basis.mos.length,
    ),
  })).filter((t) => t.pairs.length > 0);

  if (transitions.length === 0) return undefined;

  return {
    defaultFragmentAAtoms: atoms.slice(0, Math.ceil(atoms.length / 2)).map((_, i) => i),
    moLabels: basis.mos.map((_, idx) => formatMoTag(idx, basis.homoIndex, basis.mos)),
    transitions,
  };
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

    return finalizeOmegaAnalysis(tr.state, tr.energyEv, aa, ab, ba, bb);
  });
}

/**
 * Full Plasser 1TDM TheoDORE analysis in the Löwdin-orthogonalized AO basis (S^{1/2} C):
 *   Ω_XY = sum_{mu in X, nu in Y} (D_Lowdin[mu, nu])^2
 *        = sum_{k, l} c_k c_l (u_k ·_X u_l) (v_k ·_Y v_l)
 * Preserves exact phase interference between mixed TD-DFT configurations whenever signed
 * amplitudes `coeff` are present (Gaussian / ORCA logs), falling back cleanly to incoherent
 * |c|^2 pair weights for legacy inputs without signs.
 */
export function analyzeTheodoreWithBasis(
  basis: OrbitalBasis,
  fragmentAAtoms: ReadonlySet<number>,
  transitions: readonly FragmentTransitionInput[],
  atoms?: readonly Atom[],
): TheodoreBasisAnalysisResult {
  const bfIsA = buildBasisFragmentMask(basis, fragmentAAtoms);
  const nBf = bfIsA.length;
  const { moVectors, method } = buildNormalizedMoVectors(basis, nBf, atoms);

  const weightsA = moVectors.map((vec) => {
    let wA = 0;
    let wTot = 0;
    for (let i = 0; i < nBf; i += 1) {
      const c2 = vec[i] * vec[i];
      wTot += c2;
      if (bfIsA[i]) wA += c2;
    }
    return wTot > 1e-12 ? wA / wTot : 0.5;
  });

  let coherent1Tdm = false;
  const analysis = transitions.map((tr) => {
    const validSigned = tr.pairs.filter(
      (p) =>
        p.coeff !== undefined &&
        Number.isFinite(p.coeff) &&
        p.coeff !== 0 &&
        p.holeMoIdx >= 0 &&
        p.holeMoIdx < moVectors.length &&
        p.particleMoIdx >= 0 &&
        p.particleMoIdx < moVectors.length,
    );

    if (nBf > 0 && validSigned.length > 0 && validSigned.length === tr.pairs.length) {
      coherent1Tdm = true;
      let aa = 0;
      let ab = 0;
      let ba = 0;
      let bb = 0;

      for (let k = 0; k < validSigned.length; k += 1) {
        const pk = validSigned[k];
        const ck = pk.coeff!;
        const uk = moVectors[pk.holeMoIdx];
        const vk = moVectors[pk.particleMoIdx];

        for (let l = k; l < validSigned.length; l += 1) {
          const pl = validSigned[l];
          const cl = pl.coeff!;
          const ul = moVectors[pl.holeMoIdx];
          const vl = moVectors[pl.particleMoIdx];
          const sym = k === l ? 1 : 2;
          const cc = sym * ck * cl;

          let hA = 0;
          let hB = 0;
          let eA = 0;
          let eB = 0;
          for (let mu = 0; mu < nBf; mu += 1) {
            const hProd = uk[mu] * ul[mu];
            const eProd = vk[mu] * vl[mu];
            if (bfIsA[mu]) {
              hA += hProd;
              eA += eProd;
            } else {
              hB += hProd;
              eB += eProd;
            }
          }
          aa += cc * hA * eA;
          ab += cc * hA * eB;
          ba += cc * hB * eA;
          bb += cc * hB * eB;
        }
      }

      return finalizeOmegaAnalysis(tr.state, tr.energyEv, aa, ab, ba, bb);
    }

    // Fallback: incoherent |c|^2 MO-pair weighting when signed amplitudes are unavailable
    return analyzeTheodoreTransitions(weightsA, [tr])[0];
  });

  return { analysis, method, coherent1Tdm };
}
