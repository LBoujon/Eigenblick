import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_ELEMENTS,
  computeFormula,
  formatFormula,
  inferBonds,
  measureAngle,
  measureDihedral,
  measureDistance,
  searchElements,
} from '../src/chemistry/elements.ts';
import { createButaneScanDemo } from '../src/demos/butaneScan.ts';
import { createEthenePiCubeDemo } from '../src/demos/ethenePiCube.ts';
import { createSn2Demo } from '../src/demos/sn2TransitionState.ts';
import { parseCif } from '../src/parsers/cifParser.ts';
import { parseCubeVolume } from '../src/parsers/cubeParser.ts';
import { parseFchk } from '../src/parsers/fchkParser.ts';
import { parseGaussianLog } from '../src/parsers/gaussianParser.ts';
import { parseQuantumFile } from '../src/parsers/index.ts';
import { parseMolOrSdf } from '../src/parsers/molParser.ts';
import { parseMolden } from '../src/parsers/moldenParser.ts';
import { parseOrcaOut } from '../src/parsers/orcaParser.ts';
import { evaluateEspGrid, evaluateMoGrid } from '../src/chemistry/moEvaluator.ts';
import { parsePdb } from '../src/parsers/pdbParser.ts';
import { parseXyz } from '../src/parsers/xyzParser.ts';
import { buildCompChemInput } from '../src/chemistry/compChemBuilder.ts';
import {
  attachFragment,
  attachFragmentWithValence,
  placeFragmentAtPosition,
} from '../src/chemistry/fragments.ts';
import {
  formatXyz,
  formatZMatrix,
  setBondAngle,
  setBondDistance,
  setDihedralAngle,
} from '../src/chemistry/geometryEdit.ts';
import {
  docFromDataset,
  reviveProjectDoc,
  serializeProjectDoc,
} from '../src/projects.ts';
import {
  addAutoHydrogens,
  applyBondWithValence,
  attachAtomWithValence,
  optimizeGeometryUff,
  placeAtomWithValence,
} from '../src/chemistry/uffOptimizer.ts';
import { encodeAnimatedGif } from '../src/export/gifEncoder.ts';
import { DARK_THEME_PRESETS, LIGHT_THEME_PRESETS } from '../src/themes.ts';
import { extractIsosurfaceMesh } from '../src/renderer/marchingCubes.ts';

test('chemistry geometry math: distance, angle, dihedral, formula, bonds', () => {
  const a = { element: 'C', x: 0, y: 0, z: 0 };
  const b = { element: 'C', x: 1.5, y: 0, z: 0 };
  const c = { element: 'C', x: 1.5, y: 1.5, z: 0 };
  const d = { element: 'C', x: 1.5, y: 1.5, z: 1.5 };

  assert.ok(Math.abs(measureDistance(a, b) - 1.5) < 1e-6);
  assert.ok(Math.abs(measureAngle(a, b, c) - 90.0) < 1e-4);
  assert.ok(Math.abs(Math.abs(measureDihedral(a, b, c, d)) - 90.0) < 1e-4);
  assert.equal(computeFormula([a, b, { element: 'H', x: 0, y: 1, z: 0 }]), 'C2H');
  assert.equal(formatFormula('CH3Cl2', -1), 'CH₃Cl₂⁻');
  assert.equal(formatFormula('NH4', 1), 'NH₄⁺');
  assert.equal(formatFormula('SO4', -2), 'SO₄²⁻');
  assert.equal(inferBonds([a, b, c]).length, 2);
});

test('xyzParser parses multi-frame trajectories and extracts energies', () => {
  const sample = `
3
Frame 1 Energy = -76.401234
O 0.000 0.000 0.000
H 0.957 0.000 0.000
H -0.240 0.927 0.000
3
Frame 2 E = -76.425678
O 0.000 0.000 0.000
H 0.960 0.000 0.000
H -0.238 0.930 0.000
`.trim();
  const ds = parseXyz(sample, 'water_traj.xyz');
  assert.equal(ds.frames.length, 2);
  assert.equal(ds.summary.formula, 'H2O');
  assert.ok(Math.abs((ds.frames[0].energy ?? 0) + 76.401234) < 1e-6);
  assert.ok(Math.abs((ds.frames[1].energy ?? 0) + 76.425678) < 1e-6);
});

