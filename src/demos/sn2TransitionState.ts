import { computeFormula } from '../chemistry/elements';
import { HARTREE_TO_KCAL } from '../chemistry/units';
import type { Atom, ChemDataset, Frame, VibrationalMode } from '../types';

function makeSn2Frame(rc: number, energyKcalRel: number, baseHa: number, label: string): Frame {
  // rc = -1 (reactant) .. 0 (TS) .. +1 (product)
  const clLeftX = -2.32 + rc * 0.54;
  const clRightX = 2.32 + rc * 0.54;
  // CH3 umbrella flips gently across TS (away from the closer/bonded Cl: Walden inversion)
  const hX = rc * 0.36;
  const rH = 1.078;
  const atoms: Atom[] = [
    { element: 'C', x: 0, y: 0, z: 0, charge: 0.14 },
    { element: 'Cl', x: clLeftX, y: 0, z: 0, charge: -0.68 - rc * 0.25 },
    { element: 'Cl', x: clRightX, y: 0, z: 0, charge: -0.68 + rc * 0.25 },
    { element: 'H', x: hX, y: rH, z: 0, charge: 0.073 },
    { element: 'H', x: hX, y: -rH * 0.5, z: rH * 0.866, charge: 0.073 },
    { element: 'H', x: hX, y: -rH * 0.5, z: -rH * 0.866, charge: 0.073 },
  ];
  return {
    label,
    atoms,
    energy: baseHa + energyKcalRel / HARTREE_TO_KCAL,
    scanCoordinate: Number((rc * 1.0).toFixed(2)),
    scanLabel: `IRC ${rc >= 0 ? '+' : ''}${rc.toFixed(2)}`,
  };
}

export function createSn2Demo(): ChemDataset {
  const baseHa = -959.624812;
  // Symmetric double-well SN2 IRC barrier (~13.8 kcal/mol from ion-dipole complex)
  const ircPoints: [number, number, string][] = [
    [-1.0, 0.0, 'Reactant'],
    [-0.75, 2.4, 'IRC -0.75'],
    [-0.5, 7.1, 'IRC -0.50'],
    [-0.25, 11.9, 'IRC -0.25'],
    [0.0, 13.8, 'TS‡'],
    [0.25, 11.9, 'IRC +0.25'],
    [0.5, 7.1, 'IRC +0.50'],
    [0.75, 2.4, 'IRC +0.75'],
    [1.0, 0.0, 'Product'],
  ];

  const frames = ircPoints.map(([rc, kcal, label]) => makeSn2Frame(rc, kcal, baseHa, label));
  // Start at index 4 (Transition State TS‡) when displaying? Let's put TS first OR let App pick TS!
  // We'll default Demo 1 to frame 4 (TS‡) in App.

  const modes: VibrationalMode[] = [
    {
      index: 1,
      frequency: -448.6,
      irIntensity: 318.4,
      displacements: [
        [0.52, 0.0, 0.0],   // C moves toward leaving Cl
        [-0.24, 0.0, 0.0],  // Cl left stretches away
        [-0.24, 0.0, 0.0],  // Cl right approaches
        [-0.28, 0.0, 0.0],  // H umbrella inversion
        [-0.28, 0.0, 0.0],
        [-0.28, 0.0, 0.0],
      ],
    },
    {
      index: 2,
      frequency: 214.2,
      irIntensity: 42.1,
      displacements: [
        [0.0, 0.0, 0.0],
        [-0.45, 0.0, 0.0],
        [0.45, 0.0, 0.0],
        [0.0, 0.14, 0.0],
        [0.0, -0.07, 0.12],
        [0.0, -0.07, -0.12],
      ],
    },
    {
      index: 3,
      frequency: 1018.5,
      irIntensity: 86.7,
      displacements: [
        [0.0, 0.22, 0.0],
        [0.0, -0.04, 0.0],
        [0.0, -0.04, 0.0],
        [0.0, -0.58, 0.0],
        [0.0, 0.31, -0.18],
        [0.0, 0.31, 0.18],
      ],
    },
    {
      index: 4,
      frequency: 1392.3,
      irIntensity: 12.8,
      displacements: [
        [0.0, 0.0, 0.0],
        [0.0, 0.0, 0.0],
        [0.0, 0.0, 0.0],
        [0.0, 0.0, 0.56],
        [0.0, -0.48, -0.28],
        [0.0, 0.48, -0.28],
      ],
    },
    {
      index: 5,
      frequency: 3185.4,
      irIntensity: 24.5,
      displacements: [
        [0.0, -0.08, 0.0],
        [0.0, 0.0, 0.0],
        [0.0, 0.0, 0.0],
        [0.0, 0.52, 0.0],
        [0.0, -0.26, 0.45],
        [0.0, -0.26, -0.45],
      ],
    },
    {
      index: 6,
      frequency: 3312.8,
      irIntensity: 68.3,
      displacements: [
        [0.0, -0.10, 0.0],
        [0.0, 0.0, 0.0],
        [0.0, 0.0, 0.0],
        [0.0, 0.68, 0.0],
        [0.0, 0.16, -0.29],
        [0.0, 0.16, 0.29],
      ],
    },
  ];

  return {
    id: 'demo-sn2-ts',
    name: '[Cl···CH₃···Cl]⁻ SN2 TS',
    source: 'demo',
    description: 'Identity SN2 transition state with imaginary reaction coordinate (-448.6 cm⁻¹) and IRC profile.',
    frames,
    modes,
    excitedStates: [
      { state: 1, energyEv: 4.92, wavelengthNm: 252.0, oscillatorStrength: 0.084, label: 'n → σ*' },
      { state: 2, energyEv: 5.74, wavelengthNm: 216.0, oscillatorStrength: 0.241, label: 'π(Cl) → σ*' },
      { state: 3, energyEv: 6.45, wavelengthNm: 192.2, oscillatorStrength: 0.132, label: 'σ → σ*' },
      { state: 4, energyEv: 7.18, wavelengthNm: 172.7, oscillatorStrength: 0.318, label: 'Rydberg' },
    ],
    scanAxisLabel: 'IRC Coordinate',
    summary: {
      method: 'ωB97X-D / def2-TZVP',
      formula: computeFormula(frames[4].atoms),
      charge: -1,
      multiplicity: 1,
      scfEnergy: frames[4].energy,
      zpe: 0.036842,
      gibbsFreeEnergy: (frames[4].energy ?? baseHa) + 0.00891,
      homoEv: -4.18,
      lumoEv: 1.94,
      homoLumoGapEv: 6.12,
      dipoleDebye: 0.0,
      dipoleVector: [0.0, 0.0, 0.0],
      imaginaryCount: 1,
    },
  };
}
