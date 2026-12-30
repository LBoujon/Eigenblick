import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_ELEMENTS,
  computeFormula,
  detectHydrogenBonds,
  formatFormula,
  inferBonds,
  measureAngle,
  measureDihedral,
  measureDistance,
  resolveAtomicCharges,
  searchElements,
} from '../src/chemistry/elements.ts';
import { createButaneScanDemo } from '../src/demos/butaneScan.ts';
import { createEthenePiCubeDemo } from '../src/demos/ethenePiCube.ts';
import { createSn2Demo } from '../src/demos/sn2TransitionState.ts';
import { createWaterElfDemo } from '../src/demos/waterElf.ts';
import { parseCif } from '../src/parsers/cifParser.ts';
import { formatCubeFile, parseCubeVolume } from '../src/parsers/cubeParser.ts';
import { parseFchk } from '../src/parsers/fchkParser.ts';
import { parseGaussianLog } from '../src/parsers/gaussianParser.ts';
import { parseQuantumFile } from '../src/parsers/index.ts';
import { parseMolOrSdf } from '../src/parsers/molParser.ts';
import { parseMolden } from '../src/parsers/moldenParser.ts';
import { parseOrcaOut } from '../src/parsers/orcaParser.ts';
import {
  classifyElfBasinCube,
  countBasisFunctions,
  ELF_BASIN_BOND,
  ELF_BASIN_CORE,
  ELF_BASIN_LONE,
  elfValueToRgb,
  evaluateDensityGrid,
  evaluateElfGrid,
  evaluateEspGrid,
  evaluateEspMappedGrid,
  evaluateEspOnExactDensityGrid,
  evaluateMoGrid,
  formatMoTag,
  summarizeExternalElfBasinCube,
} from '../src/chemistry/moEvaluator.ts';
import {
  buildHermiteDensityPairs,
  computeOverlapMatrix,
  evalBoysArray,
  evaluateExactQmEspPoints,
  symmetricMatrixSqrt,
} from '../src/chemistry/gtoIntegrals.ts';
import { computeMolecularAnalytics } from '../src/chemistry/molecularAnalytics.ts';
import {
  analyzeTheodoreTransitions,
  analyzeTheodoreWithBasis,
  buildTheodoreDataFromExcitedStates,
  computeMoFragmentWeights,
  computeMoFragmentWeightsDetailed,
} from '../src/chemistry/theodore.ts';
import {
  appendAtomsWithOffset,
  detectQueryKind,
  fetchMoleculeByQuery,
} from '../src/chemistry/moleculeImport.ts';
import { parsePdb } from '../src/parsers/pdbParser.ts';
import { parseXyz } from '../src/parsers/xyzParser.ts';
import { buildCompChemInput, computeElectronCheck } from '../src/chemistry/compChemBuilder.ts';
import {
  attachFragment,
  attachFragmentWithValence,
  createCustomFragmentFromAtoms,
  placeFragmentAtPosition,
  placeFragmentAtPositionWithBonds,
} from '../src/chemistry/fragments.ts';
import {
  alignPrincipalAxes,
  displaceAlongMode,
  formatXyz,
  formatZMatrix,
  invertEnantiomer,
  rotateFragmentAroundBond,
  setBondAngle,
  setBondDistance,
  setDihedralAngle,
} from '../src/chemistry/geometryEdit.ts';
import { computeKabschOverlay, detectPointGroup } from '../src/chemistry/symmetryAndRmsd.ts';
import { analyzeStereochemistry, classifyMolecularPair } from '../src/chemistry/stereochemistry.ts';
import {
  buildReactionProfileSvg,
  DEFAULT_REACTION_PATHWAYS,
} from '../src/export/reactionProfileSvg.ts';
import {
  analyzeBoltzmannWarnings,
  computeBoltzmannComparison,
  formatComparisonLatex,
  formatSupportingInformation,
} from '../src/chemistry/thermochemistry.ts';
import {
  docFromDataset,
  reviveProjectDoc,
  serializeProjectDoc,
} from '../src/projects.ts';
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_CATALOG,
  formatShortcutKey,
  matchShortcutAction,
  normalizeKeyEvent,
  normalizeShortcutKey,
  rebindShortcut,
  sanitizeShortcutMap,
} from '../src/shortcuts.ts';
import {
  buildDelimitedCsv,
  buildExcelXml,
  buildLatexTable,
  createDefaultTableExportOptions,
  type TableExportSpec,
} from '../src/export/tableExport.ts';
import {
  addAutoHydrogens,
  addAutoHydrogensWithBonds,
  analyzeValenceWarnings,
  applyBondWithValence,
  attachAtomWithValence,
  optimizeGeometryUff,
  placeAtomWithValence,
  removeAtomsKeepingBonds,
} from '../src/chemistry/uffOptimizer.ts';
import { encodeAnimatedGif } from '../src/export/gifEncoder.ts';
import {
  buildPublicationChartSvg,
  computeNiceTicks,
  getDefaultChartExportConfig,
} from '../src/export/chartSvg.ts';
import { DARK_THEME_PRESETS, LIGHT_THEME_PRESETS } from '../src/themes.ts';
import { extractIsosurfaceMesh } from '../src/renderer/marchingCubes.ts';
import { TRANSLATIONS, t } from '../src/i18n.ts';
import {
  ANGSTROM_TO_BOHR,
  BOHR_TO_ANGSTROM,
  HARTREE_TO_EV,
  HARTREE_TO_KCAL,
  HARTREE_TO_KJ,
  convertEnergy,
  energyUnitLabel,
  formatEnergy,
  formatHartree,
} from '../src/chemistry/units.ts';
import { buildCsv, escapeCsvCell, sanitizeFilename } from '../src/export/dataExport.ts';
import {
  CANVAS_BGS,
  CANVAS_BG_ORDER,
  OUTPUT_PRESETS,
  OUTPUT_PRESET_ORDER,
  RENDER_PRESETS,
  resolveCanvasBgHex,
} from '../src/renderer/presets.ts';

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