test('gaussianParser extracts geometry, SCF, thermo, HOMO-LUMO, Mulliken, freqs, and TD-DFT', () => {
  const log = `
 # B3LYP/6-31G(d) opt freq td
 Charge = 0 Multiplicity = 1
                         Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          8           0        0.000000    0.000000    0.117300
      2          1           0        0.000000    0.757200   -0.469200
      3          1           0        0.000000   -0.757200   -0.469200
 ---------------------------------------------------------------------
 SCF Done:  E(RB3LYP) =  -76.421456789     A.U. after   8 cycles
 Alpha  occ. eigenvalues --   -0.58000  -0.31000
 Alpha virt. eigenvalues --    0.08000   0.25000
 Mulliken charges:
               1
     1  O   -0.650000
     2  H    0.325000
     3  H    0.325000
 Sum of Mulliken charges =   0.00000
 Dipole moment (field-independent basis, Debye):
    X=              0.0000    Y=              0.0000    Z=             -1.8500  Tot=              1.8500
 Zero-point correction=                           0.021123 (Hartree/Particle)
 Sum of electronic and thermal Free Energies=     -76.418901
 Excited State   1:      Singlet-A1     7.4500 eV  166.42 nm  f=0.0520
                      1   2
                      A1  B2
 Frequencies --   -150.2500   1650.4000
 Red. masses --      1.0500      1.0800
 IR Inten    --     45.1000     72.3000
  Atom  AN      X      Y      Z        X      Y      Z
     1   8     0.00   0.00   0.10     0.00   0.00  -0.07
     2   1     0.00   0.50  -0.40     0.00   0.45   0.55
     3   1     0.00  -0.50  -0.40     0.00  -0.45   0.55
`.trim();

  const ds = parseGaussianLog(log, 'water.log');
  assert.equal(ds.frames.length, 1);
  assert.equal(ds.summary.formula, 'H2O');
  assert.ok(Math.abs((ds.summary.scfEnergy ?? 0) + 76.421456789) < 1e-6);
  assert.ok(Math.abs((ds.summary.zpe ?? 0) - 0.021123) < 1e-6);
  assert.ok(Math.abs((ds.summary.gibbsFreeEnergy ?? 0) + 76.418901) < 1e-6);
  assert.ok(Math.abs((ds.summary.homoLumoGapEv ?? 0) - (0.39 * 27.211386245988)) < 1e-3);
  assert.ok(Math.abs((ds.summary.dipoleDebye ?? 0) - 1.85) < 1e-4);
  assert.equal(ds.frames[0].atoms[0].charge, -0.65);
  assert.equal(ds.modes.length, 2);
  assert.equal(ds.modes[0].frequency, -150.25);
  assert.equal(ds.summary.imaginaryCount, 1);
  assert.equal(ds.excitedStates.length, 1);
  assert.equal(ds.excitedStates[0].wavelengthNm, 166.42);
});

test('orcaParser extracts geometry, energy, frequencies, IR, normal modes, and TD-DFT', () => {
  const out = `
|  1> ! B3LYP def2-SVP Opt Freq
Total Charge           Charge          ....    0
Multiplicity           Mult            ....    1
---------------------------------
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  O      0.000000    0.000000    0.117000
  H      0.000000    0.757000   -0.468000
  H      0.000000   -0.757000   -0.468000
FINAL SINGLE POINT ENERGY     -76.345678901234
Zero point energy                ...      0.02145678 Eh
Final Gibbs free energy          ...    -76.34123456 Eh
-----------------------
VIBRATIONAL FREQUENCIES
-----------------------
   0:      -210.50 cm**-1 ***imaginary mode***
   1:      1620.40 cm**-1
   2:      3710.20 cm**-1
------------
NORMAL MODES
------------
                  0          1          2
      0      0.00000    0.00000    0.00000
      1      0.00000    0.00000    0.00000
      2      0.10000   -0.07000    0.06000
      3      0.00000    0.00000    0.00000
      4      0.50000    0.45000    0.52000
      5     -0.40000    0.55000   -0.40000
      6      0.00000    0.00000    0.00000
      7     -0.50000   -0.45000   -0.52000
      8     -0.40000    0.55000   -0.40000
-----------
IR SPECTRUM
-----------
   0:   -210.50    0.001000    18.50   0.000100
   1:   1620.40    0.002000    65.20   0.000200
   2:   3710.20    0.003000    24.10   0.000300
ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS
   1   58200.0   171.8   0.042000
`.trim();

  const ds = parseOrcaOut(out, 'water.out');
  assert.equal(ds.frames.length, 1);
  assert.equal(ds.summary.formula, 'H2O');
  assert.ok(Math.abs((ds.summary.scfEnergy ?? 0) + 76.345678901234) < 1e-6);
  assert.equal(ds.modes.length, 3);
  assert.equal(ds.summary.imaginaryCount, 1);
  assert.equal(ds.modes[1].irIntensity, 65.2);
  assert.equal(ds.modes[0].displacements.length, 3);
  assert.equal(ds.excitedStates.length, 1);
  assert.equal(ds.excitedStates[0].wavelengthNm, 171.8);
});

