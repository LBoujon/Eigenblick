import type { Atom, ChemDataset, ExcitedState, MolecularOrbital, OrbitalBasis } from '../types';
import { computeOverlapMatrix, symmetricMatrixSqrt } from './gtoIntegrals';
import { formatMoTag, shellBasisCount } from './moEvaluator';

export type ExcitationCharacter =
  | 'LE(A)'
  | 'LE(B)'
  | 'CT(A->B)'
  | 'CT(B->A)'
  | 'deloc'
  | `LE(${string})`
  | `CT(${string}->${string})`;

export const DEFAULT_FRAGMENT_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export const MAX_THEODORE_FRAGMENTS = 6;
export const MAX_LOWDIN_AO = 600;

export interface FragmentTransitionInput {
  /** 1-based excited state index. */
  state: number;
  energyEv: number;
  /** Transition contributions: hole MO index (0-based), particle MO index (0-based), CI weight (|c|^2), optional signed amplitude c (= X + Y), and optional spin channel. */
  pairs: Array<{
    holeMoIdx: number;
    particleMoIdx: number;
    weight: number;
    coeff?: number;
    deexcitationCoeff?: number;
    spin?: 'Alpha' | 'Beta';
  }>;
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
  /** Normalized 2x2 Ω block (exact for N=2; A vs rest summary for N>2) kept for full backward compatibility. */
  omega: OmegaMatrix2x2;
  /** Full normalized N×N fragment charge-transfer matrix Ω_{XY} (row X = hole, col Y = electron, Σ Ω_{XY} = 1). */
  omegaMatrix: number[][];
  /** Number of fragments N (2 <= N <= 6). */
  fragmentCount: number;
  /** Total charge-transfer character CT = 1 - Σ_X Ω_{XX} in [0, 1]. */
  ctIndex: number;
  /** Net transferred charge q_CT = Ω_AB - Ω_BA for N=2 (or Σ_{Y>X}(Ω_{XY} - Ω_{YX}) in general). */
  netChargeTransfer: number;
  /** Mean fragment position POS = 0.5 * (POS_i + POS_f) in [1, N] (Plasser, J. Chem. Phys. 2012, 137, 22A514). */
  pos: number;
  /** Mean hole fragment position POS_i in [1, N]. */
  posH: number;
  /** Mean electron fragment position POS_f in [1, N]. */
  posE: number;
  /** Fragment participation ratio PR = 0.5 * (PR_i + PR_f) in [1, N] (Plasser, J. Chem. Phys. 2012, 137, 22A514). */
  pr: number;
  /** Hole fragment participation ratio PR_i = 1 / Σ_X q_h(X)² in [1, N]. */
  prH: number;
  /** Electron fragment participation ratio PR_f = 1 / Σ_Y q_e(Y)² in [1, N]. */
  prE: number;
  /** Electron–hole coherence parameter COH = PR_HE / PR (Plasser & Lischka, J. Chem. Theory Comput. 2012, 8, 2777). */
  coh: number;
  /** Order-independent net charge change per fragment Δq_X = Σ_Y (Ω_{XY} - Ω_{YX}) = q_h(X) - q_e(X); sums to 0. */
  deltaQ: number[];
  character: ExcitationCharacter;
}

export type TheodoreFallbackReason = 'ao-limit' | 'no-atoms' | 'overlap-mismatch' | 'sqrt-failed';

export interface MoFragmentWeightsResult {
  weightsA: number[];
  method: 'lowdin' | 'c2';
}

export interface PreparedTheodoreMoVectors {
  moVectors: Float64Array[];
  method: 'lowdin' | 'c2';
  fallbackReason?: TheodoreFallbackReason;
  nBf: number;
}

export interface TheodoreBasisAnalysisResult {
  analysis: TheodoreStateAnalysis[];
  method: 'lowdin' | 'c2';
  fallbackReason?: TheodoreFallbackReason;
  /** True when at least one state was evaluated with the coherent signed-amplitude 1TDM formula. */
  coherent1Tdm: boolean;
  /** Number of fragments N used in the Ω matrix. */
  fragmentCount: number;
  /** Fragment labels corresponding to matrix rows/columns 0..N-1. */
  fragmentLabels: string[];
  /** Non-fatal warnings (e.g. out-of-range MO transition pairs, invalid fragmentPartition entries, or approximate RPA fallback). */
  warnings?: string[];
}

