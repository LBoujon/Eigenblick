import { computeFormula } from '../chemistry/elements';
import type { Atom, ChemDataset, GtoShell, OrbitalBasis } from '../types';

/**
 * Built-in push-pull Donor–Acceptor benchmark: p-nitroaniline (pNA, C6H6N2O2).
 * Provides real planar geometry (z = 0), frontier UV-Vis excited states, and
 * contracted 2p_z π (plus in-plane 2p_y for n(NO2)) surrogate orbitals on all
 * conjugated heavy atoms (C, N, O) so HOMO/LUMO display authentic π lobes above
 * and below the molecular plane and users can interactively explore TheoDORE
 * Ω charge-transfer matrices (CT vs LE(A) vs LE(B) vs delocalized, and N ≥ 2 fragments).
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

  // STO-3G-style valence 2p shells on conjugated heavy atoms (C, N, O) so π MOs have
  // realistic antisymmetric p_z lobes above and below the molecular plane (z = 0),
  // and minimal 1s shells on H atoms.
  const shells: GtoShell[] = [];
  const atomAoBase = new Int32Array(atoms.length);
  let aoCursor = 0;

  for (let atomIndex = 0; atomIndex < atoms.length; atomIndex += 1) {
    const el = atoms[atomIndex].element;
    atomAoBase[atomIndex] = aoCursor;
    if (el === 'C' || el === 'N' || el === 'O') {
      const alphaTight = el === 'O' ? 1.15 : el === 'N' ? 0.92 : 0.72;
      const alphaDiff = el === 'O' ? 0.34 : el === 'N' ? 0.27 : 0.21;
      shells.push({
        atomIndex,
        type: 'P',
        primitives: [
          { alpha: alphaTight, coeff: 0.56 },
          { alpha: alphaDiff, coeff: 0.56 },
        ],
      });
      aoCursor += 3; // px (0), py (1), pz (2)
    } else {
      shells.push({
        atomIndex,
        type: 'S',
        primitives: [{ alpha: 0.65, coeff: 1.0 }],
      });
      aoCursor += 1;
    }
  }

  // Helper placing coefficients on p_z (comp=2, default) or in-plane p_x/p_y (comp=0/1) of conjugated heavy atoms
  const vecP = (weights: Record<number, number>, comp: 0 | 1 | 2 = 2): number[] => {
    const arr = new Array<number>(aoCursor).fill(0);
    for (const [idxStr, val] of Object.entries(weights)) {
      const atomIdx = Number(idxStr);
      const el = atoms[atomIdx]?.element;
      if (el === 'C' || el === 'N' || el === 'O') {
        arr[atomAoBase[atomIdx] + comp] = val;
      } else {
        arr[atomAoBase[atomIdx]] = val;
      }
    }
    return arr;
  };

  // Frontier MOs (0..5):
  // MO 0: n(NO2)      -> in-plane O lone pairs (p_y on O10/O11) localized on Acceptor (-NO2)
  // MO 1: π(Ph)       -> antisymmetric b1/a2 ring π (p_z) localized on phenyl ring
  // MO 2: HOMO (NH2)  -> π donor orbital (p_z) on -NH2 + ortho/ipso carbons (C0, C1, C5)
  // MO 3: LUMO (NO2)  -> π* acceptor orbital (p_z) strongly localized on -NO2 + C3
  // MO 4: π*(Ph)      -> antibonding phenyl π* (p_z) localized on ring
  // MO 5: π*(deloc)   -> delocalized π* (p_z) spanning Donor, ring, and Acceptor
  const orbitalBasis: OrbitalBasis = {
    shells,
    homoIndex: 2,
    mos: [
      { index: 1, label: 'n(NO2)', energyHa: -0.34, occ: 2, spin: 'Alpha', coeffs: vecP({ 10: 0.70, 11: -0.70, 9: 0.14 }, 1) },
      { index: 2, label: 'π(Ph)', energyHa: -0.31, occ: 2, spin: 'Alpha', coeffs: vecP({ 1: 0.48, 2: -0.48, 4: 0.48, 5: -0.48, 0: 0.18, 3: 0.12 }, 2) },
      { index: 3, label: 'HOMO (NH2/Ph)', energyHa: -0.25, occ: 2, spin: 'Alpha', coeffs: vecP({ 6: 0.76, 0: 0.42, 1: 0.30, 5: 0.30, 3: 0.14, 9: 0.12 }, 2) },
      { index: 4, label: 'LUMO (NO2)', energyHa: -0.10, occ: 0, spin: 'Alpha', coeffs: vecP({ 9: 0.64, 10: -0.50, 11: -0.50, 3: 0.28, 2: 0.10, 4: 0.10 }, 2) },
      { index: 5, label: 'π*(Ph)', energyHa: -0.02, occ: 0, spin: 'Alpha', coeffs: vecP({ 1: 0.47, 2: 0.47, 4: -0.47, 5: -0.47, 0: 0.18, 6: 0.14 }, 2) },
      { index: 6, label: 'π*(deloc)', energyHa: 0.04, occ: 0, spin: 'Alpha', coeffs: vecP({ 0: 0.42, 3: -0.42, 6: 0.36, 9: 0.36, 10: -0.30, 11: -0.30, 1: 0.24, 5: 0.24 }, 2) },
    ],
  };

  // Classic TD-DFT excited states of p-nitroaniline (with signed CI amplitudes for coherent 1TDM)
  const transitions = [
    {
      state: 1,
      energyEv: 3.52,
      oscillatorStrength: 0.34,
      pairs: [
        { holeMoIdx: 2, particleMoIdx: 3, weight: 0.94, coeff: Math.sqrt(0.94) },
        { holeMoIdx: 1, particleMoIdx: 3, weight: 0.06, coeff: -Math.sqrt(0.06) },
      ],
    },
    {
      state: 2,
      energyEv: 4.38,
      oscillatorStrength: 0.002,
      pairs: [
        { holeMoIdx: 0, particleMoIdx: 3, weight: 0.98, coeff: Math.sqrt(0.98) },
        { holeMoIdx: 0, particleMoIdx: 5, weight: 0.02, coeff: Math.sqrt(0.02) },
      ],
    },
    {
      state: 3,
      energyEv: 4.72,
      oscillatorStrength: 0.11,
      pairs: [
        { holeMoIdx: 1, particleMoIdx: 4, weight: 0.88, coeff: Math.sqrt(0.88) },
        { holeMoIdx: 2, particleMoIdx: 4, weight: 0.12, coeff: Math.sqrt(0.12) },
      ],
    },
    {
      state: 4,
      energyEv: 5.58,
      oscillatorStrength: 0.27,
      pairs: [
        { holeMoIdx: 2, particleMoIdx: 5, weight: 0.56, coeff: Math.sqrt(0.56) },
        { holeMoIdx: 1, particleMoIdx: 5, weight: 0.44, coeff: Math.sqrt(0.44) },
      ],
    },
  ];

  return {
    id: 'demo-pna-theodore',
    name: 'p-Nitroanilina · TheoDORE (D–A)',
    source: 'demo',
    description: 'Push–pull Donor–Acceptor benchmark (aniline → nitro) with realistic 2p_z π orbitals and interactive N-fragment TheoDORE Ω charge-transfer matrix.',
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
      method: 'TD-DFT Model (TheoDORE π-2pz)',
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