test('gifEncoder produces valid GIF89a animated header and Radicraft themes are loaded', () => {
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
  assert.equal(computeFormula(placedPh), 'C6H6');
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

test('Gaussian and ORCA parsers extract GIAO NMR magnetic shielding tensors', () => {
  const gNmr = `
                         Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          6           0        0.000000    0.000000    0.000000
      2          1           0        0.629100    0.629100    0.629100
 ---------------------------------------------------------------------
 SCF GIAO Magnetic shielding tensor (ppm):
      1  C    Isotropic =   191.4200   Anisotropy =     0.0100
      2  H    Isotropic =    31.6500   Anisotropy =     8.4200
`.trim();
  const gDs = parseGaussianLog(gNmr, 'methane_nmr.log');
  assert.equal(gDs.nmrShieldings?.length, 2);
  assert.equal(gDs.nmrShieldings?.[0].atomIndex, 0);
  assert.equal(gDs.nmrShieldings?.[0].element, 'C');
  assert.ok(Math.abs((gDs.nmrShieldings?.[0].isotropicPpm ?? 0) - 191.42) < 1e-4);
  assert.ok(Math.abs((gDs.nmrShieldings?.[1].anisotropyPpm ?? 0) - 8.42) < 1e-4);

  const oNmr = `
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  C      0.000000    0.000000    0.000000
  H      0.629100    0.629100    0.629100
CHEMICAL SHIELDING SUMMARY (ppm)
Nucleus  Element    Isotropic     Anisotropy
-------  -------  ------------  ------------
      0     C         189.250          0.020
      1     H          31.510          7.900
`.trim();
  const oDs = parseOrcaOut(oNmr, 'methane_nmr.out');
  assert.equal(oDs.nmrShieldings?.length, 2);
  assert.equal(oDs.nmrShieldings?.[0].atomIndex, 0);
  assert.equal(oDs.nmrShieldings?.[1].element, 'H');
  assert.ok(Math.abs((oDs.nmrShieldings?.[1].isotropicPpm ?? 0) - 31.51) < 1e-4);
});

test('computeMolecularAnalytics calculates MW, exact mass, ESI-MS adducts, and elemental % offline', () => {
  // Caffeine C8H10N4O2
  const caffeine = [
    ...Array.from({ length: 8 }, () => ({ element: 'C', x: 0, y: 0, z: 0 })),
    ...Array.from({ length: 10 }, () => ({ element: 'H', x: 0, y: 0, z: 0 })),
    ...Array.from({ length: 4 }, () => ({ element: 'N', x: 0, y: 0, z: 0 })),
    ...Array.from({ length: 2 }, () => ({ element: 'O', x: 0, y: 0, z: 0 })),
  ];
  const a = computeMolecularAnalytics(caffeine);
  assert.ok(a, 'expected analytics for non-empty caffeine');
  assert.equal(a.atomCount, 24);
  assert.equal(a.heavyAtomCount, 14);
  assert.ok(Math.abs(a.molecularWeight - 194.19) < 0.05);
  assert.ok(Math.abs(a.exactMass - 194.0804) < 0.001);
  assert.ok(Math.abs(a.esiPlusH - 195.0877) < 0.001);
  assert.ok(Math.abs(a.esiPlusNa - 217.0696) < 0.001);
  assert.ok(Math.abs(a.esiMinusH - 193.0731) < 0.001);
  const pctSum = a.elementalComposition.reduce((acc, e) => acc + e.percent, 0);
  assert.ok(Math.abs(pctSum - 100) < 0.01);
  assert.deepEqual(
    a.elementalComposition.map((e) => e.element),
    ['C', 'H', 'N', 'O']
  );
});

test('evaluateEspMappedGrid generates vertex-colored isosurface and survives project serialization', () => {
  const water = [
    { element: 'O', x: 0, y: 0, z: 0.1173, charge: -0.66 },
    { element: 'H', x: 0, y: 0.7572, z: -0.4692, charge: 0.33 },
    { element: 'H', x: 0, y: -0.7572, z: -0.4692, charge: 0.33 },
  ];
  const cube = evaluateEspMappedGrid(water, 18);
  assert.equal(cube.kind, 'esp-mapped');
  assert.ok(cube.espColorData && cube.espColorData.length === cube.data.length);
  assert.ok(cube.espColorRange && cube.espColorRange[0] < 0 && cube.espColorRange[1] > 0);

  const mesh = extractIsosurfaceMesh(cube, 0.26, 1);
  assert.ok(mesh.vertexCount > 60);
  assert.ok(mesh.colors && mesh.colors.length === mesh.vertexCount * 3);

  const doc = docFromDataset(
    {
      id: 'esp-test',
      name: 'Water ESP',
      source: 'xyz',
      frames: [{ label: 'Water', atoms: water }],
      modes: [],
      excitedStates: [],
      cube,
      summary: { formula: 'H2O', charge: 0, multiplicity: 1 },
    },
    0
  );
  const ser = JSON.parse(JSON.stringify(serializeProjectDoc(doc))) as Record<string, unknown>;
  const revived = reviveProjectDoc(ser);
  assert.ok(revived?.dataset.cube?.espColorData);
  assert.equal(revived?.dataset.cube?.espColorData?.length, cube.espColorData.length);
});

test('detectQueryKind, offline privacy mode gate, and appendAtomsWithOffset work reliably', async () => {
  assert.equal(detectQueryKind('50-78-2'), 'cas');
  assert.equal(detectQueryKind('InChI=1S/H2O/h1H2'), 'inchi');
  assert.equal(detectQueryKind('CC(=O)O'), 'smiles');
  assert.equal(detectQueryKind('caffeine'), 'name');

  // Offline mode resolves built-in CAS entries locally without network
  const waterOffline = await fetchMoleculeByQuery('7732-18-5', { offlineMode: true });
  assert.equal(waterOffline.dataset.summary.formula, 'H2O');
  assert.equal(waterOffline.sourceLabel, 'Local 3D');

  // Offline mode rejects unknown compounds immediately with OFFLINE_NOT_FOUND
  await assert.rejects(
    () => fetchMoleculeByQuery('nonexistent_compound_xyz', { offlineMode: true }),
    /OFFLINE_NOT_FOUND/
  );

  // Append offset keeps incoming molecule separated along +X and offsets bond indices
  const molA = [{ element: 'C', x: 0, y: 0, z: 0 }];
  const molB = [
    { element: 'O', x: 0, y: 0, z: 0 },
    { element: 'H', x: 0.96, y: 0, z: 0 },
  ];
  const merged = appendAtomsWithOffset(molA, null, molB, [{ a: 0, b: 1, order: 1 }], 2.6);
  assert.equal(merged.atoms.length, 3);
  assert.deepEqual(merged.addedIndices, [1, 2]);
  assert.ok(merged.atoms[1].x >= 2.59);
  assert.ok(merged.bonds?.some((b) => b.a === 1 && b.b === 2));
});

test('detectHydrogenBonds and resolveAtomicCharges handle water dimer and Pauling fallback', () => {
  // Linear O-H···O water dimer: H1 at (0.96,0,0), acceptor O2 at (2.85,0,0) -> H···O = 1.89 Å, angle = 180°
  const waterDimer = [
    { element: 'O', x: 0.0, y: 0.0, z: 0.0 },
    { element: 'H', x: 0.96, y: 0.0, z: 0.0 },
    { element: 'H', x: -0.24, y: 0.93, z: 0.0 },
    { element: 'O', x: 2.85, y: 0.0, z: 0.0 },
    { element: 'H', x: 3.4, y: 0.78, z: 0.0 },
    { element: 'H', x: 3.4, y: -0.78, z: 0.0 },
  ];
  const hbonds = detectHydrogenBonds(waterDimer);
  assert.equal(hbonds.length, 1);
  assert.equal(hbonds[0].donor, 0);
  assert.equal(hbonds[0].hydrogen, 1);
  assert.equal(hbonds[0].acceptor, 3);
  assert.ok(Math.abs(hbonds[0].distanceHA - 1.89) < 1e-3);
  assert.ok(hbonds[0].angleDHA > 175);

  // Without Mulliken charges, Pauling electronegativity fallback gives O negative, H positive, net ~ 0
  const est = resolveAtomicCharges(waterDimer);
  assert.equal(est.isEstimated, true);
  assert.ok(est.charges[0] < 0 && est.charges[1] > 0);
  const sum = est.charges.reduce((acc, q) => acc + q, 0);
  assert.ok(Math.abs(sum) < 1e-9);

  // With Mulliken charges present, returns real charges
  const withMulliken = waterDimer.map((a, i) => ({ ...a, charge: i === 0 ? -0.7 : 0.14 }));
  const real = resolveAtomicCharges(withMulliken);
  assert.equal(real.isEstimated, false);
  assert.equal(real.charges[0], -0.7);
});

test('TS fixer displacement, enantiomer inversion, and principal-axes alignment preserve geometry invariants', () => {
  // Asymmetric chiral tetrahedral molecule C(H, F, Cl, Br) shifted & rotated
  const chiral = [
    { element: 'C', x: 2.0, y: 1.0, z: -1.0 },
    { element: 'H', x: 2.0, y: 1.0, z: 0.09 },
    { element: 'F', x: 3.25, y: 1.0, z: -1.45 },
    { element: 'Cl', x: 1.2, y: 2.4, z: -1.55 },
    { element: 'Br', x: 1.2, y: -0.6, z: -1.65 },
  ];

  const signedVolume = (pts: { x: number; y: number; z: number }[]) => {
    const ux = pts[1].x - pts[0].x, uy = pts[1].y - pts[0].y, uz = pts[1].z - pts[0].z;
    const vx = pts[2].x - pts[0].x, vy = pts[2].y - pts[0].y, vz = pts[2].z - pts[0].z;
    const wx = pts[3].x - pts[0].x, wy = pts[3].y - pts[0].y, wz = pts[3].z - pts[0].z;
    return ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx);
  };

  // 1. Enantiomer inversion flips signed volume sign while preserving all distances
  const inverted = invertEnantiomer(chiral);
  assert.ok(signedVolume(chiral) * signedVolume(inverted) < 0, 'enantiomer inversion must reverse chirality');
  assert.ok(Math.abs(measureDistance(chiral[0], chiral[4]) - measureDistance(inverted[0], inverted[4])) < 1e-6);

  // 2. Principal-axes alignment preserves chirality (proper rotation, det = +1) and all distances
  const aligned = alignPrincipalAxes(chiral);
  assert.ok(signedVolume(chiral) * signedVolume(aligned) > 0, 'principal axes alignment must preserve chirality');
  assert.ok(Math.abs(measureDistance(chiral[2], chiral[4]) - measureDistance(aligned[2], aligned[4])) < 1e-6);

  // 3. TS fixer displaces along normal mode with exact max atomic displacement = |scaleAng|
  const modeVecs: [number, number, number][] = [
    [0, 0, 0],
    [0.5, 0, 0],
    [-0.1, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const plus = displaceAlongMode(chiral, modeVecs, 0.25);
  const minus = displaceAlongMode(chiral, modeVecs, -0.25);
  assert.ok(Math.abs(plus[1].x - (chiral[1].x + 0.25)) < 1e-6);
  assert.ok(Math.abs(minus[1].x - (chiral[1].x - 0.25)) < 1e-6);
});

test('compChemBuilder supports 118-element electron parity, TS/IRC/Scan, frozen atoms, GenECP, and extra keywords', () => {
  // PdCl2(H2O) complex: Pd (46) + 2*Cl (34) + O (8) + 2*H (2) = 90 electrons (even -> singlet valid, doublet invalid)
  const pdComplex = [
    { element: 'Pd', x: 0, y: 0, z: 0 },
    { element: 'Cl', x: 2.3, y: 0, z: 0 },
    { element: 'Cl', x: -2.3, y: 0, z: 0 },
    { element: 'O', x: 0, y: 2.1, z: 0 },
    { element: 'H', x: 0.75, y: 2.7, z: 0 },
    { element: 'H', x: -0.75, y: 2.7, z: 0 },
  ];
  const badSpin = computeElectronCheck(pdComplex, 0, 2);
  assert.equal(badSpin.totalElectrons, 90);
  assert.equal(badSpin.isParityValid, false);
  assert.equal(badSpin.suggestedMult, 1);
  assert.deepEqual(badSpin.metalElements, ['Pd']);
  assert.equal(badSpin.hasMetals, true);

  // Gaussian GenECP + Scan + Frozen + Extra keywords
  const gRes = buildCompChemInput({
    engine: 'gaussian',
    jobType: 'scan',
    functional: 'B3LYP',
    basis: '6-31G(d,p)',
    dispersion: true,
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
    nprocs: 8,
    memGb: 16,
    title: 'pd_scan',
    atoms: pdComplex,
    frozenAtoms: [0],
    includeFrozen: true,
    useMixedBasis: true,
    metalBasis: 'SDD',
    extraKeywords: 'scf=xqc',
    scanCoord: { kind: 'distance', atoms: [0, 1], currentValue: 2.3, steps: 10, stepSize: 0.1 },
  });
  assert.ok(gRes.input.includes('GenECP'), 'Gaussian metal mixed basis must use GenECP');
  assert.ok(gRes.input.includes('Opt=ModRedundant'), 'Gaussian scan must include Opt=ModRedundant');
  assert.ok(gRes.input.includes('scf=xqc'), 'Extra keywords must be appended to route');
  assert.ok(gRes.input.includes('B 1 2 S 10 0.1000'), 'Gaussian ModRedundant scan line expected');
  assert.ok(/Pd\s+-1\s+/.test(gRes.input), 'Frozen atom 0 must be marked -1 in Gaussian coordinates');
  assert.ok(gRes.input.includes('SDD'), 'SDD metal basis block expected');

  // ORCA TS + Frozen + Mixed Basis + Extra keywords
  const oRes = buildCompChemInput({
    engine: 'orca',
    jobType: 'ts',
    functional: 'B3LYP',
    basis: 'def2-SVP',
    dispersion: true,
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
    nprocs: 8,
    memGb: 16,
    title: 'pd_ts',
    atoms: pdComplex,
    frozenAtoms: [0, 3],
    includeFrozen: true,
    useMixedBasis: true,
    metalBasis: 'def2-TZVP',
    extraKeywords: 'VeryTightSCF',
  });
  assert.ok(oRes.input.includes('OptTS Freq'), 'ORCA TS job must request OptTS Freq');
  assert.ok(oRes.input.includes('VeryTightSCF'), 'ORCA extra keyword expected');
  assert.ok(oRes.input.includes('{ C 0 C }'), 'ORCA frozen atom 0 constraint expected');
  assert.ok(oRes.input.includes('NewGTO Pd "def2-TZVP" end'), 'ORCA mixed metal basis block expected');
});

test('Gaussian & ORCA parsers extract full thermochemistry and automated error diagnostics', () => {
  const gFail = `
 # B3LYP/6-31G(d) opt freq
                         Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          8           0        0.000000    0.000000    0.000000
      2          1           0        0.757000    0.586000    0.000000
 ---------------------------------------------------------------------
 SCF Done:  E(RB3LYP) =  -76.420000     A.U. after   8 cycles
 Temperature   298.150 Kelvin.  Pressure   1.00000 Atm.
 Sum of electronic and thermal Energies=          -76.396000
 Sum of electronic and thermal Enthalpies=        -76.395056
 Sum of electronic and thermal Free Energies=     -76.416500
                    E (Thermal)             CV                S
                     KCal/Mol        Cal/Mol-Kelvin    Cal/Mol-Kelvin
 Total                   15.060              6.010             45.120
 Convergence failure -- run terminated.
 Error termination via Lnk1e in /g16/l502.exe
`.trim();
  const gDs = parseGaussianLog(gFail, 'fail.log');
  assert.equal(gDs.summary.termination, 'error');
  assert.equal(gDs.summary.temperatureK, 298.15);
  assert.ok(Math.abs((gDs.summary.thermalEnergy ?? 0) + 76.396) < 1e-6);
  assert.ok(Math.abs((gDs.summary.enthalpy ?? 0) + 76.395056) < 1e-6);
  assert.ok(Math.abs((gDs.summary.entropyCalMolK ?? 0) - 45.12) < 1e-4);
  assert.ok(gDs.summary.diagnostics?.some((d) => d.code === 'G16_SCF_FAIL'), 'Must diagnose Gaussian SCF failure');

  const oThermo = `
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  O      0.000000    0.000000    0.000000
  H      0.757000    0.586000    0.000000
FINAL SINGLE POINT ENERGY     -76.410000000
Temperature         ... 298.15 K
Total thermal energy                    -76.38600000 Eh
Total Enthalpy                    ...   -76.38505600 Eh
Final entropy term                ...     0.02145000 Eh
Final Gibbs free energy           ...   -76.40650600 Eh
SCF NOT CONVERGED AFTER 125 CYCLES
`.trim();
  const oDs = parseOrcaOut(oThermo, 'orca_fail.out');
  assert.equal(oDs.summary.temperatureK, 298.15);
  assert.ok(Math.abs((oDs.summary.thermalEnergy ?? 0) + 76.386) < 1e-6);
  assert.ok(Math.abs((oDs.summary.enthalpy ?? 0) + 76.385056) < 1e-6);
  assert.ok((oDs.summary.entropyCalMolK ?? 0) > 40 && (oDs.summary.entropyCalMolK ?? 0) < 50);
  assert.ok(oDs.summary.diagnostics?.some((d) => d.code === 'ORCA_SCF_FAIL'), 'Must diagnose ORCA SCF failure');
});

test('thermochemistry Boltzmann comparator and SI/LaTeX formatters compute accurate populations', () => {
  const mkEntry = (id: string, name: string, g: number) => ({
    id,
    name,
    dataset: {
      id,
      name,
      source: 'gaussian' as const,
      frames: [{ label: name, atoms: [{ element: 'C', x: 0, y: 0, z: 0 }] }],
      modes: [],
      excitedStates: [],
      summary: {
        formula: 'C4H10',
        method: 'B3LYP/6-31G(d)',
        scfEnergy: g - 0.1,
        enthalpy: g + 0.02,
        gibbsFreeEnergy: g,
        imaginaryCount: 0,
      },
    },
  });

  // Two conformers separated by 0.0015936 Ha ≈ 1.00 kcal/mol at 298.15 K
  const rows = computeBoltzmannComparison(
    [mkEntry('a', 'Anti', -158.4015936), mkEntry('b', 'Gauche', -158.4000000)],
    298.15
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, 'a');
  assert.equal(rows[0].deltaGHa, 0);
  const popSum = rows.reduce((s, r) => s + (r.boltzmannPct ?? 0), 0);
  assert.ok(Math.abs(popSum - 100) < 1e-4, `Boltzmann sum should be 100%, got ${popSum}`);
  // At ΔG = 1.0 kcal/mol, exp(-1 / 0.59248) ≈ 0.1849 -> Anti ≈ 84.4%, Gauche ≈ 15.6%
  assert.ok((rows[0].boltzmannPct ?? 0) > 83 && (rows[0].boltzmannPct ?? 0) < 86);

  const texTable = formatComparisonLatex(rows, 'kcal', 298.15);
  assert.ok(texTable.includes('\\begin{table}') && texTable.includes('Anti') && texTable.includes('Boltzmann'));

  const waterDs = {
    id: 'si1',
    name: 'Water_Opt',
    source: 'gaussian' as const,
    frames: [{ label: 'Frame 1', atoms: [{ element: 'O', x: 0, y: 0, z: 0 }] }],
    modes: [],
    excitedStates: [],
    summary: {
      formula: 'H2O',
      charge: 0,
      multiplicity: 1,
      method: 'B3LYP/6-31G(d)',
      scfEnergy: -76.421456,
      gibbsFreeEnergy: -76.418901,
      imaginaryCount: 0,
    },
  };
  const siMd = formatSupportingInformation(waterDs, 'markdown', 'en');
  assert.ok(siMd.includes('Water_Opt') && siMd.includes('-76.421456') && siMd.includes('O '));

  const siTex = formatSupportingInformation(waterDs, 'latex', 'en');
  assert.ok(siTex.includes('\\begin{verbatim}') && siTex.includes('Electronic Energy'));
});

test('publication chart SVG exporter prevents axis/unit overlap and respects custom options', () => {
  const ticks = computeNiceTicks(0, 14.3, 5);
  assert.ok(ticks.ticks.length >= 3 && ticks.min <= 0 && ticks.max >= 14.3);

  const ircDataset = {
    id: 'irc-test',
    name: 'SN2_IRC',
    source: 'gaussian' as const,
    scanAxisLabel: 'IRC Coordinate (amu^1/2 Bohr)',
    frames: [
      { label: 'IRC -2', scanCoordinate: -2.0, energy: -959.624812, atoms: [{ element: 'C', x: 0, y: 0, z: 0 }] },
      { label: 'IRC -1', scanCoordinate: -1.0, energy: -959.612501, atoms: [{ element: 'C', x: 0, y: 0, z: 0 }] },
      { label: 'IRC TS', scanCoordinate: 0.0, energy: -959.598123, atoms: [{ element: 'C', x: 0, y: 0, z: 0 }] },
      { label: 'IRC +1', scanCoordinate: 1.0, energy: -959.618400, atoms: [{ element: 'C', x: 0, y: 0, z: 0 }] },
      { label: 'IRC +2', scanCoordinate: 2.0, energy: -959.631950, atoms: [{ element: 'C', x: 0, y: 0, z: 0 }] },
    ],
    modes: [
      { index: 1, frequency: -412.5, irIntensity: 180, displacements: [] },
      { index: 2, frequency: 1240.0, irIntensity: 85, displacements: [] },
      { index: 3, frequency: 3020.0, irIntensity: 140, displacements: [] },
    ],
    excitedStates: [
      { state: 1, energyEv: 3.45, wavelengthNm: 359.4, oscillatorStrength: 0.42 },
      { state: 2, energyEv: 4.92, wavelengthNm: 252.0, oscillatorStrength: 0.85 },
    ],
    nmrShieldings: [
      { atomIndex: 0, element: 'H', isotropicPpm: 24.5 },
      { atomIndex: 1, element: 'C', isotropicPpm: 54.2 },
    ],
    convergence: [
      { step: 1, maxForce: 0.015, rmsForce: 0.008, maxDisp: 0.04, maxForceThresh: 0.00045, rmsForceThresh: 0.0003, maxDispThresh: 0.0018 },
      { step: 2, maxForce: 0.002, rmsForce: 0.001, maxDisp: 0.008, maxForceThresh: 0.00045, rmsForceThresh: 0.0003, maxDispThresh: 0.0018 },
      { step: 3, maxForce: 0.0002, rmsForce: 0.0001, maxDisp: 0.001, maxForceThresh: 0.00045, rmsForceThresh: 0.0003, maxDispThresh: 0.0018 },
    ],
    summary: { formula: 'CH3Cl', scfEnergy: -959.63195 },
  };

  // Test Hartree mode (longest Y-tick strings like -959.6300) for guaranteed non-overlap
  const pesCtx = { kind: 'pes' as const, dataset: ircDataset, frameIndex: 2 };
  const cfg = getDefaultChartExportConfig(pesCtx, 'es', 'hartree');
  cfg.title = 'Perfil IRC SN2';
  cfg.xLabel = 'Coordenada IRC';
  cfg.yLabel = 'Energía SCF (Ha)';
  cfg.lineColor = '#dc2626';
  cfg.showGrid = false;
  cfg.transparentBg = true;

  const res = buildPublicationChartSvg(pesCtx, cfg, 'es');
  assert.ok(res.svg.startsWith('<svg ') && res.svg.endsWith('</svg>'));
  assert.ok(res.svg.includes('Perfil IRC SN2'));
  assert.ok(res.svg.includes('Coordenada IRC'));
  assert.ok(res.svg.includes('Energía SCF (Ha)'));
  assert.ok(res.svg.includes('stroke="#dc2626"'));
  assert.ok(!res.svg.includes('stroke-dasharray="3 3"'), 'Gridlines must be hidden when showGrid is false');
  assert.ok(!res.svg.includes('<rect x="0" y="0"'), 'Background rect must be omitted when transparentBg is true');

  // Verify geometric non-overlap invariants!
  // 1) Y-axis title right edge must sit strictly left of widest Y-tick text left edge
  const estTickWidth = 11 * Math.round(cfg.fontSize * 0.92) * 0.64;
  assert.ok(
    res.layout.yTitleX + cfg.fontSize * 0.6 < res.layout.yTickRightX - estTickWidth * 0.85,
    `Y title (${res.layout.yTitleX}) must not collide with Hartree Y ticks ending at ${res.layout.yTickRightX}`
  );
  // 2) X-axis title top must sit strictly below X-tick label baseline
  assert.ok(
    res.layout.xTitleY - cfg.fontSize > res.layout.xTickY + 4,
    `X title (${res.layout.xTitleY}) must sit cleanly below X ticks (${res.layout.xTickY})`
  );

  // Verify all other chart kinds render valid SVG without throwing
  for (const kind of ['ir', 'uv', 'nmr', 'convergence'] as const) {
    const kCtx = { kind, dataset: ircDataset };
    const kCfg = getDefaultChartExportConfig(kCtx, 'en', 'kcal');
    const kRes = buildPublicationChartSvg(kCtx, kCfg, 'en');
    assert.ok(kRes.svg.startsWith('<svg ') && kRes.svg.endsWith('</svg>'), `${kind} SVG must be valid`);
    assert.ok(kRes.layout.xTitleY - kCfg.fontSize > kRes.layout.xTickY + 4, `${kind} X axis must not overlap`);
  }
});

test('inferBonds & Auto-H preserve double, triple, and aromatic bonds without oversaturating', () => {
  // 1. Planar aromatic benzene (C-C = 1.39 Å, C-H = 1.09 Å)
  const benzene: { element: string; x: number; y: number; z: number }[] = [];
  for (let k = 0; k < 6; k += 1) {
    const a = (k * Math.PI) / 3;
    benzene.push({ element: 'C', x: 1.39 * Math.cos(a), y: 1.39 * Math.sin(a), z: 0 });
  }
  for (let k = 0; k < 6; k += 1) {
    const a = (k * Math.PI) / 3;
    benzene.push({ element: 'H', x: 2.48 * Math.cos(a), y: 2.48 * Math.sin(a), z: 0 });
  }
  const benzBonds = inferBonds(benzene);
  const ccBenz = benzBonds.filter((b) => benzene[b.a].element === 'C' && benzene[b.b].element === 'C');
  assert.equal(ccBenz.length, 6);
  assert.ok(ccBenz.every((b) => b.order === 1.5), 'Benzene ring C-C bonds must be detected as aromatic (1.5)');
  const benzAuto = addAutoHydrogensWithBonds(benzene, null);
  assert.equal(benzAuto.addedCount, 0, 'Auto-H must add 0 hydrogens to complete benzene');
  assert.equal(computeFormula(benzAuto.atoms), 'C6H6');

  // 2. Formaldehyde H2C=O (C=O = 1.21 Å)
  const h2co = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'O', x: 1.21, y: 0, z: 0 },
    { element: 'H', x: -0.58, y: 0.94, z: 0 },
    { element: 'H', x: -0.58, y: -0.94, z: 0 },
  ];
  const h2coBonds = inferBonds(h2co);
  const coBond = h2coBonds.find((b) => (b.a === 0 && b.b === 1) || (b.a === 1 && b.b === 0));
  assert.equal(coBond?.order, 2, 'C=O must be inferred as double bond');
  const h2coAuto = addAutoHydrogensWithBonds(h2co, null);
  assert.equal(h2coAuto.addedCount, 0, 'Auto-H must not saturate formaldehyde C=O');

  // 3. Acetylene H-C≡C-H (C≡C = 1.20 Å)
  const ethyne = [
    { element: 'C', x: -0.60, y: 0, z: 0 },
    { element: 'C', x: 0.60, y: 0, z: 0 },
    { element: 'H', x: -1.66, y: 0, z: 0 },
    { element: 'H', x: 1.66, y: 0, z: 0 },
  ];
  const ethyneBonds = inferBonds(ethyne);
  const ccTriple = ethyneBonds.find((b) => b.a === 0 && b.b === 1);
  assert.equal(ccTriple?.order, 3, 'C≡C must be inferred as triple bond');
  assert.equal(addAutoHydrogensWithBonds(ethyne, null).addedCount, 0, 'Auto-H must not saturate acetylene');

  // 4. Bare manually double-bonded C=C at stretched single-bond distance (1.50 Å):
  //    Auto-H must preserve customBonds (order=2) and add only 4 H (C2H4), never 6 H (C2H6)!
  const bareAlkene = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'C', x: 1.5, y: 0, z: 0 },
  ];
  const manualDouble = [{ a: 0, b: 1, order: 2, partial: false }];
  const satAlkene = addAutoHydrogensWithBonds(bareAlkene, manualDouble);
  assert.equal(satAlkene.addedCount, 4);
  assert.equal(computeFormula(satAlkene.atoms), 'C2H4');
  assert.ok(satAlkene.customBonds !== null);
  const preservedDouble = satAlkene.customBonds!.find((b) => b.a === 0 && b.b === 1);
  assert.equal(preservedDouble?.order, 2, 'Manual double bond must survive Auto-H');

  // 5. Deleting an unrelated atom preserves manual double bond via removeAtomsKeepingBonds
  const withExtra = [...satAlkene.atoms, { element: 'O', x: 5, y: 0, z: 0 }];
  const afterDel = removeAtomsKeepingBonds(withExtra, satAlkene.customBonds, new Set([withExtra.length - 1]));
  assert.equal(afterDel.atoms.length, satAlkene.atoms.length);
  assert.equal(afterDel.customBonds?.find((b) => b.a === 0 && b.b === 1)?.order, 2);
});