test('cubeParser and Marching Tetrahedra generate valid positive and negative lobe meshes', () => {
  const demo = createEthenePiCubeDemo();
  assert.ok(demo.cube);
  const posMesh = extractIsosurfaceMesh(demo.cube!, 0.05, 1);
  const negMesh = extractIsosurfaceMesh(demo.cube!, 0.05, -1);
  assert.ok(posMesh.vertexCount > 100, `expected >100 positive verts, got ${posMesh.vertexCount}`);
  assert.ok(negMesh.vertexCount > 100, `expected >100 negative verts, got ${negMesh.vertexCount}`);
  assert.equal(posMesh.vertexCount % 3, 0);
  // Normals should be finite unit vectors
  const nLen = Math.hypot(posMesh.normals[0], posMesh.normals[1], posMesh.normals[2]);
  assert.ok(Math.abs(nLen - 1.0) < 1e-4);

  // Also test parseCubeVolume on a minimal synthetic .cube file
  const cubeText = [
    'Test Cube',
    'Synthetic',
    '   1    0.0    0.0    0.0',
    '   2    0.5    0.0    0.0',
    '   2    0.0    0.5    0.0',
    '   2    0.0    0.0    0.5',
    '   6    6.0    0.0    0.0    0.0',
    '0.1 -0.1 0.2 -0.2 0.3 -0.3',
    '0.4 -0.4',
  ].join('\n');
  const vol = parseCubeVolume(cubeText);
  assert.equal(vol.atoms.length, 1);
  assert.equal(vol.atoms[0].element, 'C');
  assert.equal(vol.nx, 2);
  assert.equal(vol.hasNegative, true);
});

test('built-in demos are complete and physically structured', () => {
  const sn2 = createSn2Demo();
  assert.equal(sn2.frames.length, 9);
  assert.equal(sn2.summary.imaginaryCount, 1);
  assert.ok(sn2.modes[0].frequency < 0);
  assert.ok(sn2.excitedStates.length >= 3);
  const tsBonds = inferBonds(sn2.frames[4].atoms);
  assert.equal(tsBonds.filter((b) => b.partial).length, 2);
  assert.equal(tsBonds.filter((b) => !b.partial).length, 3);

  const scan = createButaneScanDemo();
  assert.equal(scan.frames.length, 18);
  assert.ok(scan.frames.every((f) => f.energy !== undefined));
});

test('uffOptimizer lowers stretched bond energy and addAutoHydrogens saturates carbon', () => {
  const stretched = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'C', x: 2.1, y: 0, z: 0 },
  ];
  const res = optimizeGeometryUff(stretched, [{ a: 0, b: 1, order: 1 }], 80);
  assert.ok(res.energyFinal < res.energyInitial);
  const finalDist = measureDistance(res.atoms[0], res.atoms[1]);
  assert.ok(finalDist > 1.3 && finalDist < 1.75, `unexpected relaxed C-C length ${finalDist}`);

  const withH = addAutoHydrogens([{ element: 'C', x: 0, y: 0, z: 0 }]);
  assert.equal(withH.length, 5);
  assert.equal(withH.filter((a) => a.element === 'H').length, 4);
});

test('gifEncoder produces valid GIF89a animated header and Eigenblick themes are loaded', () => {
  const frameA = new Uint8ClampedArray(4 * 4 * 4).fill(255);
  const frameB = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < frameB.length; i += 4) { frameB[i] = 93; frameB[i + 1] = 110; frameB[i + 2] = 229; frameB[i + 3] = 255; }
  const gif = encodeAnimatedGif(4, 4, [frameA, frameB], 100);
  assert.equal(String.fromCharCode(...gif.slice(0, 6)), 'GIF89a');
  assert.equal(gif[gif.length - 1], 0x3b);
  assert.equal(DARK_THEME_PRESETS.length, 6);
  assert.equal(LIGHT_THEME_PRESETS.length, 6);
});

test('periodic table has all 118 elements and searchElements finds by symbol, Spanish/English name, and Z', () => {
  assert.equal(ALL_ELEMENTS.length, 118);
  assert.equal(searchElements('Pd')[0]?.symbol, 'Pd');
  assert.equal(searchElements('Oro')[0]?.symbol, 'Au');
  assert.equal(searchElements('Gold')[0]?.symbol, 'Au');
  assert.equal(searchElements('79')[0]?.symbol, 'Au');
  assert.equal(searchElements('118')[0]?.symbol, 'Og');
});

test('regression: Gaussian multi-step HOMO-LUMO, multi-line route, TD-DFT transitions, and SCF alignment', () => {
  const log = `
 #p wB97XD/def2-TZVP
 opt freq td=(nstates=3)
 ----------------------------------------------------------------------
                         Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          6           0        0.000000    0.000000    0.000000
      2          8           0        0.000000    0.000000    1.250000
 ---------------------------------------------------------------------
 SCF Done:  E(RwB97XD) =  -113.100000     A.U. after   8 cycles
 Alpha  occ. eigenvalues --   -0.50000
 Alpha virt. eigenvalues --    0.10000
                         Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          6           0        0.000000    0.000000    0.000000
      2          8           0        0.000000    0.000000    1.130000
 ---------------------------------------------------------------------
 SCF Done:  E(RwB97XD) =  -113.310000     A.U. after   6 cycles
 Alpha  occ. eigenvalues --   -0.40000
 Alpha virt. eigenvalues --    0.20000
 Excited State   1:      Singlet-A1     8.5000 eV  145.86 nm  f=0.1200
      7 -> 8         0.68412
`.trim();
  const ds = parseGaussianLog(log, 'co_opt.log');
  assert.ok(ds.summary.method?.includes('opt freq td'));
  // HOMO = -0.40 Ha, LUMO = +0.20 Ha (from step 2, NOT step 1!) -> gap = 0.60 Ha
  assert.ok(Math.abs((ds.summary.homoLumoGapEv ?? 0) - 0.60 * 27.211386245988) < 1e-3);
  assert.equal(ds.excitedStates[0]?.label, '7→8 (0.68)');
  assert.equal(ds.frames.length, 2);
  assert.equal(ds.frames[1].energy, -113.31);
});