/** Formats an excited state tag respecting triplet multiplicity (e.g. T1 instead of S2). */
export function formatExcitedStateTag(
  es: Pick<ExcitedState, 'state' | 'label' | 'multiplicity'>,
): string {
  const trimmed = es.label?.trim();
  if (trimmed && /^T\d+$/i.test(trimmed)) return trimmed.toUpperCase();
  if (es.multiplicity === 'triplet') return `T${es.state}`;
  return `S${es.state}`;
}

function resolveFragmentLabels(nFrags: number, customLabels?: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < nFrags; i += 1) {
    out.push(customLabels?.[i] || DEFAULT_FRAGMENT_LABELS[i] || `F${i + 1}`);
  }
  return out;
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
 * Classifies a general N×N normalized charge-transfer matrix Ω into LE(X), CT(X->Y), or deloc.
 */
export function classifyOmegaMatrixCharacter(
  omegaMatrix: readonly (readonly number[])[],
  labels?: readonly string[],
): ExcitationCharacter {
  const n = omegaMatrix.length;
  const fragLabels = resolveFragmentLabels(n, labels);
  if (n === 2 && fragLabels[0] === 'A' && fragLabels[1] === 'B') {
    return classifyOmegaCharacter({
      aa: omegaMatrix[0][0] ?? 0,
      ab: omegaMatrix[0][1] ?? 0,
      ba: omegaMatrix[1][0] ?? 0,
      bb: omegaMatrix[1][1] ?? 0,
    });
  }

  let bestDiagVal = -1;
  let bestDiagIdx = 0;
  let diagSum = 0;
  let bestOffVal = -1;
  let bestOffX = 0;
  let bestOffY = 1;

  for (let x = 0; x < n; x += 1) {
    const d = omegaMatrix[x]?.[x] ?? 0;
    diagSum += d;
    if (d > bestDiagVal) {
      bestDiagVal = d;
      bestDiagIdx = x;
    }
    for (let y = 0; y < n; y += 1) {
      if (x === y) continue;
      const v = omegaMatrix[x]?.[y] ?? 0;
      if (v > bestOffVal) {
        bestOffVal = v;
        bestOffX = x;
        bestOffY = y;
      }
    }
  }

  const ct = Math.max(0, 1 - diagSum);
  if (bestDiagVal >= 0.65) return `LE(${fragLabels[bestDiagIdx]})`;
  const revOff = omegaMatrix[bestOffY]?.[bestOffX] ?? 0;
  if (bestOffVal >= 0.5 && bestOffVal > revOff + 0.15) {
    return `CT(${fragLabels[bestOffX]}->${fragLabels[bestOffY]})`;
  }
  if (ct >= 0.65 && bestOffVal > 0) {
    return `CT(${fragLabels[bestOffX]}->${fragLabels[bestOffY]})`;
  }
  return 'deloc';
}