test('upgraded VSEPR UFF relaxer enforces sp² planarity/120° and sp linearity/180°', () => {
  // Distorted non-planar formaldehyde (H atoms pushed out of plane in +z and compressed angle)
  const distortedH2CO = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'O', x: 1.45, y: 0, z: 0 },
    { element: 'H', x: -0.4, y: 0.7, z: 0.65 },
    { element: 'H', x: -0.4, y: -0.7, z: 0.65 },
  ];
  const bondsH2CO = [
    { a: 0, b: 1, order: 2, partial: false },
    { a: 0, b: 2, order: 1, partial: false },
    { a: 0, b: 3, order: 1, partial: false },
  ];
  const relH2CO = optimizeGeometryUff(distortedH2CO, bondsH2CO, 140);
  const ocoAngle1 = measureAngle(relH2CO.atoms[1], relH2CO.atoms[0], relH2CO.atoms[2]);
  const ocoAngle2 = measureAngle(relH2CO.atoms[1], relH2CO.atoms[0], relH2CO.atoms[3]);
  const hchAngle = measureAngle(relH2CO.atoms[2], relH2CO.atoms[0], relH2CO.atoms[3]);
  const angleSum = ocoAngle1 + ocoAngle2 + hchAngle;
  assert.ok(angleSum > 357, `sp² H2C=O should relax to planar (~360°), got ${angleSum.toFixed(1)}°`);
  assert.ok(Math.abs(ocoAngle1 - 120) < 6, `O=C-H angle should be ~120°, got ${ocoAngle1.toFixed(1)}°`);

  // Bent acetylene H-C≡C-H should relax to ~180° linear
  const bentEthyne = [
    { element: 'C', x: -0.65, y: 0, z: 0 },
    { element: 'C', x: 0.65, y: 0, z: 0 },
    { element: 'H', x: -1.4, y: 0.75, z: 0 },
    { element: 'H', x: 1.4, y: -0.75, z: 0 },
  ];
  const bondsEthyne = [
    { a: 0, b: 1, order: 3, partial: false },
    { a: 0, b: 2, order: 1, partial: false },
    { a: 1, b: 3, order: 1, partial: false },
  ];
  const relEthyne = optimizeGeometryUff(bentEthyne, bondsEthyne, 140);
  const hccAngle = measureAngle(relEthyne.atoms[2], relEthyne.atoms[0], relEthyne.atoms[1]);
  assert.ok(hccAngle > 170, `sp H-C≡C angle should relax to linear (~180°), got ${hccAngle.toFixed(1)}°`);
});

test('analyzeValenceWarnings detects overvalent main-group atoms while ignoring TS partial bonds and metals', () => {
  // 1. Pentavalent carbon (CH5 with 5 solid bonds) -> warning C1 (5/4)
  const ch5 = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'H', x: 1.09, y: 0, z: 0 },
    { element: 'H', x: -1.09, y: 0, z: 0 },
    { element: 'H', x: 0, y: 1.09, z: 0 },
    { element: 'H', x: 0, y: -1.09, z: 0 },
    { element: 'H', x: 0, y: 0, z: 1.09 },
  ];
  const wCh5 = analyzeValenceWarnings(ch5);
  assert.equal(wCh5.length, 1);
  assert.equal(wCh5[0].element, 'C');
  assert.equal(wCh5[0].currentValence, 5);
  assert.equal(wCh5[0].maxValence, 4);

  // 2. SN2 TS with 3 solid C-H bonds and 2 partial C...Cl bonds -> 0 warnings!
  const sn2Ts = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'H', x: 0, y: 1.08, z: 0 },
    { element: 'H', x: 0, y: -0.54, z: 0.93 },
    { element: 'H', x: 0, y: -0.54, z: -0.93 },
    { element: 'Cl', x: 2.3, y: 0, z: 0 },
    { element: 'Cl', x: -2.3, y: 0, z: 0 },
  ];
  const sn2Bonds = [
    { a: 0, b: 1, order: 1, partial: false },
    { a: 0, b: 2, order: 1, partial: false },
    { a: 0, b: 3, order: 1, partial: false },
    { a: 0, b: 4, order: 0.5, partial: true },
    { a: 0, b: 5, order: 0.5, partial: true },
  ];
  assert.equal(analyzeValenceWarnings(sn2Ts, sn2Bonds).length, 0);

  // 3. Trivalent neutral oxygen (O with double + single = 3/2) -> warning
  const badO = [
    { element: 'O', x: 0, y: 0, z: 0 },
    { element: 'C', x: 1.25, y: 0, z: 0 },
    { element: 'H', x: -0.96, y: 0, z: 0 },
  ];
  const badOBonds = [
    { a: 0, b: 1, order: 2, partial: false },
    { a: 0, b: 2, order: 1, partial: false },
  ];
  const wO = analyzeValenceWarnings(badO, badOBonds);
  assert.equal(wO.length, 1);
  assert.equal(wO[0].element, 'O');
  assert.equal(wO[0].currentValence, 3);

  // 4. Transition metal Pd with 6 ligands & hypervalent SF6 / ClO4- -> 0 warnings
  const pdHex = [
    { element: 'Pd', x: 0, y: 0, z: 0 },
    { element: 'Cl', x: 2.3, y: 0, z: 0 },
    { element: 'Cl', x: -2.3, y: 0, z: 0 },
    { element: 'Cl', x: 0, y: 2.3, z: 0 },
    { element: 'Cl', x: 0, y: -2.3, z: 0 },
    { element: 'Cl', x: 0, y: 0, z: 2.3 },
    { element: 'Cl', x: 0, y: 0, z: -2.3 },
  ];
  assert.equal(analyzeValenceWarnings(pdHex).length, 0);

  const sf6 = [
    { element: 'S', x: 0, y: 0, z: 0 },
    { element: 'F', x: 1.56, y: 0, z: 0 },
    { element: 'F', x: -1.56, y: 0, z: 0 },
    { element: 'F', x: 0, y: 1.56, z: 0 },
    { element: 'F', x: 0, y: -1.56, z: 0 },
    { element: 'F', x: 0, y: 0, z: 1.56 },
    { element: 'F', x: 0, y: 0, z: -1.56 },
  ];
  assert.equal(analyzeValenceWarnings(sf6).length, 0);

  const clo4 = [
    { element: 'Cl', x: 0, y: 0, z: 0 },
    { element: 'O', x: 1.44, y: 0, z: 0 },
    { element: 'O', x: -0.48, y: 1.36, z: 0 },
    { element: 'O', x: -0.48, y: -0.68, z: 1.18 },
    { element: 'O', x: -0.48, y: -0.68, z: -1.18 },
  ];
  const clo4Bonds = [
    { a: 0, b: 1, order: 2, partial: false },
    { a: 0, b: 2, order: 2, partial: false },
    { a: 0, b: 3, order: 2, partial: false },
    { a: 0, b: 4, order: 1, partial: false },
  ];
  assert.equal(analyzeValenceWarnings(clo4, clo4Bonds).length, 0);
});

test('detectPointGroup identifies standard molecular symmetries (C2v, Td, D6h, D∞h, C∞v, C1)', () => {
  const h2o = [
    { element: 'O', x: 0, y: 0, z: 0.117 },
    { element: 'H', x: 0, y: 0.757, z: -0.469 },
    { element: 'H', x: 0, y: -0.757, z: -0.469 },
  ];
  assert.equal(detectPointGroup(h2o).pointGroup, 'C2v');

  const d = 0.6291;
  const ch4 = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'H', x: d, y: d, z: d },
    { element: 'H', x: d, y: -d, z: -d },
    { element: 'H', x: -d, y: d, z: -d },
    { element: 'H', x: -d, y: -d, z: d },
  ];
  assert.equal(detectPointGroup(ch4).pointGroup, 'Td');

  const benzene = [];
  for (let k = 0; k < 6; k += 1) {
    const a = (k * Math.PI) / 3;
    benzene.push({ element: 'C', x: 1.397 * Math.cos(a), y: 1.397 * Math.sin(a), z: 0 });
    benzene.push({ element: 'H', x: 2.482 * Math.cos(a), y: 2.482 * Math.sin(a), z: 0 });
  }
  assert.equal(detectPointGroup(benzene).pointGroup, 'D6h');

  const co2 = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'O', x: 1.16, y: 0, z: 0 },
    { element: 'O', x: -1.16, y: 0, z: 0 },
  ];
  assert.equal(detectPointGroup(co2).pointGroup, 'D∞h');

  const hcn = [
    { element: 'H', x: -1.06, y: 0, z: 0 },
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'N', x: 1.15, y: 0, z: 0 },
  ];
  assert.equal(detectPointGroup(hcn).pointGroup, 'C∞v');

  const chiral = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'H', x: 0, y: 0, z: 1.09 },
    { element: 'F', x: 1.25, y: 0, z: -0.45 },
    { element: 'Cl', x: -0.8, y: 1.4, z: -0.55 },
    { element: 'Br', x: -0.8, y: -1.6, z: -0.65 },
  ];
  const chiralRes = detectPointGroup(chiral);
  assert.equal(chiralRes.pointGroup, 'C1');
  assert.equal(chiralRes.isChiral, true);
});