test('regression: ORCA 6 ORBITAL ENERGIES and new TD-DFT table format', () => {
  const out = `
|  1> ! wB97X-D4 def2-TZVP TDDFT
---------------------------------
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  O      0.000000    0.000000    0.000000
  H      0.000000    0.757000   -0.586000
  H      0.000000   -0.757000   -0.586000
FINAL SINGLE POINT ENERGY     -76.410000000
ORBITAL ENERGIES
----------------
  NO   OCC          E(Eh)            E(eV)
   0   2.0000     -19.200000      -522.4586
   4   2.0000      -0.320000        -8.7076
   5   0.0000       0.060000         1.6327
ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS
   Transition      Energy    Energy  Wavelength fosc(D2)
                    (eV)     (cm-1)    (nm)
--------------------------------------------------------------------
   0-1A  ->  1-1A   7.412   59781.8    167.3   0.051200000
   0-1A  ->  2-1A   9.120   73557.8    135.9   0.112000000
`.trim();
  const ds = parseOrcaOut(out, 'water_orca6.out');
  assert.ok(Math.abs((ds.summary.homoEv ?? 0) + 8.7076) < 1e-3);
  assert.ok(Math.abs((ds.summary.lumoEv ?? 0) - 1.6327) < 1e-3);
  assert.ok(Math.abs((ds.summary.homoLumoGapEv ?? 0) - 10.3403) < 1e-3);
  assert.equal(ds.excitedStates.length, 2);
  assert.equal(ds.excitedStates[0].wavelengthNm, 167.3);
  assert.equal(ds.excitedStates[0].oscillatorStrength, 0.0512);
});

test('regression: multi-MO cube de-interleaving and Auto-H with manual triple bond', () => {
  // Multi-MO cube: nAtoms = -1, nMos = 2 (interleaved [mo1, mo2] per voxel)
  const cubeText = [
    'Multi-MO Cube',
    'MO 10 and 11',
    '  -1    0.0    0.0    0.0',
    '   2    0.5    0.0    0.0',
    '   2    0.0    0.5    0.0',
    '   2    0.0    0.0    0.5',
    '   6    6.0    0.0    0.0    0.0',
    '   2   10   11',
    '0.10 9.99 0.20 9.99 0.30 9.99',
    '0.40 9.99 -0.10 9.99 -0.20 9.99',
    '-0.30 9.99 -0.40 9.99',
  ].join('\n');
  const vol = parseCubeVolume(cubeText);
  assert.ok(Math.abs(vol.data[0] - 0.1) < 1e-5);
  assert.ok(Math.abs(vol.data[1] - 0.2) < 1e-5);
  assert.ok(Math.abs(vol.data[7] + 0.4) < 1e-5);
  assert.ok(vol.maxAbs < 1.0, `MO #2 sentinel 9.99 leaked into MO #1: maxAbs=${vol.maxAbs}`);

  // Auto-H with explicit C≡C triple bond should add only 1 H per carbon (acetylene C2H2)
  const c2 = [
    { element: 'C', x: -0.6, y: 0, z: 0 },
    { element: 'C', x: 0.6, y: 0, z: 0 },
  ];
  const acetylene = addAutoHydrogens(c2, [{ a: 0, b: 1, order: 3 }]);
  assert.equal(acetylene.length, 4);
  assert.equal(acetylene.filter((a) => a.element === 'H').length, 2);
});

test('geometryEdit sets exact bond distance, angle, and dihedral while keeping fixed fragment intact', () => {
  const chain = [
    { element: 'C', x: 0, y: 1.5, z: 0 },
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'C', x: 1.5, y: 0, z: 0 },
    { element: 'C', x: 1.5, y: 1.5, z: 0 },
  ];
  const bonds = [
    { a: 0, b: 1, order: 1 },
    { a: 1, b: 2, order: 1 },
    { a: 2, b: 3, order: 1 },
  ];

  // Distance C1-C2 -> 1.80 Å (moves C2 and C3 together)
  const stretched = setBondDistance(chain, bonds, 1, 2, 1.8);
  assert.ok(Math.abs(measureDistance(stretched[1], stretched[2]) - 1.8) < 1e-5);
  assert.ok(Math.abs(measureDistance(stretched[2], stretched[3]) - 1.5) < 1e-5);

  // Angle C0-C1-C2 -> 120°
  const angled = setBondAngle(chain, bonds, 0, 1, 2, 120);
  assert.ok(Math.abs(measureAngle(angled[0], angled[1], angled[2]) - 120) < 1e-3);

  // Dihedral C0-C1-C2-C3 -> 60°
  const twisted = setDihedralAngle(chain, bonds, 0, 1, 2, 3, 60);
  assert.ok(Math.abs(measureDihedral(twisted[0], twisted[1], twisted[2], twisted[3]) - 60) < 1e-2);

  // XYZ round-trip
  const xyzStr = formatXyz(chain, 'test-chain');
  const parsed = parseXyz(xyzStr, 'test.xyz');
  assert.equal(parsed.frames[0].atoms.length, 4);
});