function finalizeGeneralOmegaAnalysis(
  state: number,
  energyEv: number,
  rawOmega: Float64Array,
  nFrags: number,
  labels?: readonly string[],
): TheodoreStateAnalysis {
  let sum = 0;
  for (let i = 0; i < rawOmega.length; i += 1) {
    if (rawOmega[i] > 0) sum += rawOmega[i];
  }
  const norm = sum > 1e-12 ? 1 / sum : 0;

  const omegaMatrix: number[][] = Array.from({ length: nFrags }, (_, x) =>
    Array.from({ length: nFrags }, (_, y) => Math.max(0, rawOmega[x * nFrags + y] * norm)),
  );

  // 2x2 projection (exact for N=2; fragment 0 vs rest for N>2)
  let aa = omegaMatrix[0]?.[0] ?? 0;
  let ab = 0;
  let ba = 0;
  let bb = 0;
  for (let y = 1; y < nFrags; y += 1) ab += omegaMatrix[0]?.[y] ?? 0;
  for (let x = 1; x < nFrags; x += 1) ba += omegaMatrix[x]?.[0] ?? 0;
  for (let x = 1; x < nFrags; x += 1) {
    for (let y = 1; y < nFrags; y += 1) bb += omegaMatrix[x]?.[y] ?? 0;
  }
  const omega: OmegaMatrix2x2 = { aa, ab, ba, bb };

  // General Plasser (J. Chem. Phys. 2012, 137, 22A514) descriptors
  let diagSum = 0;
  let netChargeTransfer = 0;
  const hFrag = new Float64Array(nFrags);
  const eFrag = new Float64Array(nFrags);
  for (let x = 0; x < nFrags; x += 1) {
    diagSum += omegaMatrix[x][x];
    for (let y = 0; y < nFrags; y += 1) {
      const val = omegaMatrix[x][y];
      hFrag[x] += val;
      eFrag[y] += val;
      if (y > x) {
        // Exact for N=2 (Ω_AB - Ω_BA); depends on fragment ordering for N>=3.
        netChargeTransfer += val - omegaMatrix[y][x];
      }
    }
  }

  const ctIndex = Math.max(0, Math.min(1, 1 - diagSum));

  let posI = 0;
  let posF = 0;
  let sumH2 = 0;
  let sumE2 = 0;
  let sumOmega2 = 0;
  const deltaQ = new Array<number>(nFrags);
  for (let x = 0; x < nFrags; x += 1) {
    posI += (x + 1) * hFrag[x];
    posF += (x + 1) * eFrag[x];
    sumH2 += hFrag[x] * hFrag[x];
    sumE2 += eFrag[x] * eFrag[x];
    deltaQ[x] = hFrag[x] - eFrag[x];
    for (let y = 0; y < nFrags; y += 1) {
      const val = omegaMatrix[x][y];
      sumOmega2 += val * val;
    }
  }
  const posH = sum > 1e-12 ? posI : 1;
  const posE = sum > 1e-12 ? posF : 1;
  const pos = 0.5 * (posH + posE);
  const prH = sumH2 > 1e-12 ? 1 / sumH2 : 1;
  const prE = sumE2 > 1e-12 ? 1 / sumE2 : 1;
  const pr = 0.5 * (prH + prE);
  const prHe = sumOmega2 > 1e-12 ? 1 / sumOmega2 : 1;
  const coh = sum > 1e-12 && pr > 1e-12 ? prHe / pr : 1;

  return {
    state,
    energyEv,
    omega,
    omegaMatrix,
    fragmentCount: nFrags,
    ctIndex,
    netChargeTransfer,
    pos,
    posH,
    posE,
    pr,
    prH,
    prE,
    coh,
    deltaQ,
    character: classifyOmegaMatrixCharacter(omegaMatrix, labels),
  };
}