test('computeKabschOverlay recovers exact rigid superposition, preserves handedness, and supports heavyOnly', () => {
  const target = [
    { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
    { element: 'C', x: 1.52, y: 0.0, z: 0.0 },
    { element: 'O', x: 2.15, y: 1.22, z: 0.15 },
    { element: 'N', x: -0.55, y: 1.31, z: -0.35 },
    { element: 'H', x: -0.4, y: -0.8, z: 0.6 },
  ];

  // Apply arbitrary proper 3D rotation (Rx(0.7) * Rz(1.1)) + translation (5, -3, 2)
  const c1 = Math.cos(1.1), s1 = Math.sin(1.1);
  const c2 = Math.cos(0.7), s2 = Math.sin(0.7);
  const mobile = target.map((a) => {
    const x1 = c1 * a.x - s1 * a.y;
    const y1 = s1 * a.x + c1 * a.y;
    const z1 = a.z;
    const x2 = x1;
    const y2 = c2 * y1 - s2 * z1;
    const z2 = s2 * y1 + c2 * z1;
    return { element: a.element, x: x2 + 5.2, y: y2 - 3.1, z: z2 + 2.4 };
  });

  const exact = computeKabschOverlay(target, mobile, false);
  assert.ok(exact);
  assert.equal(exact.matchedCount, 5);
  assert.ok(exact.rmsd < 1e-5, `expected near-zero RMSD, got ${exact.rmsd}`);
  assert.ok(exact.maxDeviation < 1e-5);

  // Enantiomer reflection must NOT collapse to RMSD 0 (enforces det(R) = +1)
  const mirror = target.map((a) => ({ ...a, z: -a.z }));
  const mirrorRes = computeKabschOverlay(target, mirror, false);
  assert.ok(mirrorRes);
  assert.ok(mirrorRes.rmsd > 0.05, `mirror image must not be inverted to 0 RMSD, got ${mirrorRes.rmsd}`);

  // heavyOnly ignores perturbed H atom
  const perturbedH = target.map((a, i) => (i === 4 ? { ...a, x: a.x + 1.2 } : { ...a }));
  const heavyRes = computeKabschOverlay(target, perturbedH, true);
  assert.ok(heavyRes);
  assert.equal(heavyRes.matchedCount, 4);
  assert.ok(heavyRes.rmsd < 1e-5);
});

test('expanded 3D fragment library (rings & ligands) and rotateFragmentAroundBond work cleanly', () => {
  for (const id of ['tbu', 'cy', 'py', 'im', 'th', 'pph3', 'cp', 'nhc', 'co', 'otf'] as const) {
    const placed = placeFragmentAtPosition([], id, [0, 0, 0]);
    assert.ok(placed.length >= 2, `fragment ${id} should contain >= 2 atoms`);
    assert.ok(inferBonds(placed).length >= 1, `fragment ${id} should contain >= 1 bond`);
  }

  // Attach PPh3 onto a Pd center
  const pd = [{ element: 'Pd', x: 0, y: 0, z: 0 }];
  const withPPh3 = attachFragmentWithValence(pd, null, 'pph3', 0, false);
  assert.equal(withPPh3.atoms[0].element, 'Pd');
  assert.equal(withPPh3.atoms[1].element, 'P');
  assert.equal(withPPh3.atoms.length, 35); // Pd + P + 3*(C6H5)

  // Rotate substituent around C-C bond in butane by +60 deg
  const butane = [
    { element: 'C', x: -1.5, y: 1.0, z: 0 },
    { element: 'C', x: -0.75, y: 0, z: 0 },
    { element: 'C', x: 0.75, y: 0, z: 0 },
    { element: 'C', x: 1.5, y: 1.0, z: 0 },
  ];
  const before = measureDihedral(butane[0], butane[1], butane[2], butane[3]);
  const twisted = rotateFragmentAroundBond(butane, null, 1, 2, 60);
  const after = measureDihedral(twisted[0], twisted[1], twisted[2], twisted[3]);
  let diff = after - before;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  assert.ok(Math.abs(Math.abs(diff) - 60) < 0.5, `expected ~60 deg twist, got ${diff}`);
});

test('customizable keyboard shortcuts place Orbit (1) and Pan (2) in 3D Builder (1–7), support combos, unbinding, and collision-free rebinding', () => {
  assert.equal(DEFAULT_SHORTCUTS.orbit, '1');
  assert.equal(DEFAULT_SHORTCUTS.pan, '2');
  assert.equal(DEFAULT_SHORTCUTS.select, '3');
  assert.equal(DEFAULT_SHORTCUTS.move, '4');
  assert.equal(DEFAULT_SHORTCUTS.add, '5');
  assert.equal(DEFAULT_SHORTCUTS.bond, '6');
  assert.equal(DEFAULT_SHORTCUTS.delete, '7');
  const buildIds = SHORTCUT_CATALOG.filter((c) => c.category === 'build').map((c) => c.action);
  assert.deepEqual(buildIds, ['orbit', 'pan', 'select', 'move', 'add', 'bond', 'delete']);
  assert.equal(DEFAULT_SHORTCUTS.toggleProjection, 'o');
  assert.equal(DEFAULT_SHORTCUTS.toggleLeftPanel, 'q');
  assert.equal(DEFAULT_SHORTCUTS.toggleRightPanel, 'e');
  assert.equal(DEFAULT_SHORTCUTS.autoH, 'shift+h');
  assert.equal(DEFAULT_SHORTCUTS.toggleView, 'alt+l');
  assert.ok(SHORTCUT_CATALOG.length >= 17);
  assert.equal(formatShortcutKey(' '), 'Space');
  assert.equal(formatShortcutKey('o'), 'O');
  assert.equal(formatShortcutKey('shift+h'), 'Shift + H');
  assert.equal(formatShortcutKey('alt+l'), 'Alt + L');
  assert.equal(formatShortcutKey('ctrl+b'), 'Ctrl + B');
  assert.equal(formatShortcutKey(''), '');

  // Combo normalization
  assert.equal(normalizeShortcutKey('Shift+H'), 'shift+h');
  assert.equal(normalizeShortcutKey('Alt+L'), 'alt+l');
  assert.equal(normalizeShortcutKey('Ctrl+B'), 'ctrl+b');
  assert.equal(normalizeShortcutKey(''), '');

  // Rebinding orbit to 'f' swaps fitView to '1' so no shortcut is silently lost
  const swapped = rebindShortcut(DEFAULT_SHORTCUTS, 'orbit', 'F');
  assert.equal(swapped.orbit, 'f');
  assert.equal(swapped.fitView, '1');
  assert.equal(matchShortcutAction(swapped, 'f'), 'orbit');
  assert.equal(matchShortcutAction(swapped, '1'), 'fitView');

  // Unbinding sets '' and never matches an action
  const unbound = rebindShortcut(DEFAULT_SHORTCUTS, 'autoH', '');
  assert.equal(unbound.autoH, '');
  assert.equal(matchShortcutAction(unbound, ''), null);
  assert.equal(matchShortcutAction(unbound, 'shift+h'), null);

  // Sanitization rejects invalid/multi-char values and preserves valid custom bindings, combos, and explicit unbinds
  const clean = sanitizeShortcutMap({
    orbit: 'x',
    pan: 'INVALID',
    toggleProjection: 'p',
    autoH: '',
    optimizeUff: 'Ctrl+U',
  });
  assert.equal(clean.orbit, 'x');
  assert.equal(clean.pan, '2');
  assert.equal(clean.toggleProjection, 'p');
  assert.equal(clean.autoH, '');
  assert.equal(clean.optimizeUff, 'ctrl+u');

  // Legacy untouched defaults (1..7 builder + [ / ] sidebars) migrate cleanly
  const migrated = sanitizeShortcutMap({
    orbit: '1',
    pan: '7',
    select: '2',
    move: '3',
    add: '4',
    bond: '5',
    delete: '6',
    toggleLeftPanel: '[',
    toggleRightPanel: ']',
  });
  assert.equal(migrated.pan, '2');
  assert.equal(migrated.select, '3');
  assert.equal(migrated.delete, '7');
  assert.equal(migrated.toggleLeftPanel, 'q');
  assert.equal(migrated.toggleRightPanel, 'e');

  // AltGraph symbol keys on Spanish/ISO keyboards still normalize cleanly
  const fakeAltGrLeft = {
    key: '[',
    code: 'BracketLeft',
    ctrlKey: true,
    altKey: true,
    shiftKey: false,
    metaKey: false,
    getModifierState: (m: string) => m === 'AltGraph',
  } as unknown as KeyboardEvent;
  assert.equal(normalizeKeyEvent(fakeAltGrLeft), '[');
  assert.equal(matchShortcutAction(DEFAULT_SHORTCUTS, 'q'), 'toggleLeftPanel');
  assert.equal(matchShortcutAction(DEFAULT_SHORTCUTS, 'e'), 'toggleRightPanel');
});

test('tableExport generates valid Excel SpreadsheetML (.xls), customized LaTeX (.tex), and CSV', () => {
  const spec: TableExportSpec = {
    id: 'thermo',
    title: 'Thermochemistry & Energies',
    filenameBase: 'water_thermo',
    columns: [
      { key: 'prop', label: 'Property', align: 'l' },
      { key: 'ha', label: 'E_SCF (Ha)', numeric: true, decimals: 6 },
      { key: 'rel', label: 'ΔG (kcal/mol)', numeric: true, decimals: 2 },
    ],
    rows: [
      ['TS_1 & Reactant', -76.4215342, 12.3456],
      ['Product_100%', -76.4401234, 0],
    ],
  };

  const baseOpts = createDefaultTableExportOptions(spec);

  // 1. Excel XML: typed Number cells, XML escaping, bold header, freeze panes
  const xls = buildExcelXml(spec, { ...baseOpts, decimals: 3, excelBoldHeader: true, excelFreezeHeader: true });
  assert.ok(xls.includes('<?mso-application progid="Excel.Sheet"?>'));
  assert.ok(xls.includes('<Data ss:Type="String">TS_1 &amp; Reactant</Data>'));
  assert.ok(xls.includes('<Data ss:Type="Number">-76.422</Data>'));
  assert.ok(xls.includes('<Data ss:Type="Number">12.346</Data>'));
  assert.ok(xls.includes('<FreezePanes/>'));

  // 2. LaTeX booktabs with column filtering & proper LaTeX escaping
  const texBooktabs = buildLatexTable(spec, {
    ...baseOpts,
    format: 'latex',
    latexStyle: 'booktabs',
    includedColumns: [true, false, true],
    decimals: 2,
    caption: 'Energies & Barriers (100%)',
    latexLabel: 'tab:water',
  });
  assert.ok(texBooktabs.includes('\\begin{table}[htbp]'));
  assert.ok(texBooktabs.includes('\\toprule'));
  assert.ok(texBooktabs.includes('\\begin{tabular}{lr}'));
  assert.ok(!texBooktabs.includes('E\\_SCF')); // middle column excluded
  assert.ok(texBooktabs.includes('TS\\_1 \\& Reactant & 12.35 \\\\'));
  assert.ok(texBooktabs.includes('Product\\_100\\% & 0.00 \\\\'));

  // 3. LaTeX grid without table wrapper
  const texGrid = buildLatexTable(spec, {
    ...baseOpts,
    format: 'latex',
    latexStyle: 'grid',
    latexAlign: 'center',
    latexWrapTable: false,
  });
  assert.ok(!texGrid.includes('\\begin{table}'));
  assert.ok(texGrid.includes('\\begin{tabular}{|c|c|c|}'));
  assert.ok(texGrid.includes('\\hline'));

  // 4. Semicolon CSV with UTF-8 BOM
  const csv = buildDelimitedCsv(spec, { ...baseOpts, format: 'csv', csvDelimiter: ';', decimals: 2 });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Property;E_SCF (Ha);ΔG (kcal/mol)'));
  assert.ok(csv.includes('TS_1 & Reactant;-76.42;12.35'));
});

test('3D stereochemistry (CIP R/S, E/Z) and isomer/enantiomer pair classification work offline', () => {
  // (R)-Bromochlorofluoromethane: Br(1) > Cl(2) > F(3) > H(4)
  // H along -z, Br at top (+y), Cl bottom-right (+x,-y), F bottom-left (-x,-y) => clockwise => R
  const chBrClF_R = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'Br', x: 0, y: 1.82, z: 0.64 },
    { element: 'Cl', x: 1.45, y: -0.84, z: 0.59 },
    { element: 'F', x: -1.11, y: -0.64, z: 0.45 },
    { element: 'H', x: 0, y: 0, z: -1.09 },
  ];
  const chBrClF_S = chBrClF_R.map((a) => ({ ...a, x: -a.x }));

  const stereoR = analyzeStereochemistry(chBrClF_R);
  const stereoS = analyzeStereochemistry(chBrClF_S);
  assert.equal(stereoR.chiralCenters.length, 1);
  assert.equal(stereoR.chiralCenters[0].label, 'R');
  assert.equal(stereoS.chiralCenters.length, 1);
  assert.equal(stereoS.chiralCenters[0].label, 'S');

  const pairEnant = classifyMolecularPair(chBrClF_R, chBrClF_S);
  assert.equal(pairEnant.relation, 'enantiomers');
  assert.ok(pairEnant.mirrorRmsd !== null && pairEnant.mirrorRmsd < 1e-4);

  const pairSame = classifyMolecularPair(chBrClF_R, chBrClF_R);
  assert.equal(pairSame.relation, 'identical');

  // (E)- vs (Z)-1,2-dichloroethene with explicit C=C double bond
  const alkeneBonds = [
    { a: 0, b: 1, order: 2 },
    { a: 0, b: 2, order: 1 },
    { a: 0, b: 3, order: 1 },
    { a: 1, b: 4, order: 1 },
    { a: 1, b: 5, order: 1 },
  ];
  const dceE = [
    { element: 'C', x: -0.67, y: 0, z: 0 },
    { element: 'C', x: 0.67, y: 0, z: 0 },
    { element: 'Cl', x: -1.52, y: 1.47, z: 0 },
    { element: 'H', x: -1.21, y: -0.94, z: 0 },
    { element: 'Cl', x: 1.52, y: -1.47, z: 0 },
    { element: 'H', x: 1.21, y: 0.94, z: 0 },
  ];
  const dceZ = [
    { element: 'C', x: -0.67, y: 0, z: 0 },
    { element: 'C', x: 0.67, y: 0, z: 0 },
    { element: 'Cl', x: -1.52, y: 1.47, z: 0 },
    { element: 'H', x: -1.21, y: -0.94, z: 0 },
    { element: 'Cl', x: 1.52, y: 1.47, z: 0 },
    { element: 'H', x: 1.21, y: -0.94, z: 0 },
  ];

  const stE = analyzeStereochemistry(dceE, alkeneBonds);
  const stZ = analyzeStereochemistry(dceZ, alkeneBonds);
  assert.equal(stE.doubleBonds[0]?.label, 'E');
  assert.equal(stZ.doubleBonds[0]?.label, 'Z');

  const pairDiast = classifyMolecularPair(dceE, dceZ, false, alkeneBonds, alkeneBonds);
  assert.equal(pairDiast.relation, 'diastereomers');
});

test('custom 3D fragment creation aligns anchor to origin and attaches cleanly with valence', () => {
  const scaffold = [
    { element: 'N', x: 3.0, y: 2.0, z: -1.0 },
    { element: 'C', x: 4.2, y: 2.0, z: -1.0 },
    { element: 'C', x: 3.0, y: 3.2, z: -1.0 },
  ];
  const custom = createCustomFragmentFromAtoms(scaffold, [0, 1, 2], 'MyLigand', 'custom:test1');
  assert.ok(custom !== null);
  assert.equal(custom.atoms[0].element, 'N');
  assert.ok(Math.abs(custom.atoms[0].x) < 1e-4 && Math.abs(custom.atoms[0].y) < 1e-4 && Math.abs(custom.atoms[0].z) < 1e-4);

  const pd = [{ element: 'Pd', x: 0, y: 0, z: 0 }];
  const attached = attachFragmentWithValence(pd, null, 'custom:test1', 0, false, [custom]);
  assert.equal(attached.atoms.length, 4);
  assert.equal(attached.atoms[1].element, 'N');
});

test('buildReactionProfileSvg renders multi-pathway reaction energy diagram with TS markers', () => {
  const svg = buildReactionProfileSvg(
    [
      { id: 'r', label: 'Reactants', energy: 0, stepIndex: 0, pathway: 0, isTs: false },
      { id: 'ts1', label: 'TS1', energy: 18.4, stepIndex: 1, pathway: 0, isTs: true },
      { id: 'ts2', label: 'TS2', energy: 24.1, stepIndex: 1, pathway: 1, isTs: true },
      { id: 'p', label: 'Product', energy: -11.2, stepIndex: 2, pathway: 0, isTs: false },
    ],
    DEFAULT_REACTION_PATHWAYS,
    {
      title: 'SN2 Competition',
      yAxisLabel: '',
      xAxisLabel: 'Reaction coordinate',
      energyUnit: 'kcal',
      energyMetric: 'G',
      showValues: true,
      showGrid: true,
      showLegend: true,
      connectorStyle: 'curved',
      theme: 'light',
      transparentBg: false,
    }
  );
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('SN2 Competition'));
  assert.ok(svg.includes('TS1‡'));
  assert.ok(svg.includes('TS2‡'));
  assert.ok(svg.includes('+18.4'));
  assert.ok(svg.includes('-11.2'));
  assert.ok(svg.includes('ΔG (kcal/mol)'));
});

test('all 18 whole-ring building blocks place neutral formulas with zero valence warnings and attach cleanly', () => {
  const expectedRings: Array<{
    id:
      | 'ph' | 'cy' | 'chex' | 'cpn' | 'cbu' | 'cpr'
      | 'py' | 'pym' | 'pip' | 'fur' | 'pyr' | 'im' | 'th'
      | 'thf' | 'mor' | 'naph' | 'ind' | 'quin';
    formula: string;
    hasDoubleBond: boolean;
  }> = [
    { id: 'ph', formula: 'C6H6', hasDoubleBond: true },
    { id: 'cy', formula: 'C6H12', hasDoubleBond: false },
    { id: 'chex', formula: 'C6H10', hasDoubleBond: true },
    { id: 'cpn', formula: 'C5H10', hasDoubleBond: false },
    { id: 'cbu', formula: 'C4H8', hasDoubleBond: false },
    { id: 'cpr', formula: 'C3H6', hasDoubleBond: false },
    { id: 'py', formula: 'C5H5N', hasDoubleBond: true },
    { id: 'pym', formula: 'C4H4N2', hasDoubleBond: true },
    { id: 'pip', formula: 'C5H11N', hasDoubleBond: false },
    { id: 'fur', formula: 'C4H4O', hasDoubleBond: true },
    { id: 'pyr', formula: 'C4H5N', hasDoubleBond: true },
    { id: 'im', formula: 'C3H4N2', hasDoubleBond: true },
    { id: 'th', formula: 'C4H4S', hasDoubleBond: true },
    { id: 'thf', formula: 'C4H8O', hasDoubleBond: false },
    { id: 'mor', formula: 'C4H9NO', hasDoubleBond: false },
    { id: 'naph', formula: 'C10H8', hasDoubleBond: true },
    { id: 'ind', formula: 'C8H7N', hasDoubleBond: true },
    { id: 'quin', formula: 'C9H7N', hasDoubleBond: true },
  ];

  for (const ring of expectedRings) {
    const res = placeFragmentAtPositionWithBonds([], null, ring.id, [0, 0, 0]);
    assert.equal(
      computeFormula(res.atoms),
      ring.formula,
      `${ring.id} standalone formula mismatch: got ${computeFormula(res.atoms)}, expected ${ring.formula}`
    );
    assert.ok(res.customBonds && res.customBonds.length >= 3, `${ring.id} should include explicit bonds`);
    const hasDbl = res.customBonds.some((b) => b.order === 2);
    assert.equal(hasDbl, ring.hasDoubleBond, `${ring.id} double-bond flag mismatch`);
    const warnings = analyzeValenceWarnings(res.atoms, res.customBonds);
    assert.equal(
      warnings.length,
      0,
      `${ring.id} produced valence warnings: ${JSON.stringify(warnings)}`
    );
  }

  // Substituent attachment: attach phenyl onto pyridine (removing anchor H on both -> C11H9N)
  const py = placeFragmentAtPositionWithBonds([], null, 'py', [0, 0, 0]);
  const biphenylPyr = attachFragmentWithValence(py.atoms, py.customBonds, 'ph', 0, true);
  assert.equal(computeFormula(biphenylPyr.atoms), 'C11H9N');
  assert.equal(analyzeValenceWarnings(biphenylPyr.atoms, biphenylPyr.customBonds).length, 0);
});

