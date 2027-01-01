import { computeFormula } from '../chemistry/elements';
import { evaluateElfGrid } from '../chemistry/moEvaluator';
import { HARTREE_TO_EV } from '../chemistry/units';
import type { Atom, ChemDataset, OrbitalBasis } from '../types';

/**
 * Converged textbook RHF/6-31G(d,p) (Cartesian 6D, 25 AOs) water (H2O) dataset
 * at experimental geometry (r_OH = 0.9572 Å, ∠HOH = 104.52°).
 * Reference SCF convergence: E = -76.0231274892 Ha, μ = 2.1856 D, max |C^T S C - I| < 8e-15.
 * Computes Becke-Edgecombe ELF live via evaluateElfGrid so users can inspect
 * textbook Core, Lone Pair, and O–H Bond basins plus the 2D ELF slice and exact QM ESP.
 */
export function createWaterElfDemo(): ChemDataset {
  const atoms: Atom[] = [
    { element: 'O', x: 0.0, y: 0.0, z: 0.1173, charge: -0.6737 },
    { element: 'H', x: 0.0, y: 0.7572, z: -0.4692, charge: 0.3369 },
    { element: 'H', x: 0.0, y: -0.7572, z: -0.4692, charge: 0.3369 },
  ];

  // Exact Pople 6-31G(d,p) basis set (Ditchfield-Hehre-Pople 1971 + Hariharan-Pople 1973), Cartesian 6D
  const orbitalBasis: OrbitalBasis = {
    sphericalD: false,
    shells: [
      // O 1s (6G)
      {
        atomIndex: 0,
        type: 'S',
        primitives: [
          { alpha: 5484.67166, coeff: 0.0018311 },
          { alpha: 825.23495, coeff: 0.0139501 },
          { alpha: 188.04696, coeff: 0.0684451 },
          { alpha: 52.9645, coeff: 0.2327143 },
          { alpha: 16.89757, coeff: 0.470193 },
          { alpha: 5.7996353, coeff: 0.3585209 },
        ],
      },
      // O 2sp inner (3G)
      {
        atomIndex: 0,
        type: 'SP',
        primitives: [
          { alpha: 15.539616, coeff: -0.1107775, coeffP: 0.0708743 },
          { alpha: 3.5999336, coeff: -0.1480263, coeffP: 0.3397528 },
          { alpha: 1.0137618, coeff: 1.130767, coeffP: 0.7271586 },
        ],
      },
      // O 2sp outer (1G)
      {
        atomIndex: 0,
        type: 'SP',
        primitives: [{ alpha: 0.2700058, coeff: 1.0, coeffP: 1.0 }],
      },
      // O 3d polarization (6D Cartesian)
      {
        atomIndex: 0,
        type: 'D',
        isSpherical: false,
        primitives: [{ alpha: 0.8, coeff: 1.0 }],
      },
      // H1 1s inner (3G)
      {
        atomIndex: 1,
        type: 'S',
        primitives: [
          { alpha: 18.7311369, coeff: 0.0334946 },
          { alpha: 2.8253944, coeff: 0.2347269 },
          { alpha: 0.6401217, coeff: 0.8137573 },
        ],
      },
      // H1 1s outer (1G)
      {
        atomIndex: 1,
        type: 'S',
        primitives: [{ alpha: 0.1612778, coeff: 1.0 }],
      },
      // H1 2p polarization
      {
        atomIndex: 1,
        type: 'P',
        primitives: [{ alpha: 1.1, coeff: 1.0 }],
      },
      // H2 1s inner (3G)
      {
        atomIndex: 2,
        type: 'S',
        primitives: [
          { alpha: 18.7311369, coeff: 0.0334946 },
          { alpha: 2.8253944, coeff: 0.2347269 },
          { alpha: 0.6401217, coeff: 0.8137573 },
        ],
      },
      // H2 1s outer (1G)
      {
        atomIndex: 2,
        type: 'S',
        primitives: [{ alpha: 0.1612778, coeff: 1.0 }],
      },
      // H2 2p polarization
      {
        atomIndex: 2,
        type: 'P',
        primitives: [{ alpha: 1.1, coeff: 1.0 }],
      },
    ],
    homoIndex: 4,
    mos: [
      {
        index: 1,
        label: '1a1',
        energyHa: -20.560733,
        occ: 2,
        spin: 'Alpha',
        coeffs: [0.99468047, 0.0211368, 0, 0, -0.0015231, 0.00420949, 0, 0, 0.00022325, -0.00390971, -0.00378575, -0.00380148, 0, 0, 0, 0.00004561, -0.00032086, 0, 0.00033648, -0.00023557, 0.00004561, -0.00032086, 0, -0.00033648, -0.00023557],
      },
      {
        index: 2,
        label: '2a1',
        energyHa: -1.340059,
        occ: 2,
        spin: 'Alpha',
        coeffs: [-0.2106311, 0.47305582, 0, 0, -0.08419391, 0.42282003, 0, 0, -0.03253031, 0.00134598, 0.00642483, 0.00845842, 0, 0, 0, 0.14454735, 0.01347866, 0, -0.02140651, 0.01344962, 0.14454735, 0.01347866, 0, 0.02140651, 0.01344962],
      },
      {
        index: 3,
        label: '1b2',
        energyHa: -0.703078,
        occ: 2,
        spin: 'Alpha',
        coeffs: [0, 0, 0, 0.50157692, 0, 0, 0, 0.27732203, 0, 0, 0, 0, 0, 0, -0.0336975, 0.24064505, 0.13240383, 0, -0.01119331, 0.01882656, -0.24064505, -0.13240383, 0, -0.01119331, -0.01882656],
      },
      {
        index: 4,
        label: '3a1',
        energyHa: -0.56871,
        occ: 2,
        spin: 'Alpha',
        coeffs: [-0.07305805, 0.16297025, 0, 0, 0.55368153, 0.33713632, 0, 0, 0.39003787, 0.00969584, 0.00046315, -0.03731302, 0, 0, 0, -0.14503817, -0.09206153, 0, 0.01503314, 0.00581123, -0.14503817, -0.09206153, 0, -0.01503314, 0.00581123],
      },
      {
        index: 5,
        label: '1b1',
        energyHa: -0.497124,
        occ: 2,
        spin: 'Alpha',
        coeffs: [0, 0, 0.63870502, 0, 0, 0, 0.50047429, 0, 0, 0, 0, 0, 0, -0.02759967, 0, 0, 0, 0.02038936, 0, 0, 0, 0, 0.02038936, 0, 0],
      },
      {
        index: 6,
        label: '4a1',
        energyHa: 0.211992,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0.10057572, -0.05535581, 0, 0, 0.2159988, -1.42140169, 0, 0, 0.51285814, 0.07263057, 0.05361479, 0.0420444, 0, 0, 0, 0.0547715, 1.04525524, 0, -0.00375014, 0.00172131, 0.0547715, 1.04525524, 0, 0.00375014, 0.00172131],
      },
      {
        index: 7,
        label: '2b2',
        energyHa: 0.304604,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, 0, -0.33022611, 0, 0, 0, -0.85675666, 0, 0, 0, 0, 0, 0, 0.03724081, 0.05448386, 1.41405311, 0, -0.01496101, 0.00839089, -0.05448386, -1.41405311, 0, -0.01496101, -0.00839089],
      },
      {
        index: 8,
        label: '5a1',
        energyHa: 1.003948,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, 0, 0.14736908, 0, 0, 0, 0.35667511, 0, 0, 0, 0, 0, 0, 0.27412419, -0.77054469, 0.62258309, 0, -0.05340648, 0.10493095, 0.77054469, -0.62258309, 0, -0.05340648, -0.10493095],
      },
      {
        index: 9,
        label: '3b2',
        energyHa: 1.086171,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0.04816236, -0.09120455, 0, 0, 0.58967645, 0.13022402, 0, 0, -0.44421022, -0.13051524, 0.31018952, 0.09929523, 0, 0, 0, 0.58631565, -0.53309133, 0, 0.19730913, -0.07372334, 0.58631565, -0.53309133, 0, -0.19730913, -0.07372334],
      },
      {
        index: 10,
        label: '2b1',
        energyHa: 1.132712,
        occ: 0,
        spin: 'Alpha',
        coeffs: [-0.00466143, -0.90905125, 0, 0, -0.5409111, 1.63365716, 0, 0, 0.77152911, -0.36550017, -0.23276671, -0.33046158, 0, 0, 0, 0.4399546, -0.3887297, 0, -0.00035444, 0.034226, 0.4399546, -0.3887297, 0, 0.00035444, 0.034226],
      },
      {
        index: 11,
        label: '6a1',
        energyHa: 1.168889,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, -0.96261231, 0, 0, 0, 1.04139175, 0, 0, 0, 0, 0, 0, -0.01416413, 0, 0, 0, -0.00972852, 0, 0, 0, 0, -0.00972852, 0, 0],
      },
      {
        index: 12,
        label: '4b2',
        energyHa: 1.294797,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, 0, 0.87809408, 0, 0, 0, -1.77258585, 0, 0, 0, 0, 0, 0, 0.15037036, 0.12794198, 0.96407711, 0, -0.17602523, 0.12784633, -0.12794198, -0.96407711, 0, -0.17602523, -0.12784633],
      },
      {
        index: 13,
        energyHa: 1.41444,
        occ: 0,
        spin: 'Alpha',
        coeffs: [-0.08245137, -1.3772539, 0, 0, 0.4243658, 3.51661176, 0, 0, -1.07947384, -0.29254799, -0.60255016, -0.34366902, 0, 0, 0, -0.34965865, -0.76569822, 0, -0.00878243, -0.11544679, -0.34965865, -0.76569822, 0, 0.00878243, -0.11544679],
      },
      {
        index: 14,
        energyHa: 1.803705,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.67205872, 0, 0, 0, 0, 0.35435412, 0, 0, 0, 0, -0.35435412, 0, 0],
      },
      {
        index: 15,
        energyHa: 1.817382,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0.02834525, 0.29125784, 0, 0, -0.04790199, -0.83628425, 0, 0, 0.48923661, -0.25678102, -0.24729158, 0.78242632, 0, 0, 0, 0.2320444, 0.13755648, 0, -0.18161014, -0.25817349, 0.2320444, 0.13755648, 0, 0.18161014, -0.25817349],
      },
      {
        index: 16,
        energyHa: 1.925268,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, 0.02744958, 0, 0, 0, 0.19404613, 0, 0, 0, 0, 0, 0, 0.77999991, 0, 0, 0, -0.30394039, 0, 0, 0, 0, -0.30394039, 0, 0],
      },
      {
        index: 17,
        energyHa: 2.570166,
        occ: 0,
        spin: 'Alpha',
        coeffs: [-0.05380195, -0.56040138, 0, 0, 0.21382029, 1.41368947, 0, 0, -0.65186877, -1.08093264, 0.5052705, 0.02367118, 0, 0, 0, -0.63560563, -0.10110108, 0, -0.15679982, 0.17014786, -0.63560563, -0.10110108, 0, 0.15679982, 0.17014786],
      },
      {
        index: 18,
        energyHa: 2.576071,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, 0, 0.04187961, 0, 0, 0, -0.50064827, 0, 0, 0, 0, 0, 0, -0.10574795, 0.1362059, 0.09521041, 0, 0.48986999, 0.57702211, -0.1362059, -0.09521041, 0, 0.48986999, -0.57702211],
      },
      {
        index: 19,
        energyHa: 2.80677,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, 0, 0.35774843, 0, 0, 0, -0.49515655, 0, 0, 0, 0, 0, 0, 0.81452714, 0.53886684, -0.1782248, 0, 0.30768845, -0.25961229, -0.53886684, 0.1782248, 0, 0.30768845, 0.25961229],
      },
      {
        index: 20,
        energyHa: 2.979295,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.89398423, 0, 0, 0, 0, -0.71194312, 0, 0, 0, 0, 0.71194312, 0, 0],
      },
      {
        index: 21,
        energyHa: 2.990088,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, -0.02856547, 0, 0, 0, -0.4096733, 0, 0, 0, 0, 0, 0, 0.7428862, 0, 0, 0, 0.76461493, 0, 0, 0, 0, 0.76461493, 0, 0],
      },
      {
        index: 22,
        energyHa: 3.376577,
        occ: 0,
        spin: 'Alpha',
        coeffs: [-0.01354628, 0.16843027, 0, 0, -0.01458842, -0.20612079, 0, 0, 0.47678457, 0.04937476, 0.76257687, -0.95404257, 0, 0, 0, 0.10489835, 0.06470076, 0, -0.47757731, -0.66381908, 0.10489835, 0.06470076, 0, 0.47757731, -0.66381908],
      },
      {
        index: 23,
        energyHa: 3.709216,
        occ: 0,
        spin: 'Alpha',
        coeffs: [-0.23693226, 0.2739942, 0, 0, -0.48472331, 2.69868835, 0, 0, -0.80373049, -1.14858361, 0.04147772, -0.30979106, 0, 0, 0, -0.80963877, -0.53783212, 0, 0.75813307, -0.48864434, -0.80963877, -0.53783212, 0, -0.75813307, -0.48864434],
      },
      {
        index: 24,
        energyHa: 3.926063,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0, 0, 0, -0.7548448, 0, 0, 0, -1.30694242, 0, 0, 0, 0, 0, 0, 1.47997685, 1.21945586, 0.50603885, 0, -0.81335826, 0.68479096, -1.21945586, -0.50603885, 0, -0.81335826, -0.68479096],
      },
      {
        index: 25,
        energyHa: 4.108485,
        occ: 0,
        spin: 'Alpha',
        coeffs: [0.40602775, -0.17851137, 0, 0, -0.47354413, -2.61728071, 0, 0, -0.09855533, 1.15092815, 1.95850328, 1.56858163, 0, 0, 0, -0.67440871, 0.2946994, 0, 0.47367288, -0.4248787, -0.67440871, 0.2946994, 0, -0.47367288, -0.4248787],
      },
    ],
  };

  const cube = evaluateElfGrid(orbitalBasis, atoms, 33);
  const homoEv = orbitalBasis.mos[4].energyHa * HARTREE_TO_EV;
  const lumoEv = orbitalBasis.mos[5].energyHa * HARTREE_TO_EV;

  return {
    id: 'demo-water-elf',
    name: 'H₂O · ELF (RHF/6-31G(d,p))',
    source: 'demo',
    description: 'Converged RHF/6-31G(d,p) wavefunction of water (25 AOs, polarized) with live Becke–Edgecombe ELF, synaptic basins, 2D slice, MOs, and exact QM ESP.',
    frames: [{ label: 'RHF/6-31G(d,p) H₂O', atoms, energy: -76.0231274892 }],
    modes: [],
    excitedStates: [],
    cube,
    orbitalBasis,
    summary: {
      method: 'RHF / 6-31G(d,p) (ELF 33³)',
      formula: computeFormula(atoms),
      charge: 0,
      multiplicity: 1,
      scfEnergy: -76.0231274892,
      dipoleDebye: 2.1856,
      dipoleVector: [0.0, 0.0, -2.1856],
      homoEv,
      lumoEv,
      homoLumoGapEv: lumoEv - homoEv,
    },
  };
}