test('compChemBuilder generates rigorous ORCA and Gaussian inputs from 3D geometry', () => {
  const h2o = [
    { element: 'O', x: 0, y: 0, z: 0 },
    { element: 'H', x: 0.757, y: 0.586, z: 0 },
    { element: 'H', x: -0.757, y: 0.586, z: 0 },
  ];
  const orcaRes = buildCompChemInput({
    engine: 'orca',
    jobType: 'opt_freq',
    functional: 'M06-2X',
    basis: 'def2-TZVP',
    dispersion: false,
    counterpoise: false,
    solventModel: 'none',
    solventIdx: 0,
    nstates: 10,
    root: 1,
    spinStates: 'singlets',
    useTda: false,
    wantNto: false,
    wantSoc: false,
    charge: 0,
    mult: 1,
    nprocs: 4,
    memGb: 8,
    title: 'water',
    atoms: h2o,
  });
  assert.ok(orcaRes.input.includes('M062X'), 'ORCA M06-2X must omit hyphen');
  assert.ok(orcaRes.input.includes('* xyz 0 1'));

  const g16Warn = buildCompChemInput({
    engine: 'gaussian',
    jobType: 'sp',
    functional: 'DLPNO-CCSD(T)',
    basis: 'def2-TZVP',
    dispersion: false,
    counterpoise: false,
    solventModel: 'none',
    solventIdx: 0,
    nstates: 10,
    root: 1,
    spinStates: 'singlets',
    useTda: false,
    wantNto: false,
    wantSoc: false,
    charge: 0,
    mult: 1,
    nprocs: 4,
    memGb: 8,
    title: 'water',
    atoms: h2o,
  });
  assert.ok(g16Warn.warnings.length > 0, 'Gaussian must warn on ORCA-only DLPNO-CCSD(T)');
});

test('fragments, Z-Matrix formatting, and frozen atoms during UFF relaxation', () => {
  const methane = [{ element: 'C', x: 0, y: 0, z: 0 }];
  const tolueneCore = attachFragment(methane, 'ph', 0);
  assert.equal(tolueneCore.length, 12); // 1 C + 11 atoms of phenyl (-C6H5)

  const zmat = formatZMatrix(tolueneCore.slice(0, 4), 'ztest');
  assert.ok(zmat.includes('# ztest'));
  assert.equal(zmat.trim().split('\n').length, 5);

  // Freeze atom 0 during UFF relaxation: atom 0 must stay at exact (0,0,0) while atom 1 moves
  const stretched = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'C', x: 2.2, y: 0, z: 0 },
  ];
  const res = optimizeGeometryUff(stretched, [{ a: 0, b: 1, order: 1 }], 60, new Set([0]));
  assert.equal(res.atoms[0].x, 0);
  assert.equal(res.atoms[0].y, 0);
  assert.equal(res.atoms[0].z, 0);
  assert.ok(res.atoms[1].x < 2.0, `unfrozen atom should relax toward equilibrium, got ${res.atoms[1].x}`);
});

test('project docs survive a serialize → JSON → revive round-trip (Excel-style tabs)', () => {
  const ds = createEthenePiCubeDemo();
  ds.rawText = 'GIGANTIC LOG'.repeat(50); // must NOT be persisted
  const doc = docFromDataset(ds, 0);
  doc.customBonds = [{ a: 0, b: 1, order: 2 }];
  doc.measurements = [{ id: 'm1', kind: 'distance', atoms: [0, 1], value: 1.34, visible: true }];
  doc.dirty = true;

  const ser = JSON.parse(JSON.stringify(serializeProjectDoc(doc))) as Record<string, unknown>;
  const serDs = ser.dataset as Record<string, unknown>;
  assert.ok(!('rawText' in serDs), 'rawText must be stripped before persistence');
  const serCube = serDs.cube as Record<string, unknown>;
  assert.ok(!('data' in serCube), 'raw Float32Array cube.data must not be duplicated alongside dataB64');
  assert.equal(typeof serCube.dataB64, 'string');

  const revived = reviveProjectDoc(ser);
  assert.ok(revived, 'revive must succeed');
  assert.equal(revived!.dataset.frames.length, ds.frames.length);
  assert.equal(revived!.dataset.cube?.data.length, ds.cube?.data.length, 'cube volume must survive as base64');
  assert.deepEqual(revived!.customBonds, doc.customBonds);
  assert.equal(revived!.measurements.length, 1);
  assert.equal(revived!.dirty, false, 'revived docs start clean until edited in the current session');
  assert.equal(revived!.undo.length, 0, 'undo stacks are session-only');

  // Quota-exceeded fallback: stripCube keeps atoms/modes but drops the volume
  const ser2 = JSON.parse(JSON.stringify(serializeProjectDoc(doc, true))) as Record<string, unknown>;
  const revived2 = reviveProjectDoc(ser2);
  assert.ok(revived2);
  assert.equal(revived2!.dataset.cube, undefined);
  assert.equal(revived2!.dataset.frames.length, ds.frames.length);

  // Corrupt payload → null, never throws
  assert.equal(reviveProjectDoc({ dataset: { frames: [] } }), null);
  assert.equal(reviveProjectDoc(null), null);
});