test('upgraded FIRE UFF optimizer flattens manually built fused naphthalene and twisted alkenes while keeping cyclohexane puckered', () => {
  // Helper: compute max out-of-plane residual from best-fit plane of atoms via Z spread (when aligned near XY)
  const maxPlaneSpread = (pts: Array<{ x: number; y: number; z: number }>) => {
    const zs = pts.map((p) => p.z);
    return Math.max(...zs) - Math.min(...zs);
  };

  // 1. Manually built naphthalene starting from benzene (x <= 2.42, explicit double bonds)
  //    + 4 new C atoms (x > 2.45) closed with SINGLE bonds, folded 70° around the bridgehead axis (x = 2.42)!
  const naphTemplate = placeFragmentAtPositionWithBonds([], null, 'naph', [0, 0, 0]);
  const foldedAtoms = naphTemplate.atoms.map((a) => {
    if (a.x > 2.45) {
      const dx = a.x - 2.42;
      const rad = (70 * Math.PI) / 180;
      return {
        ...a,
        x: 2.42 + dx * Math.cos(rad),
        z: a.z + dx * Math.sin(rad),
      };
    }
    return { ...a };
  });
  // Demote bonds in the second ring to single bonds to simulate closing with the single-bond tool
  const manualBonds = (naphTemplate.customBonds ?? []).map((b) => {
    const a = naphTemplate.atoms[b.a];
    const c = naphTemplate.atoms[b.b];
    if (a.x > 2.45 || c.x > 2.45) {
      return { ...b, order: 1 };
    }
    return { ...b };
  });

  // 1a. Free optimization should flatten the entire naphthalene to near-exact planarity
  const relNaph = optimizeGeometryUff(foldedAtoms, manualBonds, 420);
  assert.ok(relNaph.energyFinal < relNaph.energyInitial);
  const spreadFree = (() => {
    const wrap = (ang: number) => Math.min(Math.abs(ang), Math.abs(180 - Math.abs(ang)));
    const badDihedrals: number[] = [];
    for (const b of manualBonds) {
      if (relNaph.atoms[b.a].element !== 'C' || relNaph.atoms[b.b].element !== 'C') continue;
      const n1 = manualBonds
        .filter((e) => (e.a === b.a || e.b === b.a) && e !== b)
        .map((e) => (e.a === b.a ? e.b : e.a))
        .find((i) => relNaph.atoms[i].element === 'C');
      const n2 = manualBonds
        .filter((e) => (e.a === b.b || e.b === b.b) && e !== b)
        .map((e) => (e.a === b.b ? e.b : e.a))
        .find((i) => relNaph.atoms[i].element === 'C');
      if (n1 !== undefined && n2 !== undefined && n1 !== n2) {
        badDihedrals.push(wrap(measureDihedral(relNaph.atoms[n1], relNaph.atoms[b.a], relNaph.atoms[b.b], relNaph.atoms[n2])));
      }
    }
    assert.ok(badDihedrals.length >= 6);
    return Math.max(...badDihedrals);
  })();
  assert.ok(spreadFree < 3.0, `expected planar naphthalene (max dihedral dev < 3°), got ${spreadFree.toFixed(2)}°`);

  // 1b. Freezing the original benzene ring (x <= 2.45) should flatten the new ring into z = 0
  const frozenBenzene = new Set<number>();
  foldedAtoms.forEach((a, i) => {
    if (a.x <= 2.45) frozenBenzene.add(i);
  });
  const relFrozen = optimizeGeometryUff(foldedAtoms, manualBonds, 420, frozenBenzene);
  const spreadZ = maxPlaneSpread(relFrozen.atoms);
  assert.ok(spreadZ < 0.08, `expected free ring flattened into frozen benzene plane (z spread < 0.08 Å), got ${spreadZ.toFixed(3)} Å`);

  // 2. Twisted alkene (75° around C=C double bond) flattens to coplanar (~0° / 180°)
  const rad75 = (75 * Math.PI) / 180;
  const twistedEthene = [
    { element: 'C', x: -0.67, y: 0, z: 0 },
    { element: 'C', x: 0.67, y: 0, z: 0 },
    { element: 'H', x: -1.23, y: 0.93, z: 0 },
    { element: 'H', x: -1.23, y: -0.93, z: 0 },
    { element: 'H', x: 1.23, y: 0.93 * Math.cos(rad75), z: 0.93 * Math.sin(rad75) },
    { element: 'H', x: 1.23, y: -0.93 * Math.cos(rad75), z: -0.93 * Math.sin(rad75) },
  ];
  const etheneBonds = [
    { a: 0, b: 1, order: 2 },
    { a: 0, b: 2, order: 1 },
    { a: 0, b: 3, order: 1 },
    { a: 1, b: 4, order: 1 },
    { a: 1, b: 5, order: 1 },
  ];
  const relEthene = optimizeGeometryUff(twistedEthene, etheneBonds, 320);
  const dih = Math.abs(measureDihedral(relEthene.atoms[2], relEthene.atoms[0], relEthene.atoms[1], relEthene.atoms[4]));
  assert.ok(
    dih < 5 || Math.abs(dih - 180) < 5,
    `expected twisted ethene to flatten to 0°/180°, got ${dih.toFixed(2)}°`
  );

  // 3. Saturated cyclohexane chair MUST remain puckered (never artificially flattened!)
  const cy = placeFragmentAtPositionWithBonds([], null, 'cy', [0, 0, 0]);
  const relCy = optimizeGeometryUff(cy.atoms, cy.customBonds ?? undefined, 260);
  const cyCarbons = relCy.atoms.filter((a) => a.element === 'C');
  const cySpread = maxPlaneSpread(cyCarbons);
  assert.ok(cySpread > 0.25, `expected cyclohexane chair to stay puckered (spread > 0.25 Å), got ${cySpread.toFixed(3)} Å`);
});

test('i18n parity: EN and ES translation dictionaries have identical keys, non-empty strings, and matching placeholders', () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  const esKeys = Object.keys(TRANSLATIONS.es).sort();
  const missingInEs = enKeys.filter((k) => !(k in TRANSLATIONS.es));
  const missingInEn = esKeys.filter((k) => !(k in TRANSLATIONS.en));
  assert.deepEqual(missingInEs, [], `keys missing in ES: ${missingInEs.join(', ')}`);
  assert.deepEqual(missingInEn, [], `keys missing in EN: ${missingInEn.join(', ')}`);

  const placeholderRe = /\{[a-zA-Z0-9_]+\}/g;
  for (const key of enKeys as Array<keyof typeof TRANSLATIONS.en>) {
    const enVal = TRANSLATIONS.en[key];
    const esVal = TRANSLATIONS.es[key];
    assert.ok(enVal.trim().length > 0, `empty EN translation for "${key}"`);
    assert.ok(esVal.trim().length > 0, `empty ES translation for "${key}"`);
    const enPh = (enVal.match(placeholderRe) ?? []).sort();
    const esPh = (esVal.match(placeholderRe) ?? []).sort();
    assert.deepEqual(esPh, enPh, `placeholder mismatch for "${key}": EN=${enPh.join(',')} ES=${esPh.join(',')}`);
  }
  assert.equal(t('en', 'tagline'), TRANSLATIONS.en.tagline);
  assert.equal(t('es', 'tagline'), TRANSLATIONS.es.tagline);
});

test('units conversion and formatting: Hartree, kcal/mol, kJ/mol, eV, and Bohr/Angstrom constants', () => {
  assert.ok(Math.abs(BOHR_TO_ANGSTROM * ANGSTROM_TO_BOHR - 1) < 1e-12);
  assert.equal(convertEnergy(1, 'hartree'), 1);
  assert.equal(convertEnergy(1, 'kcal'), HARTREE_TO_KCAL);
  assert.equal(convertEnergy(1, 'kj'), HARTREE_TO_KJ);
  assert.equal(convertEnergy(1, 'ev'), HARTREE_TO_EV);

  assert.equal(energyUnitLabel('hartree'), 'Ha');
  assert.equal(energyUnitLabel('kcal'), 'kcal/mol');
  assert.equal(energyUnitLabel('kj'), 'kJ/mol');
  assert.equal(energyUnitLabel('ev'), 'eV');

  assert.equal(formatEnergy(-76.4089534, 'hartree'), '-76.408953');
  assert.equal(formatEnergy(3.4567, 'ev'), '3.457');
  assert.equal(formatEnergy(12.3456, 'kcal'), '12.35');
  assert.equal(formatEnergy(Number.NaN, 'kcal'), '—');
  assert.equal(formatHartree(-1.1167), '-1.116700 Ha');
  assert.equal(formatHartree(undefined), '—');
});

test('dataExport CSV escaping, UTF-8 BOM formatting, and filename sanitization', () => {
  assert.equal(escapeCsvCell(null), '');
  assert.equal(escapeCsvCell(undefined), '');
  assert.equal(escapeCsvCell(42), '42');
  assert.equal(escapeCsvCell('a,b'), '"a,b"');
  assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvCell('line1\nline2'), '"line1\nline2"');

  const csv = buildCsv(['Name', 'Energy, kcal/mol'], [['TS "1"', 12.5], ['Min', null]]);
  assert.ok(csv.startsWith('\uFEFFName,"Energy, kcal/mol"\r\n'));
  assert.ok(csv.includes('"TS ""1""",12.5\r\n'));
  assert.ok(csv.includes('Min,\r\n'));

  assert.equal(sanitizeFilename('SN2 TS (B3LYP/6-31G*)'), 'SN2_TS_B3LYP_6-31G');
  assert.equal(sanitizeFilename('   !!!   ', 'fallback_name'), 'fallback_name');
});