function resolveBasisFragmentMap(
  basis: OrbitalBasis,
  fragmentPartition: ReadonlySet<number> | readonly number[],
  atoms?: readonly Atom[],
): { bfFrag: Uint8Array; nFrags: number; warnings: string[] } {
  const warnings: string[] = [];
  const isSet = fragmentPartition instanceof Set;
  let nFrags = 2;
  if (isSet) {
    let invalidSetEntries = 0;
    for (const atomIdx of fragmentPartition as ReadonlySet<number>) {
      if (
        !Number.isInteger(atomIdx) ||
        atomIdx < 0 ||
        (atoms && atoms.length > 0 && atomIdx >= atoms.length)
      ) {
        invalidSetEntries += 1;
      }
    }
    if (invalidSetEntries > 0) {
      warnings.push(
        `fragmentPartition contains ${invalidSetEntries} out-of-range atom index(es).`,
      );
    }
  } else {
    const arr = fragmentPartition as readonly number[];
    let maxId = 1;
    let invalidFragIds = 0;
    for (let i = 0; i < arr.length; i += 1) {
      const raw = arr[i];
      if (!Number.isFinite(raw) || raw < 0 || Math.trunc(raw) >= MAX_THEODORE_FRAGMENTS) {
        invalidFragIds += 1;
      } else {
        const fid = Math.trunc(raw);
        if (fid > maxId) maxId = fid;
      }
    }
    if (invalidFragIds > 0) {
      warnings.push(
        `fragmentPartition contains ${invalidFragIds} invalid/out-of-range fragment ID(s) (clamped to 0..${MAX_THEODORE_FRAGMENTS - 1}).`,
      );
    }
    nFrags = Math.max(2, Math.min(MAX_THEODORE_FRAGMENTS, maxId + 1));
  }

  let totalBf = 0;
  for (const sh of basis.shells) totalBf += shellBasisCount(sh);
  const bfFrag = new Uint8Array(totalBf);
  let cursor = 0;
  let missingAtomMappings = 0;
  for (const sh of basis.shells) {
    const count = shellBasisCount(sh);
    let fid: number;
    if (isSet) {
      fid = (fragmentPartition as ReadonlySet<number>).has(sh.atomIndex) ? 0 : 1;
    } else {
      const arr = fragmentPartition as readonly number[];
      if (sh.atomIndex < 0 || sh.atomIndex >= arr.length) {
        missingAtomMappings += 1;
        fid = 0;
      } else {
        const raw = arr[sh.atomIndex];
        fid = Number.isFinite(raw) ? Math.max(0, Math.min(nFrags - 1, Math.trunc(raw))) : 0;
      }
    }
    for (let k = 0; k < count; k += 1) bfFrag[cursor++] = fid;
  }
  if (missingAtomMappings > 0) {
    warnings.push(
      `fragmentPartition is shorter than the basis atom indices (${missingAtomMappings} shell(s) defaulted to fragment 0).`,
    );
  }
  return { bfFrag, nFrags, warnings };
}

/**
 * Computes Löwdin-orthogonalized (C' = S^{1/2} C) normalized MO vectors up to MAX_LOWDIN_AO (600 AOs),
 * falling back cleanly to normalized C^2 vectors when coordinates are unavailable or nBf > MAX_LOWDIN_AO.
 * Can be precomputed and cached per (dataset, basis) in a Web Worker so re-partitioning fragments is instant.
 */