test('valence-aware builder: C -> CH4, attach -> CH3-CH3, bond edits -> C2H6/C2H4/C2H2', () => {
  // 1. Place C in empty space -> CH4 with tetrahedral geometry (~109.5°)
  const ch4 = placeAtomWithValence([], null, 'C', [0, 0, 0], true);
  assert.equal(computeFormula(ch4.atoms), 'CH4');
  assert.equal(ch4.atoms.length, 5);
  const hchAngle = measureAngle(ch4.atoms[1], ch4.atoms[0], ch4.atoms[2]);
  assert.ok(Math.abs(hchAngle - 109.47) < 0.5, `expected tetrahedral ~109.5°, got ${hchAngle}`);

  // 2. Click on an H of CH4 with C -> replace H and saturate -> CH3-CH3
  const ethaneFromH = attachAtomWithValence(ch4.atoms, ch4.customBonds, 1, 'C', true);
  assert.equal(computeFormula(ethaneFromH.atoms), 'C2H6');
  assert.equal(ethaneFromH.atoms.length, 8);
  const ccDist = measureDistance(ethaneFromH.atoms[0], ethaneFromH.atoms[1]);
  assert.ok(ccDist > 1.4 && ccDist < 1.65, `expected C-C ~1.52 Å, got ${ccDist}`);

  // 3. Click on saturated C of CH4 with C -> substitute one H -> CH3-CH3
  const ethaneFromC = attachAtomWithValence(ch4.atoms, ch4.customBonds, 0, 'C', true);
  assert.equal(computeFormula(ethaneFromC.atoms), 'C2H6');
  assert.equal(ethaneFromC.atoms.length, 8);

  // 4. Two separate CH4 molecules linked with single bond -> CH3-CH3
  const ch4B = placeAtomWithValence(ch4.atoms, null, 'C', [2.0, 0, 0], true);
  assert.equal(computeFormula(ch4B.atoms), 'C2H8');
  const linkedSingle = applyBondWithValence(ch4B.atoms, ch4B.customBonds, 0, 5, 'single', true);
  assert.equal(computeFormula(linkedSingle.atoms), 'C2H6');

  // 5. Upgrade C-C bond to double -> CH2=CH2, then triple -> HC≡CH
  const cIndices = linkedSingle.atoms
    .map((a, i) => (a.element === 'C' ? i : -1))
    .filter((i) => i >= 0);
  const ethene = applyBondWithValence(linkedSingle.atoms, linkedSingle.customBonds, cIndices[0], cIndices[1], 'double', true);
  assert.equal(computeFormula(ethene.atoms), 'C2H4');
  const cIndices2 = ethene.atoms
    .map((a, i) => (a.element === 'C' ? i : -1))
    .filter((i) => i >= 0);
  const ethyne = applyBondWithValence(ethene.atoms, ethene.customBonds, cIndices2[0], cIndices2[1], 'triple', true);
  assert.equal(computeFormula(ethyne.atoms), 'C2H2');

  // 6. Place fragment at exact click coordinates and attach with valence (CH4 + -Ph -> toluene C7H8)
  const placedPh = placeFragmentAtPosition([], 'ph', [1.5, -2.0, 0.5]);
  assert.equal(computeFormula(placedPh), 'C6H5');
  assert.ok(Math.abs(placedPh[0].x - 1.5) < 1e-6);
  assert.ok(Math.abs(placedPh[0].y + 2.0) < 1e-6);
  assert.ok(Math.abs(placedPh[0].z - 0.5) < 1e-6);

  const toluene = attachFragmentWithValence(ch4.atoms, ch4.customBonds, 'ph', 1, true);
  assert.equal(computeFormula(toluene.atoms), 'C7H8');
  const methanol = attachFragmentWithValence(ch4.atoms, ch4.customBonds, 'oh', 0, true);
  assert.equal(computeFormula(methanol.atoms), 'CH4O');
});