test('presets, canvas backgrounds, and themes reference valid keys and i18n labels', () => {
  for (const id of OUTPUT_PRESET_ORDER) {
    const preset = OUTPUT_PRESETS[id];
    assert.ok(preset, `missing output preset ${id}`);
    assert.ok(RENDER_PRESETS[preset.renderPreset], `invalid renderPreset ${preset.renderPreset}`);
    assert.ok(CANVAS_BGS[preset.canvasBgId], `invalid canvasBgId ${preset.canvasBgId}`);
    assert.ok(preset.labelKey in TRANSLATIONS.en && preset.labelKey in TRANSLATIONS.es);
  }
  for (const bgId of CANVAS_BG_ORDER) {
    const bg = CANVAS_BGS[bgId];
    assert.ok(bg && /^#[0-9a-f]{6}$/i.test(bg.hex), `invalid canvas bg hex for ${bgId}`);
    assert.ok(bg.labelKey in TRANSLATIONS.en && bg.labelKey in TRANSLATIONS.es);
  }
  assert.equal(resolveCanvasBgHex('custom', '#123456'), '#123456');
  assert.equal(resolveCanvasBgHex('white', null), '#ffffff');

  assert.ok(DARK_THEME_PRESETS.length >= 5);
  assert.ok(LIGHT_THEME_PRESETS.length >= 5);
  for (const preset of [...DARK_THEME_PRESETS, ...LIGHT_THEME_PRESETS]) {
    assert.ok(preset.nameEs.trim().length > 0 && preset.nameEn.trim().length > 0);
  }
});

test('parseQuantumFile auto-detects formats by extension and content sniffing', () => {
  const xyz = '2\nH2\nH 0 0 0\nH 0 0 0.74\n';
  const fromExt = parseQuantumFile('h2.xyz', xyz);
  assert.equal(fromExt.frames.length, 1);
  assert.equal(fromExt.frames[0].atoms.length, 2);

  const fromSniff = parseQuantumFile('unknown_file.dat', xyz);
  assert.equal(fromSniff.frames[0].atoms.length, 2);

  const pdb = 'ATOM      1  O   HOH A   1       0.000   0.000   0.000  1.00  0.00           O\nEND\n';
  const pdbSniff = parseQuantumFile('structure.txt', pdb);
  assert.equal(pdbSniff.frames[0].atoms.length, 1);
  assert.equal(pdbSniff.frames[0].atoms[0].element, 'O');
});

test('evaluateElfGrid computes Becke-Edgecombe ELF in [0,1], basin vertex colors, and survives serialization', () => {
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
`;
  const ds = parseFchk(fchk, 'h2_elf.fchk');
  assert.ok(ds.orbitalBasis);
  const elf = evaluateElfGrid(ds.orbitalBasis, ds.frames[0].atoms, 18);
  assert.equal(elf.kind, 'elf');
  assert.equal(elf.hasNegative, false);
  assert.ok(elf.elfBasinData && elf.elfBasinData.length === elf.data.length);

  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < elf.data.length; i += 1) {
    const v = elf.data[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  assert.ok(minV >= 0 && maxV <= 1.0001, `ELF must stay in [0,1], got [${minV}, ${maxV}]`);
  assert.ok(maxV > 0.85, `Expected strong H-H bond ELF localization > 0.85, got ${maxV}`);
  assert.ok(elf.data[0] < 0.05, `Expected vacuum corner ELF to decay < 0.05, got ${elf.data[0]}`);

  // Midpoint voxel should be classified as a covalent bond basin
  const midIdx = (Math.floor(elf.nx / 2) * elf.ny + Math.floor(elf.ny / 2)) * elf.nz + Math.floor(elf.nz / 2);
  assert.equal(elf.elfBasinData[midIdx], ELF_BASIN_BOND);

  // Basin mode produces vertex colors; solid mode omits vertex colors
  const basinMesh = extractIsosurfaceMesh(elf, 0.8, 1, 'basins');
  assert.ok(basinMesh.vertexCount > 60);
  assert.ok(basinMesh.colors && basinMesh.colors.length === basinMesh.vertexCount * 3);

  const solidMesh = extractIsosurfaceMesh(elf, 0.8, 1, 'solid');
  assert.ok(solidMesh.vertexCount > 60);
  assert.equal(solidMesh.colors, undefined);

  // Serialization round-trip preserves elfBasinData
  const doc = docFromDataset({ ...ds, cube: elf }, 0);
  const ser = JSON.parse(JSON.stringify(serializeProjectDoc(doc))) as Record<string, unknown>;
  const revived = reviveProjectDoc(ser);
  assert.equal(revived?.dataset.cube?.kind, 'elf');
  assert.ok(revived?.dataset.cube?.elfBasinData);
  assert.equal(revived?.dataset.cube?.elfBasinData?.length, elf.elfBasinData.length);
  assert.equal(revived?.dataset.cube?.elfBasinData?.[midIdx], ELF_BASIN_BOND);

  // Colormap helper stays within [0, 255]
  const lowRgb = elfValueToRgb(0);
  const highRgb = elfValueToRgb(1);
  assert.ok(lowRgb[2] > lowRgb[0], 'ELF=0 should be blue-dominant');
  assert.ok(highRgb[0] > highRgb[2], 'ELF=1 should be red-dominant');
});

test('parseCubeVolume auto-detects ELF cubes and classifyElfBasinCube maps TopMod/Multiwfn basin IDs', () => {
  const makeCubeText = (title: string, fn: (x: number, y: number, z: number) => number) => {
    const lines = [
      title,
      'Generated test grid',
      '  2   -1.000000   -1.000000   -1.000000',
      ' -5    0.500000    0.000000    0.000000',
      ' -5    0.000000    0.500000    0.000000',
      ' -5    0.000000    0.000000    0.500000',
      '  8    8.000000    0.000000    0.000000    0.000000',
      '  1    1.000000    1.000000    0.000000    0.000000',
    ];
    const vals: string[] = [];
    for (let ix = 0; ix < 5; ix += 1) {
      const x = -1 + ix * 0.5;
      for (let iy = 0; iy < 5; iy += 1) {
        const y = -1 + iy * 0.5;
        for (let iz = 0; iz < 5; iz += 1) {
          const z = -1 + iz * 0.5;
          vals.push(fn(x, y, z).toFixed(4));
        }
      }
    }
    lines.push(vals.join(' '));
    return lines.join('\n');
  };

  const elfText = makeCubeText('Electron Localization Function (ELF)', (x, y, z) => {
    const rO = Math.hypot(x, y, z);
    const rH = Math.hypot(x - 1, y, z);
    const rLone = Math.hypot(x + 0.8, y, z);
    if (rO < 0.35 || rH < 0.35 || rLone < 0.35) return 0.92;
    return 0.1;
  });
  const elfCube = parseCubeVolume(elfText, 'water_elf.cub');
  assert.equal(elfCube.kind, 'elf');
  assert.equal(elfCube.hasNegative, false);
  assert.ok(elfCube.elfBasinData);

  const basinText = makeCubeText('TopMod basins', (x, y, z) => {
    if (Math.hypot(x, y, z) < 0.35) return 1;
    if (Math.hypot(x + 1, y, z) < 0.35) return 2;
    if (Math.hypot(x - 1, y, z) < 0.35) return 3;
    return 0;
  });
  const basinCube = parseCubeVolume(basinText, 'basin.cub');
  const mapped = classifyElfBasinCube(elfCube.atoms, elfCube, basinCube);
  const idx = (ix: number, iy: number, iz: number) => (ix * 5 + iy) * 5 + iz;
  assert.equal(mapped[idx(2, 2, 2)], ELF_BASIN_CORE, 'Basin 1 at O nucleus must classify as Core');
  assert.equal(mapped[idx(0, 2, 2)], ELF_BASIN_LONE, 'Basin 2 behind O must classify as Lone pair');
  assert.equal(mapped[idx(4, 2, 2)], ELF_BASIN_BOND, 'Basin 3 at H must classify as Bond');
});

test('createWaterElfDemo computes real RHF/STO-3G H2O ELF with Core, Lone Pair, and Bond basins', () => {
  const ds = createWaterElfDemo();
  assert.equal(ds.cube?.kind, 'elf');
  assert.ok(ds.orbitalBasis && ds.orbitalBasis.mos.length === 7);
  const cube = ds.cube!;
  const basins = cube.elfBasinData!;
  let nCore = 0;
  let nLone = 0;
  let nBond = 0;
  for (let i = 0; i < cube.data.length; i += 1) {
    if (cube.data[i] >= 0.78) {
      if (basins[i] === ELF_BASIN_CORE) nCore += 1;
      else if (basins[i] === ELF_BASIN_LONE) nLone += 1;
      else if (basins[i] === ELF_BASIN_BOND) nBond += 1;
    }
  }
  assert.ok(nCore > 0, `Expected Core voxels at eta>=0.78, got ${nCore}`);
  assert.ok(nLone > 0, `Expected Lone Pair voxels at eta>=0.78, got ${nLone}`);
  assert.ok(nBond > 0, `Expected Bond voxels at eta>=0.78, got ${nBond}`);
});

test('F-shell (7F spherical & 10F Cartesian) parsing and analytical ELF evaluation work in Molden and FCHK', () => {
  // Molden with [5D7F] marker + 1 S shell + 1 F shell (7 basis functions -> total 8)
  const molden7f = `[Molden Format]
[5D7F]
[Atoms] Angs
C 1 6 0.0 0.0 0.0
[GTO]
  1 0
 s 1 1.00
   1.500000 1.000000
 f 1 1.00
   0.800000 1.000000

[MO]
 Sym= A1
 Ene= -0.5000
 Spin= Alpha
 Occup= 2.0
  1 0.800000
  2 0.250000
  3 0.150000
  4 -0.100000
  5 0.200000
  6 -0.150000
  7 0.100000
  8 0.050000
`;
  const ds7f = parseMolden(molden7f, 'c_7f.molden');
  assert.ok(ds7f.orbitalBasis);
  assert.equal(ds7f.orbitalBasis.shells.length, 2);
  assert.equal(ds7f.orbitalBasis.shells[1].type, 'F');
  assert.equal(ds7f.orbitalBasis.shells[1].isSpherical, true);
  assert.equal(countBasisFunctions(ds7f.orbitalBasis), 8);

  const elf7f = evaluateElfGrid(ds7f.orbitalBasis, ds7f.frames[0].atoms, 14);
  assert.equal(elf7f.kind, 'elf');
  for (let i = 0; i < elf7f.data.length; i += 1) {
    assert.ok(Number.isFinite(elf7f.data[i]) && elf7f.data[i] >= 0 && elf7f.data[i] <= 1.0001);
  }
  assert.ok(elf7f.maxAbs > 0.5, `Expected non-trivial 7F ELF peak, got ${elf7f.maxAbs}`);

  // Cartesian 10F Molden ([5D10F] -> 1 S + 10 F = 11 basis functions)
  const molden10f = `[Molden Format]
[5D10F]
[Atoms] Angs
C 1 6 0.0 0.0 0.0
[GTO]
  1 0
 s 1 1.00
   1.500000 1.000000
 f 1 1.00
   0.800000 1.000000

[MO]
 Sym= A1
 Ene= -0.5000
 Spin= Alpha
 Occup= 2.0
  1 0.850000
  2 0.150000
  3 0.100000
  4 0.100000
  5 0.080000
  6 0.080000
  7 0.080000
  8 0.080000
  9 0.080000
 10 0.080000
 11 0.120000
`;
  const ds10f = parseMolden(molden10f, 'c_10f.molden');
  assert.ok(ds10f.orbitalBasis);
  assert.equal(ds10f.orbitalBasis.shells[1].isSpherical, false);
  assert.equal(countBasisFunctions(ds10f.orbitalBasis), 11);
  const elf10f = evaluateElfGrid(ds10f.orbitalBasis, ds10f.frames[0].atoms, 14);
  assert.ok(elf10f.maxAbs > 0.5, `Expected non-trivial 10F ELF peak, got ${elf10f.maxAbs}`);
});

test('parseFchk extracts open-shell Beta MOs (UHF) and evaluates spin-polarized ELF', () => {
  // Minimal UHF H2-like doublet/triplet FCHK with 2 S shells (2 basis functions), 2 Alpha, 1 Beta
  const fchkText = `UHF test
SP UHF STO-3G
Number of atoms                            I                2
Charge                                     I                0
Multiplicity                               I                2
Number of alpha electrons                  I                2
Number of beta electrons                   I                1
Total Energy                               R    -1.100000000000000E+00
Atomic numbers                             I   N=           2
           1           1
Current cartesian coordinates              R   N=           6
  0.00000000E+00  0.00000000E+00 -7.00000000E-01  0.00000000E+00  0.00000000E+00  7.00000000E-01
Shell types                                I   N=           2
           0           0
Number of primitives per shell             I   N=           2
           1           1
Shell to atom map                          I   N=           2
           1           2
Primitive exponents                        R   N=           2
  5.00000000E-01  5.00000000E-01
Contraction coefficients                   R   N=           2
  1.00000000E+00  1.00000000E+00
Alpha Orbital Energies                     R   N=           2
 -5.50000000E-01 -1.50000000E-01
Beta Orbital Energies                      R   N=           2
 -5.00000000E-01  3.00000000E-01
Alpha MO coefficients                      R   N=           4
  7.07106781E-01  7.07106781E-01  7.07106781E-01 -7.07106781E-01
Beta MO coefficients                       R   N=           4
  7.07106781E-01  7.07106781E-01  7.07106781E-01 -7.07106781E-01
`;
  const ds = parseFchk(fchkText, 'uhf.fchk');
  assert.ok(ds.orbitalBasis);
  assert.equal(ds.orbitalBasis.mos.length, 4);
  const alphas = ds.orbitalBasis.mos.filter((m) => m.spin === 'Alpha');
  const betas = ds.orbitalBasis.mos.filter((m) => m.spin === 'Beta');
  assert.equal(alphas.length, 2);
  assert.equal(betas.length, 2);
  assert.equal(alphas[0].occ, 1);
  assert.equal(alphas[1].occ, 1);
  assert.equal(betas[0].occ, 1);
  assert.equal(betas[1].occ, 0);

  const elf = evaluateElfGrid(ds.orbitalBasis, ds.frames[0].atoms, 14);
  assert.equal(elf.kind, 'elf');
  assert.ok(elf.maxAbs > 0.7 && elf.maxAbs <= 1.0001);
});

test('parseCubeVolume rejects non-ELF false positives (integer grids, non-decaying corners, spin/RDG labels)', () => {
  const makeGrid = (title: string, fn: (ix: number, iy: number, iz: number) => number) => {
    const lines = [
      title,
      'Test',
      '  1   -1.0  -1.0  -1.0',
      ' -4    0.5   0.0   0.0',
      ' -4    0.0   0.5   0.0',
      ' -4    0.0   0.0   0.5',
      '  6    6.0   0.0   0.0   0.0',
    ];
    const vals: string[] = [];
    for (let ix = 0; ix < 4; ix += 1) {
      for (let iy = 0; iy < 4; iy += 1) {
        for (let iz = 0; iz < 4; iz += 1) {
          vals.push(fn(ix, iy, iz).toFixed(4));
        }
      }
    }
    lines.push(vals.join(' '));
    return lines.join('\n');
  };

  // Integer-only 0/1 mask cube should NOT be detected as ELF
  const intMask = parseCubeVolume(makeGrid('Mask volume', (ix, iy, iz) => (ix === 1 && iy === 1 && iz === 1 ? 1 : 0)), 'mask.cube');
  assert.equal(intMask.kind, 'cube');

  // Non-decaying field (corner = 0.5) should NOT be detected as unlabelled ELF
  const nonDecay = parseCubeVolume(makeGrid('Generic field', (ix, iy, iz) => (ix === 1 && iy === 1 && iz === 1 ? 0.9 : 0.5)), 'field.cube');
  assert.equal(nonDecay.kind, 'cube');

  // RDG / Spin cube in [0, 1] should NOT be detected as ELF
  const rdgCube = parseCubeVolume(makeGrid('RDG isosurface', (ix, iy, iz) => (ix === 1 && iy === 1 && iz === 1 ? 0.88 : 0.02)), 'mol_rdg.cube');
  assert.equal(rdgCube.kind, 'cube');

  // Explicit ELF cube with tiny negative noise (-5e-5) MUST be detected as ELF and clamped to [0, 1]
  const noisyElf = parseCubeVolume(makeGrid('Multiwfn ELF', (ix, iy, iz) => (ix === 1 && iy === 1 && iz === 1 ? 0.95 : -0.00005)), 'mol_elf.cube');
  assert.equal(noisyElf.kind, 'elf');
  assert.ok(noisyElf.data[0] >= 0, 'ELF values must be clamped >= 0');
});

test('ELF basin electron populations, 2D slice palettes, and formatCubeFile round-trip work accurately', () => {
  const ds = createWaterElfDemo();
  const cube = ds.cube!;
  assert.ok(cube.elfBasinSummary, 'H2O ELF must include integrated basin electron populations');
  const pop = cube.elfBasinSummary!;
  assert.ok(pop.totalElectrons > 7.5 && pop.totalElectrons < 12.5, `Expected ~10 e- on 32^3 grid, got ${pop.totalElectrons}`);
  assert.ok(pop.core.electrons > 0.5 && pop.lone.electrons > 1.0 && pop.bond.electrons > 1.5);

  // formatCubeFile round-trip preserves ELF metadata, geometry, and voxel values
  const cubeText = formatCubeFile(cube);
  const reparsed = parseCubeVolume(cubeText, 'water_elf.cube');
  assert.equal(reparsed.kind, 'elf');
  assert.equal(reparsed.nx, cube.nx);
  assert.equal(reparsed.ny, cube.ny);
  assert.equal(reparsed.nz, cube.nz);
  assert.equal(reparsed.atoms.length, 3);
  assert.ok(Math.abs(reparsed.data[0] - cube.data[0]) < 1e-4);
  assert.ok(Math.abs(reparsed.maxAbs - cube.maxAbs) < 1e-3);

  // All 3 palettes return valid [0..255] RGB tuples
  for (const pal of ['rainbow', 'viridis', 'grayscale'] as const) {
    const lo = elfValueToRgb(0, pal);
    const mid = elfValueToRgb(0.5, pal);
    const hi = elfValueToRgb(1, pal);
    for (const rgb of [lo, mid, hi]) {
      for (const ch of rgb) assert.ok(ch >= 0 && ch <= 255);
    }
  }
  const grayLo = elfValueToRgb(0, 'grayscale');
  const grayHi = elfValueToRgb(1, 'grayscale');
  assert.ok(grayHi[0] > grayLo[0] + 200, 'Grayscale palette must increase monotonically');
});

test('G-shell (9G & 15G) parsing, post-F/G p-orbital alignment, and rejection of unsupported H shells', () => {
  // Molden with [5D7F] + [9G]: 1 S (1) + 1 F (7) + 1 G (9) + 1 P (3) = 20 basis functions
  // Put MO weight ONLY on the trailing P shell (indices 18..20) to prove zero coefficient shift!
  const molden9g = `[Molden Format]
[5D7F]
[9G]
[Atoms] Angs
Fe 1 26 0.0 0.0 0.0
[GTO]
  1 0
 s 1 1.00
   1.500000 1.000000
 f 1 1.00
   0.800000 1.000000
 g 1 1.00
   0.600000 1.000000
 p 1 1.00
   0.900000 1.000000

[MO]
 Sym= A1
 Ene= -0.4000
 Spin= Alpha
 Occup= 2.0
  1 0.150000
  9 0.250000
 18 1.000000
`;
  const ds9g = parseMolden(molden9g, 'fe_9g.molden');
  assert.ok(ds9g.orbitalBasis);
  assert.equal(countBasisFunctions(ds9g.orbitalBasis), 20);
  assert.equal(ds9g.orbitalBasis.shells[2].type, 'G');
  assert.equal(ds9g.orbitalBasis.shells[2].isSpherical, true);

  // Evaluate MO and ELF — trailing P shell must produce non-zero wavefunction
  const mo9g = evaluateMoGrid(ds9g.orbitalBasis, ds9g.frames[0].atoms, 0, 14);
  assert.ok(mo9g.maxAbs > 0.1, `Expected non-zero MO after F+G shells, got ${mo9g.maxAbs}`);
  const elf9g = evaluateElfGrid(ds9g.orbitalBasis, ds9g.frames[0].atoms, 14);
  assert.ok(elf9g.maxAbs > 0.5 && elf9g.maxAbs <= 1.0001);

  // Cartesian 15G Molden ([15G] -> 1 S + 15 G = 16 basis functions)
  const molden15g = `[Molden Format]
[15G]
[Atoms] Angs
Fe 1 26 0.0 0.0 0.0
[GTO]
  1 0
 s 1 1.00
   1.500000 1.000000
 g 1 1.00
   0.600000 1.000000

[MO]
 Sym= A1
 Ene= -0.4000
 Spin= Alpha
 Occup= 2.0
  1 0.800000
  2 0.200000
 16 0.150000
`;
  const ds15g = parseMolden(molden15g, 'fe_15g.molden');
  assert.equal(countBasisFunctions(ds15g.orbitalBasis!), 16);
  assert.equal(ds15g.orbitalBasis!.shells[1].isSpherical, false);
  const elf15g = evaluateElfGrid(ds15g.orbitalBasis!, ds15g.frames[0].atoms, 14);
  assert.ok(elf15g.maxAbs > 0.5 && elf15g.maxAbs <= 1.0001);

  // Unsupported H shell in Molden must throw a clear error instead of shifting MO coefficients
  const moldenH = `[Molden Format]
[Atoms] Angs
Fe 1 26 0.0 0.0 0.0
[GTO]
  1 0
 h 1 1.00
   0.500000 1.000000
`;
  assert.throws(() => parseMolden(moldenH, 'fe_h.molden'), /Unsupported angular momentum shell 'H'/i);

  // Unsupported H shell (code -5) in FCHK must also throw a clear error
  const fchkH = `H-shell test
SP HF
Number of atoms                            I                1
Atomic numbers                             I   N=           1
          26
Current cartesian coordinates              R   N=           3
  0.00000000E+00  0.00000000E+00  0.00000000E+00
Shell types                                I   N=           1
          -5
Number of primitives per shell             I   N=           1
           1
Shell to atom map                          I   N=           1
           1
Primitive exponents                        R   N=           1
  5.00000000E-01
Contraction coefficients                   R   N=           1
  1.00000000E+00
`;
  assert.throws(() => parseFchk(fchkH, 'fe_h.fchk'), /Unsupported shell type code -5/i);
});

test('PBE0 maps to PBE1PBE in Gaussian, Molden ESP uses Pauling fallback, and Boltzmann comparator flags invalid comparisons', () => {
  const h2o = [
    { element: 'O', x: 0, y: 0, z: 0.1173 },
    { element: 'H', x: 0, y: 0.7572, z: -0.4692 },
    { element: 'H', x: 0, y: -0.7572, z: -0.4692 },
  ];

  // Gaussian must write PBE1PBE for PBE0, while ORCA keeps PBE0
  const gPbe0 = buildCompChemInput({
    engine: 'gaussian',
    jobType: 'sp',
    functional: 'PBE0',
    basis: 'def2-TZVP',
    dispersion: false,
    counterpoise: false,
    solventModel: 'none',
    solventIdx: 0,
    nstates: 10,
    root: 1,
    spinStates: 'singlets',
    useTda: true,
    wantNto: false,
    wantSoc: false,
    charge: 0,
    mult: 1,
    nprocs: 4,
    memGb: 8,
    title: 'h2o',
    atoms: h2o,
  });
  assert.ok(gPbe0.input.includes('#p PBE1PBE/Def2TZVP'), `Expected PBE1PBE in Gaussian route, got:\n${gPbe0.input}`);

  const oPbe0 = buildCompChemInput({
    engine: 'orca',
    jobType: 'sp',
    functional: 'PBE0',
    basis: 'def2-TZVP',
    dispersion: false,
    counterpoise: false,
    solventModel: 'none',
    solventIdx: 0,
    nstates: 10,
    root: 1,
    spinStates: 'singlets',
    useTda: true,
    wantNto: false,
    wantSoc: false,
    charge: 0,
    mult: 1,
    nprocs: 4,
    memGb: 8,
    title: 'h2o',
    atoms: h2o,
  });
  assert.ok(oPbe0.input.includes('! PBE0 def2-TZVP'), `Expected PBE0 in ORCA route, got:\n${oPbe0.input}`);

  // Molden atoms (no explicit charges) must still yield non-zero ESP with clear Pauling approximation label
  const espMapped = evaluateEspMappedGrid(h2o, 16);
  assert.ok(espMapped.title.includes('Pauling'));
  assert.ok(espMapped.espColorRange && espMapped.espColorRange[1] > 0.01, 'Molden ESP should not be zero');
  const espLobes = evaluateEspGrid(h2o, 16);
  assert.ok(espLobes.title.includes('Pauling'));
  assert.ok(espLobes.maxAbs > 0.01);

  // Boltzmann warnings: formula mismatch, method mismatch, and Gibbs T != 298.15 K
  const rows = computeBoltzmannComparison(
    [
      {
        id: 'a',
        name: 'Conf A',
        dataset: {
          id: 'a',
          name: 'Conf A',
          source: 'gaussian',
          frames: [{ label: 'opt', atoms: h2o }],
          modes: [],
          excitedStates: [],
          summary: { formula: 'H2O', method: 'B3LYP/6-31G(d)', scfEnergy: -76.4, gibbsFreeEnergy: -76.38 },
        },
      },
      {
        id: 'b',
        name: 'Other Mol',
        dataset: {
          id: 'b',
          name: 'Other Mol',
          source: 'gaussian',
          frames: [{ label: 'opt', atoms: h2o.slice(0, 2) }],
          modes: [],
          excitedStates: [],
          summary: { formula: 'HO', method: 'PBE1PBE/def2-TZVP', scfEnergy: -75.7, gibbsFreeEnergy: -75.69 },
        },
      },
    ],
    400,
  );
  const warns = analyzeBoltzmannWarnings(rows, 400);
  const codes = warns.map((w) => w.code);
  assert.ok(codes.includes('formula-mismatch'));
  assert.ok(codes.includes('method-mismatch'));
  assert.ok(codes.includes('gibbs-temp-mismatch'));
});

test('exact electron density ESP, UHF alpha/beta MO tags, and explicit V2000/V3000/CONECT bonds', () => {
  // 1. Exact electron density and ESP mapped onto exact rho(r) surface on H2O
  const water = createWaterElfDemo();
  const atoms = water.frames[0].atoms;
  const rho = evaluateDensityGrid(water.orbitalBasis!, atoms, 24);
  assert.ok(rho.maxAbs > 0.5, `Expected clear O density peak > 0.5 e/Bohr^3 on 24^3 grid, got ${rho.maxAbs}`);
  const exactEsp = evaluateEspOnExactDensityGrid(water.orbitalBasis!, atoms, 24);
  assert.equal(exactEsp.kind, 'esp-mapped');
  assert.ok(exactEsp.title.includes('exact ρ'));
  assert.ok(exactEsp.espColorData && exactEsp.espColorRange && exactEsp.espColorRange[1] > 0.01);

  // 2. UHF alpha/beta MO tagging
  const uhfMos = [
    { index: 1, energyHa: -0.5, occ: 1, spin: 'Alpha' as const, coeffs: [1] },
    { index: 2, energyHa: 0.2, occ: 0, spin: 'Alpha' as const, coeffs: [1] },
    { index: 1, energyHa: -0.4, occ: 1, spin: 'Beta' as const, coeffs: [1] },
    { index: 2, energyHa: 0.3, occ: 0, spin: 'Beta' as const, coeffs: [1] },
  ];
  assert.equal(formatMoTag(0, 0, uhfMos), 'HOMOα');
  assert.equal(formatMoTag(1, 0, uhfMos), 'LUMOα');
  assert.equal(formatMoTag(2, 0, uhfMos), 'HOMOβ');
  assert.equal(formatMoTag(3, 0, uhfMos), 'LUMOβ');

  // 3. Explicit V2000 bond orders (double bond = 2)
  const v2000 = `ethene
  test
  comment
  2  1  0  0  0  0  0  0  0  0999 V2000
    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    1.3300    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  2  0  0  0  0
M  END
`;
  const molDs = parseMolOrSdf(v2000, 'ethene.mol');
  assert.equal(molDs.frames[0].bonds?.length, 1);
  assert.equal(molDs.frames[0].bonds?.[0].order, 2);

  // 4. Explicit V3000 bond orders (triple bond = 3)
  const v3000 = `ethyne
  test
  comment
  0  0  0     0  0            999 V3000
M  V30 BEGIN CTAB
M  V30 COUNTS 2 1 0 0 0
M  V30 BEGIN ATOM
M  V30 1 C 0.0 0.0 0.0 0
M  V30 2 C 1.2 0.0 0.0 0
M  V30 END ATOM
M  V30 BEGIN BOND
M  V30 1 3 1 2
M  V30 END BOND
M  V30 END CTAB
M  END
`;
  const v3Ds = parseMolOrSdf(v3000, 'ethyne.mol');
  assert.equal(v3Ds.frames[0].bonds?.length, 1);
  assert.equal(v3Ds.frames[0].bonds?.[0].order, 3);

  // 5. Explicit PDB CONECT records (deduplicated)
  const pdb = `HETATM    1  C1  MOL A   1       0.000   0.000   0.000  1.00  0.00           C
HETATM    2  O1  MOL A   1       1.210   0.000   0.000  1.00  0.00           O
CONECT    1    2
CONECT    2    1
END
`;
  const pdbDs = parsePdb(pdb, 'co.pdb');
  assert.equal(pdbDs.frames[0].bonds?.length, 1);
  assert.deepEqual(pdbDs.frames[0].bonds?.[0], { a: 0, b: 1, order: 1 });
});

test('individual ELF basins table descriptors and TheoDORE TD-DFT fragment analysis (LE vs CT)', () => {
  // 1. Individual ELF basins on H2O demo (TopMod/Multiwfn super-attractor merging + synaptic notation)
  const water = createWaterElfDemo();
  const sum = water.cube?.elfBasinSummary;
  const basins = sum?.basins ?? [];
  assert.equal(basins.length, 5, `Expected 5 merged H2O basins (1 core + 2 lone + 2 O-H bond), got ${basins.length}`);
  assert.ok(sum && Math.abs(sum.totalElectrons - 10) < 0.2, `Expected ~10 e-, got ${sum?.totalElectrons}`);
  assert.ok(basins.some((b) => b.kind === 'core' && /^C\([A-Z][a-z]?\d+\)$/.test(b.label)));
  assert.ok(basins.some((b) => b.kind === 'lone' && /^V\([A-Z][a-z]?\d+\)$/.test(b.label)));
  assert.ok(basins.some((b) => b.kind === 'bond' && /^V\([A-Z][a-z]?\d+,[A-Z][a-z]?\d+\)$/.test(b.label)));
  for (const b of basins) {
    assert.ok(b.electrons > 0 && b.volumeAng3 >= 0 && b.peakElf >= 0 && b.peakElf <= 1.0001);
  }

  // 2. TheoDORE 2-fragment Ω matrix analysis (Donor A = atom 0, Acceptor B = atom 1)
  const basis = {
    shells: [
      { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 1, coeff: 1 }] },
      { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 1, coeff: 1 }] },
    ],
    mos: [
      { index: 1, energyHa: -0.5, occ: 2, coeffs: [1.0, 0.0] }, // pure A (Donor HOMO)
      { index: 2, energyHa: -0.4, occ: 2, coeffs: [0.0, 1.0] }, // pure B
      { index: 3, energyHa: 0.1, occ: 0, coeffs: [0.95, 0.312] }, // mostly A
      { index: 4, energyHa: 0.2, occ: 0, coeffs: [0.0, 1.0] }, // pure B (Acceptor LUMO)
    ],
    homoIndex: 1,
  };
  const wA = computeMoFragmentWeights(basis, new Set([0]));
  assert.ok(Math.abs(wA[0] - 1.0) < 1e-6);
  assert.ok(Math.abs(wA[1] - 0.0) < 1e-6);
  assert.ok(Math.abs(wA[3] - 0.0) < 1e-6);

  const analyzed = analyzeTheodoreTransitions(wA, [
    // S1: pure LE(A)
    { state: 1, energyEv: 3.1, pairs: [{ holeMoIdx: 0, particleMoIdx: 2, weight: 1.0 }] },
    // S2: pure CT(A -> B)
    { state: 2, energyEv: 3.8, pairs: [{ holeMoIdx: 0, particleMoIdx: 3, weight: 1.0 }] },
    // S3: pure LE(B)
    { state: 3, energyEv: 4.5, pairs: [{ holeMoIdx: 1, particleMoIdx: 3, weight: 1.0 }] },
  ]);
  assert.equal(analyzed[0].character, 'LE(A)');
  assert.ok(analyzed[0].omega.aa > 0.85);
  assert.equal(analyzed[1].character, 'CT(A->B)');
  assert.ok(Math.abs(analyzed[1].omega.ab - 1.0) < 1e-6);
  assert.ok(Math.abs(analyzed[1].ctIndex - 1.0) < 1e-6);
  assert.ok(Math.abs(analyzed[1].netChargeTransfer - 1.0) < 1e-6);
  assert.equal(analyzed[2].character, 'LE(B)');
  assert.ok(Math.abs(analyzed[2].omega.bb - 1.0) < 1e-6);
});

test('summarizeExternalElfBasinCube preserves discrete basin counts and individual descriptors', () => {
  const water = createWaterElfDemo();
  const elfCube = water.cube!;
  const atoms = water.frames[0].atoms;
  assert.ok(elfCube.elfBasinData && elfCube.elfDensityData);

  // Synthesize spatially distinct TopMod-style integer basin IDs (H2O lies in YZ plane: lone pairs along ±x, O-H bonds along ±y)
  const { nx, ny, nz, origin, ax, ay, az } = elfCube;
  const basinIds = new Float32Array(elfCube.data.length);
  for (let ix = 0; ix < nx; ix += 1) {
    for (let iy = 0; iy < ny; iy += 1) {
      for (let iz = 0; iz < nz; iz += 1) {
        const i = ix * ny * nz + iy * nz + iz;
        const cls = elfCube.elfBasinData[i];
        if (cls === 0) continue;
        const px = origin[0] + ix * ax[0] + iy * ay[0] + iz * az[0];
        const py = origin[1] + ix * ax[1] + iy * ay[1] + iz * az[1];
        if (cls === ELF_BASIN_CORE) basinIds[i] = 1;
        else if (cls === ELF_BASIN_LONE) basinIds[i] = px >= 0 ? 2 : 3;
        else if (cls === ELF_BASIN_BOND) basinIds[i] = py >= 0 ? 4 : 5;
      }
    }
  }
  const basinCube = { ...elfCube, data: basinIds };
  const classified = classifyElfBasinCube(atoms, elfCube, basinCube);
  const summary = summarizeExternalElfBasinCube(atoms, elfCube, basinCube, classified, elfCube.elfDensityData);
  assert.ok(summary.totalElectrons > 5);
  assert.ok((summary.basins?.length ?? 0) >= 3);
  assert.ok(summary.core.count >= 1 && summary.lone.count >= 1 && summary.bond.count >= 1);
});

test('PySCF / analytical reference: Molden & FCHK 5D/6D/7F/10F/9G/15G unit-norm, orthogonality, and exact FCHK 15G reordering', () => {
  // Exact single-center overlap matrix check across ALL 6 D/F/G angular conventions:
  // If ANY normalization factor or spherical linear combination is off, S_{mu,mu} != 1 or spherical S_{mu,nu} != 0!
  const atom = [{ element: 'Fe', x: 0, y: 0, z: 0 }];
  const alpha = 0.85;
  const cases: Array<{ type: 'D' | 'F' | 'G'; isSpherical: boolean; count: number }> = [
    { type: 'D', isSpherical: true, count: 5 },
    { type: 'D', isSpherical: false, count: 6 },
    { type: 'F', isSpherical: true, count: 7 },
    { type: 'F', isSpherical: false, count: 10 },
    { type: 'G', isSpherical: true, count: 9 },
    { type: 'G', isSpherical: false, count: 15 },
  ];

  for (const tc of cases) {
    const basis = {
      shells: [{ atomIndex: 0, type: tc.type, isSpherical: tc.isSpherical, primitives: [{ alpha, coeff: 1 }] }],
      mos: [],
    };
    const { nAo, S } = computeOverlapMatrix(basis, atom);
    assert.equal(nAo, tc.count, `Expected ${tc.count} AOs for ${tc.type} (sph=${tc.isSpherical})`);
    for (let i = 0; i < nAo; i += 1) {
      assert.ok(
        Math.abs(S[i * nAo + i] - 1.0) < 1e-11,
        `Diagonal self-overlap S[${i},${i}] = ${S[i * nAo + i]} != 1 for ${tc.type} (sph=${tc.isSpherical})`,
      );
      if (tc.isSpherical) {
        for (let j = i + 1; j < nAo; j += 1) {
          assert.ok(
            Math.abs(S[i * nAo + j]) < 1e-11,
            `Spherical off-diagonal S[${i},${j}] = ${S[i * nAo + j]} != 0 for ${tc.type}`,
          );
        }
      }
    }
  }

  // Verify Gaussian FCHK Cartesian 15G (code +4, reverse-lex: 0=zzzz .. 14=xxxx) reorders identically to Molden 15G (0=xxxx .. 2=zzzz)
  const coeffsFchk15G = Array.from({ length: 15 * 15 }, () => 0);
  // MO 0 in FCHK puts 1.0 on FCHK index 14 (xxxx) -> must land on Molden index 0 (xxxx)
  coeffsFchk15G[0 * 15 + 14] = 1.0;
  // MO 1 in FCHK puts 1.0 on FCHK index 0 (zzzz) -> must land on Molden index 2 (zzzz)
  coeffsFchk15G[1 * 15 + 0] = 1.0;
  // MO 2 in FCHK puts 1.0 on FCHK index 6 (xyzz) -> must land on Molden index 14 (xyzz)
  coeffsFchk15G[2 * 15 + 6] = 1.0;
  const fchk15g = `Cartesian 15G FCHK ordering check
SP  RHF  Test
Number of atoms                            I               1
Charge                                     I               0
Multiplicity                               I               1
Number of alpha electrons                  I               1
Number of beta electrons                   I               1
Number of basis functions                  I              15
Atomic numbers                             I   N=           1
          26
Current cartesian coordinates              R   N=           3
  0.00000000E+00  0.00000000E+00  0.00000000E+00
Shell types                                I   N=           1
           4
Number of primitives per shell             I   N=           1
           1
Shell to atom map                          I   N=           1
           1
Primitive exponents                        R   N=           1
  8.50000000E-01
Contraction coefficients                   R   N=           1
  1.00000000E+00
Alpha Orbital Energies                     R   N=          15
${Array.from({ length: 15 }, (_, i) => `  ${(-0.5 + i * 0.1).toExponential(8)}`).join('\n')}
Alpha MO coefficients                      R   N=         225
${coeffsFchk15G.map((v) => v.toExponential(8)).join(' ')}
`;
  const parsed15g = parseFchk(fchk15g, 'g15.fchk');
  assert.ok(parsed15g.orbitalBasis);
  assert.equal(parsed15g.orbitalBasis.mos[0].coeffs[0], 1.0, 'FCHK idx 14 (xxxx) must map to idx 0');
  assert.equal(parsed15g.orbitalBasis.mos[1].coeffs[2], 1.0, 'FCHK idx 0 (zzzz) must map to idx 2');
  assert.equal(parsed15g.orbitalBasis.mos[2].coeffs[14], 1.0, 'FCHK idx 6 (xyzz) must map to idx 14');

  // Compare Molden 15G and FCHK 15G grid values for pure xxxx orbital (must match to < 1e-7)
  const molden15g = `[Molden Format]
[Atoms] AU
Fe 1 26 0.0 0.0 0.0
[GTO]
1 0
g 1 1.00
 0.85 1.0
 
[MO]
Sym= A
Ene= -0.5
Spin= Alpha
Occup= 2.0
1 1.0
`;
  const parsedMolden15g = parseMolden(molden15g, 'g15.molden');
  assert.ok(parsedMolden15g.orbitalBasis);
  const cubeFchk = evaluateMoGrid(parsed15g.orbitalBasis, parsed15g.frames[0].atoms, 0, 14);
  const cubeMolden = evaluateMoGrid(parsedMolden15g.orbitalBasis, parsedMolden15g.frames[0].atoms, 0, 14);
  let maxRelDiff = 0;
  for (let i = 0; i < cubeFchk.data.length; i += 1) {
    const diff = Math.abs(cubeFchk.data[i] - cubeMolden.data[i]);
    if (diff > maxRelDiff) maxRelDiff = diff;
  }
  assert.ok(maxRelDiff < 1e-6, `FCHK 15G vs Molden 15G mismatch: maxDiff=${maxRelDiff}`);
});

test('Exact quantum mechanical ESP (McMurchie-Davidson GTO 1e integrals) matches analytical 1s erfc(sqrt(2a)r)/r to <1e-9 and H2O C2v sign', () => {
  // Analytical erf(x) via Boys F_0(x^2) = sqrt(pi)/(2x) * erf(x) -> cross-check against Abramowitz-Stegun / series
  const boys = new Float64Array(6);
  evalBoysArray(4, 0, boys);
  assert.ok(Math.abs(boys[0] - 1.0) < 1e-14);
  assert.ok(Math.abs(boys[1] - 1 / 3) < 1e-14);
  assert.ok(Math.abs(boys[2] - 1 / 5) < 1e-14);

  // 1s Gaussian electron (occ=1, alpha=0.75) on H (Z=1 at origin):
  // Exact electrostatic potential V(r) = 1/r - erf(sqrt(2*alpha)*r)/r
  const alpha = 0.75;
  const hAtom = [{ element: 'H', x: 0, y: 0, z: 0 }];
  const hBasis = {
    shells: [{ atomIndex: 0, type: 'S' as const, primitives: [{ alpha, coeff: 1 }] }],
    mos: [{ index: 1, energyHa: -0.5, occ: 1, coeffs: [1] }],
    homoIndex: 0,
  };
  const pairs = buildHermiteDensityPairs(hBasis, hAtom);
  assert.ok(pairs && pairs.length === 1);

  // High-precision erf(x) via power series (x <= 3) or continued fraction for independent ground truth
  const exactErf = (x: number): number => {
    let sum = 0;
    let term = x;
    const x2 = x * x;
    for (let k = 0; k < 60; k += 1) {
      sum += term / (2 * k + 1);
      term *= -x2 / (k + 1);
      if (Math.abs(term) < 1e-16) break;
    }
    return (2 / Math.sqrt(Math.PI)) * sum;
  };

  const radii = [0.25, 0.6, 1.1, 2.0, 3.2];
  const pts = new Float64Array(radii.length * 3);
  for (let i = 0; i < radii.length; i += 1) pts[3 * i + 2] = radii[i];
  const vQm = evaluateExactQmEspPoints(pairs, hAtom, pts);
  for (let i = 0; i < radii.length; i += 1) {
    const r = radii[i];
    const expected = (1 - exactErf(Math.sqrt(2 * alpha) * r)) / r;
    const err = Math.abs(vQm[i] - expected);
    assert.ok(err < 1e-9, `At r=${r} Bohr: got ${vQm[i]}, expected ${expected} (err=${err})`);
  }

  // Real H2O RHF/STO-3G exact QM ESP: negative on O lone-pair side (+z), positive on H side (-z), C2v symmetric
  const water = createWaterElfDemo();
  const atoms = water.frames[0].atoms;
  const qmEspCube = evaluateEspOnExactDensityGrid(water.orbitalBasis!, atoms, 22);
  assert.equal(qmEspCube.espSource, 'qm-exact');
  assert.ok(qmEspCube.title.includes('exact QM'));

  const wPairs = buildHermiteDensityPairs(water.orbitalBasis!, atoms);
  assert.ok(wPairs && wPairs.length > 0);
  const probePts = new Float64Array([
    0.0, 0.0, 2.8,   // +z above Oxygen lone pairs -> must be negative
    0.0, 1.9, -2.1,  // near H1 -> must be positive
    0.0, -1.9, -2.1, // near H2 (C2v mirror of H1) -> must equal H1 probe!
  ]);
  const probeV = evaluateExactQmEspPoints(wPairs, atoms, probePts);
  assert.ok(probeV[0] < -0.02, `Expected negative QM ESP on O lone-pair side, got ${probeV[0]}`);
  assert.ok(probeV[1] > 0.02, `Expected positive QM ESP near H1, got ${probeV[1]}`);
  assert.ok(Math.abs(probeV[1] - probeV[2]) < 1e-9, `C2v symmetry violated: ${probeV[1]} vs ${probeV[2]}`);
});

test('TheoDORE Löwdin S^(1/2) weighting and real Gaussian/ORCA TD-DFT transition parsing bridge', () => {
  // 1. Strongly overlapping H2 1s Gaussians (R = 1.4 Bohr): verify S, S^(1/2), and exact Löwdin 50/50 weights
  const R_bohr = 1.4;
  const R_ang = R_bohr * 0.529177210903;
  const alpha = 0.5;
  const h2Atoms = [
    { element: 'H', x: 0, y: 0, z: -R_ang / 2 },
    { element: 'H', x: 0, y: 0, z: R_ang / 2 },
  ];
  const expectedS12 = Math.exp(-0.5 * alpha * R_bohr * R_bohr);
  const cBond = 1 / Math.sqrt(2 * (1 + expectedS12));
  const cAnti = 1 / Math.sqrt(2 * (1 - expectedS12));
  const h2Basis = {
    shells: [
      { atomIndex: 0, type: 'S' as const, primitives: [{ alpha, coeff: 1 }] },
      { atomIndex: 1, type: 'S' as const, primitives: [{ alpha, coeff: 1 }] },
    ],
    mos: [
      { index: 1, energyHa: -0.6, occ: 2, coeffs: [cBond, cBond] },
      { index: 2, energyHa: 0.4, occ: 0, coeffs: [cAnti, -cAnti] },
    ],
    homoIndex: 0,
  };

  const { nAo, S } = computeOverlapMatrix(h2Basis, h2Atoms);
  assert.equal(nAo, 2);
  assert.ok(Math.abs(S[0] - 1) < 1e-12 && Math.abs(S[3] - 1) < 1e-12);
  assert.ok(Math.abs(S[1] - expectedS12) < 1e-10, `Expected S12=${expectedS12}, got ${S[1]}`);

  const sHalf = symmetricMatrixSqrt(S, 2)!;
  assert.ok(sHalf);
  // Check (S^(1/2))^2 === S
  const s01Check = sHalf[0] * sHalf[1] + sHalf[1] * sHalf[3];
  assert.ok(Math.abs(s01Check - expectedS12) < 1e-10);

  const detailed = computeMoFragmentWeightsDetailed(h2Basis, new Set([0]), h2Atoms);
  assert.equal(detailed.method, 'lowdin');
  assert.ok(Math.abs(detailed.weightsA[0] - 0.5) < 1e-10);
  assert.ok(Math.abs(detailed.weightsA[1] - 0.5) < 1e-10);

  // 2. Real Gaussian TD-DFT log transition parsing -> buildTheodoreDataFromExcitedStates
  const gTdLog = `
 Entering Gaussian System
 Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000   -0.370424
      2          1           0        0.000000    0.000000    0.370424
 ---------------------------------------------------------------------
 SCF Done:  E(RB3LYP) =  -1.17500000     A.U. after    5 cycles
 Excitation energies and oscillator strengths:
 Excited State   1:      Singlet-SG     11.2000 eV  110.70 nm  f=0.3120  <S**2>=0.000
       1 -> 2         0.70711
 Normal termination of Gaussian 16
`;
  const gParsed = parseGaussianLog(gTdLog, 'h2_td.log');
  assert.equal(gParsed.excitedStates.length, 1);
  assert.equal(gParsed.excitedStates[0].transitions?.length, 1);
  assert.equal(gParsed.excitedStates[0].transitions?.[0].holeMoIdx, 0);
  assert.equal(gParsed.excitedStates[0].transitions?.[0].particleMoIdx, 1);
  const gTheo = buildTheodoreDataFromExcitedStates(gParsed.excitedStates, h2Basis, h2Atoms);
  assert.ok(gTheo && gTheo.transitions.length === 1);

  // 3. Real ORCA TD-DFT out transition parsing
  const orcaTdOut = `
                                 *****************
                                 * O   R   C   A *
                                 *****************
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H      0.000000    0.000000   -0.370424
  H      0.000000    0.000000    0.370424

FINAL SINGLE POINT ENERGY        -1.175000000000

STATE  1:  E=   0.411592 au     11.200 eV    90334.0 cm**-1
     0a ->   1a  :     0.985000 (c= -0.99247166)

-----------------------------------------------------------------------------
         ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS
-----------------------------------------------------------------------------
State   Energy    Wavelength  fosc         T2        TX        TY        TZ
        (cm-1)      (nm)                 (au**2)    (au)      (au)      (au)
-----------------------------------------------------------------------------
   1   90334.0    110.7   0.312000   0.11300   0.00000   0.00000   0.33615

****ORCA TERMINATED NORMALLY****
`;
  const oParsed = parseOrcaOut(orcaTdOut, 'h2_td.out');
  assert.equal(oParsed.excitedStates.length, 1);
  assert.equal(oParsed.excitedStates[0].transitions?.length, 1);
  assert.equal(oParsed.excitedStates[0].transitions?.[0].holeMoIdx, 0);
  assert.equal(oParsed.excitedStates[0].transitions?.[0].particleMoIdx, 1);
  assert.ok(Math.abs((oParsed.excitedStates[0].transitions?.[0].weight ?? 0) - 0.985) < 1e-6);
  assert.ok(Math.abs((oParsed.excitedStates[0].transitions?.[0].coeff ?? 0) - -0.99247166) < 1e-6);
  assert.ok(Math.abs((gParsed.excitedStates[0].transitions?.[0].coeff ?? 0) - 0.70711) < 1e-6);
});

test('TheoDORE exact coherent 1TDM preserves phase interference on symmetric exciton dimers', () => {
  const dimerAtoms = [
    { element: 'C', x: 0, y: 0, z: -5.0 },
    { element: 'C', x: 0, y: 0, z: -3.6 },
    { element: 'C', x: 0, y: 0, z: 3.6 },
    { element: 'C', x: 0, y: 0, z: 5.0 },
  ];
  const s2 = Math.SQRT1_2;
  const dimerBasis = {
    shells: dimerAtoms.map((_, idx) => ({
      atomIndex: idx,
      type: 'S' as const,
      primitives: [{ alpha: 2.0, coeff: 1.0 }],
    })),
    homoIndex: 1,
    mos: [
      { index: 1, energyHa: -0.31, occ: 2, coeffs: [s2, 0, s2, 0] },
      { index: 2, energyHa: -0.30, occ: 2, coeffs: [s2, 0, -s2, 0] },
      { index: 3, energyHa: -0.05, occ: 0, coeffs: [0, s2, 0, s2] },
      { index: 4, energyHa: -0.04, occ: 0, coeffs: [0, s2, 0, -s2] },
    ],
  };

  const res = analyzeTheodoreWithBasis(
    dimerBasis,
    new Set([0, 1]),
    [
      // +/+ phase -> pure Frenkel local exciton (CT cancels to 0%)
      {
        state: 1,
        energyEv: 4.1,
        pairs: [
          { holeMoIdx: 0, particleMoIdx: 2, weight: 0.5, coeff: s2 },
          { holeMoIdx: 1, particleMoIdx: 3, weight: 0.5, coeff: s2 },
        ],
      },
      // +/- phase -> pure Charge-Resonance CT exciton (LE cancels, CT = 100%)
      {
        state: 2,
        energyEv: 4.3,
        pairs: [
          { holeMoIdx: 0, particleMoIdx: 2, weight: 0.5, coeff: s2 },
          { holeMoIdx: 1, particleMoIdx: 3, weight: 0.5, coeff: -s2 },
        ],
      },
    ],
    dimerAtoms,
  );

  assert.equal(res.method, 'lowdin');
  assert.equal(res.coherent1Tdm, true);

  // S1: Frenkel LE (CT = 0%, AA = 50%, BB = 50%, POS = 1.5, PR = 2.0)
  assert.ok(res.analysis[0].ctIndex < 1e-6, `Expected CT=0 for Frenkel LE, got ${res.analysis[0].ctIndex}`);
  assert.ok(Math.abs(res.analysis[0].omega.aa - 0.5) < 1e-6);
  assert.ok(Math.abs(res.analysis[0].omega.bb - 0.5) < 1e-6);
  assert.ok(Math.abs(res.analysis[0].pos - 1.5) < 1e-6);
  assert.ok(Math.abs(res.analysis[0].pr - 2.0) < 1e-6);

  // S2: Charge-Resonance CT (CT = 100%, AB = 50%, BA = 50%, POS = 1.5, PR = 2.0)
  assert.ok(Math.abs(res.analysis[1].ctIndex - 1.0) < 1e-6, `Expected CT=1 for CR CT, got ${res.analysis[1].ctIndex}`);
  assert.ok(Math.abs(res.analysis[1].omega.ab - 0.5) < 1e-6);
  assert.ok(Math.abs(res.analysis[1].omega.ba - 0.5) < 1e-6);
  assert.ok(Math.abs(res.analysis[1].netChargeTransfer) < 1e-6);
});
