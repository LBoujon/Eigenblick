import { computeFormula } from '../chemistry/elements';
import { evaluateElfGrid } from '../chemistry/moEvaluator';
import { HARTREE_TO_EV } from '../chemistry/units';
import type { Atom, ChemDataset, OrbitalBasis } from '../types';

/**
 * Exact textbook RHF/STO-3G water (H2O) dataset with converged GTO basis and MOs.
 * Computes the Becke-Edgecombe ELF volume live via evaluateElfGrid so users can
 * immediately inspect Core, Lone Pair, and O–H Bond basins plus the 2D ELF slice.
 */
export function createWaterElfDemo(): ChemDataset {
  const atoms: Atom[] = [
    { element: 'O', x: 0.0, y: 0.0, z: 0.1173, charge: -0.3657 },
    { element: 'H', x: 0.0, y: 0.7572, z: -0.4692, charge: 0.1829 },
    { element: 'H', x: 0.0, y: -0.7572, z: -0.4692, charge: 0.1829 },
  ];

  const orbitalBasis: OrbitalBasis = {
    shells: [
      {
        atomIndex: 0,
        type: 'S',
        primitives: [
          { alpha: 130.7093214, coeff: 0.1543289673 },
          { alpha: 23.80886605, coeff: 0.5353281423 },
          { alpha: 6.443608313, coeff: 0.4446345422 },
        ],
      },
      {
        atomIndex: 0,
        type: 'SP',
        primitives: [
          { alpha: 5.033151319, coeff: -0.09996722919, coeffP: 0.155916275 },
          { alpha: 1.169596125, coeff: 0.3995128261, coeffP: 0.6076837186 },
          { alpha: 0.38038896, coeff: 0.7001154689, coeffP: 0.3919573931 },
        ],
      },
      {
        atomIndex: 1,
        type: 'S',
        primitives: [
          { alpha: 3.425250914, coeff: 0.1543289673 },
          { alpha: 0.6239137298, coeff: 0.5353281423 },
          { alpha: 0.168855404, coeff: 0.4446345422 },
        ],
      },
      {
        atomIndex: 2,
        type: 'S',
        primitives: [
          { alpha: 3.425250914, coeff: 0.1543289673 },
          { alpha: 0.6239137298, coeff: 0.5353281423 },
          { alpha: 0.168855404, coeff: 0.4446345422 },
        ],
      },
    ],
    homoIndex: 4,
    mos: [
      {
        index: 1,
        label: '1a1',
        energyHa: -20.241863,
        occ: 2,
        spin: 'Alpha',
        coeffs: [0.994131, 0.02655, 0.0, 0.0, -0.004342, -0.005965, -0.005965],
      },
      {
        index: 2,
        label: '2a1',
        energyHa: -1.268162,
        occ: 2,
        spin: 'Alpha',
        coeffs: [-0.232805, 0.833694, 0.0, 0.0, -0.129441, 0.158675, 0.158675],
      },
      {
        index: 3,
        label: '1b2',
        energyHa: -0.617565,
        occ: 2,
        spin: 'Alpha',
        coeffs: [0.0, 0.0, 0.0, 0.606478, 0.0, 0.445063, -0.445063],
      },
      {
        index: 4,
        label: '3a1',
        energyHa: -0.453022,
        occ: 2,
        spin: 'Alpha',
        coeffs: [-0.103172, 0.536798, 0.0, 0.0, 0.776491, -0.278103, -0.278103],
      },
      {
        index: 5,
        label: '1b1',
        energyHa: -0.391237,
        occ: 2,
        spin: 'Alpha',
        coeffs: [0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0],
      },
      {
        index: 6,
        label: '4a1',
        energyHa: 0.605172,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0.132292, -0.883661, 0.0, 0.0, 0.7425, 0.796698, 0.796698],
      },
      {
        index: 7,
        label: '2b2',
        energyHa: 0.741598,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0.0, 0.0, 0.0, -0.990154, 0.0, 0.838199, -0.838199],
      },
    ],
  };

  const cube = evaluateElfGrid(orbitalBasis, atoms, 33);
  const homoEv = orbitalBasis.mos[4].energyHa * HARTREE_TO_EV;
  const lumoEv = orbitalBasis.mos[5].energyHa * HARTREE_TO_EV;

  return {
    id: 'demo-water-elf',
    name: 'H₂O · ELF (RHF/STO-3G)',
    source: 'demo',
    description: 'Real RHF/STO-3G wavefunction of water with live Becke–Edgecombe ELF, synaptic basins, MOs, and Mulliken ESP.',
    frames: [{ label: 'Water (C2v)', atoms }],
    modes: [],
    excitedStates: [],
    cube,
    orbitalBasis,
    summary: {
      method: 'RHF / STO-3G (ELF 33³)',
      formula: computeFormula(atoms),
      charge: 0,
      multiplicity: 1,
      scfEnergy: -74.96302316,
      homoEv,
      lumoEv,
      homoLumoGapEv: lumoEv - homoEv,
      imaginaryCount: 0,
    },
  };
}