export function prepareTheodoreMoVectors(
  basis: OrbitalBasis,
  atoms?: readonly Atom[],
): PreparedTheodoreMoVectors {
  let nBf = 0;
  for (const sh of basis.shells) nBf += shellBasisCount(sh);

  let fallbackReason: TheodoreFallbackReason | undefined;
  if (!atoms || atoms.length === 0) {
    fallbackReason = 'no-atoms';
  } else if (nBf > MAX_LOWDIN_AO) {
    fallbackReason = 'ao-limit';
  } else if (nBf > 0) {
    const { nAo, S } = computeOverlapMatrix(basis, atoms as Atom[]);
    if (nAo !== nBf) {
      fallbackReason = 'overlap-mismatch';
    } else {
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
        return { moVectors, method: 'lowdin', nBf };
      }
      fallbackReason = 'sqrt-failed';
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
  return { moVectors, method: 'c2', ...(fallbackReason ? { fallbackReason } : {}), nBf };
}

/**
 * Computes Löwdin-orthogonalized (C' = S^{1/2} C) fragment A weights for every MO
 * when molecular coordinates are supplied and the AO basis size is tractable (<= MAX_LOWDIN_AO),
 * falling back cleanly to squared-coefficient (C^2) weights otherwise.
 */
export function computeMoFragmentWeightsDetailed(
  basis: OrbitalBasis,
  fragmentAAtoms: ReadonlySet<number>,
  atoms?: readonly Atom[],
): MoFragmentWeightsResult {
  const { bfFrag } = resolveBasisFragmentMap(basis, fragmentAAtoms);
  const nBf = bfFrag.length;
  const { moVectors, method } = prepareTheodoreMoVectors(basis, atoms);

  const weightsA = moVectors.map((vec) => {
    let wA = 0;
    let wTot = 0;
    for (let i = 0; i < nBf; i += 1) {
      const c2 = vec[i] * vec[i];
      wTot += c2;
      if (bfFrag[i] === 0) wA += c2;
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

function hasBetaOrbitals(mos: readonly MolecularOrbital[]): boolean {
  for (let i = 0; i < mos.length; i += 1) {
    if (mos[i].spin === 'Beta') return true;
  }
  return false;
}

/**
 * Resolves a spin-specific 0-based MO index (e.g. Alpha or Beta MO #k from a Gaussian/ORCA UHF/UKS log)
 * into the flat `basis.mos` array index. Supports both contiguous [Alpha..., Beta...] and interleaved
 * [A0, B0, A1, B1, ...] orbital layouts. If the basis is restricted (no Beta MOs), returns the raw index.
 */
export function resolveSpinMoIndex(
  rawMoIdx: number,
  spin: 'Alpha' | 'Beta' | undefined,
  mos: readonly MolecularOrbital[],
  _betaOffset?: number,
): number {
  if (!Number.isInteger(rawMoIdx) || rawMoIdx < 0) return -1;
  if (!spin) return rawMoIdx;

  const isUnrestricted = hasBetaOrbitals(mos);
  if (!isUnrestricted) return rawMoIdx;

  let seen = 0;
  for (let i = 0; i < mos.length; i += 1) {
    const moSpin = mos[i].spin ?? 'Alpha';
    if (moSpin === spin) {
      if (seen === rawMoIdx) return i;
      seen += 1;
    }
  }
  // Backward compatibility for legacy/serialized flat Beta indices (>= nBeta) in contiguous [Alpha, Beta] bases
  if (spin === 'Beta' && rawMoIdx < mos.length && mos[rawMoIdx]?.spin === 'Beta') {
    return rawMoIdx;
  }
  return -1;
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

  const isUnrestricted = hasBetaOrbitals(basis.mos);
  const transitions = validStates.map((es) => ({
    state: es.state,
    energyEv: es.energyEv,
    oscillatorStrength: es.oscillatorStrength,
    pairs: es.transitions!
      .map((p) => {
        const holeMoIdx = resolveSpinMoIndex(p.holeMoIdx, p.spin, basis.mos);
        const particleMoIdx = resolveSpinMoIndex(p.particleMoIdx, p.spin, basis.mos);
        // Once resolved to flat basis.mos indices in an unrestricted basis, omit `spin` so
        // downstream analyzeTheodoreWithBasis does not re-apply spin-local indexing (spinChannel
        // is still recovered from basis.mos[holeMoIdx].spin).
        if (isUnrestricted) {
          const { spin: _omitSpin, ...rest } = p;
          return { ...rest, holeMoIdx, particleMoIdx };
        }
        return { ...p, holeMoIdx, particleMoIdx };
      })
      .filter(
        (p) =>
          p.holeMoIdx >= 0 &&
          p.holeMoIdx < basis.mos.length &&
          p.particleMoIdx >= 0 &&
          p.particleMoIdx < basis.mos.length,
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
 * Performs TheoDORE-style two-fragment (Donor A / Acceptor B) TD-DFT excitation analysis.
 * Produces the normalized 2x2 Ω charge-transfer matrix, CT index, net q_CT, POS, PR, and character.
 */
export function analyzeTheodoreTransitions(
  moWeightsA: readonly number[],
  transitions: readonly FragmentTransitionInput[],
): TheodoreStateAnalysis[] {
  const raw = new Float64Array(4);
  return transitions.map((tr) => {
    raw.fill(0);
    for (const p of tr.pairs) {
      const w = Math.max(0, p.weight);
      if (w <= 0) continue;
      const hA = Math.max(0, Math.min(1, moWeightsA[p.holeMoIdx] ?? 0.5));
      const hB = 1 - hA;
      const eA = Math.max(0, Math.min(1, moWeightsA[p.particleMoIdx] ?? 0.5));
      const eB = 1 - eA;
      raw[0] += w * hA * eA;
      raw[1] += w * hA * eB;
      raw[2] += w * hB * eA;
      raw[3] += w * hB * eB;
    }

    return finalizeGeneralOmegaAnalysis(tr.state, tr.energyEv, raw, 2);
  });
}

/**
 * Full Plasser 1TDM TheoDORE analysis in the Löwdin-orthogonalized AO basis (S^{1/2} C)
 * supporting arbitrary N-fragment partitions (2 <= N <= 6) as well as legacy 2-fragment Sets:
 *   Ω_XY = sum_{mu in X, nu in Y} (D_Lowdin[mu, nu])^2
 *        = sum_{k, l} c_k c_l (u_k ·_X u_l) (v_k ·_Y v_l)
 * Preserves exact phase interference between mixed TD-DFT configurations whenever signed
 * amplitudes `coeff` (= X + Y) are present, falling back cleanly to incoherent |c|^2 pair weights otherwise.
 */
export function analyzeTheodoreWithBasis(
  basis: OrbitalBasis,
  fragmentPartition: ReadonlySet<number> | readonly number[],
  transitions: readonly FragmentTransitionInput[],
  atoms?: readonly Atom[],
  precomputed?: PreparedTheodoreMoVectors,
  fragmentLabels?: readonly string[],
): TheodoreBasisAnalysisResult {
  const { bfFrag, nFrags, warnings } = resolveBasisFragmentMap(basis, fragmentPartition, atoms);
  const nBf = bfFrag.length;
  const resolvedLabels = resolveFragmentLabels(nFrags, fragmentLabels);
  const prepared = precomputed && precomputed.nBf === nBf
    ? precomputed
    : prepareTheodoreMoVectors(basis, atoms);
  const { moVectors, method } = prepared;

  // Per-MO fragment weights (for incoherent fallback when signed amplitudes are unavailable)
  const moFragWeights: Float64Array[] = moVectors.map((vec) => {
    const w = new Float64Array(nFrags);
    let wTot = 0;
    for (let i = 0; i < nBf; i += 1) {
      const c2 = vec[i] * vec[i];
      wTot += c2;
      w[bfFrag[i]] += c2;
    }
    if (wTot > 1e-12) {
      const inv = 1 / wTot;
      for (let f = 0; f < nFrags; f += 1) w[f] *= inv;
    } else {
      const uniform = 1 / nFrags;
      for (let f = 0; f < nFrags; f += 1) w[f] = uniform;
    }
    return w;
  });

  const rawOmega = new Float64Array(nFrags * nFrags);
  const hDot = new Float64Array(nFrags);
  const eDot = new Float64Array(nFrags);

  let coherent1Tdm = false;
  const analysis = transitions.map((tr) => {
    rawOmega.fill(0);
    let outOfRangeCount = 0;
    const resolvedPairs = tr.pairs.map((p) => {
      const holeIdx = resolveSpinMoIndex(p.holeMoIdx, p.spin, basis.mos);
      const partIdx = resolveSpinMoIndex(p.particleMoIdx, p.spin, basis.mos);
      if (
        holeIdx < 0 ||
        holeIdx >= moVectors.length ||
        partIdx < 0 ||
        partIdx >= moVectors.length
      ) {
        outOfRangeCount += 1;
      }
      const spinChannel = p.spin ?? basis.mos[holeIdx]?.spin ?? 'Alpha';
      // If a caller provides only deexcitationCoeff (Y) without coeff, use it as signed amplitude
      const effectiveCoeff =
        p.coeff !== undefined && Number.isFinite(p.coeff)
          ? p.coeff
          : p.deexcitationCoeff !== undefined && Number.isFinite(p.deexcitationCoeff) && p.weight <= 0
            ? p.deexcitationCoeff
            : undefined;
      return { ...p, holeMoIdx: holeIdx, particleMoIdx: partIdx, spinChannel, effectiveCoeff };
    });

    if (outOfRangeCount > 0) {
      warnings.push(
        `State ${tr.state}: ${outOfRangeCount} transition pair(s) out of MO range [0, ${Math.max(0, moVectors.length - 1)}].`,
      );
    }

    const inRangePairs = resolvedPairs.filter(
      (p) =>
        p.holeMoIdx >= 0 &&
        p.holeMoIdx < moVectors.length &&
        p.particleMoIdx >= 0 &&
        p.particleMoIdx < moVectors.length,
    );

    const allInRangeHaveSignedCoeff =
      inRangePairs.length > 0 &&
      inRangePairs.every((p) => p.effectiveCoeff !== undefined && Number.isFinite(p.effectiveCoeff));
    const validSigned = inRangePairs.filter(
      (p) => p.effectiveCoeff !== undefined && Number.isFinite(p.effectiveCoeff) && p.effectiveCoeff !== 0,
    );

    if (nBf > 0 && validSigned.length > 0 && allInRangeHaveSignedCoeff) {
      coherent1Tdm = true;
      for (let k = 0; k < validSigned.length; k += 1) {
        const pk = validSigned[k];
        const ck = pk.effectiveCoeff!;
        const uk = moVectors[pk.holeMoIdx];
        const vk = moVectors[pk.particleMoIdx];

        for (let l = k; l < validSigned.length; l += 1) {
          const pl = validSigned[l];
          // Alpha and Beta spin channels are orthogonal (<alpha|beta> = 0), so cross terms only occur within the same spin channel
          if (pk.spinChannel !== pl.spinChannel) continue;
          const cl = pl.effectiveCoeff!;
          const ul = moVectors[pl.holeMoIdx];
          const vl = moVectors[pl.particleMoIdx];
          const sym = k === l ? 1 : 2;
          const cc = sym * ck * cl;

          hDot.fill(0);
          eDot.fill(0);
          for (let mu = 0; mu < nBf; mu += 1) {
            const f = bfFrag[mu];
            hDot[f] += uk[mu] * ul[mu];
            eDot[f] += vk[mu] * vl[mu];
          }
          for (let x = 0; x < nFrags; x += 1) {
            const hx = cc * hDot[x];
            if (hx === 0) continue;
            const rowOff = x * nFrags;
            for (let y = 0; y < nFrags; y += 1) {
              rawOmega[rowOff + y] += hx * eDot[y];
            }
          }
        }
      }

      return finalizeGeneralOmegaAnalysis(tr.state, tr.energyEv, rawOmega, nFrags, resolvedLabels);
    }

    // Fallback: incoherent |c|^2 MO-pair weighting when signed amplitudes are unavailable.
    // Aggregate signed RPA weights per (spin, hole, particle) pair first so X^2 + (-Y^2) combine cleanly.
    const aggWeights = new Map<string, { holeMoIdx: number; particleMoIdx: number; weight: number }>();
    let sawNegativeRpaWeight = false;
    for (const p of inRangePairs) {
      if (!Number.isFinite(p.weight) || p.weight === 0) continue;
      if (p.weight < 0 || p.deexcitationCoeff !== undefined) sawNegativeRpaWeight = true;
      const key = `${p.spinChannel}:${p.holeMoIdx}:${p.particleMoIdx}`;
      const existing = aggWeights.get(key);
      if (existing) {
        existing.weight += p.weight;
      } else {
        aggWeights.set(key, { holeMoIdx: p.holeMoIdx, particleMoIdx: p.particleMoIdx, weight: p.weight });
      }
    }
    if (sawNegativeRpaWeight) {
      warnings.push(
        `State ${tr.state}: RPA de-excitation weights encountered without signed amplitudes (c = X + Y); using approximate incoherent fallback.`,
      );
    }
    for (const p of aggWeights.values()) {
      const w = Math.max(0, p.weight);
      if (w <= 0) continue;
      const hW = moFragWeights[p.holeMoIdx];
      const eW = moFragWeights[p.particleMoIdx];
      if (!hW || !eW) continue;
      for (let x = 0; x < nFrags; x += 1) {
        const rowOff = x * nFrags;
        const wH = w * hW[x];
        for (let y = 0; y < nFrags; y += 1) {
          rawOmega[rowOff + y] += wH * eW[y];
        }
      }
    }

    return finalizeGeneralOmegaAnalysis(tr.state, tr.energyEv, rawOmega, nFrags, resolvedLabels);
  });

  return {
    analysis,
    method,
    ...(prepared.fallbackReason ? { fallbackReason: prepared.fallbackReason } : {}),
    coherent1Tdm,
    fragmentCount: nFrags,
    fragmentLabels: resolvedLabels,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
