import { computeFormula } from '../chemistry/elements';
import type { Atom, ChemDataset, OrbitalBasis } from '../types';

/**
 * Built-in push-pull Donor–Acceptor benchmark: p-nitroaniline (pNA, C6H6N2O2).
 * Provides real planar geometry, frontier UV-Vis excited states, and minimal
 * fragment-projected MO coefficients so users can interactively explore TheoDORE
 * Ω charge-transfer matrices (CT vs LE(A) vs LE(B) vs delocalized).
 */
export function createPnaTheodoreDemo(): ChemDataset {
  const atoms: Atom[] = [
    // Phenyl ring (0..5)
    { element: 'C', x: 1.40, y: 0.00, z: 0.00, charge: 0.18 },
    { element: 'C', x: 0.70, y: 1.21, z: 0.00, charge: -0.14 },
    { element: 'C', x: -0.70, y: 1.21, z: 0.00, charge: -0.06 },
    { element: 'C', x: -1.40, y: 0.00, z: 0.00, charge: 0.14 },
    { element: 'C', x: -0.70, y: -1.21, z: 0.00, charge: -0.06 },
    { element: 'C', x: 0.70, y: -1.21, z: 0.00, charge: -0.14 },
    // Donor -NH2 at C0 (6..8)
    { element: 'N', x: 2.77, y: 0.00, z: 0.00, charge: -0.62 },
    { element: 'H', x: 3.27, y: 0.86, z: 0.00, charge: 0.31 },
    { element: 'H', x: 3.27, y: -0.86, z: 0.00, charge: 0.31 },
    // Acceptor -NO2 at C3 (9..11)
    { element: 'N', x: -2.85, y: 0.00, z: 0.00, charge: 0.48 },
    { element: 'O', x: -3.47, y: 1.08, z: 0.00, charge: -0.34 },
    { element: 'O', x: -3.47, y: -1.08, z: 0.00, charge: -0.34 },
    // Ring hydrogens (12..15)
    { element: 'H', x: 1.24, y: 2.15, z: 0.00, charge: 0.12 },
    { element: 'H', x: -1.24, y: 2.15, z: 0.00, charge: 0.14 },
    { element: 'H', x: -1.24, y: -2.15, z: 0.00, charge: 0.14 },
    { element: 'H', x: 1.24, y: -2.15, z: 0.00, charge: 0.12 },
  ];

  // Minimal 1-S-per-atom surrogate orbital basis projecting frontier MO weights onto the exact atoms
  // so computeMoFragmentWeights responds immediately when toggling any atom between Fragment A & B.
  const shells = atoms.map((_, atomIndex) => ({
    atomIndex,
    type: 'S' as const,
    primitives: [{ alpha: 1.0, coeff: 1.0 }],
  }));

  // Frontier MOs (0..5):
  // MO 0: n(NO2)      -> localized on Acceptor (-NO2: atoms 9,10,11)
  // MO 1: π(ring)     -> localized on Donor/Aniline (ring + NH2)
  // MO 2: HOMO (NH2)  -> strongly localized on Donor (-NH2 + C0,C1,C5)
  // MO 3: LUMO (NO2)  -> strongly localized on Acceptor (-NO2 + C3)
  // MO 4: π*(ring)    -> localized on phenyl ring (Donor side)
  // MO 5: π*(deloc)   -> delocalized across both Donor and Acceptor
  const vec = (weights: Record<number, number>): number[] => {
    const arr = new Array<number>(atoms.length).fill(0);
    for (const [idx, val] of Object.entries(weights)) arr[Number(idx)] = val;
    return arr;
  };

  const orbitalBasis: OrbitalBasis = {
    shells,
    homoIndex: 2,
    mos: [
      { index: 1, label: 'n(NO2)', energyHa: -0.34, occ: 2, spin: 'Alpha', coeffs: vec({ 10: 0.70, 11: -0.70, 9: 0.14 }) },
      { index: 2, label: 'π(Ph)', energyHa: -0.31, occ: 2, spin: 'Alpha', coeffs: vec({ 1: 0.48, 2: -0.48, 4: 0.48, 5: -0.48, 0: 0.18, 3: 0.12 }) },
      { index: 3, label: 'HOMO (NH2/Ph)', energyHa: -0.25, occ: 2, spin: 'Alpha', coeffs: vec({ 6: 0.76, 0: 0.42, 1: 0.30, 5: 0.30, 3: 0.14, 9: 0.12 }) },
      { index: 4, label: 'LUMO (NO2)', energyHa: -0.10, occ: 0, spin: 'Alpha', coeffs: vec({ 9: 0.64, 10: -0.50, 11: -0.50, 3: 0.28, 2: 0.10, 4: 0.10 }) },
      { index: 5, label: 'π*(Ph)', energyHa: -0.02, occ: 0, spin: 'Alpha', coeffs: vec({ 1: 0.47, 2: 0.47, 4: -0.47, 5: -0.47, 0: 0.18, 6: 0.14 }) },
      { index: 6, label: 'π*(deloc)', energyHa: 0.04, occ: 0, spin: 'Alpha', coeffs: vec({ 0: 0.42, 3: -0.42, 6: 0.36, 9: 0.36, 10: -0.30, 11: -0.30, 1: 0.24, 5: 0.24 }) },
    ],
  };

  // Classic TD-DFT excited states of p-nitroaniline (illustrative benchmark values)
  const transitions = [
    { state: 1, energyEv: 3.52, oscillatorStrength: 0.34, pairs: [{ holeMoIdx: 2, particleMoIdx: 3, weight: 0.94 }, { holeMoIdx: 1, particleMoIdx: 3, weight: 0.06 }] },
    { state: 2, energyEv: 4.38, oscillatorStrength: 0.002, pairs: [{ holeMoIdx: 0, particleMoIdx: 3, weight: 0.98 }, { holeMoIdx: 0, particleMoIdx: 5, weight: 0.02 }] },
    { state: 3, energyEv: 4.72, oscillatorStrength: 0.11, pairs: [{ holeMoIdx: 1, particleMoIdx: 4, weight: 0.88 }, { holeMoIdx: 2, particleMoIdx: 4, weight: 0.12 }] },
    { state: 4, energyEv: 5.58, oscillatorStrength: 0.27, pairs: [{ holeMoIdx: 2, particleMoIdx: 5, weight: 0.56 }, { holeMoIdx: 1, particleMoIdx: 5, weight: 0.44 }] },
  ];

  return {
    id: 'demo-pna-theodore',
    name: 'p-Nitroanilina · TheoDORE (D–A)',
    source: 'demo',
    description: 'Push–pull Donor–Acceptor benchmark (aniline → nitro) with interactive TheoDORE Ω charge-transfer matrix (CT, LE(A), LE(B), deloc).',
    frames: [{ label: 'p-Nitroaniline (C2v)', atoms }],
    modes: [],
    excitedStates: transitions.map((tr) => ({
      state: tr.state,
      energyEv: tr.energyEv,
      wavelengthNm: 1239.84193 / tr.energyEv,
      oscillatorStrength: tr.oscillatorStrength,
      label: `S${tr.state}`,
    })),
    orbitalBasis,
    theodoreData: {
      // Fragment A (Donor) = aniline ring + -NH2 + ring H; Fragment B (Acceptor) = -NO2 (atoms 9,10,11)
      defaultFragmentAAtoms: [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 14, 15],
      moLabels: orbitalBasis.mos.map((m) => m.label ?? `MO ${m.index}`),
      transitions,
    },
    summary: {
      method: 'TD-DFT Model (TheoDORE D–A)',
      formula: computeFormula(atoms),
      charge: 0,
      multiplicity: 1,
      homoEv: orbitalBasis.mos[2].energyHa * 27.211386,
      lumoEv: orbitalBasis.mos[3].energyHa * 27.211386,
      homoLumoGapEv: (orbitalBasis.mos[3].energyHa - orbitalBasis.mos[2].energyHa) * 27.211386,
      imaginaryCount: 0,
    },
  };
}