test('parseMolOrSdf parses V2000 MOL and multi-record SDF with energy', () => {
  const mol = [
    'Water',
    '  Eigenblick',
    '',
    '  3  2  0  0  0  0  0  0  0  0999 V2000',
    '    0.0000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
    '    0.7570    0.5860    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
    '   -0.7570    0.5860    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
    '  1  2  1  0',
    '  1  3  1  0',
    'M  END',
  ].join('\n');
  const dsMol = parseMolOrSdf(mol, 'water.mol');
  assert.equal(dsMol.source, 'mol');
  assert.equal(dsMol.frames.length, 1);
  assert.equal(dsMol.summary.formula, 'H2O');

  const sdf = `${mol}\n> <ENERGY>\n-76.4012\n\n$$$$\n${mol}\n> <ENERGY>\n-76.4100\n\n$$$$\n`;
  const dsSdf = parseQuantumFile('waters.sdf', sdf);
  assert.equal(dsSdf.source, 'sdf');
  assert.equal(dsSdf.frames.length, 2);
  assert.equal(dsSdf.frames[0].energy, -76.4012);
  assert.equal(dsSdf.frames[1].energy, -76.41);

  // Title containing "V2000" must not confuse the counts line detector
  const titledMol = mol.replace('Water', 'Ligand V2000 test');
  const dsTitled = parseMolOrSdf(titledMol, 'titled.mol');
  assert.equal(dsTitled.frames[0].atoms.length, 3);
  assert.equal(dsTitled.summary.formula, 'H2O');
});

test('parsePdb parses multi-model PDB structures', () => {
  const pdb = [
    'MODEL        1',
    'ATOM      1  O   HOH A   1       0.000   0.000   0.000  1.00  0.00           O',
    'ATOM      2  H1  HOH A   1       0.757   0.586   0.000  1.00  0.00           H',
    'ATOM      3  H2  HOH A   1      -0.757   0.586   0.000  1.00  0.00           H',
    'ENDMDL',
    'MODEL        2',
    'HETATM    1  C1  LIG A   2       1.000   0.000   0.000  1.00  0.00           C',
    'HETATM    2  O1  LIG A   2       2.200   0.000   0.000  1.00  0.00           O',
    'ENDMDL',
  ].join('\n');
  const ds = parsePdb(pdb, 'sample.pdb');
  assert.equal(ds.source, 'pdb');
  assert.equal(ds.frames.length, 2);
  assert.equal(ds.frames[0].atoms.length, 3);
  assert.equal(ds.frames[1].atoms.length, 2);
  assert.equal(ds.summary.formula, 'CO');
});

test('parseCif parses fractional coordinates with unit cell parameters', () => {
  const cif = [
    'data_nacl',
    '_cell_length_a   5.640(2)',
    '_cell_length_b   5.640(2)',
    '_cell_length_c   5.640(2)',
    '_cell_angle_alpha 90',
    '_cell_angle_beta  90',
    '_cell_angle_gamma 90',
    'loop_',
    '_atom_site_label',
    '_atom_site_type_symbol',
    '_atom_site_fract_x',
    '_atom_site_fract_y',
    '_atom_site_fract_z',
    'Na1 Na 0.0 0.0 0.0',
    'Cl1 Cl 0.5 0.5 0.5',
  ].join('\n');
  const ds = parseCif(cif, 'nacl.cif');
  assert.equal(ds.source, 'cif');
  assert.equal(ds.frames[0].atoms.length, 2);
  assert.ok(Math.abs(ds.frames[0].atoms[1].x - 2.82) < 1e-4);
  assert.ok(Math.abs(ds.frames[0].atoms[1].y - 2.82) < 1e-4);
  assert.ok(Math.abs(ds.frames[0].atoms[1].z - 2.82) < 1e-4);
});

test('Gaussian and ORCA parsers extract optimization convergence and termination status', () => {
  const gLog = `
                         Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          8           0        0.000000    0.000000    0.000000
      2          1           0        0.757000    0.586000    0.000000
 ---------------------------------------------------------------------
 SCF Done:  E(RB3LYP) =  -76.420000     A.U. after   6 cycles
         Item               Value     Threshold  Converged?
 Maximum Force            0.000015     0.000450     YES
 RMS     Force            0.000005     0.000300     YES
 Maximum Displacement     0.000231     0.001800     YES
 RMS     Displacement     0.000091     0.001200     YES
 Normal termination of Gaussian 16 at Sun Dec 27 18:00:00 2026.
`.trim();
  const gDs = parseGaussianLog(gLog, 'opt.log');
  assert.equal(gDs.summary.termination, 'normal');
  assert.equal(gDs.convergence?.length, 1);
  assert.equal(gDs.convergence?.[0].maxForceConverged, true);
  assert.equal(gDs.convergence?.[0].rmsDisp, 0.000091);

  const oOut = `
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  O      0.000000    0.000000    0.000000
  H      0.757000    0.586000    0.000000
FINAL SINGLE POINT ENERGY     -76.415000000
          .--------------------.
          |Geometry convergence|
          '--------------------'
Item                value                   Tolerance       Converged
---------------------------------------------------------------------
Energy change      -0.0000012345            0.0000050000      YES
RMS gradient        0.0000123456            0.0001000000      YES
MAX gradient        0.0000456789            0.0003000000      YES
RMS step            0.0001234567            0.0020000000      YES
MAX step            0.0003456789            0.0040000000      YES
                       ****ORCA TERMINATED NORMALLY****
`.trim();
  const oDs = parseOrcaOut(oOut, 'opt.out');
  assert.equal(oDs.summary.termination, 'normal');
  assert.equal(oDs.convergence?.length, 1);
  assert.equal(oDs.convergence?.[0].energyChangeConverged, true);
  assert.equal(oDs.convergence?.[0].maxForce, 0.0000456789);
});

test('parseMolden parses H2 STO-3G basis, MOs, HOMO/LUMO gap, and evaluates on-the-fly cubes', () => {
  const molden = `[Molden Format]
[Atoms] (AU)
H 1 1  0.000000  0.000000 -0.700000
H 2 1  0.000000  0.000000  0.700000
[GTO]
  1 0
 s   3 1.00
  3.42525091D+00  1.54328967D-01
  6.23913730D-01  5.35328142D-01
  1.68855404D-01  4.44634542D-01

  2 0
 s   3 1.00
  3.42525091D+00  1.54328967D-01
  6.23913730D-01  5.35328142D-01
  1.68855404D-01  4.44634542D-01

[MO]
 Sym= 1a
 Ene= -0.57820
 Spin= Alpha
 Occup= 2.0
   1  0.54893
   2  0.54893
 Sym= 2a
 Ene=  0.67027
 Spin= Alpha
 Occup= 0.0
   1  1.21146
   2 -1.21146
`;
  const ds = parseQuantumFile('h2.molden', molden);
  assert.equal(ds.source, 'molden');
  assert.equal(ds.summary.formula, 'H2');
  assert.equal(ds.orbitalBasis?.shells.length, 2);
  assert.equal(ds.orbitalBasis?.mos.length, 2);
  assert.equal(ds.orbitalBasis?.homoIndex, 0);
  assert.ok(ds.summary.homoLumoGapEv !== undefined && ds.summary.homoLumoGapEv > 30);
  assert.ok(ds.cube && ds.cube.maxAbs > 0.1, 'HOMO cube must be evaluated automatically');

  const lumoCube = evaluateMoGrid(ds.orbitalBasis!, ds.frames[0].atoms, 1, 18);
  assert.equal(lumoCube.hasNegative, true, 'antibonding LUMO must have both positive and negative lobes');
  assert.ok(lumoCube.title.startsWith('LUMO'));
});

test('parseFchk parses Gaussian formatted checkpoint, MOs, and evaluates point-charge ESP', () => {
  const fchk = `H2 minimal
SP        RHF                                     STO-3G
Number of atoms                            I                2
Charge                                     I                0
Multiplicity                               I                1
Number of alpha electrons                  I                1
Total Energy                               R      -1.116714325000000E+00
Atomic numbers                             I   N=           2
           1           1
Current cartesian coordinates              R   N=           6
  0.00000000E+00  0.00000000E+00 -7.00000000E-01  0.00000000E+00  0.00000000E+00
  7.00000000E-01
Shell types                                I   N=           2
           0           0
Number of primitives per shell             I   N=           2
           3           3
Shell to atom map                          I   N=           2
           1           2
Primitive exponents                        R   N=           6
  3.42525091E+00  6.23913730E-01  1.68855404E-01  3.42525091E+00  6.23913730E-01
  1.68855404E-01
Contraction coefficients                   R   N=           6
  1.54328967E-01  5.35328142E-01  4.44634542E-01  1.54328967E-01  5.35328142E-01
  4.44634542E-01
Alpha Orbital Energies                     R   N=           2
 -5.78200000E-01  6.70270000E-01
Alpha MO coefficients                      R   N=           4
  5.48930000E-01  5.48930000E-01  1.21146000E+00 -1.21146000E+00
Mulliken Charges                           R   N=           2
  2.00000000E-01 -2.00000000E-01
`;
  const ds = parseFchk(fchk, 'h2.fchk');
  assert.equal(ds.source, 'fchk');
  assert.equal(ds.summary.formula, 'H2');
  assert.equal(ds.orbitalBasis?.mos.length, 2);
  assert.equal(ds.orbitalBasis?.homoIndex, 0);
  assert.ok(Math.abs(ds.frames[0].atoms[0].z + 0.7 * 0.529177210903) < 1e-4);
  assert.ok(ds.cube && ds.cube.maxAbs > 0.1);

  const esp = evaluateEspGrid(ds.frames[0].atoms, 16);
  assert.equal(esp.hasNegative, true, 'opposite Mulliken charges must produce both +/- ESP lobes');
  assert.ok(esp.maxAbs > 0.01);
});
