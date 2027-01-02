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
import { createPnaTheodoreDemo } from '../src/demos/pnaTheodore.ts';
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
  computeFrontierOrbitals,
  countBasisFunctions,
  ELF_BASIN_BOND,
  ELF_BASIN_CORE,
  ELF_BASIN_LONE,
  elfCoreRadiusAng,
  elfValueToRgb,
  evaluateDensityGrid,
  evaluateElfGrid,
  evaluateEspGrid,
  evaluateEspMappedGrid,
  evaluateEspOnExactDensityGrid,
  evaluateExactQmEspOnMeshVertices,
  evaluateMoGrid,
  formatMoTag,
  summarizeExternalElfBasinCube,
} from '../src/chemistry/moEvaluator.ts';
import {
  computeThreeAtomPlaneSlice,
  createCubeWorldSampler,
} from '../src/chemistry/elfSlicePlane.ts';
import {
  buildAtomsFromXyzDraft,
  buildThermoTableExportSpec,
} from '../src/components/LogAnalysisView.tsx';
import {
  buildIndividualElfBasins,
  classifyElfBasinsWithCounts,
  integrateElfBasinPopulations,
} from '../src/chemistry/elfBasins.ts';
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
  formatExcitedStateTag,
  MAX_LOWDIN_AO,
  prepareTheodoreMoVectors,
  resolveSpinMoIndex,
} from '../src/chemistry/theodore.ts';
import { runIsosurfaceInWorker } from '../src/workers/computeClient.ts';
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
import { espGridHasUncomputedCorner, extractIsosurfaceMesh } from '../src/renderer/marchingCubes.ts';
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
  for (const kind of ['ir', 'uv', 'convergence'] as const) {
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

test('createWaterElfDemo computes real RHF/6-31G(d,p) H2O ELF with Core, Lone Pair, and Bond basins', () => {
  const ds = createWaterElfDemo();
  assert.equal(ds.cube?.kind, 'elf');
  assert.ok(ds.orbitalBasis && ds.orbitalBasis.mos.length === 25);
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
  // High-resolution grids (48³) must also keep both V(O1) lone pairs separated with C2v populations
  const elf48 = evaluateElfGrid(water.orbitalBasis!, water.frames[0].atoms, 48);
  const b48 = elf48.elfBasinSummary?.basins ?? [];
  assert.equal(b48.length, 5, `Expected 5 H2O basins at 48³, got ${b48.length}`);
  assert.equal(b48.filter((b) => b.kind === 'core').length, 1);
  assert.equal(b48.filter((b) => b.kind === 'lone').length, 2);
  assert.equal(b48.filter((b) => b.kind === 'bond').length, 2);
  const loneSum48 = b48.filter((b) => b.kind === 'lone').reduce((s, b) => s + b.electrons, 0);
  const bondSum48 = b48.filter((b) => b.kind === 'bond').reduce((s, b) => s + b.electrons, 0);
  assert.ok(Math.abs(loneSum48 - 4.42) < 0.25, `Expected V(O) total ~4.42 e- at 48³, got ${loneSum48}`);
  assert.ok(Math.abs(bondSum48 - 3.33) < 0.25, `Expected V(O,H) total ~3.33 e- at 48³, got ${bondSum48}`);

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

  // Real H2O RHF/6-31G(d,p) exact QM ESP: negative on O lone-pair side (+z), positive on H side (-z), C2v symmetric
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

test('TheoDORE 3-fragment N×N Ω matrix, TD-DFT de-excitations (<-), and pNA p_z π demo', () => {
  // 1. 3-fragment complex M (0), L1 (1), L2 (2) with coherent 1TDM phase interference
  const atoms3 = [
    { element: 'Fe', x: 0, y: 0, z: 0 },
    { element: 'N', x: -4.5, y: 0, z: 0 },
    { element: 'N', x: 4.5, y: 0, z: 0 },
  ];
  const s2 = Math.SQRT1_2;
  const basis3 = {
    shells: atoms3.map((_, idx) => ({
      atomIndex: idx,
      type: 'S' as const,
      primitives: [{ alpha: 2.0, coeff: 1.0 }],
    })),
    homoIndex: 0,
    mos: [
      { index: 1, energyHa: -0.35, occ: 2, coeffs: [1, 0, 0] },      // M
      { index: 2, energyHa: -0.05, occ: 0, coeffs: [0, s2, s2] },    // L1 + L2
      { index: 3, energyHa: -0.04, occ: 0, coeffs: [0, s2, -s2] },   // L1 - L2
    ],
  };

  const precomputed = prepareTheodoreMoVectors(basis3, atoms3);
  const res3 = analyzeTheodoreWithBasis(
    basis3,
    [0, 1, 2],
    [
      // Coherent sum (0->1 + 0->2)/sqrt(2) localizes electron purely onto L1 -> CT(M->L1)
      {
        state: 1,
        energyEv: 2.6,
        pairs: [
          { holeMoIdx: 0, particleMoIdx: 1, weight: 0.5, coeff: s2 },
          { holeMoIdx: 0, particleMoIdx: 2, weight: 0.5, coeff: s2 },
        ],
      },
      // Pure 0->1: hole on M (100%), electron split 50/50 between L1 and L2
      {
        state: 2,
        energyEv: 2.9,
        pairs: [{ holeMoIdx: 0, particleMoIdx: 1, weight: 1.0, coeff: 1.0 }],
      },
    ],
    atoms3,
    precomputed,
    ['M', 'L1', 'L2'],
  );

  assert.equal(res3.method, 'lowdin');
  assert.equal(res3.coherent1Tdm, true);
  assert.equal(res3.fragmentCount, 3);
  assert.deepEqual(res3.fragmentLabels, ['M', 'L1', 'L2']);

  // State 1: pure M -> L1 MLCT
  const st1 = res3.analysis[0];
  assert.equal(st1.omegaMatrix.length, 3);
  const sum1 = st1.omegaMatrix.flat().reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum1 - 1) < 1e-10, `Sum of 3x3 Ω must be 1, got ${sum1}`);
  assert.ok(st1.omegaMatrix[0][1] > 0.999, `Expected Ω[M][L1] ≈ 1, got ${st1.omegaMatrix[0][1]}`);
  assert.ok(st1.omegaMatrix[0][2] < 1e-6, `Expected Ω[M][L2] ≈ 0, got ${st1.omegaMatrix[0][2]}`);
  assert.ok(st1.ctIndex > 0.999);
  assert.ok(Math.abs(st1.pos - 1.5) < 1e-6);
  assert.ok(Math.abs(st1.pr - 1.0) < 1e-6);
  assert.equal(st1.character, 'CT(M->L1)');

  // State 2: symmetric M -> (L1, L2): POS = 0.5*(1 + 2.5) = 1.75, PR = 0.5*(1 + 2) = 1.5
  const st2 = res3.analysis[1];
  assert.ok(Math.abs(st2.omegaMatrix[0][1] - 0.5) < 1e-6);
  assert.ok(Math.abs(st2.omegaMatrix[0][2] - 0.5) < 1e-6);
  assert.ok(Math.abs(st2.ctIndex - 1.0) < 1e-6);
  assert.ok(Math.abs(st2.pos - 1.75) < 1e-6, `Expected POS=1.75, got ${st2.pos}`);
  assert.ok(Math.abs(st2.pr - 1.5) < 1e-6, `Expected PR=1.5, got ${st2.pr}`);

  // 2. Gaussian TD-DFT de-excitation (<-) parsing and X + Y combination
  const gDeexcLog = `
 Entering Gaussian System
 Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000   -0.370000
      2          1           0        0.000000    0.000000    0.370000
 ---------------------------------------------------------------------
 SCF Done:  E(RB3LYP) =  -1.17500000     A.U. after    5 cycles
 Excitation energies and oscillator strengths:
 Excited State   1:      Singlet-A      5.4000 eV  229.60 nm  f=0.2500  <S**2>=0.000
       1 -> 2         0.70000
       1 <- 2        -0.12000
 Normal termination of Gaussian 16
`;
  const gDe = parseGaussianLog(gDeexcLog, 'deexc_g16.log');
  assert.equal(gDe.excitedStates[0].transitions?.length, 1);
  assert.ok(Math.abs((gDe.excitedStates[0].transitions?.[0].coeff ?? 0) - 0.58) < 1e-6);
  assert.ok(Math.abs((gDe.excitedStates[0].transitions?.[0].deexcitationCoeff ?? 0) - -0.12) < 1e-6);

  // 3. ORCA TD-DFT de-excitation (<-) parsing and X + Y combination
  const orcaDeexcOut = `
                                 *****************
                                 * O   R   C   A *
                                 *****************
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H      0.000000    0.000000   -0.370000
  H      0.000000    0.000000    0.370000

FINAL SINGLE POINT ENERGY        -1.175000000000

STATE  1:  E=   0.200000 au      5.442 eV    43895.0 cm**-1
     0a ->   1a  :     0.950000 (c=  0.97467943)
     0a <-   1a  :     0.010000 (c= -0.10000000)

-----------------------------------------------------------------------------
         ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS
-----------------------------------------------------------------------------
State   Energy    Wavelength  fosc         T2        TX        TY        TZ
        (cm-1)      (nm)                 (au**2)    (au)      (au)      (au)
-----------------------------------------------------------------------------
   1   43895.0    227.8   0.240000   0.10000   0.00000   0.00000   0.31622

****ORCA TERMINATED NORMALLY****
`;
  const oDe = parseOrcaOut(orcaDeexcOut, 'deexc_orca.out');
  assert.equal(oDe.excitedStates[0].transitions?.length, 1);
  assert.ok(Math.abs((oDe.excitedStates[0].transitions?.[0].coeff ?? 0) - 0.87467943) < 1e-6);
  assert.ok(Math.abs((oDe.excitedStates[0].transitions?.[0].deexcitationCoeff ?? 0) - -0.1) < 1e-6);

  // 4. Upgraded p-nitroaniline demo uses p_z π orbitals (antisymmetric nodal plane at z = 0)
  const pna = createPnaTheodoreDemo();
  assert.ok(pna.orbitalBasis);
  const pShells = pna.orbitalBasis.shells.filter((s) => s.type === 'P');
  assert.equal(pShells.length, 10, 'All 10 conjugated heavy atoms in pNA should carry P shells');
  const homoCube = evaluateMoGrid(pna.orbitalBasis, pna.frames[0].atoms, pna.orbitalBasis.homoIndex!, 17);
  assert.equal(homoCube.hasNegative, true, 'pNA π HOMO must have both positive and negative lobes');
  const midZ = Math.floor(homoCube.nz / 2);
  let maxNodalPlane = 0;
  let maxOffPlane = 0;
  for (let ix = 0; ix < homoCube.nx; ix += 1) {
    for (let iy = 0; iy < homoCube.ny; iy += 1) {
      const v0 = Math.abs(homoCube.data[(ix * homoCube.ny + iy) * homoCube.nz + midZ]);
      const vHi = Math.abs(homoCube.data[(ix * homoCube.ny + iy) * homoCube.nz + Math.min(homoCube.nz - 1, midZ + 2)]);
      if (v0 > maxNodalPlane) maxNodalPlane = v0;
      if (vHi > maxOffPlane) maxOffPlane = vHi;
    }
  }
  assert.ok(maxOffPlane > 0.05, `Expected strong π lobe amplitude above molecular plane, got ${maxOffPlane}`);
  assert.ok(maxNodalPlane < maxOffPlane * 0.05, `Expected nodal plane at z=0 for p_z π HOMO, got ${maxNodalPlane} vs ${maxOffPlane}`);
});

test('Exact QM ESP supports ECP effectiveZ (FCHK & Molden), adaptive band, and direct mesh vertex evaluation', () => {
  // 1. FCHK Nuclear charges < Atomic numbers -> sets effectiveZ (e.g. Pd with 28-e ECP => Z_eff = 18)
  const fchkEcp = `Pd ECP test
SP        RHF                                     def2-SVP
Number of atoms                            I                2
Charge                                     I                0
Multiplicity                               I                1
Number of alpha electrons                  I                1
Total Energy                               R      -1.260000000000000E+02
Atomic numbers                             I   N=           2
          46           1
Nuclear charges                            R   N=           2
  1.80000000E+01  1.00000000E+00
Current cartesian coordinates              R   N=           6
  0.00000000E+00  0.00000000E+00  0.00000000E+00  0.00000000E+00  0.00000000E+00
  3.00000000E+00
Shell types                                I   N=           2
           0           0
Number of primitives per shell             I   N=           2
           1           1
Shell to atom map                          I   N=           2
           1           2
Primitive exponents                        R   N=           2
  1.00000000E+00  1.00000000E+00
Contraction coefficients                   R   N=           2
  1.00000000E+00  1.00000000E+00
Alpha Orbital Energies                     R   N=           2
 -4.00000000E-01  2.00000000E-01
Alpha MO coefficients                      R   N=           4
  1.00000000E+00  0.00000000E+00  0.00000000E+00  1.00000000E+00
`;
  const dsFchk = parseFchk(fchkEcp, 'pd_ecp.fchk');
  assert.equal(dsFchk.frames[0].atoms[0].element, 'Pd');
  assert.equal(dsFchk.frames[0].atoms[0].effectiveZ, 18);
  assert.equal(dsFchk.frames[0].atoms[1].effectiveZ, undefined);

  // 2. Molden [Atoms] column 3 nuclear charge < full Z -> sets effectiveZ (e.g. Pt with 60-e ECP => Z_eff = 18)
  const moldenEcp = `[Molden Format]
[Atoms] Angs
Pt 1 18 0.0 0.0 0.0
H  2  1 0.0 0.0 1.6
[GTO]
  1 0
 s 1 1.00
   1.000000 1.000000

  2 0
 s 1 1.00
   1.000000 1.000000

[MO]
 Sym= A1
 Ene= -0.4000
 Spin= Alpha
 Occup= 2.0
  1 1.000000
  2 0.000000
`;
  const dsMolden = parseMolden(moldenEcp, 'pt_ecp.molden');
  assert.equal(dsMolden.frames[0].atoms[0].element, 'Pt');
  assert.equal(dsMolden.frames[0].atoms[0].effectiveZ, 18);
  assert.equal(dsMolden.frames[0].atoms[1].effectiveZ, undefined);

  // 3. Verify evaluateExactQmEspPoints uses effectiveZ in nuclear term: V(full) - V(ECP) = (46 - 18)/r
  const pdEcpAtom = [{ element: 'Pd', x: 0, y: 0, z: 0, effectiveZ: 18 }];
  const pdFullAtom = [{ element: 'Pd', x: 0, y: 0, z: 0 }];
  const pdBasis = {
    shells: [{ atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 1.0, coeff: 1.0 }] }],
    mos: [{ index: 1, energyHa: -0.5, occ: 18, coeffs: [1.0] }],
    homoIndex: 0,
  };
  const pairs = buildHermiteDensityPairs(pdBasis, pdEcpAtom);
  assert.ok(pairs && pairs.length > 0);
  const rBohr = 5.0;
  const pt = new Float64Array([0, 0, rBohr]);
  const vEcp = evaluateExactQmEspPoints(pairs, pdEcpAtom, pt)[0];
  const vFull = evaluateExactQmEspPoints(pairs, pdFullAtom, pt)[0];
  assert.ok(Math.abs(vEcp) < 1e-6, `Neutral ECP Pd (Z_eff=18, 18 valence e-) should have V≈0 at r=5 Bohr, got ${vEcp}`);
  assert.ok(Math.abs((vFull - vEcp) - (46 - 18) / rBohr) < 1e-12, `Expected exact nuclear shift (46-18)/r`);

  // 4. Adaptive band + direct mesh vertex evaluation on real H2O RHF/6-31G(d,p)
  const water = createWaterElfDemo();
  const wAtoms = water.frames[0].atoms;
  const qmCube = evaluateEspOnExactDensityGrid(water.orbitalBasis!, wAtoms, 24, true, 0.002);
  assert.equal(qmCube.espSource, 'qm-exact');
  assert.ok(qmCube.espBandRange && qmCube.espBandRange[0] < 0.002 && qmCube.espBandRange[1] > 0.002);
  const mesh = extractIsosurfaceMesh(qmCube, 0.002, 1);
  assert.ok(mesh.vertexCount > 100);

  const direct = evaluateExactQmEspOnMeshVertices(water.orbitalBasis!, wAtoms, mesh.positions);
  assert.ok(direct);
  assert.ok(direct.uniqueCount > 0 && direct.uniqueCount < mesh.vertexCount, 'Vertex welding should deduplicate shared triangle corners');
  assert.equal(direct.values.length, mesh.vertexCount);
  assert.equal(direct.colors.length, mesh.vertexCount * 3);
  let vMin = Infinity;
  let vMax = -Infinity;
  for (let i = 0; i < direct.values.length; i += 1) {
    if (direct.values[i] < vMin) vMin = direct.values[i];
    if (direct.values[i] > vMax) vMax = direct.values[i];
  }
  assert.ok(vMin < -0.02, `Expected negative O-side vertex ESP < -0.02, got ${vMin}`);
  assert.ok(vMax > 0.02, `Expected positive H-side vertex ESP > 0.02, got ${vMax}`);
});

test('ELF hypervalent/polar ClF3 benchmark conserves electrons within grid tolerance and avoids spurious bond merging', () => {
  // T-shaped ClF3 (C2v): Cl at origin, F_eq on +z (1.60 Å), F_ax on ±y (1.70 Å)
  // Construct an orthonormalized core + polar Cl-F bond + Cl/F lone-pair GTO wavefunction
  // (including d polarization on Cl) via exact Löwdin orthogonalization C_orth = C_raw * S_mo^{-1/2}.
  const atoms = [
    { element: 'Cl', x: 0.0, y: 0.0, z: 0.0 },
    { element: 'F', x: 0.0, y: 0.0, z: 1.60 },
    { element: 'F', x: 0.0, y: 1.70, z: 0.0 },
    { element: 'F', x: 0.0, y: -1.70, z: 0.0 },
  ];

  const shells = [
    // Cl (atom 0): tight core s, valence s, p, and 5D polarization
    { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 18.0, coeff: 1.0 }] },        // 0: Cl core s
    { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 0.55, coeff: 1.0 }] },        // 1: Cl val s
    { atomIndex: 0, type: 'P' as const, primitives: [{ alpha: 0.50, coeff: 1.0 }] },        // 2,3,4: Cl px, py, pz
    { atomIndex: 0, type: 'D' as const, isSpherical: true, primitives: [{ alpha: 0.65, coeff: 1.0 }] }, // 5..9: Cl 5D
    // F1 eq (+z, atom 1): core s, val s, p
    { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 16.0, coeff: 1.0 }] },        // 10: F1 core s
    { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 0.75, coeff: 1.0 }] },        // 11: F1 val s
    { atomIndex: 1, type: 'P' as const, primitives: [{ alpha: 0.75, coeff: 1.0 }] },        // 12,13,14: F1 px, py, pz
    // F2 ax (+y, atom 2)
    { atomIndex: 2, type: 'S' as const, primitives: [{ alpha: 16.0, coeff: 1.0 }] },        // 15: F2 core s
    { atomIndex: 2, type: 'S' as const, primitives: [{ alpha: 0.75, coeff: 1.0 }] },        // 16: F2 val s
    { atomIndex: 2, type: 'P' as const, primitives: [{ alpha: 0.75, coeff: 1.0 }] },        // 17,18,19: F2 px, py, pz
    // F3 ax (-y, atom 3)
    { atomIndex: 3, type: 'S' as const, primitives: [{ alpha: 16.0, coeff: 1.0 }] },        // 20: F3 core s
    { atomIndex: 3, type: 'S' as const, primitives: [{ alpha: 0.75, coeff: 1.0 }] },        // 21: F3 val s
    { atomIndex: 3, type: 'P' as const, primitives: [{ alpha: 0.75, coeff: 1.0 }] },        // 22,23,24: F3 px, py, pz
  ];
  const nAo = 25;

  const mk = (entries: Array<[number, number]>) => {
    const c = new Array<number>(nAo).fill(0);
    for (const [i, v] of entries) c[i] = v;
    return c;
  };

  // 15 doubly-occupied localized MOs (30 electrons):
  // 4 cores (Cl, F1, F2, F3) + 3 polar Cl-F sigma bonds + 2 Cl equatorial lone pairs + 6 F lone pairs
  const rawMos: number[][] = [
    mk([[0, 1.0]]),                                                     // C(Cl)
    mk([[10, 1.0]]),                                                    // C(F1)
    mk([[15, 1.0]]),                                                    // C(F2)
    mk([[20, 1.0]]),                                                    // C(F3)
    mk([[1, 0.35], [4, 0.55], [5, 0.18], [11, 0.25], [14, -0.68]]),     // V(Cl, F1_eq) polar + d_z2 pol
    mk([[1, 0.30], [3, 0.58], [8, -0.15], [16, 0.25], [18, -0.68]]),    // V(Cl, F2_ax) polar
    mk([[1, 0.30], [3, -0.58], [8, -0.15], [21, 0.25], [23, 0.68]]),    // V(Cl, F3_ax) polar
    mk([[1, 0.50], [2, 0.65], [4, -0.50]]),                             // V(Cl) eq LP1 (+x, -z)
    mk([[1, 0.50], [2, -0.65], [4, -0.50]]),                            // V(Cl) eq LP2 (-x, -z)
    mk([[11, 0.35], [12, 0.85], [14, 0.35]]),                           // V(F1) LP
    mk([[11, 0.35], [13, 0.85], [14, 0.35]]),                           // V(F1) LP
    mk([[16, 0.35], [17, 0.85], [18, 0.35]]),                           // V(F2) LP
    mk([[16, 0.35], [19, 0.85], [18, 0.35]]),                           // V(F2) LP
    mk([[21, 0.35], [22, 0.85], [23, -0.35]]),                          // V(F3) LP
    mk([[21, 0.35], [24, 0.85], [23, -0.35]]),                          // V(F3) LP
  ];

  const { S } = computeOverlapMatrix({ shells, mos: [] }, atoms);
  const nOcc = rawMos.length;
  // Compute MO overlap S_mo = C^T S C and symmetric inverse square root via eigendecomposition
  const sMo = new Float64Array(nOcc * nOcc);
  for (let i = 0; i < nOcc; i += 1) {
    for (let j = i; j < nOcc; j += 1) {
      let sum = 0;
      for (let a = 0; a < nAo; a += 1) {
        const ca = rawMos[i][a];
        if (ca === 0) continue;
        const row = a * nAo;
        for (let b = 0; b < nAo; b += 1) {
          const cb = rawMos[j][b];
          if (cb !== 0) sum += ca * S[row + b] * cb;
        }
      }
      sMo[i * nOcc + j] = sum;
      sMo[j * nOcc + i] = sum;
    }
  }
  // Invert S_mo^{1/2} using Jacobi via Cholesky / Gram-Schmidt for exact orthonormality
  const orthMos: number[][] = [];
  for (let i = 0; i < nOcc; i += 1) {
    const v = rawMos[i].slice();
    for (let j = 0; j < orthMos.length; j += 1) {
      let dot = 0;
      for (let a = 0; a < nAo; a += 1) {
        if (v[a] === 0) continue;
        const row = a * nAo;
        for (let b = 0; b < nAo; b += 1) {
          if (orthMos[j][b] !== 0) dot += v[a] * S[row + b] * orthMos[j][b];
        }
      }
      for (let a = 0; a < nAo; a += 1) v[a] -= dot * orthMos[j][a];
    }
    let norm2 = 0;
    for (let a = 0; a < nAo; a += 1) {
      if (v[a] === 0) continue;
      const row = a * nAo;
      for (let b = 0; b < nAo; b += 1) {
        if (v[b] !== 0) norm2 += v[a] * S[row + b] * v[b];
      }
    }
    const inv = 1 / Math.sqrt(norm2);
    for (let a = 0; a < nAo; a += 1) v[a] *= inv;
    orthMos.push(v);
  }

  const clf3Basis = {
    shells,
    mos: orthMos.map((coeffs, idx) => ({
      index: idx + 1,
      energyHa: -10 + idx * 0.5,
      occ: 2,
      coeffs,
    })),
    homoIndex: nOcc - 1,
    sphericalD: true,
  };

  const elf = evaluateElfGrid(clf3Basis, atoms, 36);
  const summary = elf.elfBasinSummary!;
  assert.ok(summary && summary.basins && summary.basins.length > 0);

  // 1. Electron conservation within documented numerical grid tolerance (~0.1–0.5%, generously < 1.5% on 36³)
  const expectedElectrons = nOcc * 2;
  const relErr = Math.abs(summary.totalElectrons - expectedElectrons) / expectedElectrons;
  assert.ok(
    relErr < 0.015,
    `Expected ClF3 integrated electrons ≈ ${expectedElectrons} within 1.5%, got ${summary.totalElectrons.toFixed(3)} (relErr=${(relErr * 100).toFixed(2)}%)`,
  );

  // 2. All 4 heavy-atom cores C(Cl1), C(F2), C(F3), C(F4) detected
  const labels = summary.basins.map((b) => b.label);
  const coreLabels = new Set(summary.basins.filter((b) => b.kind === 'core').map((b) => b.label));
  assert.equal(coreLabels.size, 4, `Expected 4 distinct core basins, got [${[...coreLabels].join(', ')}]`);
  assert.ok(coreLabels.has('C(Cl1)'));

  // 3. Polar Cl-F bond basins and lone-pair basins present without spurious cross-bond merging
  const bondLabels = new Set(summary.basins.filter((b) => b.kind === 'bond').map((b) => b.label));
  const loneLabels = new Set(summary.basins.filter((b) => b.kind === 'lone').map((b) => b.label));
  assert.ok(
    bondLabels.size >= 3,
    `Expected 3 distinct Cl-F bond basins without cross-bond over-merging, got [${[...bondLabels].join(', ')}] (all: ${labels.join(', ')})`,
  );
  assert.ok(
    loneLabels.size >= 2,
    `Expected distinct heavy-atom lone-pair basins V(Cl)/V(F), got [${[...loneLabels].join(', ')}]`,
  );
});

test('Householder+QL symmetricMatrixSqrt accurately and quickly computes S^{1/2} for edge cases and 120x120 SPD matrices', () => {
  const maxResidual = (S: Float64Array, S12: Float64Array, n: number): number => {
    let maxErr = 0;
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        let sum = 0;
        for (let k = 0; k < n; k += 1) sum += S12[i * n + k] * S12[k * n + j];
        const err = Math.abs(sum - S[i * n + j]);
        if (err > maxErr) maxErr = err;
      }
    }
    return maxErr;
  };

  // 1x1 edge case
  const s1 = new Float64Array([9.0]);
  const r1 = symmetricMatrixSqrt(s1, 1);
  assert.ok(r1);
  assert.ok(Math.abs(r1[0] - 3.0) < 1e-13);

  // 2x2 symmetric case
  const s2 = new Float64Array([1.0, 0.45, 0.45, 1.0]);
  const r2 = symmetricMatrixSqrt(s2, 2);
  assert.ok(r2);
  assert.ok(maxResidual(s2, r2, 2) < 1e-12);

  // 4x4 with degenerate eigenvalues
  const sDeg = new Float64Array([
    2, 0, 0, 0,
    0, 2, 0, 0,
    0, 0, 5, 1,
    0, 0, 1, 5,
  ]);
  const rDeg = symmetricMatrixSqrt(sDeg, 4);
  assert.ok(rDeg);
  assert.ok(maxResidual(sDeg, rDeg, 4) < 1e-12);

  // 120x120 deterministic SPD matrix (A^T A / n + 0.5 I)
  const n = 120;
  const A = new Float64Array(n * n);
  let seed = 1337;
  for (let i = 0; i < n * n; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    A[i] = (seed / 0xffffffff) * 2 - 1;
  }
  const S = new Float64Array(n * n);
  for (let i = 0; i < n; i += 1) {
    for (let j = i; j < n; j += 1) {
      let sum = i === j ? 0.5 : 0;
      for (let k = 0; k < n; k += 1) sum += A[k * n + i] * A[k * n + j];
      const v = sum / n;
      S[i * n + j] = v;
      S[j * n + i] = v;
    }
  }
  const t0 = performance.now();
  const S12 = symmetricMatrixSqrt(S, n);
  const elapsedMs = performance.now() - t0;
  assert.ok(S12);
  const err = maxResidual(S, S12, n);
  assert.ok(err < 1e-10, `Expected 120x120 S^{1/2} residual < 1e-10, got ${err}`);
  assert.ok(elapsedMs < 1500, `Expected 120x120 Householder+QL S^{1/2} < 1500ms, got ${elapsedMs.toFixed(1)}ms`);
});

test('Open-shell UHF/UKS TD-DFT preserves Alpha/Beta spin channels and ORCA STATE blocks without absorption table', () => {
  // 1. Gaussian UHF TD-DFT log with colliding orbital numbers 1A->2A and 1B->2B
  const gaussUhfLog = [
    ' Entering Gaussian System',
    ' Standard orientation:',
    ' ---------------------------------------------------------------------',
    ' Center     Atomic      Atomic             Coordinates (Angstroms)',
    ' Number     Number       Type             X           Y           Z',
    ' ---------------------------------------------------------------------',
    '      1          1           0        0.000000    0.000000    0.000000',
    '      2          1           0        0.000000    0.000000    2.500000',
    ' ---------------------------------------------------------------------',
    ' SCF Done:  E(UB3LYP) =  -1.1000000000     A.U. after   6 cycles',
    ' Excitation energies and oscillator strengths:',
    ' Excited State   1:   2.000-A      3.5000 eV  354.24 nm  f=0.1200  <S**2>=0.750',
    '       1A -> 2A        0.707107',
    '       1B -> 2B        0.707107',
    ' Normal termination of Gaussian 16.',
  ].join('\n');

  const gDs = parseGaussianLog(gaussUhfLog, 'uhf_tddft.log');
  assert.equal(gDs.excitedStates.length, 1);
  const gTrans = gDs.excitedStates[0].transitions ?? [];
  assert.equal(gTrans.length, 2, 'Expected both 1A->2A and 1B->2B without key collision');
  assert.equal(gTrans[0].spin, 'Alpha');
  assert.equal(gTrans[1].spin, 'Beta');

  // Build an unrestricted basis where Alpha block is [0, 1] and Beta block is [2, 3]:
  // Alpha transition 1A->2A is pure local on Atom 0 (fragment 0 -> 0)
  // Beta transition 1B->2B is pure local on Atom 1 (fragment 1 -> 1)
  // With spin orthogonality (<alpha|beta>=0), there must be ZERO CT cross-term:
  // Omega_00 = 0.5, Omega_11 = 0.5, Omega_01 = Omega_10 = 0, CT = 0!
  const atoms = [
    { element: 'H', x: 0, y: 0, z: 0 },
    { element: 'H', x: 0, y: 0, z: 5.0 },
  ];
  const shells = [
    { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 1.0, coeff: 1.0 }] },
    { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 1.0, coeff: 1.0 }] },
  ];
  const mos = [
    { index: 1, energyHa: -0.5, occ: 1, spin: 'Alpha' as const, coeffs: [1, 0] },
    { index: 2, energyHa: 0.2, occ: 0, spin: 'Alpha' as const, coeffs: [1, 0] },
    { index: 1, energyHa: -0.4, occ: 1, spin: 'Beta' as const, coeffs: [0, 1] },
    { index: 2, energyHa: 0.3, occ: 0, spin: 'Beta' as const, coeffs: [0, 1] },
  ];
  assert.equal(resolveSpinMoIndex(0, 'Alpha', mos, 2), 0);
  assert.equal(resolveSpinMoIndex(0, 'Beta', mos, 2), 2);
  assert.equal(resolveSpinMoIndex(1, 'Beta', mos, 2), 3);

  const basis = { shells, mos, homoIndex: 0 };
  const theoInput = buildTheodoreDataFromExcitedStates(gDs.excitedStates, basis, atoms);
  assert.ok(theoInput);
  const res = analyzeTheodoreWithBasis(
    basis,
    [0, 1],
    theoInput.transitions,
    atoms,
    undefined,
    ['A', 'B'],
  );
  assert.equal(res.analysis.length, 1);
  const st = res.analysis[0];
  assert.ok(Math.abs(st.omega.aa - 0.5) < 1e-4, `Expected Omega_AA ≈ 0.5, got ${st.omega.aa}`);
  assert.ok(Math.abs(st.omega.bb - 0.5) < 1e-4, `Expected Omega_BB ≈ 0.5, got ${st.omega.bb}`);
  assert.ok(Math.abs(st.ctIndex) < 1e-4, `Expected zero Alpha-Beta interference (CT ≈ 0), got ${st.ctIndex}`);

  // 2. ORCA triplet TD-DFT without ABSORPTION SPECTRUM table
  const orcaTripletLog = [
    '                                 *****************                                ',
    '                                 * O   R   C   A *                                ',
    '                                 *****************                                ',
    'CARTESIAN COORDINATES (ANGSTROEM)',
    '---------------------------------',
    '  H      0.000000    0.000000    0.000000',
    '  H      0.000000    0.000000    0.740000',
    '',
    'FINAL SINGLE POINT ENERGY        -1.150000000000',
    '',
    'TD-DFT/TDA EXCITED STATES (TRIPLETS)',
    '------------------------------------',
    'STATE  1:  E=   0.110248 au      3.000 eV    24196.6 cm**-1 <S**2> =   2.000000',
    '     0a ->   1a  :     0.500000 (c=  0.70710678)',
    '     0b ->   1b  :     0.500000 (c= -0.70710678)',
    '',
    '****ORCA TERMINATED NORMALLY****',
  ].join('\n');

  const oDs = parseOrcaOut(orcaTripletLog, 'triplet_tddft.out');
  assert.equal(oDs.excitedStates.length, 1, 'Expected ORCA STATE 1 fallback when absorption table is absent');
  assert.equal(oDs.excitedStates[0].label, 'T1');
  assert.ok(Math.abs(oDs.excitedStates[0].energyEv - 3.0) < 1e-3);
  assert.equal(oDs.excitedStates[0].transitions?.length, 2);
  assert.equal(oDs.excitedStates[0].transitions?.[0].spin, 'Alpha');
  assert.equal(oDs.excitedStates[0].transitions?.[1].spin, 'Beta');
});

test('FCHK 5D/6D, 7F/10F, and 9G/15G orbitals match exact analytical solid harmonics and Cartesian GTOs', () => {
  const doubleFact = (n: number): number => {
    let r = 1;
    for (let i = n; i > 1; i -= 2) r *= i;
    return r;
  };
  const normCart = (alpha: number, l: number, m: number, n: number): number => {
    const L = l + m + n;
    return (
      Math.pow((2 * alpha) / Math.PI, 0.75) *
      Math.pow(4 * alpha, L / 2) /
      Math.sqrt(doubleFact(2 * l - 1) * doubleFact(2 * m - 1) * doubleFact(2 * n - 1))
    );
  };

  const makeFchk = (shellCode: number, nBasis: number, alpha: number, coeffs: number[]): string => {
    return [
      'Analytical FCHK test',
      'SP        RHF                                                 Test',
      'Number of atoms                            I                1',
      'Charge                                     I                0',
      'Multiplicity                               I                1',
      `Number of basis functions                  I             ${nBasis}`,
      'Number of alpha electrons                  I                1',
      'Number of beta electrons                   I                1',
      'Atomic numbers                             I   N=           1',
      '            6',
      'Nuclear charges                            R   N=           1',
      '  6.00000000E+00',
      'Current cartesian coordinates              R   N=           3',
      '  0.00000000E+00  0.00000000E+00  0.00000000E+00',
      'Shell types                                I   N=           1',
      `           ${shellCode}`,
      'Number of primitives per shell             I   N=           1',
      '            1',
      'Shell to atom map                          I   N=           1',
      '            1',
      'Primitive exponents                        R   N=           1',
      `  ${alpha.toExponential(8)}`,
      'Contraction coefficients                   R   N=           1',
      '  1.00000000E+00',
      'Alpha Orbital Energies                     R   N=           1',
      ' -5.00000000E-01',
      `Alpha MO coefficients                      R   N=          ${nBasis}`,
      coeffs.map((c) => `  ${c.toExponential(8)}`).join(''),
    ].join('\n');
  };

  const alpha = 0.85;
  const checkShell = (
    name: string,
    shellCode: number,
    nBasis: number,
    moCoeffs: number[],
    exactFn: (x: number, y: number, z: number) => number,
  ) => {
    const ds = parseFchk(makeFchk(shellCode, nBasis, alpha, moCoeffs), `${name}.fchk`);
    assert.ok(ds.orbitalBasis, `Expected orbitalBasis for ${name}`);
    const cube = evaluateMoGrid(ds.orbitalBasis, ds.frames[0].atoms, 0, 14);
    let maxErr = 0;
    let maxVal = 0;
    for (let ix = 0; ix < cube.nx; ix += 1) {
      const x = (cube.origin[0] + ix * cube.ax[0]) * ANGSTROM_TO_BOHR;
      for (let iy = 0; iy < cube.ny; iy += 1) {
        const y = (cube.origin[1] + iy * cube.ay[1]) * ANGSTROM_TO_BOHR;
        for (let iz = 0; iz < cube.nz; iz += 1) {
          const z = (cube.origin[2] + iz * cube.az[2]) * ANGSTROM_TO_BOHR;
          const vGrid = cube.data[(ix * cube.ny + iy) * cube.nz + iz];
          const vRef = exactFn(x, y, z);
          const err = Math.abs(vGrid - vRef);
          if (err > maxErr) maxErr = err;
          if (Math.abs(vRef) > maxVal) maxVal = Math.abs(vRef);
        }
      }
    }
    assert.ok(maxVal > 1e-3, `Expected non-trivial signal for ${name}`);
    assert.ok(
      maxErr / maxVal < 5e-6,
      `FCHK ${name} mismatch: maxErr=${maxErr}, maxVal=${maxVal}, rel=${maxErr / maxVal}`,
    );
  };

  // 5D (-2): d+2 = (sqrt(3)/2)(x^2 - y^2) at index 3
  checkShell('5D_dp2', -2, 5, [0, 0, 0, 1, 0], (x, y, z) => {
    const r2 = x * x + y * y + z * z;
    return normCart(alpha, 2, 0, 0) * 0.5 * Math.sqrt(3) * (x * x - y * y) * Math.exp(-alpha * r2);
  });

  // 6D (2): d_xy at index 3
  checkShell('6D_xy', 2, 6, [0, 0, 0, 1, 0, 0], (x, y, z) => {
    const r2 = x * x + y * y + z * z;
    return normCart(alpha, 1, 1, 0) * x * y * Math.exp(-alpha * r2);
  });

  // 7F (-3): f-2 = sqrt(15)*x*y*z at index 4
  checkShell('7F_fm2', -3, 7, [0, 0, 0, 0, 1, 0, 0], (x, y, z) => {
    const r2 = x * x + y * y + z * z;
    return normCart(alpha, 3, 0, 0) * Math.sqrt(15) * x * y * z * Math.exp(-alpha * r2);
  });

  // 10F (3): f_xyz at index 9
  checkShell('10F_xyz', 3, 10, [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], (x, y, z) => {
    const r2 = x * x + y * y + z * z;
    return normCart(alpha, 1, 1, 1) * x * y * z * Math.exp(-alpha * r2);
  });

  // 9G (-4): g-4 = (sqrt(35)/2)*x*y*(x^2 - y^2) at index 8
  checkShell('9G_gm4', -4, 9, [0, 0, 0, 0, 0, 0, 0, 0, 1], (x, y, z) => {
    const r2 = x * x + y * y + z * z;
    return (
      normCart(alpha, 4, 0, 0) *
      (Math.sqrt(35) / 2) *
      x *
      y *
      (x * x - y * y) *
      Math.exp(-alpha * r2)
    );
  });

  // 15G (4): FCHK raw index 13 is xxxy, raw index 6 is xyzz (reverse-lex order verified!)
  const g15Coeffs = new Array<number>(15).fill(0);
  g15Coeffs[13] = 0.6; // xxxy
  g15Coeffs[6] = -0.8; // xyzz
  checkShell('15G_xxxy_xyzz', 4, 15, g15Coeffs, (x, y, z) => {
    const r2 = x * x + y * y + z * z;
    const e = Math.exp(-alpha * r2);
    return (
      0.6 * normCart(alpha, 3, 1, 0) * x * x * x * y * e -
      0.8 * normCart(alpha, 1, 1, 2) * x * y * z * z * e
    );
  });
});

test('ELF ECP core radius, 3-atom arbitrary 2D slice plane, and out-of-band exact mesh-vertex QM ESP work end-to-end', async () => {
  // 1. ECP-aware ELF core radius
  const rIAllElec = elfCoreRadiusAng(53);
  const rILargeCoreEcp = elfCoreRadiusAng(53, 7); // valence-only I (46 core e- replaced)
  const rRuAllElec = elfCoreRadiusAng(44);
  const rRuSmallCoreEcp = elfCoreRadiusAng(44, 16); // Ru small-core ECP (28 core e- replaced, 4s/4p retained)
  assert.ok(rIAllElec > 0.35 && rIAllElec < 0.6, `Expected all-electron I core radius in (0.35, 0.6) Å, got ${rIAllElec}`);
  assert.equal(rILargeCoreEcp, 0, 'Expected large-core valence-only ECP to disable artificial core sphere');
  assert.ok(
    rRuSmallCoreEcp > 0 && rRuSmallCoreEcp < rRuAllElec,
    `Expected small-core ECP radius in (0, ${rRuAllElec}), got ${rRuSmallCoreEcp}`,
  );

  // 2. Arbitrary 3-atom 2D slice plane passes exactly through all 3 atoms at offset=0.5
  const atoms3 = [
    { element: 'O', x: 0.2, y: -0.3, z: 0.5 },
    { element: 'H', x: 1.4, y: 0.5, z: 0.1 },
    { element: 'H', x: -0.6, y: 0.9, z: 1.3 },
  ];
  // Construct a simple linear field f(x, y, z) = 0.25*x - 0.15*y + 0.4*z + 0.5 on a 10^3 cube
  const nx = 10, ny = 10, nz = 10;
  const origin: [number, number, number] = [-2, -2, -2];
  const step = 0.5;
  const data = new Float32Array(nx * ny * nz);
  for (let ix = 0; ix < nx; ix += 1) {
    const x = origin[0] + ix * step;
    for (let iy = 0; iy < ny; iy += 1) {
      const y = origin[1] + iy * step;
      for (let iz = 0; iz < nz; iz += 1) {
        const z = origin[2] + iz * step;
        data[(ix * ny + iy) * nz + iz] = 0.25 * x - 0.15 * y + 0.4 * z + 0.5;
      }
    }
  }
  const linearCube = {
    title: 'linear',
    kind: 'elf' as const,
    origin,
    ax: [step, 0, 0] as [number, number, number],
    ay: [0, step, 0] as [number, number, number],
    az: [0, 0, step] as [number, number, number],
    nx,
    ny,
    nz,
    data,
    minVal: -1,
    maxVal: 2,
    suggestedIso: 0.8,
  };
  const slice = computeThreeAtomPlaneSlice(atoms3, linearCube, [0, 1, 2], 0.5);
  assert.ok(slice, 'Expected valid 3-atom slice frame');
  // Orthonormality check
  const dot = (a: [number, number, number], b: [number, number, number]) =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  assert.ok(Math.abs(dot(slice.uVec, slice.uVec) - 1) < 1e-12);
  assert.ok(Math.abs(dot(slice.vVec, slice.vVec) - 1) < 1e-12);
  assert.ok(Math.abs(dot(slice.nVec, slice.nVec) - 1) < 1e-12);
  assert.ok(Math.abs(dot(slice.uVec, slice.vVec)) < 1e-12);
  assert.ok(Math.abs(dot(slice.uVec, slice.nVec)) < 1e-12);
  // All 3 nuclei lie exactly on the slice plane at offset = 0.5
  for (const a of atoms3) {
    const dist = Math.abs(
      (a.x - slice.center[0]) * slice.nVec[0] +
      (a.y - slice.center[1]) * slice.nVec[1] +
      (a.z - slice.center[2]) * slice.nVec[2],
    );
    assert.ok(dist < 1e-12, `Expected atom to lie on 3-atom plane (dist < 1e-12), got ${dist}`);
  }
  // Trilinear sampler recovers exact linear field at the slice center
  const sampler = createCubeWorldSampler(linearCube);
  const sampled = sampler(slice.center[0], slice.center[1], slice.center[2]);
  const expected = 0.25 * slice.center[0] - 0.15 * slice.center[1] + 0.4 * slice.center[2] + 0.5;
  assert.ok(Math.abs(sampled - expected) < 1e-5, `Expected ${expected}, got ${sampled}`);

  // 3. Out-of-band exact QM ESP on extracted mesh vertices (local fallback in Node without Worker)
  const waterDemo = createWaterElfDemo();
  const waterAtoms = waterDemo.frames[0].atoms;
  const waterBasis = waterDemo.orbitalBasis!;
  const espCube = evaluateEspOnExactDensityGrid(waterBasis, waterAtoms, 26, true, 0.002);
  assert.equal(espCube.espSource, 'qm-exact');
  // Choose isoValue = 0.015 (well outside the default 0.002 adaptive band [0.0009, 0.0044])
  const mesh = await runIsosurfaceInWorker(espCube, 0.015, 1, undefined, {
    basis: waterBasis,
    atoms: waterAtoms,
    cacheKey: 'test-water-oob-esp',
  });
  assert.ok(mesh.positions.length > 0, 'Expected non-empty isosurface mesh at rho=0.015');
  assert.ok(mesh.colors && mesh.colors.length === mesh.positions.length, 'Expected per-vertex RGB colors');
  assert.ok(
    mesh.espSpan !== undefined && mesh.espSpan > 0.01,
    `Expected out-of-band exact mesh-vertex QM ESP span > 0.01 Ha/e, got ${mesh.espSpan}`,
  );
  // Confirm color variation (not all blank neutral green/white)
  let minR = 1, maxR = 0;
  for (let i = 0; i < mesh.colors.length; i += 3) {
    if (mesh.colors[i] < minR) minR = mesh.colors[i];
    if (mesh.colors[i] > maxR) maxR = mesh.colors[i];
  }
  assert.ok(maxR - minR > 0.2, `Expected strong ESP red/blue color variation across vertices, got ΔR=${maxR - minR}`);
});

test('ELF CH4 0° Td symmetry regression: fractional RK4 coordinates and tie-splitting preserve four equal bond basins and electron count', () => {
  const rCH = 1.087;
  const h = rCH / Math.sqrt(3);
  const atoms = [
    { element: 'C', x: 0, y: 0, z: 0 },
    { element: 'H', x: h, y: h, z: h },
    { element: 'H', x: h, y: -h, z: -h },
    { element: 'H', x: -h, y: h, z: -h },
    { element: 'H', x: -h, y: -h, z: h },
  ];
  const bondDirs: Array<[number, number, number]> = [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ];
  const peakR = 0.62;
  const n = 48;
  const halfSpan = 2.0;
  const step = (2 * halfSpan) / (n - 1);
  const origin: [number, number, number] = [-halfSpan, -halfSpan, -halfSpan];
  const data = new Float32Array(n * n * n);
  const rho = new Float32Array(n * n * n);

  // Build a bit-exact Td-symmetric smooth C∞ ELF-like scalar field s/(1+s) and density volume
  // with 1 core + 4 bond lobes whose overlapping tails produce symmetric ±x, ±y, ±z saddle ridges.
  for (let ix = 0; ix < n; ix += 1) {
    const x = origin[0] + ix * step;
    for (let iy = 0; iy < n; iy += 1) {
      const y = origin[1] + iy * step;
      for (let iz = 0; iz < n; iz += 1) {
        const z = origin[2] + iz * step;
        const r2 = x * x + y * y + z * z;
        let s = 30 * Math.exp(-r2 / 0.02);
        let dVal = 3.5 * Math.exp(-r2 / 0.04);
        for (const [sx, sy, sz] of bondDirs) {
          const bx = x - sx * peakR;
          const by = y - sy * peakR;
          const bz = z - sz * peakR;
          const br2 = bx * bx + by * by + bz * bz;
          s += 20 * Math.exp(-br2 / 0.35);
          dVal += 0.25 * Math.exp(-br2 / 0.4);
        }
        const idx = ix * n * n + iy * n + iz;
        data[idx] = s / (1 + s);
        rho[idx] = dVal;
      }
    }
  }

  // Verify exact C2(x) mirror symmetry of the input scalar field
  let maxFieldAsym = 0;
  for (let ix = 0; ix < n; ix += 1) {
    for (let iy = 0; iy < n; iy += 1) {
      const my = n - 1 - iy;
      for (let iz = 0; iz < n; iz += 1) {
        const mz = n - 1 - iz;
        const diff = Math.abs(data[ix * n * n + iy * n + iz] - data[ix * n * n + my * n + mz]);
        if (diff > maxFieldAsym) maxFieldAsym = diff;
      }
    }
  }
  assert.equal(maxFieldAsym, 0, `Expected exact Td symmetry in synthetic ELF cube, got maxAsym=${maxFieldAsym}`);

  const cube = {
    title: 'CH4 Td symmetry regression',
    atoms,
    nx: n,
    ny: n,
    nz: n,
    origin,
    ax: [step, 0, 0] as [number, number, number],
    ay: [0, step, 0] as [number, number, number],
    az: [0, 0, step] as [number, number, number],
    data,
    maxAbs: 1,
    hasNegative: false,
    kind: 'elf' as const,
  };

  const runCfg = (useFractionalCoords: boolean, tieSplitEps: number) => {
    const cl = classifyElfBasinsWithCounts(atoms, cube, undefined, { useFractionalCoords, tieSplitEps });
    const summary = integrateElfBasinPopulations(cube, cl.basins, rho, cl.counts, cl.tieWeights);
    const basins = buildIndividualElfBasins(atoms, cube, cl.basins, rho, cl.roots, cl.tieWeights);
    const bonds = basins.filter((b) => b.kind === 'bond');
    const vals = bonds.map((b) => b.electrons);
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const sigma = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
    const delta = Math.max(...vals) - Math.min(...vals);
    return { cl, summary, basins, bonds, sigma, delta };
  };

  const baseline = runCfg(false, 0);
  const onlyA = runCfg(true, 0);
  const onlyB = runCfg(false, 1e-4);
  const ab = runCfg(true, 1e-4);

  // Topology: 1 core + 4 bond basins, 0 lone pairs
  assert.equal(ab.summary.core.count, 1);
  assert.equal(ab.summary.lone.count, 0);
  assert.equal(ab.bonds.length, 4);

  // Exact total and assigned electron conservation across all 4 modes
  for (const r of [onlyA, onlyB, ab]) {
    assert.ok(Math.abs(r.summary.totalElectrons - baseline.summary.totalElectrons) < 1e-10);
    assert.ok(
      Math.abs((r.summary.assignedElectrons ?? 0) - (baseline.summary.assignedElectrons ?? 0)) < 1e-10,
    );
  }

  // A+B recovers tight Td symmetry and strictly improves over baseline, A alone, and B alone
  assert.ok(
    ab.sigma < 1e-3,
    `Expected CH4 0° bond σ < 1e-3 e- with A+B, got σ=${ab.sigma.toExponential(3)} (Δ=${ab.delta.toExponential(3)})`,
  );
  assert.ok(
    ab.delta < 2e-3,
    `Expected CH4 0° bond Δ < 2e-3 e- with A+B, got Δ=${ab.delta.toExponential(3)}`,
  );
  assert.ok(ab.sigma < onlyA.sigma && onlyA.sigma < baseline.sigma);
  assert.ok(ab.sigma < onlyB.sigma && onlyB.sigma < baseline.sigma);
  const vols = ab.bonds.map((b) => b.basinVolumeAng3 ?? 0);
  const volDelta = Math.max(...vols) - Math.min(...vols);
  assert.ok(volDelta < 0.05, `Expected near-equal V(η>=0.03) across CH4 bonds, got ΔV=${volDelta.toExponential(3)} Å³`);
});

test('ESP scientific audit: Poisson identity (SP/5D/6D/7F/10F/9G/15G), H2O dipole/symmetry, NaN-safe band, and exact mesh-vertex V_s extrema', async () => {
  const doubleFact = (n: number): number => {
    let r = 1;
    for (let i = n; i > 1; i -= 2) r *= i;
    return r;
  };
  const normP = (a: number, l: number, m: number, n: number): number => {
    const L = l + m + n;
    return (
      Math.pow((2 * a) / Math.PI, 0.75) *
      Math.pow(4 * a, L / 2) /
      Math.sqrt(doubleFact(2 * l - 1) * doubleFact(2 * m - 1) * doubleFact(2 * n - 1))
    );
  };
  const s3 = Math.sqrt(3);
  const s5 = Math.sqrt(5);
  const s7 = Math.sqrt(7);
  const s15 = Math.sqrt(15);
  const s35 = Math.sqrt(35);
  const s353 = Math.sqrt(35 / 3);
  const F1 = Math.sqrt(6) / 4;
  const F2 = s15 / 2;
  const F3 = Math.sqrt(10) / 4;
  const G1 = Math.sqrt(10) / 4;
  const G2 = s5 / 4;
  const G2B = s5 / 2;
  const G3 = Math.sqrt(70) / 4;
  const G4 = s35 / 8;
  const G4B = s35 / 2;

  const evalIndependentRho = (
    shells: Array<{
      atomIndex: number;
      type: 'SP' | 'D' | 'F' | 'G';
      isSpherical?: boolean;
      primitives: Array<{ alpha: number; coeff: number; coeffP?: number }>;
    }>,
    coeffs: number[],
    atoms: Array<{ x: number; y: number; z: number }>,
    ptAng: [number, number, number],
  ): number => {
    const px = ptAng[0] * ANGSTROM_TO_BOHR;
    const py = ptAng[1] * ANGSTROM_TO_BOHR;
    const pz = ptAng[2] * ANGSTROM_TO_BOHR;
    const ao: number[] = [];
    for (const sh of shells) {
      const a = atoms[sh.atomIndex];
      const dx = px - a.x * ANGSTROM_TO_BOHR;
      const dy = py - a.y * ANGSTROM_TO_BOHR;
      const dz = pz - a.z * ANGSTROM_TO_BOHR;
      const r2 = dx * dx + dy * dy + dz * dz;
      const xx = dx * dx;
      const yy = dy * dy;
      const zz = dz * dz;
      if (sh.type === 'SP') {
        let rs = 0;
        let rp = 0;
        for (const p of sh.primitives) {
          const e = Math.exp(-p.alpha * r2);
          rs += p.coeff * normP(p.alpha, 0, 0, 0) * e;
          rp += (p.coeffP ?? 0) * normP(p.alpha, 1, 0, 0) * e;
        }
        ao.push(rs, dx * rp, dy * rp, dz * rp);
      } else if (sh.type === 'D') {
        let r = 0;
        for (const p of sh.primitives) r += p.coeff * normP(p.alpha, 2, 0, 0) * Math.exp(-p.alpha * r2);
        if (sh.isSpherical) {
          ao.push(0.5 * (2 * zz - xx - yy) * r, s3 * dx * dz * r, s3 * dy * dz * r, 0.5 * s3 * (xx - yy) * r, s3 * dx * dy * r);
        } else {
          ao.push(xx * r, yy * r, zz * r, s3 * dx * dy * r, s3 * dx * dz * r, s3 * dy * dz * r);
        }
      } else if (sh.type === 'F') {
        let r = 0;
        for (const p of sh.primitives) r += p.coeff * normP(p.alpha, 3, 0, 0) * Math.exp(-p.alpha * r2);
        if (sh.isSpherical) {
          ao.push(
            0.5 * dz * (2 * zz - 3 * xx - 3 * yy) * r,
            F1 * dx * (4 * zz - xx - yy) * r,
            F1 * dy * (4 * zz - xx - yy) * r,
            F2 * dz * (xx - yy) * r,
            s15 * dx * dy * dz * r,
            F3 * dx * (xx - 3 * yy) * r,
            F3 * dy * (3 * xx - yy) * r,
          );
        } else {
          ao.push(
            xx * dx * r, yy * dy * r, zz * dz * r,
            s5 * dx * yy * r, s5 * xx * dy * r, s5 * xx * dz * r,
            s5 * dx * zz * r, s5 * dy * zz * r, s5 * yy * dz * r,
            s15 * dx * dy * dz * r,
          );
        }
      } else {
        let r = 0;
        for (const p of sh.primitives) r += p.coeff * normP(p.alpha, 4, 0, 0) * Math.exp(-p.alpha * r2);
        if (sh.isSpherical) {
          const w1 = 4 * zz - 3 * xx - 3 * yy;
          const w2 = 6 * zz - xx - yy;
          ao.push(
            0.125 * (8 * zz * zz + 3 * xx * xx + 3 * yy * yy - 24 * xx * zz - 24 * yy * zz + 6 * xx * yy) * r,
            G1 * dx * dz * w1 * r,
            G1 * dy * dz * w1 * r,
            G2 * (xx - yy) * w2 * r,
            G2B * dx * dy * w2 * r,
            G3 * dx * dz * (xx - 3 * yy) * r,
            G3 * dy * dz * (3 * xx - yy) * r,
            G4 * (xx * xx - 6 * xx * yy + yy * yy) * r,
            G4B * dx * dy * (xx - yy) * r,
          );
        } else {
          ao.push(
            xx * xx * r, yy * yy * r, zz * zz * r,
            s7 * xx * dx * dy * r, s7 * xx * dx * dz * r, s7 * yy * dy * dx * r,
            s7 * yy * dy * dz * r, s7 * zz * dz * dx * r, s7 * zz * dz * dy * r,
            s353 * xx * yy * r, s353 * xx * zz * r, s353 * yy * zz * r,
            s35 * xx * dy * dz * r, s35 * yy * dx * dz * r, s35 * zz * dx * dy * r,
          );
        }
      }
    }
    let psi = 0;
    for (let i = 0; i < ao.length; i += 1) psi += coeffs[i] * ao[i];
    return 2 * psi * psi;
  };

  // 1. Independent Poisson identity ∇²(-V_el)/(4π) = ρ(C) across off-center SP, 5D, 6D, 7F, 10F, 9G, 15G pairs
  const pAtoms = [
    { element: 'C', x: -0.35, y: 0.12, z: -0.18, effectiveZ: 0 },
    { element: 'O', x: 0.52, y: -0.27, z: 0.31, effectiveZ: 0 },
  ];
  const probeAng: [number, number, number] = [0.21, 0.34, -0.15];
  const hB = 2e-3;
  const cB = probeAng.map((v) => v * ANGSTROM_TO_BOHR);
  const stencil = new Float64Array([
    cB[0], cB[1], cB[2],
    cB[0] + hB, cB[1], cB[2], cB[0] - hB, cB[1], cB[2],
    cB[0], cB[1] + hB, cB[2], cB[0], cB[1] - hB, cB[2],
    cB[0], cB[1], cB[2] + hB, cB[0], cB[1], cB[2] - hB,
  ]);
  for (const [label, shType, isSph, nFn] of [
    ['SP', 'SP', false, 4],
    ['5D', 'D', true, 5],
    ['6D', 'D', false, 6],
    ['7F', 'F', true, 7],
    ['10F', 'F', false, 10],
    ['9G', 'G', true, 9],
    ['15G', 'G', false, 15],
  ] as const) {
    const shells = shType === 'SP'
      ? [
          { atomIndex: 0, type: 'SP' as const, primitives: [{ alpha: 1.2, coeff: 0.6, coeffP: 0.5 }, { alpha: 0.4, coeff: 0.5, coeffP: 0.4 }] },
          { atomIndex: 1, type: 'SP' as const, primitives: [{ alpha: 0.9, coeff: 0.5, coeffP: 0.7 }, { alpha: 0.35, coeff: 0.4, coeffP: 0.3 }] },
        ]
      : [
          { atomIndex: 0, type: shType, isSpherical: isSph, primitives: [{ alpha: 1.1, coeff: 0.7 }, { alpha: 0.45, coeff: 0.4 }] },
          { atomIndex: 1, type: shType, isSpherical: isSph, primitives: [{ alpha: 0.8, coeff: 0.6 }, { alpha: 0.3, coeff: 0.5 }] },
        ];
    const nAo = 2 * nFn;
    const { S } = computeOverlapMatrix({ shells, mos: [] }, pAtoms);
    const raw = Array.from({ length: nAo }, (_, i) => Math.sin(i * 2.13 + 0.41) + 0.3 * Math.cos(i * 1.17));
    let norm2 = 0;
    for (let i = 0; i < nAo; i += 1) {
      for (let j = 0; j < nAo; j += 1) norm2 += raw[i] * S[i * nAo + j] * raw[j];
    }
    const coeffs = raw.map((v) => v / Math.sqrt(norm2));
    const basis = { shells, mos: [{ index: 1, energyHa: -0.5, occ: 2, coeffs }] };
    const pairs = buildHermiteDensityPairs(basis, pAtoms, 60000);
    assert.ok(pairs && pairs.length > 0);
    const vs = evaluateExactQmEspPoints(pairs, pAtoms, stencil);
    const lap = (vs[1] + vs[2] + vs[3] + vs[4] + vs[5] + vs[6] - 6 * vs[0]) / (hB * hB);
    const rhoPois = lap / (4 * Math.PI);
    const rhoExact = evalIndependentRho(shells, coeffs, pAtoms, probeAng);
    const relErr = Math.abs(rhoPois - rhoExact) / Math.max(1e-12, rhoExact);
    assert.ok(relErr < 2e-5, `Poisson identity failed for ${label}: relErr=${relErr.toExponential(3)}`);
  }

  // 2. H2O RHF/6-31G(d,p) translation invariance, C2v mirror symmetry, and far-field dipole
  const water = createWaterElfDemo();
  const wAtoms = water.frames[0].atoms;
  const wBasis = water.orbitalBasis!;
  const wPairs = buildHermiteDensityPairs(wBasis, wAtoms, 60000)!;
  const shift: [number, number, number] = [3.14159, -2.71828, 1.61803];
  const wAtomsS = wAtoms.map((a) => ({ ...a, x: a.x + shift[0], y: a.y + shift[1], z: a.z + shift[2] }));
  const wPairsS = buildHermiteDensityPairs(wBasis, wAtomsS, 60000)!;
  const probesAng: Array<[number, number, number]> = [
    [0, 0, 1.4],
    [0, 0.9, 0.9],
    [0, 1.4, -1.1],
    [0, -1.4, -1.1],
  ];
  const v0 = evaluateExactQmEspPoints(wPairs, wAtoms, new Float64Array(probesAng.flat().map((v) => v * ANGSTROM_TO_BOHR)));
  const vS = evaluateExactQmEspPoints(
    wPairsS,
    wAtomsS,
    new Float64Array(probesAng.flatMap((p) => [(p[0] + shift[0]) * ANGSTROM_TO_BOHR, (p[1] + shift[1]) * ANGSTROM_TO_BOHR, (p[2] + shift[2]) * ANGSTROM_TO_BOHR])),
  );
  for (let i = 0; i < probesAng.length; i += 1) {
    assert.ok(Math.abs(v0[i] - vS[i]) < 1e-12, `Translation invariance violated at probe ${i}`);
  }
  assert.ok(Math.abs(v0[2] - v0[3]) < 1e-12, `C2v mirror symmetry violated: ${Math.abs(v0[2] - v0[3])}`);
  const R = 200;
  const vFar = evaluateExactQmEspPoints(wPairs, wAtoms, new Float64Array([0, 0, R, 0, 0, -R]));
  const muZD = 0.5 * (vFar[0] - vFar[1]) * R * R * 2.541746473;
  assert.ok(Math.abs(muZD - (-2.1856)) < 0.002, `Expected far-field dipole ≈ -2.1856 D, got ${muZD}`);

  // 3. Adaptive band completeness: NaN outside band, zero uncomputed corners across [0.0012, 0.0035]
  const espCube = evaluateEspOnExactDensityGrid(wBasis, wAtoms, 48, true, 0.002);
  assert.equal(espCube.espSource, 'qm-exact');
  assert.ok(Number.isNaN(espCube.espColorData![0]), 'Expected uncomputed corner voxel to be NaN, not 0.0');
  for (const iso of [0.0012, 0.0015, 0.002, 0.0025, 0.003, 0.0035]) {
    assert.equal(
      espGridHasUncomputedCorner(espCube, iso),
      false,
      `Expected zero uncomputed corners in adaptive ESP band at iso=${iso}`,
    );
  }

  // 4. Exact mesh-vertex evaluation returns exact V_s,min / V_s,max matching span (no volumetric band inflation)
  for (const iso of [0.0012, 0.002, 0.0035]) {
    const mesh = await runIsosurfaceInWorker(espCube, iso, 1, undefined, {
      basis: wBasis,
      atoms: wAtoms,
      cacheKey: `test-esp-audit-${iso}`,
    });
    assert.ok(mesh.vertexCount > 100);
    assert.ok(mesh.espMin !== undefined && mesh.espMax !== undefined && mesh.espSpan !== undefined);
    assert.ok(mesh.espMin < -0.04 && mesh.espMax > 0.04, `Unexpected V_s extrema at iso=${iso}: [${mesh.espMin}, ${mesh.espMax}]`);
    const expectedSpan = Number((Math.max(Math.abs(mesh.espMin), Math.abs(mesh.espMax)) * 0.9).toFixed(4));
    assert.equal(mesh.espSpan, expectedSpan);
    if (iso === 0.002) {
      assert.ok(
        mesh.espSpan < espCube.espColorRange![1],
        `Expected exact mesh span (${mesh.espSpan}) tighter than inflated volumetric band (${espCube.espColorRange![1]})`,
      );
    }
  }
});

test('TheoDORE/TD-DFT audit: ORCA singlet/triplet separation, partial X/Y sign fallback, >32 transitions, Gaussian Opt reset, zero-coeff 1TDM, and 3-frag UHF SP+5D', () => {
  // 1. ORCA singlet + triplet blocks (triplets true) with ORCA 6 absorption table
  const orcaST = `
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H   0.000000   0.000000   0.000000
  H   0.000000   0.000000   0.740000

TD-DFT/TDA EXCITED STATES (SINGLETS)
------------------------------------
STATE  1:  E=   0.200000 au      5.442 eV    43893.5 cm**-1 <S**2> =   0.000000
   4a ->  5a  :   0.950000 (c= -0.97467943)

TD-DFT/TDA EXCITED STATES (TRIPLETS)
------------------------------------
STATE  1:  E=   0.130000 au      3.537 eV    28527.8 cm**-1 <S**2> =   2.000000
   3a ->  5a  :   0.900000 (c=  0.94868330)

ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS
-----------------------------------------------------------------------------
     Transition      Energy     Energy  Wavelength fosc
                      (eV)      (cm-1)    (nm)
-----------------------------------------------------------------------------
  0-1A  ->  1-1A      5.442    43893.5    227.8    0.185000000

ORCA TERMINATED NORMALLY
`;
  const dsST = parseOrcaOut(orcaST, 'st.out');
  assert.equal(dsST.excitedStates.length, 2);
  const s1 = dsST.excitedStates[0];
  const t1 = dsST.excitedStates[1];
  assert.equal(s1.state, 1);
  assert.equal(s1.transitions?.[0].holeMoIdx, 4, 'Singlet STATE 1 must retain 4a -> 5a');
  assert.equal(s1.transitions?.[0].particleMoIdx, 5);
  assert.ok(Math.abs((s1.transitions?.[0].coeff ?? 0) - (-0.97467943)) < 1e-7);
  assert.equal(t1.state, 2, 'Unmatched triplet must receive a unique state id');
  assert.equal(t1.label, 'T1');
  assert.equal(t1.oscillatorStrength, 0);
  assert.equal(t1.transitions?.[0].holeMoIdx, 3, 'Triplet STATE 1 must retain 3a -> 5a');
  assert.equal(t1.transitions?.[0].particleMoIdx, 5);

  // Repeated ORCA singlet/triplet Opt step replaces stale entries cleanly
  const orcaOptST = `
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H   0.000000   0.000000   0.000000
  H   0.000000   0.000000   0.740000

TD-DFT/TDA EXCITED STATES (SINGLETS)
------------------------------------
STATE  1:  E=   0.210000 au      5.714 eV    46086.0 cm**-1 <S**2> =   0.000000
   2a ->  5a  :   0.880000 (c=  0.93808315)

TD-DFT/TDA EXCITED STATES (TRIPLETS)
------------------------------------
STATE  1:  E=   0.140000 au      3.810 eV    30729.0 cm**-1 <S**2> =   2.000000
   1a ->  5a  :   0.850000 (c=  0.92195445)

TD-DFT/TDA EXCITED STATES (SINGLETS)
------------------------------------
STATE  1:  E=   0.190000 au      5.170 eV    41699.0 cm**-1 <S**2> =   0.000000
   4a ->  5a  :   0.920000 (c= -0.95916630)

TD-DFT/TDA EXCITED STATES (TRIPLETS)
------------------------------------
STATE  1:  E=   0.125000 au      3.401 eV    27431.0 cm**-1 <S**2> =   2.000000
   3a ->  5a  :   0.910000 (c=  0.95393920)
`;
  const dsOptST = parseOrcaOut(orcaOptST, 'opt_st.out');
  assert.equal(dsOptST.excitedStates.length, 2);
  assert.ok(Math.abs(dsOptST.excitedStates[0].energyEv - 5.170) < 1e-3);
  assert.equal(dsOptST.excitedStates[0].transitions?.[0].holeMoIdx, 4);
  assert.equal(dsOptST.excitedStates[1].label, 'T1');
  assert.ok(Math.abs(dsOptST.excitedStates[1].energyEv - 3.401) < 1e-3);
  assert.equal(dsOptST.excitedStates[1].transitions?.[0].holeMoIdx, 3);

  // 2. ORCA partial-sign X/Y (missing c= on <-) must NOT fabricate +sqrt(yWeight) coeff
  const orcaPartial = `
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H   0.000000   0.000000   0.000000
  H   0.000000   0.000000   0.740000

TD-DFT/TDA EXCITED STATES (SINGLETS)
------------------------------------
STATE  1:  E=   0.180000 au      4.898 eV    39505.0 cm**-1 <S**2> =   0.000000
   4a ->  5a  :   0.810000 (c= -0.90000000)
   4a <-  5a  :   0.040000
`;
  const dsPartial = parseOrcaOut(orcaPartial, 'partial.out');
  const p0 = dsPartial.excitedStates[0].transitions![0];
  assert.equal(p0.coeff, undefined, 'Partial X/Y without signed coeff on de-excitation must omit coeff');
  assert.ok(Math.abs(p0.weight - 0.85) < 1e-9);

  // 3. > 32 transition lines must not be truncated in ORCA or Gaussian
  const orcaManyLines = Array.from({ length: 40 }, (_, k) =>
    `  ${String(k).padStart(2)}a -> ${String(k + 40).padStart(2)}a  :   0.025000 (c=  0.15811388)`
  ).join('\n');
  const orca40 = `
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H   0.000000   0.000000   0.000000
  H   0.000000   0.000000   0.740000

TD-DFT/TDA EXCITED STATES (SINGLETS)
------------------------------------
STATE  1:  E=   0.200000 au      5.442 eV    43893.5 cm**-1 <S**2> =   0.000000
${orcaManyLines}
`;
  assert.equal(parseOrcaOut(orca40, 'orca40.out').excitedStates[0].transitions?.length, 40);

  const gaussManyLines = Array.from({ length: 40 }, (_, k) =>
    `     ${k + 1} ->${k + 41}         0.10000`
  ).join('\n');
  const gauss40 = `
                          Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000    0.000000
      2          1           0        0.000000    0.000000    0.740000
 ---------------------------------------------------------------------
 Excited State   1:      Singlet-A      4.2000 eV  295.20 nm  f=0.1000  <S**2>=0.000
${gaussManyLines}

 Normal termination of Gaussian 16
`;
  assert.equal(parseGaussianLog(gauss40, 'g40.log').excitedStates[0].transitions?.length, 40);

  // 4. Gaussian multi-step excited-state Opt retains only the final converged block
  const gaussOpt = `
                          Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000    0.000000
      2          1           0        0.000000    0.000000    0.740000
 ---------------------------------------------------------------------
 Excited State   1:      Singlet-A      4.5000 eV  275.52 nm  f=0.1100  <S**2>=0.000
      1 -> 2         0.70711
 Excited State   2:      Singlet-A      5.3000 eV  233.93 nm  f=0.0500  <S**2>=0.000
      1 -> 3         0.70711

                          Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000    0.000000
      2          1           0        0.000000    0.000000    0.780000
 ---------------------------------------------------------------------
 Excited State   1:      Singlet-A      4.1000 eV  302.40 nm  f=0.1500  <S**2>=0.000
      1 -> 2         0.70000
 Excited State   2:      Singlet-A      4.9000 eV  253.03 nm  f=0.0800  <S**2>=0.000
      1 -> 3         0.70000

 Normal termination of Gaussian 16
`;
  const dsGOpt = parseGaussianLog(gaussOpt, 'td_opt.log');
  assert.equal(dsGOpt.excitedStates.length, 2, 'Gaussian TD-DFT Opt must keep only final step');
  assert.ok(Math.abs(dsGOpt.excitedStates[0].energyEv - 4.1) < 1e-6);
  assert.ok(Math.abs(dsGOpt.excitedStates[1].energyEv - 4.9) < 1e-6);

  // Gaussian single-step 50-50 (monotonically numbered triplets + singlets) retains all states
  const gauss5050 = `
                          Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000    0.000000
      2          1           0        0.000000    0.000000    0.740000
 ---------------------------------------------------------------------
 Excited State   1:      Triplet-A      3.1000 eV  399.95 nm  f=0.0000  <S**2>=2.000
      1 -> 2         0.70711
 Excited State   2:      Singlet-A      4.8000 eV  258.30 nm  f=0.2200  <S**2>=0.000
      1 -> 2         0.70711
 Excited State   3:      Triplet-A      5.0500 eV  245.51 nm  f=0.0000  <S**2>=2.000
      1 -> 3         0.70711
`;
  assert.equal(parseGaussianLog(gauss5050, '5050.log').excitedStates.length, 3);

  // 5 & 6. 3-fragment non-orthogonal SP+5D UHF coherent 1TDM vs brute-force D_Lowdin[mu,nu]^2
  // plus zero-coeff pair must keep coherent1Tdm === true
  const atoms3 = [
    { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
    { element: 'N', x: 1.35, y: 0.25, z: -0.1 },
    { element: 'O', x: -0.45, y: 1.4, z: 0.35 },
  ];
  const shells3 = [
    { atomIndex: 0, type: 'SP' as const, primitives: [{ alpha: 1.1, coeff: 0.65, coeffP: 0.55 }, { alpha: 0.38, coeff: 0.45, coeffP: 0.35 }] },
    { atomIndex: 1, type: 'D' as const, isSpherical: true, primitives: [{ alpha: 0.9, coeff: 0.6 }, { alpha: 0.32, coeff: 0.5 }] },
    { atomIndex: 2, type: 'SP' as const, primitives: [{ alpha: 1.25, coeff: 0.7, coeffP: 0.5 }, { alpha: 0.42, coeff: 0.4, coeffP: 0.45 }] },
  ];
  const nAo3 = 4 + 5 + 4;
  const { S: S3 } = computeOverlapMatrix({ shells: shells3, mos: [] }, atoms3);
  const Ssqrt3 = symmetricMatrixSqrt(S3, nAo3)!;
  assert.ok(Ssqrt3);

  const makeOrthoMos = (seed: number, count: number): number[][] => {
    const out: number[][] = [];
    for (let m = 0; m < count; m += 1) {
      const v = new Float64Array(nAo3);
      for (let i = 0; i < nAo3; i += 1) v[i] = Math.sin((m + 1) * (i + 1) * 1.37 + seed) + 0.25 * Math.cos(i * 2.1 + m);
      for (const prev of out) {
        let dot = 0;
        for (let i = 0; i < nAo3; i += 1) for (let j = 0; j < nAo3; j += 1) dot += prev[i] * S3[i * nAo3 + j] * v[j];
        for (let i = 0; i < nAo3; i += 1) v[i] -= dot * prev[i];
      }
      let n2 = 0;
      for (let i = 0; i < nAo3; i += 1) for (let j = 0; j < nAo3; j += 1) n2 += v[i] * S3[i * nAo3 + j] * v[j];
      const inv = 1 / Math.sqrt(n2);
      out.push(Array.from(v, (x) => x * inv));
    }
    return out;
  };
  const alphaMos = makeOrthoMos(0.3, 6);
  const betaMos = makeOrthoMos(1.9, 6);
  const basis3 = {
    shells: shells3,
    mos: [
      ...alphaMos.map((coeffs, i) => ({ index: i + 1, energyHa: -0.6 + i * 0.2, occ: i < 2 ? 1 : 0, spin: 'Alpha' as const, coeffs })),
      ...betaMos.map((coeffs, i) => ({ index: i + 1, energyHa: -0.55 + i * 0.2, occ: i < 2 ? 1 : 0, spin: 'Beta' as const, coeffs })),
    ],
  };
  const pairs3 = [
    { holeMoIdx: 0, particleMoIdx: 2, weight: 0.36, coeff: 0.6, spin: 'Alpha' as const },
    { holeMoIdx: 1, particleMoIdx: 3, weight: 0.16, coeff: -0.4, spin: 'Alpha' as const },
    { holeMoIdx: 0, particleMoIdx: 4, weight: 0.25, coeff: 0.5, spin: 'Beta' as const },
    { holeMoIdx: 1, particleMoIdx: 5, weight: 0.09, coeff: -0.3, spin: 'Beta' as const },
  ];
  const atomToFrag3 = [0, 1, 2];
  const bfFrag3 = [...Array(4).fill(0), ...Array(5).fill(1), ...Array(4).fill(2)];
  const resBase = analyzeTheodoreWithBasis(basis3, atomToFrag3, [{ state: 1, energyEv: 4.0, pairs: pairs3 }], atoms3, undefined, ['F1', 'F2', 'F3']);
  assert.equal(resBase.method, 'lowdin');
  assert.equal(resBase.coherent1Tdm, true);

  // Brute-force D_Lowdin = S^{1/2} (sum c_k u_k v_k^T) S^{1/2}
  const lowdinVec = (c: number[]) => {
    const out = new Float64Array(nAo3);
    for (let i = 0; i < nAo3; i += 1) {
      let s = 0;
      for (let j = 0; j < nAo3; j += 1) s += Ssqrt3[i * nAo3 + j] * c[j];
      out[i] = s;
    }
    return out;
  };
  const dA = new Float64Array(nAo3 * nAo3);
  const dB = new Float64Array(nAo3 * nAo3);
  for (const p of pairs3) {
    const src = p.spin === 'Alpha' ? alphaMos : betaMos;
    const dst = p.spin === 'Alpha' ? dA : dB;
    const u = lowdinVec(src[p.holeMoIdx]);
    const v = lowdinVec(src[p.particleMoIdx]);
    for (let mu = 0; mu < nAo3; mu += 1) {
      for (let nu = 0; nu < nAo3; nu += 1) dst[mu * nAo3 + nu] += p.coeff * u[mu] * v[nu];
    }
  }
  const rawBf = Array.from({ length: 3 }, () => [0, 0, 0]);
  let totBf = 0;
  for (let mu = 0; mu < nAo3; mu += 1) {
    for (let nu = 0; nu < nAo3; nu += 1) {
      const val = dA[mu * nAo3 + nu] ** 2 + dB[mu * nAo3 + nu] ** 2;
      rawBf[bfFrag3[mu]][bfFrag3[nu]] += val;
      totBf += val;
    }
  }
  let maxDelta = 0;
  for (let x = 0; x < 3; x += 1) {
    for (let y = 0; y < 3; y += 1) {
      const diff = Math.abs(resBase.analysis[0].omegaMatrix[x][y] - rawBf[x][y] / totBf);
      if (diff > maxDelta) maxDelta = diff;
    }
  }
  assert.ok(maxDelta < 1e-13, `3-fragment SP+5D UHF 1TDM mismatch: max|dOmega|=${maxDelta.toExponential(3)}`);

  // Adding a zero-coefficient pair must NOT drop coherent1Tdm to false
  const pairsWithZero = [
    ...pairs3,
    { holeMoIdx: 0, particleMoIdx: 3, weight: 0, coeff: 0, spin: 'Alpha' as const },
  ];
  const resZero = analyzeTheodoreWithBasis(basis3, atomToFrag3, [{ state: 1, energyEv: 4.0, pairs: pairsWithZero }], atoms3, undefined, ['F1', 'F2', 'F3']);
  assert.equal(resZero.coherent1Tdm, true, 'Zero-coeff pair must keep coherent1Tdm === true');
  for (let x = 0; x < 3; x += 1) {
    for (let y = 0; y < 3; y += 1) {
      assert.ok(Math.abs(resZero.analysis[0].omegaMatrix[x][y] - resBase.analysis[0].omegaMatrix[x][y]) < 1e-15);
    }
  }
});

test('TheoDORE descriptors (COH, POS_h/e, PR_h/e, order-invariant Δq), S/T tags, >512 transitions, and C2 fallbackReason', () => {
  // 1. Exact analytical COH, POS_h/e, PR_h/e, and Δq on 2-fragment reference states
  const twoMoPairs = [
    { holeMoIdx: 0, particleMoIdx: 0, weight: 1, coeff: 1 }, // LE(A)
    { holeMoIdx: 0, particleMoIdx: 1, weight: 1, coeff: 1 }, // CT(A->B)
  ];
  const leRes = analyzeTheodoreTransitions([1, 0], [{ state: 1, energyEv: 4.0, pairs: [twoMoPairs[0]] }])[0];
  assert.ok(Math.abs(leRes.coh - 1) < 1e-12);
  assert.ok(Math.abs(leRes.prH - 1) < 1e-12 && Math.abs(leRes.prE - 1) < 1e-12);
  assert.ok(Math.abs(leRes.deltaQ[0]) < 1e-12 && Math.abs(leRes.deltaQ[1]) < 1e-12);

  const ctRes = analyzeTheodoreTransitions([1, 0], [{ state: 2, energyEv: 3.5, pairs: [twoMoPairs[1]] }])[0];
  assert.ok(Math.abs(ctRes.coh - 1) < 1e-12);
  assert.ok(Math.abs(ctRes.posH - 1) < 1e-12 && Math.abs(ctRes.posE - 2) < 1e-12);
  assert.ok(Math.abs(ctRes.deltaQ[0] - 1) < 1e-12 && Math.abs(ctRes.deltaQ[1] + 1) < 1e-12);

  // Symmetric Frenkel exciton: Omega = diag(0.5, 0.5) -> PR = 2, COH = 1
  const frenkel = analyzeTheodoreTransitions([1, 0], [{
    state: 3, energyEv: 4.2,
    pairs: [
      { holeMoIdx: 0, particleMoIdx: 0, weight: 0.5 },
      { holeMoIdx: 1, particleMoIdx: 1, weight: 0.5 },
    ],
  }])[0];
  assert.ok(Math.abs(frenkel.pr - 2) < 1e-12);
  assert.ok(Math.abs(frenkel.coh - 1) < 1e-12);

  // Fully uncorrelated CR+LE: Omega = [[0.25,0.25],[0.25,0.25]] -> PR = 2, COH = 2
  const crLe = analyzeTheodoreTransitions([0.5, 0.5], [{
    state: 4, energyEv: 4.5,
    pairs: [{ holeMoIdx: 0, particleMoIdx: 1, weight: 1 }],
  }])[0];
  assert.ok(Math.abs(crLe.pr - 2) < 1e-12);
  assert.ok(Math.abs(crLe.coh - 2) < 1e-12);

  // 2. Order-invariance and neutrality of per-fragment Δq on a 3-fragment system
  const atoms3 = [
    { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
    { element: 'N', x: 1.5, y: 0.0, z: 0.0 },
    { element: 'O', x: 3.0, y: 0.0, z: 0.0 },
  ];
  const shells3 = [0, 1, 2].map((atomIndex) => ({
    atomIndex,
    type: 'S' as const,
    primitives: [{ alpha: 0.9, coeff: 1 }],
  }));
  const basis3 = {
    shells: shells3,
    mos: [
      { index: 1, energyHa: -0.6, occ: 2, coeffs: [1, 0, 0] },
      { index: 2, energyHa: -0.3, occ: 0, coeffs: [0, 1, 0] },
      { index: 3, energyHa: -0.1, occ: 0, coeffs: [0, 0, 1] },
    ],
  };
  const tr3 = [{
    state: 1, energyEv: 3.8,
    pairs: [
      { holeMoIdx: 0, particleMoIdx: 1, weight: 0.36, coeff: 0.6 },
      { holeMoIdx: 0, particleMoIdx: 2, weight: 0.64, coeff: 0.8 },
    ],
  }];
  const rABC = analyzeTheodoreWithBasis(basis3, [0, 1, 2], tr3, atoms3).analysis[0];
  const rCAB = analyzeTheodoreWithBasis(basis3, [1, 2, 0], tr3, atoms3).analysis[0];
  assert.ok(Math.abs(rABC.deltaQ.reduce((a, b) => a + b, 0)) < 1e-14);
  assert.ok(Math.abs(rABC.deltaQ[0] - rCAB.deltaQ[1]) < 1e-13);
  assert.ok(Math.abs(rABC.deltaQ[1] - rCAB.deltaQ[2]) < 1e-13);
  assert.ok(Math.abs(rABC.deltaQ[2] - rCAB.deltaQ[0]) < 1e-13);

  // 3. Singlet/Triplet state tags across ORCA & Gaussian 50-50
  const orcaST = `
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H   0.000000   0.000000   0.000000
  H   0.000000   0.000000   0.740000
TD-DFT/TDA EXCITED STATES (SINGLETS)
STATE  1:  E=   0.200000 au      5.442 eV    43893.5 cm**-1 <S**2> =   0.000000
   4a ->  5a  :   0.950000 (c= -0.97467943)
TD-DFT/TDA EXCITED STATES (TRIPLETS)
STATE  1:  E=   0.130000 au      3.537 eV    28527.8 cm**-1 <S**2> =   2.000000
   3a ->  5a  :   0.900000 (c=  0.94868330)
ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS
     Transition      Energy     Energy  Wavelength fosc
-----------------------------------------------------------------------------
  0-1A  ->  1-1A      5.442    43893.5    227.8    0.185000000
`;
  const parsedOrca = parseOrcaOut(orcaST, 'st.out').excitedStates;
  assert.equal(formatExcitedStateTag(parsedOrca[0]), 'S1');
  assert.equal(formatExcitedStateTag(parsedOrca[1]), 'T1');

  const gauss5050 = `
                          Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000    0.000000
      2          1           0        0.000000    0.000000    0.740000
 ---------------------------------------------------------------------
 Excited State   1:      Triplet-A      3.1000 eV  399.95 nm  f=0.0000  <S**2>=2.000
      1 -> 2         0.70711
 Excited State   2:      Singlet-A      4.8000 eV  258.30 nm  f=0.2200  <S**2>=0.000
      1 -> 2         0.70711
 Excited State   3:      Triplet-A      5.0500 eV  245.51 nm  f=0.0000  <S**2>=2.000
      1 -> 3         0.70711
`;
  const parsedGauss = parseGaussianLog(gauss5050, '5050.log').excitedStates;
  assert.equal(formatExcitedStateTag(parsedGauss[0]), 'T1');
  assert.equal(formatExcitedStateTag(parsedGauss[1]), 'S2');
  assert.equal(formatExcitedStateTag(parsedGauss[2]), 'T3');

  // 4. >512 transition lines are NOT truncated in ORCA or Gaussian
  const orca540 = `
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H   0.000000   0.000000   0.000000
  H   0.000000   0.000000   0.740000
TD-DFT/TDA EXCITED STATES (SINGLETS)
STATE  1:  E=   0.200000 au      5.442 eV    43893.5 cm**-1 <S**2> =   0.000000
${Array.from({ length: 540 }, (_, k) => `  ${k}a -> ${k + 540}a  :   0.001800 (c=  0.04242641)`).join('\n')}
`;
  assert.equal(parseOrcaOut(orca540, 'o540.out').excitedStates[0].transitions?.length, 540);

  const gauss540 = `
                          Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000    0.000000
      2          1           0        0.000000    0.000000    0.740000
 ---------------------------------------------------------------------
 Excited State   1:      Singlet-A      4.2000 eV  295.20 nm  f=0.1000  <S**2>=0.000
${Array.from({ length: 540 }, (_, k) => `     ${k + 1} ->${k + 541}         0.02000`).join('\n')}
`;
  assert.equal(parseGaussianLog(gauss540, 'g540.log').excitedStates[0].transitions?.length, 540);

  // 5. Honest fallbackReason when Löwdin S^(1/2) is unavailable
  const noAtomsPrep = prepareTheodoreMoVectors(basis3, undefined);
  assert.equal(noAtomsPrep.method, 'c2');
  assert.equal(noAtomsPrep.fallbackReason, 'no-atoms');

  const hugeBasis = {
    shells: Array.from({ length: MAX_LOWDIN_AO + 1 }, () => ({
      atomIndex: 0,
      type: 'S' as const,
      primitives: [{ alpha: 1.0, coeff: 1.0 }],
    })),
    mos: [{ index: 1, energyHa: -0.5, occ: 2, coeffs: new Array(MAX_LOWDIN_AO + 1).fill(0.01) }],
  };
  const limitPrep = prepareTheodoreMoVectors(hugeBasis, [{ element: 'H', x: 0, y: 0, z: 0 }]);
  assert.equal(limitPrep.method, 'c2');
  assert.equal(limitPrep.fallbackReason, 'ao-limit');
});

test('Isosurface audit: Jacobian world-space normals on left-handed/skewed/anisotropic cubes, full 96^3/128^3 resolution, boundary slice, and NaN safety', () => {
  const makeGaussCube = (
    nx: number,
    ny: number,
    nz: number,
    ax: [number, number, number],
    ay: [number, number, number],
    az: [number, number, number],
    origin: [number, number, number],
    sign = 1,
  ) => {
    const data = new Float32Array(nx * ny * nz);
    for (let i = 0; i < nx; i += 1) {
      for (let j = 0; j < ny; j += 1) {
        for (let k = 0; k < nz; k += 1) {
          const x = origin[0] + i * ax[0] + j * ay[0] + k * az[0];
          const y = origin[1] + i * ax[1] + j * ay[1] + k * az[1];
          const z = origin[2] + i * ax[2] + j * ay[2] + k * az[2];
          data[(i * ny + j) * nz + k] = sign * Math.exp(-(x * x + y * y + z * z));
        }
      }
    }
    return { title: 'gauss', atoms: [], nx, ny, nz, origin, ax, ay, az, data, maxAbs: 1, hasNegative: sign < 0 };
  };

  const checkOrientation = (cube: ReturnType<typeof makeGaussCube>, label: string, sign: 1 | -1 = 1) => {
    const m = extractIsosurfaceMesh(cube, 0.35, sign);
    assert.ok(m.vertexCount > 500, `${label}: expected non-empty mesh`);
    let badTri = 0;
    const tris = m.vertexCount / 3;
    for (let t = 0; t < tris; t += 1) {
      const i = t * 9;
      const ax = m.positions[i], ay = m.positions[i + 1], az = m.positions[i + 2];
      const bx = m.positions[i + 3], by = m.positions[i + 4], bz = m.positions[i + 5];
      const cx = m.positions[i + 6], cy = m.positions[i + 7], cz = m.positions[i + 8];
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const fx = e1y * e2z - e1z * e2y;
      const fy = e1z * e2x - e1x * e2z;
      const fz = e1x * e2y - e1y * e2x;
      const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
      if (fx * mx + fy * my + fz * mz < 0) badTri += 1;
    }
    let flippedNorm = 0;
    for (let v = 0; v < m.vertexCount; v += 1) {
      const px = m.positions[v * 3], py = m.positions[v * 3 + 1], pz = m.positions[v * 3 + 2];
      const nx = m.normals[v * 3], ny = m.normals[v * 3 + 1], nz = m.normals[v * 3 + 2];
      assert.ok(Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz));
      assert.ok(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz));
      if (px * nx + py * ny + pz * nz < 0) flippedNorm += 1;
    }
    assert.equal(badTri, 0, `${label}: expected 0 inverted triangles, got ${badTri}/${tris}`);
    assert.equal(flippedNorm, 0, `${label}: expected 0 flipped normals, got ${flippedNorm}/${m.vertexCount}`);
  };

  checkOrientation(makeGaussCube(24, 24, 24, [0.2, 0, 0], [0, 0.2, 0], [0, 0, 0.2], [-2.3, -2.3, -2.3], 1), 'isotropic +1', 1);
  checkOrientation(makeGaussCube(24, 24, 24, [0.2, 0, 0], [0, 0.2, 0], [0, 0, 0.2], [-2.3, -2.3, -2.3], -1), 'isotropic -1', -1);
  checkOrientation(makeGaussCube(24, 24, 24, [-0.2, 0, 0], [0, 0.2, 0], [0, 0, 0.2], [2.3, -2.3, -2.3], 1), 'left-handed');
  checkOrientation(makeGaussCube(16, 32, 32, [0.36, 0, 0], [0, 0.12, 0], [0, 0, 0.12], [-2.7, -1.86, -1.86], 1), 'anisotropic 3:1:1');
  checkOrientation(makeGaussCube(24, 24, 24, [0.2, 0, 0], [0.15, 0.12, 0], [0, 0.1, 0.16], [-4.0, -2.6, -1.9], 1), 'skewed non-ortho');

  // NaN voxel inside a crossing cell must be skipped without producing any NaN vertex/normal
  const nanCube = makeGaussCube(16, 16, 16, [0.25, 0, 0], [0, 0.25, 0], [0, 0, 0.25], [-1.8, -1.8, -1.8], 1);
  nanCube.data[(8 * 16 + 8) * 16 + 11] = Number.NaN;
  const nanMesh = extractIsosurfaceMesh(nanCube, 0.35, 1);
  assert.ok(nanMesh.vertexCount > 100);
  for (let i = 0; i < nanMesh.positions.length; i += 1) {
    assert.ok(Number.isFinite(nanMesh.positions[i]));
    assert.ok(Number.isFinite(nanMesh.normals[i]));
  }

  // Full 64^3 -> 96^3 -> 128^3 ELF isosurface resolution must increase strictly (no silent downsampling)
  const w = createWaterElfDemo();
  const c64 = evaluateElfGrid(w.orbitalBasis!, w.frames[0].atoms, 64);
  const c96 = evaluateElfGrid(w.orbitalBasis!, w.frames[0].atoms, 96);
  const c128 = evaluateElfGrid(w.orbitalBasis!, w.frames[0].atoms, 128);
  const t64 = extractIsosurfaceMesh(c64, 0.80, 1, 'basins').vertexCount / 3;
  const t96 = extractIsosurfaceMesh(c96, 0.80, 1, 'basins').vertexCount / 3;
  const t128 = extractIsosurfaceMesh(c128, 0.80, 1, 'basins').vertexCount / 3;
  assert.ok(t96 > t64 * 1.5, `Expected 96^3 (${t96} tris) > 1.5x 64^3 (${t64} tris)`);
  assert.ok(t128 > t96 * 1.5, `Expected 128^3 (${t128} tris) > 1.5x 96^3 (${t96} tris)`);
});

test('HOMO-LUMO audit: UHF frontier detection never crosses spin channels in FCHK/Molden and H2O HOMO/LUMO integrate to 1', () => {
  const HARTREE_EV = 27.211386245988;
  const BOHR_PER_ANG = 1 / 0.529177210903;

  // 1) Pure helper: closed-shell RHF
  const rhfFrontier = computeFrontierOrbitals([
    { index: 1, energyHa: -0.5, occ: 2, coeffs: [1] },
    { index: 2, energyHa: -0.3, occ: 2, coeffs: [1] },
    { index: 3, energyHa: 0.2, occ: 0, coeffs: [1] },
  ]);
  assert.equal(rhfFrontier.hasBeta, false);
  assert.equal(rhfFrontier.homoIndex, 1);
  assert.equal(rhfFrontier.lumoIndex, 2);

  // 2) Pure helper: UHF with Alpha virtuals
  const uhfFrontier = computeFrontierOrbitals([
    { index: 1, energyHa: -0.5, occ: 1, spin: 'Alpha', coeffs: [1] },
    { index: 2, energyHa: 0.15, occ: 0, spin: 'Alpha', coeffs: [1] },
    { index: 3, energyHa: -0.4, occ: 1, spin: 'Beta', coeffs: [1] },
    { index: 4, energyHa: 0.3, occ: 0, spin: 'Beta', coeffs: [1] },
  ]);
  assert.equal(uhfFrontier.hasBeta, true);
  assert.equal(uhfFrontier.homoAlphaIndex, 0);
  assert.equal(uhfFrontier.lumoAlphaIndex, 1);
  assert.equal(uhfFrontier.homoBetaIndex, 2);
  assert.equal(uhfFrontier.lumoBetaIndex, 3);
  assert.equal(uhfFrontier.homoIndex, 0);
  assert.equal(uhfFrontier.lumoIndex, 1);

  // 3) Pure helper: UHF where Alpha has no virtuals (must NOT grab HOMOβ as LUMO)
  const uhfNoAlphaVirt = computeFrontierOrbitals([
    { index: 1, energyHa: -0.5, occ: 1, spin: 'Alpha', coeffs: [1] },
    { index: 2, energyHa: -0.1, occ: 1, spin: 'Alpha', coeffs: [1] },
    { index: 3, energyHa: -0.4, occ: 1, spin: 'Beta', coeffs: [1] },
    { index: 4, energyHa: 0.2, occ: 0, spin: 'Beta', coeffs: [1] },
  ]);
  assert.equal(uhfNoAlphaVirt.homoAlphaIndex, 1);
  assert.equal(uhfNoAlphaVirt.lumoAlphaIndex, undefined);
  assert.equal(uhfNoAlphaVirt.homoIndex, 1);
  assert.equal(uhfNoAlphaVirt.lumoIndex, undefined);
  assert.equal(uhfNoAlphaVirt.homoBetaIndex, 2);
  assert.equal(uhfNoAlphaVirt.lumoBetaIndex, 3);

  // 4) Pure helper: Beta-only occupied fallback
  const betaOnlyFrontier = computeFrontierOrbitals([
    { index: 1, energyHa: 0.1, occ: 0, spin: 'Alpha', coeffs: [1] },
    { index: 2, energyHa: -0.4, occ: 1, spin: 'Beta', coeffs: [1] },
    { index: 3, energyHa: 0.25, occ: 0, spin: 'Beta', coeffs: [1] },
  ]);
  assert.equal(betaOnlyFrontier.homoAlphaIndex, undefined);
  assert.equal(betaOnlyFrontier.homoIndex, 1);
  assert.equal(betaOnlyFrontier.lumoIndex, 2);

  // 5) parseFchk: minimal UHF with nAlpha === nAlphaMo (no Alpha virtuals)
  const fchkUhf = [
    'Minimal UHF no alpha virtual',
    'SP        UHF                                                       STO-3G',
    'Number of atoms                            I                2',
    'Number of electrons                        I                3',
    'Number of alpha electrons                  I                2',
    'Number of beta electrons                   I                1',
    'Number of basis functions                  I                2',
    'Atomic numbers                             I   N=           2',
    '            1            1',
    'Current cartesian coordinates              R   N=           6',
    '  0.00000000E+00  0.00000000E+00  0.00000000E+00  1.40000000E+00  0.00000000E+00',
    '  0.00000000E+00',
    'Shell types                                I   N=           2',
    '            0            0',
    'Number of primitives per shell             I   N=           2',
    '            1            1',
    'Shell to atom map                          I   N=           2',
    '            1            2',
    'Primitive exponents                        R   N=           2',
    '  1.00000000E+00  1.00000000E+00',
    'Contraction coefficients                   R   N=           2',
    '  1.00000000E+00  1.00000000E+00',
    'Alpha Orbital Energies                     R   N=           2',
    ' -5.00000000E-01 -1.00000000E-01',
    'Beta Orbital Energies                      R   N=           2',
    ' -4.00000000E-01  2.00000000E-01',
    'Alpha MO coefficients                      R   N=           4',
    '  1.00000000E+00  0.00000000E+00  0.00000000E+00  1.00000000E+00',
    'Beta MO coefficients                       R   N=           4',
    '  1.00000000E+00  0.00000000E+00  0.00000000E+00  1.00000000E+00',
    'Total Energy                               R    -1.00000000E+00',
  ].join('\n');
  const fchkDs = parseFchk(fchkUhf, 'uhf_no_alpha_virt.fchk');
  assert.equal(fchkDs.orbitalBasis?.homoIndex, 1);
  assert.ok(fchkDs.summary.homoEv !== undefined);
  assert.ok(Math.abs(fchkDs.summary.homoEv - (-0.1 * HARTREE_EV)) < 1e-3);
  assert.equal(fchkDs.summary.lumoEv, undefined);
  assert.equal(fchkDs.summary.homoLumoGapEv, undefined);

  // 6) parseMolden: UHF [α_occ, α_virt, β_occ, β_virt] must open HOMOα and compute Alpha gap
  const moldenUhf = [
    '[Molden Format]',
    '[Atoms] AU',
    'H 1 1 0.0 0.0 0.0',
    'H 2 1 1.4 0.0 0.0',
    '[GTO]',
    '1 0',
    's 1 1.0',
    '  1.0 1.0',
    '',
    '2 0',
    's 1 1.0',
    '  1.0 1.0',
    '',
    '[MO]',
    'Sym= A',
    'Ene= -0.50',
    'Spin= Alpha',
    'Occup= 1.0',
    '1 1.0',
    '2 0.0',
    'Sym= A',
    'Ene= 0.15',
    'Spin= Alpha',
    'Occup= 0.0',
    '1 0.0',
    '2 1.0',
    'Sym= A',
    'Ene= -0.40',
    'Spin= Beta',
    'Occup= 1.0',
    '1 1.0',
    '2 0.0',
    'Sym= A',
    'Ene= 0.30',
    'Spin= Beta',
    'Occup= 0.0',
    '1 0.0',
    '2 1.0',
  ].join('\n');
  const moldenDs = parseMolden(moldenUhf, 'uhf_order.molden');
  assert.equal(moldenDs.orbitalBasis?.homoIndex, 0);
  assert.ok(moldenDs.cube?.title.startsWith('HOMOα'), `Expected cube title to start with HOMOα, got ${moldenDs.cube?.title}`);
  assert.ok(moldenDs.summary.homoEv !== undefined && Math.abs(moldenDs.summary.homoEv - (-0.5 * HARTREE_EV)) < 1e-3);
  assert.ok(moldenDs.summary.lumoEv !== undefined && Math.abs(moldenDs.summary.lumoEv - (0.15 * HARTREE_EV)) < 1e-3);
  assert.ok(
    moldenDs.summary.homoLumoGapEv !== undefined &&
      Math.abs(moldenDs.summary.homoLumoGapEv - (0.65 * HARTREE_EV)) < 1e-3,
  );

  // 7) H2O RHF/6-31G(d,p) HOMO and LUMO normalization & boundary decay at 48^3
  const w = createWaterElfDemo();
  const homoIdx = w.orbitalBasis!.homoIndex!;
  for (const idx of [homoIdx, homoIdx + 1]) {
    const cube = evaluateMoGrid(w.orbitalBasis!, w.frames[0].atoms, idx, 48);
    const det =
      cube.ax[0] * (cube.ay[1] * cube.az[2] - cube.ay[2] * cube.az[1]) -
      cube.ax[1] * (cube.ay[0] * cube.az[2] - cube.ay[2] * cube.az[0]) +
      cube.ax[2] * (cube.ay[0] * cube.az[1] - cube.ay[1] * cube.az[0]);
    const dvBohr = Math.abs(det) * BOHR_PER_ANG ** 3;
    let norm = 0;
    let bMax = 0;
    for (let i = 0; i < cube.nx; i += 1) {
      for (let j = 0; j < cube.ny; j += 1) {
        for (let k = 0; k < cube.nz; k += 1) {
          const val = cube.data[(i * cube.ny + j) * cube.nz + k];
          norm += val * val * dvBohr;
          if (i === 0 || i === cube.nx - 1 || j === 0 || j === cube.ny - 1 || k === 0 || k === cube.nz - 1) {
            bMax = Math.max(bMax, Math.abs(val));
          }
        }
      }
    }
    assert.ok(norm >= 0.99 && norm <= 1.01, `MO ${idx} norm ${norm.toFixed(4)} outside [0.99, 1.01]`);
    assert.ok(bMax < 0.005, `MO ${idx} boundary max ${bMax.toFixed(5)} >= 0.005`);
  }
});

test('regression: elfBasins 4f/5f/post-actinide ECP radii, H-fragment rootOwner separation, and external core rootIds', () => {
  // 1) 4f/5f and post-actinide nominalOuterValenceElectrons via elfCoreRadiusAng
  assert.ok(elfCoreRadiusAng(79, 19) > 0, 'Au def2-ECP (Z_eff=19, 5s5p semi-core) must retain core radius');
  assert.equal(elfCoreRadiusAng(79, 11), 0, 'Au large-core ECP68 (Z_eff=11, 5d10 6s1) must have no core basin');
  assert.ok(elfCoreRadiusAng(72, 12) > 0, 'Hf def2-ECP (Z_eff=12) must retain semi-core radius');
  assert.equal(elfCoreRadiusAng(72, 4), 0, 'Hf valence-only ECP (Z_eff=4) must have no core basin');
  assert.ok(elfCoreRadiusAng(92, 32) > 0, 'U small-core ECP60 (Z_eff=32) must retain semi-core radius');
  assert.equal(elfCoreRadiusAng(92, 6), 0, 'U valence-only ECP (Z_eff=6) must have no core basin');
  assert.ok(elfCoreRadiusAng(104, 12) > 0, 'Rf (post-actinide 6d) small-core ECP (Z_eff=12) must retain semi-core radius');
  assert.equal(elfCoreRadiusAng(104, 4), 0, 'Rf valence-only ECP (Z_eff=4) must have no core basin');
  assert.ok(elfCoreRadiusAng(118, 18) > 0, 'Og (post-actinide 7p) small-core ECP (Z_eff=18) must retain semi-core radius');
  assert.equal(elfCoreRadiusAng(118, 8), 0, 'Og valence-only ECP (Z_eff=8) must have no core basin');

  // 2) Two separate unbonded H fragments (z <= 1) with a shallow saddle (Δη = 0.008 < sameOwnerFarTol=0.012)
  // Previously both got rootOwner = -1 -> sameOwner=true -> erroneously merged into 1 lone basin.
  const hAtoms = [
    { element: 'H', x: -0.9, y: 0, z: 0 },
    { element: 'H', x: 0.9, y: 0, z: 0 },
  ];
  const nx = 19;
  const ny = 5;
  const nz = 5;
  const elfData = new Float32Array(nx * ny * nz);
  for (let ix = 0; ix < nx; ix += 1) {
    const x = -1.8 + ix * 0.2;
    for (let iy = 0; iy < ny; iy += 1) {
      const y = -0.4 + iy * 0.2;
      for (let iz = 0; iz < nz; iz += 1) {
        const z = -0.4 + iz * 0.2;
        const r1 = Math.hypot(x + 0.9, y, z);
        const r2 = Math.hypot(x - 0.9, y, z);
        // Two peaks at x=-0.9 and x=+0.9 (~0.92) with a bridge saddle at x=0 (~0.912)
        const dxEdge = Math.max(0, Math.abs(x) - 0.9);
        const base = 0.912 * Math.exp(-(y * y + z * z) / 0.12) * Math.exp(-(dxEdge * dxEdge) / 0.15);
        const bump = 0.01 * (Math.exp(-(r1 * r1) / 0.08) + Math.exp(-(r2 * r2) / 0.08));
        elfData[(ix * ny + iy) * nz + iz] = Math.min(1, base + bump);
      }
    }
  }
  const hCube = {
    nx,
    ny,
    nz,
    origin: [-1.8, -0.4, -0.4] as [number, number, number],
    ax: [0.2, 0, 0] as [number, number, number],
    ay: [0, 0.2, 0] as [number, number, number],
    az: [0, 0, 0.2] as [number, number, number],
    data: elfData,
  };
  const hRes = classifyElfBasinsWithCounts(hAtoms, hCube);
  assert.equal(hRes.counts.lone, 2, 'Two distinct H fragments must not merge via z <= 1 rootOwner fallback');

  // 3) External .cube core breakdown preserves distinct rootIds on the same heavy atom (e.g., K and L shells)
  const arAtoms = [{ element: 'Ar', x: 0, y: 0, z: 0 }];
  const gN = 5;
  const extElf = new Float32Array(gN * gN * gN).fill(0.05);
  const extBasin = new Float32Array(gN * gN * gN).fill(0);
  const extRho = new Float32Array(gN * gN * gN).fill(0.01);
  const gIdx = (i: number, j: number, k: number) => (i * gN + j) * gN + k;
  // Core basin ID 1 at nucleus (K-shell) and ID 2 in adjacent shell voxel (L-shell)
  extElf[gIdx(2, 2, 2)] = 0.98;
  extBasin[gIdx(2, 2, 2)] = 1;
  extRho[gIdx(2, 2, 2)] = 5.0;
  extElf[gIdx(2, 2, 3)] = 0.92;
  extBasin[gIdx(2, 2, 3)] = 2;
  extRho[gIdx(2, 2, 3)] = 3.0;
  const makeVol = (data: Float32Array, kind: 'elf' | 'cube') => ({
    title: 'Ar',
    atoms: arAtoms,
    nx: gN,
    ny: gN,
    nz: gN,
    origin: [-0.4, -0.4, -0.4] as [number, number, number],
    ax: [0.2, 0, 0] as [number, number, number],
    ay: [0, 0.2, 0] as [number, number, number],
    az: [0, 0, 0.2] as [number, number, number],
    data,
    maxAbs: 1,
    hasNegative: false,
    kind,
  });
  const elfVol = makeVol(extElf, 'elf');
  const basinVol = makeVol(extBasin, 'cube');
  const mappedBasins = new Uint8Array(gN * gN * gN);
  mappedBasins[gIdx(2, 2, 2)] = ELF_BASIN_CORE;
  mappedBasins[gIdx(2, 2, 3)] = ELF_BASIN_CORE;
  const extSummary = summarizeExternalElfBasinCube(arAtoms, elfVol, basinVol, mappedBasins, extRho);
  assert.equal(extSummary.core.count, 2);
  const coreBasins = (extSummary.basins ?? []).filter((b) => b.kind === 'core');
  assert.equal(coreBasins.length, 2, 'External .cube core breakdown must preserve distinct core rootIds');
});

test('regression: cubeParser preserves effectiveZ and exports effectiveZ ?? zNum instead of Mulliken charge', () => {
  const cubeText = [
    'ECP Cube Test',
    'Au with def2-ECP and all-electron C',
    '   3    0.0    0.0    0.0',
    '   2    0.5    0.0    0.0',
    '   2    0.0    0.5    0.0',
    '   2    0.0    0.0    0.5',
    '  79   19.000000    0.0    0.0    0.0',
    '   6    6.000000    2.0    0.0    0.0',
    '   8    0.000000    4.0    0.0    0.0',
    '0.1 -0.1 0.2 -0.2 0.3 -0.3',
    '0.4 -0.4',
  ].join('\n');

  const parsed = parseCubeVolume(cubeText, 'au_ecp.cube');
  assert.equal(parsed.atoms[0].element, 'Au');
  assert.equal(parsed.atoms[0].effectiveZ, 19);
  assert.equal(parsed.atoms[1].element, 'C');
  assert.equal(parsed.atoms[1].effectiveZ, undefined);
  assert.equal(parsed.atoms[2].element, 'O');
  assert.equal(parsed.atoms[2].effectiveZ, undefined, 'Placeholder 0.0 nuclear charge must not set effectiveZ=0');

  // Attach Mulliken partial charges and ensure formatCubeFile exports effectiveZ ?? zNum, NOT charge
  parsed.atoms[0].charge = 0.35;
  parsed.atoms[1].charge = -0.25;
  parsed.atoms[2].charge = -0.65;
  const exported = formatCubeFile(parsed);
  const expLines = exported.split('\n');
  const auCols = expLines[6].trim().split(/\s+/).map(Number);
  const cCols = expLines[7].trim().split(/\s+/).map(Number);
  const oCols = expLines[8].trim().split(/\s+/).map(Number);
  assert.equal(auCols[0], 79);
  assert.ok(Math.abs(auCols[1] - 19) < 1e-6, `Expected Au nuclear charge 19, got ${auCols[1]}`);
  assert.equal(cCols[0], 6);
  assert.ok(Math.abs(cCols[1] - 6) < 1e-6, `Expected C nuclear charge 6 (not Mulliken -0.25), got ${cCols[1]}`);
  assert.equal(oCols[0], 8);
  assert.ok(Math.abs(oCols[1] - 8) < 1e-6, `Expected O nuclear charge 8 (not Mulliken -0.65), got ${oCols[1]}`);

  // Round-trip preserves effectiveZ
  const reparsed = parseCubeVolume(exported, 'au_ecp_rt.cube');
  assert.equal(reparsed.atoms[0].effectiveZ, 19);
  assert.equal(reparsed.atoms[1].effectiveZ, undefined);
  assert.equal(reparsed.atoms[2].effectiveZ, undefined);
});

test('regression: LogAnalysisView preserves effectiveZ in XYZ edits and separates entropyCalMolK units', () => {
  // 1) buildAtomsFromXyzDraft preserves effectiveZ when element is unchanged, drops if element changes
  const atoms = buildAtomsFromXyzDraft([
    { element: 'Au', originalElement: 'Au', x: '0.1', y: '0.2', z: '0.3', charge: 0.2, effectiveZ: 19 },
    { element: 'C', originalElement: 'Au', x: '1.0', y: '0.0', z: '0.0', effectiveZ: 19 },
  ]);
  assert.ok(atoms);
  assert.equal(atoms!.length, 2);
  assert.equal(atoms![0].effectiveZ, 19, 'effectiveZ must be preserved when editing coordinates');
  assert.equal(atoms![0].charge, 0.2);
  assert.equal(atoms![1].element, 'C');
  assert.equal(atoms![1].effectiveZ, undefined, 'effectiveZ must be cleared if element symbol changes');

  // 2) buildThermoTableExportSpec places entropyCalMolK in its own cal/(mol·K) column, not kcal/mol
  const withEntropy = buildThermoTableExportSpec(
    {
      name: 'water.log',
      summary: {
        scfEnergy: -76.42,
        gibbsFreeEnergy: -76.418,
        entropyCalMolK: 45.12,
        temperatureK: 298.15,
      },
    },
    'en',
    'water',
  );
  assert.deepEqual(
    withEntropy.spec.columns.map((c) => c.key),
    ['prop', 'ha', 'kcal', 'entropy'],
  );
  assert.equal(withEntropy.spec.columns[3].label, 'cal/(mol·K)');
  assert.deepEqual(withEntropy.csvHeaders, ['Property', 'Hartree', 'kcal_mol', 'cal_mol_K']);
  const entropyRow = withEntropy.spec.rows[withEntropy.spec.rows.length - 1];
  assert.equal(entropyRow[1], '', 'Entropy row Hartree cell must be empty');
  assert.equal(entropyRow[2], '', 'Entropy row kcal/mol cell must be empty');
  assert.equal(entropyRow[3], 45.12, 'Entropy value must reside in dedicated cal/(mol·K) column');
  assert.equal(withEntropy.spec.rows[0][3], '', 'Energy rows must leave cal/(mol·K) column empty');

  // Without entropy, keeps 3 columns
  const noEntropy = buildThermoTableExportSpec(
    {
      name: 'water.log',
      summary: { scfEnergy: -76.42 },
    },
    'en',
    'water',
  );
  assert.deepEqual(
    noEntropy.spec.columns.map((c) => c.key),
    ['prop', 'ha', 'kcal'],
  );
});

test('regression: fchkParser delimits headers after 2 title lines and rejects misaligned orbitalBasis', () => {
  const fchk = [
    'Charge                                     I               99',
    'Number of atoms                            I               99',
    'Charge extra                               I                5',
    'Number of atoms                            I                1',
    'Charge                                     I                0',
    'Multiplicity                               I                1',
    'Number of alpha electrons                  I                1',
    'Number of beta electrons                   I                1',
    'Number of basis functions                  I                3',
    'Total Energy                               R     -1.100000000000000E+00',
    'Atomic numbers                             I   N=           1',
    '           1',
    'Current cartesian coordinates              R   N=           3',
    '  0.00000000E+00  0.00000000E+00  0.00000000E+00',
    'Shell types                                I   N=           1',
    '           0',
    'Number of primitives per shell             I   N=           1',
    '           1',
    'Shell to atom map                          I   N=           1',
    '           1',
    'Primitive exponents                        R   N=           1',
    '  1.00000000E+00',
    'Contraction coefficients                   R   N=           1',
    '  1.00000000E+00',
    'Alpha Orbital Energies                     R   N=           1',
    ' -5.00000000E-01',
    'Alpha MO coefficients                      R   N=           3',
    '  1.00000000E+00  0.00000000E+00  0.00000000E+00',
  ].join('\n');

  const ds = parseFchk(fchk, 'misaligned.fchk');
  assert.equal(ds.frames[0].atoms.length, 1);
  assert.equal(ds.summary.charge, 0, 'Must ignore title lines and prefix-colliding headers');
  assert.equal(ds.orbitalBasis, undefined, 'Must not return misaligned orbitalBasis when nBasis != countBasisFunctions');
  assert.equal(ds.cube, undefined);
});

test('regression: moldenParser handles blankless [GTO], sparse/empty [MO], and [10F] before [5D]', () => {
  const molden = [
    '[Molden Format]',
    '[10F]',
    '[5D]',
    '[Atoms] Angs',
    'H 1 1 0.0 0.0 0.0',
    'H 2 1 0.0 0.0 0.74',
    '[GTO]',
    '1 0',
    's 1 1.0',
    '  1.0 1.0',
    'f 1 1.0',
    '  0.8 1.0',
    '2 0',
    's 1 1.0',
    '  1.0 1.0',
    '[MO]',
    'Sym= 1a',
    'Ene= -1.0',
    'Spin= Alpha',
    'Occup= 2.0',
    'Sym= 2a',
    'Ene= -0.5',
    'Spin= Alpha',
    'Occup= 2.0',
    '  1 0.7071',
  ].join('\n');

  const ds = parseMolden(molden, 'test.molden');
  assert.ok(ds.orbitalBasis);
  assert.equal(ds.orbitalBasis!.shells.length, 3, 'Must split [GTO] atoms without blank lines');
  assert.equal(ds.orbitalBasis!.shells[2].atomIndex, 1, 'Atom 2 shell must keep atomIndex 1');
  assert.equal(ds.orbitalBasis!.shells[1].isSpherical, false, '[10F] before [5D] must keep Cartesian 10F');
  assert.equal(countBasisFunctions(ds.orbitalBasis!), 12, '1S + 10F + 1S = 12 basis functions');
  assert.equal(ds.orbitalBasis!.mos.length, 2, 'Empty-coeff MO must not merge into next MO');
  assert.equal(ds.orbitalBasis!.mos[0].label, '1a');
  assert.equal(ds.orbitalBasis!.mos[1].label, '2a');
  assert.equal(ds.orbitalBasis!.mos[1].coeffs.length, 12, 'Sparse MO must be padded to nBf, not truncated by maxIdx');
});

test('regression: gaussianParser preserves long TS route, resets multi-step modes, keeps Beta channels, and separates orientations', () => {
  const log = `
 #p wB97XD/def2-TZVP empiricaldispersion=gd3bj scrf=(smd,solvent=acetonitrile) opt=(ts,calcfc,noeigen) freq
 ----------------------------------------------------------------------
                         Input orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000    0.000000
      2          1           0        0.000000    0.000000    0.900000
 ---------------------------------------------------------------------
                         Standard orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000    0.000000
      2          1           0        0.000000    0.000000    0.900000
 ---------------------------------------------------------------------
 SCF Done:  E(UwB97XD) =  -1.100000     A.U. after   6 cycles
                         Input orientation:
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          1           0        0.000000    0.000000    0.000000
      2          1           0        0.000000    0.000000    0.740000
 ---------------------------------------------------------------------
 SCF Done:  E(UwB97XD) =  -1.150000     A.U. after   5 cycles
 Alpha  occ. eigenvalues --   -0.50000
 Alpha virt. eigenvalues --    0.30000
  Beta  occ. eigenvalues --   -0.40000
  Beta virt. eigenvalues --    0.10000
 Harmonic frequencies (cm**-1), IR intensities (KM/Mole):
                      1
                      A
 Frequencies --   -500.0000
 IR Inten    --     10.0000
  Atom  AN      X      Y      Z
     1   1     0.00   0.00   0.50
     2   1     0.00   0.00  -0.50
 Harmonic frequencies (cm**-1), IR intensities (KM/Mole):
                      1
                      A
 Frequencies --   -320.0000
 IR Inten    --     12.0000
  Atom  AN      X      Y      Z
     1   1     0.00   0.00   0.50
     2   1     0.00   0.00  -0.50
 Excited State   1:      Triplet-A      3.5000 eV  354.24 nm  f=0.0000
      1B -> 2B         0.70000
`.trim();

  const ds = parseGaussianLog(log, 'ts_open.log');
  assert.equal(ds.frames.length, 2, 'Must select consistent Input orientation with both steps');
  assert.equal(ds.frames[0].energy, -1.1);
  assert.equal(ds.frames[1].energy, -1.15);
  assert.equal(ds.modes.length, 1, 'Multi-step frequency blocks must reset previous modes');
  assert.equal(ds.modes[0].frequency, -320);
  assert.ok(
    !(ds.summary.diagnostics ?? []).some((d) => d.code === 'IMAGINARY_MODES'),
    'Long route with opt=(ts,...) beyond 72 chars must be detected as TS job',
  );
  // Global HOMO = max(-0.50, -0.40) = -0.40 Ha; LUMO = min(0.30, 0.10) = 0.10 Ha -> gap = 0.50 Ha
  assert.ok(Math.abs((ds.summary.homoLumoGapEv ?? 0) - 0.5 * HARTREE_TO_EV) < 1e-3);
  assert.equal(ds.excitedStates[0]?.transitions?.[0]?.spin, 'Beta');
});

test('regression: orcaParser parses SPIN DOWN, isolates SOC from spin-free, clears irByMode, and keeps RPA weight signs', () => {
  const out = `
|  1> ! UKS B3LYP def2-SVP TDDFT
---------------------------------
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H      0.000000    0.000000    0.000000
  H      0.000000    0.000000    0.740000
FINAL SINGLE POINT ENERGY     -1.150000000
ORBITAL ENERGIES
----------------
SPIN UP ORBITALS
  NO   OCC          E(Eh)            E(eV)
   0   1.0000      -0.500000       -13.6057
   1   0.0000       0.300000         8.1634

SPIN DOWN ORBITALS
  NO   OCC          E(Eh)            E(eV)
   0   1.0000      -0.400000       -10.8846
   1   0.0000       0.100000         2.7211

VIBRATIONAL FREQUENCIES
-----------------------
   0:      1500.00 cm**-1
IR SPECTRUM
-----------
   0:   1500.00    0.001000    99.90   0.000100
VIBRATIONAL FREQUENCIES
-----------------------
   0:      1600.00 cm**-1
IR SPECTRUM
-----------
   1:   1600.00    0.001000    12.30   0.000100

TD-DFT/TDA EXCITED STATES (SINGLETS)
STATE  1:  E=   0.200000 au      5.442 eV    43895.0 cm**-1
     0a ->   1a  :     0.980000
     0a <-   1a  :    -0.020000

ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS
   1   43895.0   227.8   0.150000

SOC CORRECTED ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS
   1   43100.0   232.0   0.001000
`.trim();

  const ds = parseOrcaOut(out, 'open_soc.out');
  assert.ok(Math.abs((ds.summary.homoEv ?? 0) + 10.8846) < 1e-3, 'Must include SPIN DOWN HOMO');
  assert.ok(Math.abs((ds.summary.lumoEv ?? 0) - 2.7211) < 1e-3, 'Must include SPIN DOWN LUMO');
  assert.equal(ds.modes[0].irIntensity, 0, 'irByMode must be cleared between IR SPECTRUM blocks');
  assert.equal(ds.excitedStates.length, 1);
  assert.equal(ds.excitedStates[0].oscillatorStrength, 0.15, 'SOC table must not overwrite spin-free spectrum');
  assert.ok(
    Math.abs((ds.excitedStates[0].transitions?.[0]?.weight ?? 0) - 0.96) < 1e-6,
    'Signed RPA weights (0.98 + -0.02 = 0.96) must preserve sign',
  );
});

test('regression: thermochemistry excludes imaginary states, avoids partial deltaGHa on E fallback, and checks log temperatureK', () => {
  const makeDs = (
    name: string,
    scf: number,
    g: number | undefined,
    imag: number,
    tempK?: number,
  ) => ({
    id: name,
    name,
    dataset: {
      id: name,
      name,
      source: 'gaussian' as const,
      frames: [{ atoms: [{ element: 'H', x: 0, y: 0, z: 0 }] }],
      modes: imag > 0 ? [{ index: 1, frequency: -250, irIntensity: 10, displacements: [] }] : [],
      excitedStates: [],
      summary: {
        formula: 'H',
        method: 'B3LYP/6-31G(d)',
        scfEnergy: scf,
        gibbsFreeEnergy: g,
        imaginaryCount: imag,
        temperatureK: tempK,
      },
    },
  });

  // 1) Imaginary state excluded from equilibrium Boltzmann populations
  const rowsImag = computeBoltzmannComparison(
    [
      makeDs('minA', -10.0, -9.95, 0, 350),
      makeDs('ts', -9.99, -9.94, 1, 350),
      makeDs('minB', -10.0, -9.95, 0, 350),
    ],
    298.15,
  );
  assert.equal(rowsImag[1].excludedFromEquilibrium, true);
  assert.equal(rowsImag[1].boltzmannPct, undefined, 'TS with imaginaryCount > 0 must be excluded from equilibrium population');
  assert.ok(Math.abs((rowsImag[0].boltzmannPct ?? 0) - 50) < 1e-3);
  assert.ok(Math.abs((rowsImag[2].boltzmannPct ?? 0) - 50) < 1e-3);
  const warns = analyzeBoltzmannWarnings(rowsImag, 298.15);
  assert.ok(warns.some((w) => w.code === 'imaginary-excluded'));
  assert.ok(warns.some((w) => w.code === 'gibbs-temp-mismatch'), 'Must warn when log G temperature (350 K) differs from target T (298.15 K)');

  // 2) Partial G -> boltzSource falls back to 'E' and deltaGHa is omitted
  const rowsPartialG = computeBoltzmannComparison([
    makeDs('c1', -10.0, -9.95, 0),
    makeDs('c2', -9.99, undefined, 0),
  ]);
  assert.equal(rowsPartialG[0].boltzmannSource, 'E');
  assert.equal(rowsPartialG[0].deltaGHa, undefined, 'Must not emit partial deltaGHa when boltzSource falls back to E');
  assert.equal(rowsPartialG[1].deltaGHa, undefined);
});

test('regression: theodore resolves interleaved Alpha/Beta MOs, warns on out-of-range pairs/partition, and handles RPA weights', () => {
  const atoms = [
    { element: 'H', x: 0, y: 0, z: 0 },
    { element: 'H', x: 0, y: 0, z: 2.0 },
  ];
  const basis = {
    shells: [
      { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 1.0, coeff: 1.0 }] },
      { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 1.0, coeff: 1.0 }] },
    ],
    // Interleaved Alpha/Beta MOs: [A0, B0, A1, B1]
    mos: [
      { index: 1, energyHa: -0.5, occ: 1, spin: 'Alpha' as const, coeffs: [1, 0] },
      { index: 2, energyHa: -0.4, occ: 1, spin: 'Beta' as const, coeffs: [1, 0] },
      { index: 3, energyHa: 0.2, occ: 0, spin: 'Alpha' as const, coeffs: [0, 1] },
      { index: 4, energyHa: 0.3, occ: 0, spin: 'Beta' as const, coeffs: [0, 1] },
    ],
    homoIndex: 1,
  };

  assert.equal(resolveSpinMoIndex(0, 'Alpha', basis.mos), 0);
  assert.equal(resolveSpinMoIndex(1, 'Alpha', basis.mos), 2);
  assert.equal(resolveSpinMoIndex(0, 'Beta', basis.mos), 1);
  assert.equal(resolveSpinMoIndex(1, 'Beta', basis.mos), 3);
  assert.equal(resolveSpinMoIndex(2, 'Beta', basis.mos), -1);

  // buildTheodoreDataFromExcitedStates + analyzeTheodoreWithBasis must not double-offset Beta
  const td = buildTheodoreDataFromExcitedStates(
    [
      {
        state: 1,
        energyEv: 4.0,
        wavelengthNm: 310,
        oscillatorStrength: 0.1,
        transitions: [{ holeMoIdx: 0, particleMoIdx: 1, weight: 1.0, coeff: 1.0, spin: 'Beta' }],
      },
    ],
    basis,
    atoms,
  );
  assert.ok(td);
  assert.equal(td!.transitions[0].pairs[0].holeMoIdx, 1);
  assert.equal(td!.transitions[0].pairs[0].particleMoIdx, 3);
  const resOk = analyzeTheodoreWithBasis(basis, [0, 1], td!.transitions, atoms);
  assert.equal(resOk.analysis[0].character, 'CT(A->B)');
  assert.equal(resOk.warnings, undefined);

  // Out-of-range pairs, short fragmentPartition, and negative RPA weight without signed coeff emit warnings
  const resWarn = analyzeTheodoreWithBasis(
    basis,
    [0], // missing atom 1
    [
      {
        state: 1,
        energyEv: 4.0,
        pairs: [
          { holeMoIdx: 0, particleMoIdx: 1, weight: 0.9, spin: 'Beta' },
          { holeMoIdx: 0, particleMoIdx: 1, weight: -0.1, spin: 'Beta' },
          { holeMoIdx: 0, particleMoIdx: 9, weight: 0.1, spin: 'Beta' },
        ],
      },
    ],
    atoms,
  );
  assert.ok(resWarn.warnings && resWarn.warnings.length >= 3, `Expected warnings, got ${JSON.stringify(resWarn.warnings)}`);
});

test('regression: final review fixes (ORCA virtual notice before SPIN DOWN, thermo TS without G / G-only, legacy flat Beta MO)', () => {
  // 1) ORCA "*Only the first 10 virtual orbitals were printed*" must not abort before SPIN DOWN
  const orcaOut = `
|  1> ! UKS B3LYP def2-SVP
CARTESIAN COORDINATES (ANGSTROEM)
---------------------------------
  H      0.000000    0.000000    0.000000
  H      0.000000    0.000000    0.740000
FINAL SINGLE POINT ENERGY     -1.150000000
ORBITAL ENERGIES
----------------
SPIN UP ORBITALS
  NO   OCC          E(Eh)            E(eV)
   0   1.0000      -0.500000       -13.6057
   1   0.0000       0.300000         8.1634
                  *Only the first 10 virtual orbitals were printed*

SPIN DOWN ORBITALS
  NO   OCC          E(Eh)            E(eV)
   0   1.0000      -0.380000       -10.3403
   1   0.0000       0.080000         2.1769
`.trim();
  const orcaDs = parseOrcaOut(orcaOut, 'uks_trunc.out');
  assert.ok(Math.abs((orcaDs.summary.homoEv ?? 0) + 10.3403) < 1e-3);
  assert.ok(Math.abs((orcaDs.summary.lumoEv ?? 0) - 2.1769) < 1e-3);

  // 2) Excluded TS without G must not suppress deltaGHa on equilibrium minima, and G-only rows work without scfEnergy
  const makeRow = (name: string, scf: number | undefined, g: number | undefined, imag: number) => ({
    id: name,
    name,
    dataset: {
      id: name,
      name,
      source: 'gaussian' as const,
      frames: [{ atoms: [{ element: 'H', x: 0, y: 0, z: 0 }] }],
      modes: [],
      excitedStates: [],
      summary: { formula: 'H', method: 'B3LYP/6-31G(d)', scfEnergy: scf, gibbsFreeEnergy: g, imaginaryCount: imag },
    },
  });
  const rowsTsNoG = computeBoltzmannComparison([
    makeRow('min1', -10.0, -9.95, 0),
    makeRow('min2', -10.01, -9.96, 0),
    makeRow('tsNoG', -9.98, undefined, 1),
  ]);
  assert.equal(rowsTsNoG[0].boltzmannSource, 'G');
  assert.ok(rowsTsNoG[0].deltaGHa !== undefined && rowsTsNoG[1].deltaGHa !== undefined);
  assert.equal(rowsTsNoG[2].deltaGHa, undefined);
  assert.equal(rowsTsNoG[2].boltzmannPct, undefined);

  const rowsGOnly = computeBoltzmannComparison([
    makeRow('g1', undefined, -9.95, 0),
    makeRow('g2', undefined, -9.96, 0),
  ]);
  assert.equal(rowsGOnly[0].boltzmannSource, 'G');
  assert.ok(rowsGOnly[0].deltaGHa !== undefined && rowsGOnly[1].deltaGHa === 0);
  assert.ok((rowsGOnly[1].boltzmannPct ?? 0) > (rowsGOnly[0].boltzmannPct ?? 0));

  // 3) Legacy contiguous [Alpha, Beta] serialized flat Beta indices (>= nBeta) stay compatible
  const contiguousMos = [
    { index: 1, energyHa: -0.5, occ: 1, spin: 'Alpha' as const, coeffs: [1, 0] },
    { index: 2, energyHa: 0.2, occ: 0, spin: 'Alpha' as const, coeffs: [0, 1] },
    { index: 1, energyHa: -0.4, occ: 1, spin: 'Beta' as const, coeffs: [1, 0] },
    { index: 2, energyHa: 0.3, occ: 0, spin: 'Beta' as const, coeffs: [0, 1] },
  ];
  assert.equal(resolveSpinMoIndex(0, 'Beta', contiguousMos), 2);
  assert.equal(resolveSpinMoIndex(1, 'Beta', contiguousMos), 3);
  assert.equal(resolveSpinMoIndex(2, 'Beta', contiguousMos), 2, 'Legacy flat Beta index 2 must map to 2');
  assert.equal(resolveSpinMoIndex(3, 'Beta', contiguousMos), 3, 'Legacy flat Beta index 3 must map to 3');
  assert.equal(resolveSpinMoIndex(4, 'Beta', contiguousMos), -1, 'Truly out-of-range Beta index must still return -1');
});

test('regression: remaining audit fixes (ROHF FCHK/ELF, dipole, irrep MOs, ORCA Molden norm, Gaussian Z-Matrix/MP2, forbidden spectra)', () => {
  // 1) FCHK ROHF doublet (nAlpha=2, nBeta=1, no Beta MO block) + Dipole Moment + ESP Charges fallback
  const rohfFchk = [
    'Li ROHF test',
    'SP        ROHF      STO-3G',
    'Number of atoms                            I                1',
    'Charge                                     I                0',
    'Multiplicity                               I                2',
    'Number of electrons                        I                3',
    'Number of alpha electrons                  I                2',
    'Number of beta electrons                   I                1',
    'Number of basis functions                  I                2',
    'Total Energy                               R      -7.31552598',
    'Atomic numbers                             I   N=           1',
    '           3',
    'Nuclear charges                            R   N=           1',
    '  3.00000000E+00',
    'Current cartesian coordinates              R   N=           3',
    '  0.00000000E+00  0.00000000E+00  0.00000000E+00',
    'ESP Charges                                R   N=           1',
    '  0.00000000E+00',
    'Dipole Moment                              R   N=           3',
    '  0.00000000E+00  0.00000000E+00  1.00000000E+00',
    'Shell types                                I   N=           2',
    '           0           0',
    'Number of primitives per shell             I   N=           2',
    '           1           1',
    'Shell to atom map                          I   N=           2',
    '           1           1',
    'Primitive exponents                        R   N=           2',
    '  1.61195750E+01  6.36289700E-01',
    'Contraction coefficients                   R   N=           2',
    '  1.00000000E+00  1.00000000E+00',
    'Alpha Orbital Energies                     R   N=           2',
    ' -2.47770000E+00 -1.96300000E-01',
    'Alpha MO coefficients                      R   N=           4',
    '  1.00000000E+00  0.00000000E+00  0.00000000E+00  1.00000000E+00',
  ].join('\n');
  const rohfDs = parseFchk(rohfFchk, 'li_rohf.fchk');
  assert.ok(rohfDs.orbitalBasis);
  assert.equal(rohfDs.orbitalBasis!.mos[0].occ, 2, 'ROHF doubly occupied core MO must have occ=2');
  assert.equal(rohfDs.orbitalBasis!.mos[1].occ, 1, 'ROHF SOMO must have occ=1');
  assert.ok(Math.abs((rohfDs.summary.dipoleDebye ?? 0) - 2.541746473) < 1e-4, 'FCHK Dipole Moment must convert a.u. to Debye');
  assert.equal(rohfDs.frames[0].atoms[0].charge, 0, 'ESP Charges fallback must populate atom charge');

  // 2) Single-electron H atom ELF uses spin-polarized branch (exact cancellation -> ELF ~ 1 near nucleus)
  const hBasis = {
    shells: [{ atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 1.0, coeff: 1.0 }] }],
    mos: [{ index: 1, energyHa: -0.5, occ: 1, spin: 'Alpha' as const, coeffs: [1.0] }],
    homoIndex: 0,
  };
  const hElf = evaluateElfGrid(hBasis, [{ element: 'H', x: 0, y: 0, z: 0 }], 16);
  assert.ok(hElf.maxAbs > 0.99, `1-electron H atom ELF peak must be ~1.0, got ${hElf.maxAbs}`);

  // 3) Symmetry-blocked (irrep-ordered) MOs still find true highest-energy HOMO and lowest-energy LUMO
  const irrepMos = [
    { index: 1, energyHa: -0.8, occ: 2, coeffs: [1] },
    { index: 2, energyHa: 0.4, occ: 0, coeffs: [1] }, // irrep A1 virtual (higher than B1 virtual)
    { index: 3, energyHa: -0.3, occ: 2, coeffs: [1] }, // irrep B1 occupied (true HOMO)
    { index: 4, energyHa: 0.1, occ: 0, coeffs: [1] }, // irrep B1 virtual (true LUMO)
  ];
  const irrepFrontier = computeFrontierOrbitals(irrepMos);
  assert.equal(irrepFrontier.homoIndex, 2);
  assert.equal(irrepFrontier.lumoIndex, 3);
  assert.equal(formatMoTag(2, irrepFrontier.homoIndex, irrepMos), 'HOMO');
  assert.equal(formatMoTag(3, irrepFrontier.homoIndex, irrepMos), 'LUMO');

  // 4) Molden with parenthesized [Atoms] (Angs), non-sequential atom IDs, and orca_2mkl pre-normalized primitives
  const alpha1 = 3.42525091;
  const nPrim1 = Math.pow((2 * alpha1) / Math.PI, 0.75);
  const orcaMolden = [
    '[Molden Format]',
    '[Title]',
    'Molden file created by orca_2mkl',
    '[Atoms] (Angs)',
    'H 10 1 0.0 0.0 0.0',
    'H 20 1 0.0 0.0 0.74',
    '[GTO]',
    '10 0',
    's 1 1.00',
    `  ${alpha1}  ${nPrim1}`,
    '20 0',
    's 1 1.00',
    `  ${alpha1}  ${nPrim1}`,
    '[MO]',
    'Ene= -0.5',
    'Spin= Alpha',
    'Occup= 2.0',
    '1 0.70710678',
    '2 0.70710678',
  ].join('\n');
  const orcaMDs = parseMolden(orcaMolden, 'orca.molden.input');
  assert.ok(Math.abs(orcaMDs.frames[0].atoms[1].z - 0.74) < 1e-6, '[Atoms] (Angs) must keep Angstrom coordinates');
  assert.equal(orcaMDs.orbitalBasis!.shells[0].atomIndex, 0, 'Non-sequential atom ID 10 must map to index 0');
  assert.equal(orcaMDs.orbitalBasis!.shells[1].atomIndex, 1, 'Non-sequential atom ID 20 must map to index 1');
  assert.ok(
    Math.abs(orcaMDs.orbitalBasis!.shells[0].primitives[0].coeff - 1.0) < 1e-6,
    'orca_2mkl pre-normalized primitive coefficient must be un-baked to 1.0',
  );

  // 5) Gaussian Z-Matrix orientation fallback + post-HF EUMP2 energy superseding HF SCF Done
  const gZmatMp2 = [
    ' # MP2/6-31G(d)',
    ' Z-Matrix orientation:',
    ' ---------------------------------------------------------------------',
    ' Center     Atomic      Atomic             Coordinates (Angstroms)',
    ' Number     Number       Type             X           Y           Z',
    ' ---------------------------------------------------------------------',
    '      1          1           0        0.000000    0.000000    0.000000',
    '      2          1           0        0.000000    0.000000    0.740000',
    ' ---------------------------------------------------------------------',
    ' SCF Done:  E(RHF) =  -1.126827830     A.U. after    5 cycles',
    ' E2 =    -0.2633058511D-01 EUMP2 =    -0.1153158415D+01',
    ' Normal termination of Gaussian 16.',
  ].join('\n');
  const gMp2Ds = parseGaussianLog(gZmatMp2, 'h2_mp2.log');
  assert.equal(gMp2Ds.frames.length, 1);
  assert.ok(Math.abs((gMp2Ds.summary.scfEnergy ?? 0) - -1.153158415) < 1e-7, 'EUMP2 must supersede uncorrelated RHF energy');

  // 6) IR forbidden mode (intensity=0) and UV dark state (f=0) do not produce artificial floor peaks in SVG export
  const darkDs = {
    id: 'dark',
    name: 'dark',
    source: 'gaussian' as const,
    frames: [{ atoms: [{ element: 'H', x: 0, y: 0, z: 0 }] }],
    modes: [{ index: 1, frequency: 1500, irIntensity: 0, displacements: [[0, 0, 1] as [number, number, number]] }],
    excitedStates: [{ state: 1, energyEv: 3.1, wavelengthNm: 400, oscillatorStrength: 0 }],
    summary: { formula: 'H' },
  };
  const irCtx = { kind: 'ir' as const, dataset: darkDs };
  const uvCtx = { kind: 'uv' as const, dataset: darkDs };
  const irSvg = buildPublicationChartSvg(irCtx, getDefaultChartExportConfig(irCtx, 'en', 'kcal'), 'en');
  const uvSvg = buildPublicationChartSvg(uvCtx, getDefaultChartExportConfig(uvCtx, 'en', 'kcal'), 'en');
  assert.ok(irSvg.svg.startsWith('<svg ') && uvSvg.svg.startsWith('<svg '));
  // Verify the curve path stays strictly on the baseline (no phantom peak from floor=1 or floor=0.001)
  const checkFlatBaseline = (svg: string, baselineY: number, label: string) => {
    const m = svg.match(/<path d="([^"]+)" fill="none"/);
    assert.ok(m, `${label}: expected curve path`);
    const ys = [...m![1].matchAll(/[ML]\s+[\d.-]+\s+([\d.-]+)/g)].map((g) => Number(g[1]));
    assert.ok(ys.length > 10);
    for (const y of ys) {
      assert.ok(Math.abs(y - baselineY) < 0.05, `${label}: expected flat baseline y=${baselineY}, got ${y}`);
    }
  };
  checkFlatBaseline(irSvg.svg, irSvg.layout.padT + irSvg.layout.plotH, 'IR forbidden mode');
  checkFlatBaseline(uvSvg.svg, uvSvg.layout.padT + uvSvg.layout.plotH, 'UV dark state');
});

test('ELF refutation 1: H2O RHF/6-31G(d,p) grid-parity convergence and SO(3) rotational invariance', () => {
  const w = createWaterElfDemo();
  const atoms = w.frames[0].atoms;
  const basis = w.orbitalBasis!;

  const c28 = evaluateElfGrid(basis, atoms, 28);
  const c33 = evaluateElfGrid(basis, atoms, 33);
  const c48 = evaluateElfGrid(basis, atoms, 48);
  const c64 = evaluateElfGrid(basis, atoms, 64);

  const l28 = c28.elfBasinSummary!.lone.electrons;
  const l33 = c33.elfBasinSummary!.lone.electrons;
  const l48 = c48.elfBasinSummary!.lone.electrons;
  const l64 = c64.elfBasinSummary!.lone.electrons;
  assert.ok(Math.abs(l28 - l33) < 0.15, `Even/odd parity jump |lone(28)-lone(33)| = ${Math.abs(l28 - l33).toFixed(4)} >= 0.15`);
  assert.ok(Math.abs(l48 - l64) < 0.06, `Convergence |lone(48)-lone(64)| = ${Math.abs(l48 - l64).toFixed(4)} >= 0.06`);

  // Rigid SO(3) rotation by 37° around (1,1,1)/sqrt(3)
  const l = Math.sqrt(3);
  const ax = 1 / l, ay = 1 / l, az = 1 / l;
  const th = (37 * Math.PI) / 180;
  const cos = Math.cos(th), sin = Math.sin(th), omc = 1 - cos;
  const R = [
    [omc * ax * ax + cos, omc * ax * ay - sin * az, omc * ax * az + sin * ay],
    [omc * ax * ay + sin * az, omc * ay * ay + cos, omc * ay * az - sin * ax],
    [omc * ax * az - sin * ay, omc * ay * az + sin * ax, omc * az * az + cos],
  ];
  const s3 = Math.sqrt(3);
  const M6: number[][] = Array.from({ length: 6 }, () => new Array(6).fill(0));
  const rowPairs: Array<[number, number, number]> = [
    [0, 0, 1], [1, 1, 1], [2, 2, 1],
    [0, 1, s3], [0, 2, s3], [1, 2, s3],
  ];
  for (let rIdx = 0; rIdx < 6; rIdx += 1) {
    const [a, b, scR] = rowPairs[rIdx];
    for (let p = 0; p < 3; p += 1) {
      for (let q = 0; q < 3; q += 1) {
        const coeff = scR * R[a][p] * R[b][q];
        if (p === q) M6[rIdx][p] += coeff;
        else {
          const lo = Math.min(p, q), hi = Math.max(p, q);
          const col = lo === 0 && hi === 1 ? 3 : lo === 0 && hi === 2 ? 4 : 5;
          M6[rIdx][col] += coeff / s3;
        }
      }
    }
  }
  const rotAtoms = atoms.map((a) => ({
    ...a,
    x: R[0][0] * a.x + R[0][1] * a.y + R[0][2] * a.z,
    y: R[1][0] * a.x + R[1][1] * a.y + R[1][2] * a.z,
    z: R[2][0] * a.x + R[2][1] * a.y + R[2][2] * a.z,
  }));
  const rotMos = basis.mos.map((mo) => {
    const c = mo.coeffs.slice();
    let off = 0;
    for (const sh of basis.shells) {
      if (sh.type === 'S') off += 1;
      else if (sh.type === 'P') {
        const v = [c[off], c[off + 1], c[off + 2]];
        for (let i = 0; i < 3; i += 1) c[off + i] = R[i][0] * v[0] + R[i][1] * v[1] + R[i][2] * v[2];
        off += 3;
      } else if (sh.type === 'SP') {
        const v = [c[off + 1], c[off + 2], c[off + 3]];
        for (let i = 0; i < 3; i += 1) c[off + 1 + i] = R[i][0] * v[0] + R[i][1] * v[1] + R[i][2] * v[2];
        off += 4;
      } else if (sh.type === 'D' && !sh.isSpherical) {
        const v = c.slice(off, off + 6);
        for (let i = 0; i < 6; i += 1) {
          let sum = 0;
          for (let j = 0; j < 6; j += 1) sum += M6[i][j] * v[j];
          c[off + i] = sum;
        }
        off += 6;
      }
    }
    return { ...mo, coeffs: c };
  });
  const cRot48 = evaluateElfGrid({ ...basis, mos: rotMos }, rotAtoms, 48);
  const lRot48 = cRot48.elfBasinSummary!.lone.electrons;
  assert.ok(Math.abs(lRot48 - l48) < 0.05, `SO(3) invariance |lone(48,R)-lone(48,I)| = ${Math.abs(lRot48 - l48).toFixed(4)} >= 0.05`);
});

test('ELF refutation 2: exact charge conservation, zero core teleportation (LiF/Li2), diffuse box, and external basin.cube consistency', () => {
  // 2A: Coarse even grid H2O N=18 must retain C(O1) and exact sum(basins) === assignedElectrons
  const w = createWaterElfDemo();
  const c18 = evaluateElfGrid(w.orbitalBasis!, w.frames[0].atoms, 18);
  const s18 = c18.elfBasinSummary!;
  assert.equal(s18.core.count, 1);
  const sumB18 = (s18.basins ?? []).reduce((acc, b) => acc + b.electrons, 0);
  assert.ok(Math.abs(sumB18 - (s18.assignedElectrons ?? 0)) < 1e-9);

  // 2B: Equilibrium LiF at N=18, 24, 28 must retain both C(Li1) and C(F2) without teleporting F 1s^2 into Li
  const lifAtoms = [{ element: 'Li', x: 0, y: 0, z: 0 }, { element: 'F', x: 1.564, y: 0, z: 0 }];
  const lifBasis = {
    shells: [
      { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 2.7, coeff: 1 }] },
      { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 22.0, coeff: 1 }] },
    ],
    mos: [
      { index: 1, energyHa: -2.4, occ: 2, coeffs: [1, 0] },
      { index: 2, energyHa: -26.0, occ: 2, coeffs: [0, 1] },
    ],
  };
  for (const n of [18, 24, 28]) {
    const c = evaluateElfGrid(lifBasis, lifAtoms, n);
    const s = c.elfBasinSummary!;
    assert.equal(s.core.count, 2, `LiF N=${n}: expected 2 core basins`);
    const cLi = s.basins!.find((b) => b.label === 'C(Li1)');
    const cF = s.basins!.find((b) => b.label === 'C(F2)');
    assert.ok(cLi && cF, `LiF N=${n}: both C(Li1) and C(F2) must exist`);
    assert.ok(Math.abs(cLi!.electrons - 2.0) < 0.05, `LiF N=${n}: C(Li1)=${cLi!.electrons}`);
    assert.ok(Math.abs(cF!.electrons - 2.0) < 0.05, `LiF N=${n}: C(F2)=${cF!.electrons}`);
    const sumB = s.basins!.reduce((acc, b) => acc + b.electrons, 0);
    assert.ok(Math.abs(sumB - (s.assignedElectrons ?? 0)) < 1e-9);
  }

  // 2C: Overlapping core spheres (compressed Li2, d=1.30 Å < 2*0.85 Å) must conserve 4.000 e without cross-subtraction
  const cLi2 = evaluateElfGrid(
    {
      shells: [
        { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 4.0, coeff: 1 }] },
        { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 4.0, coeff: 1 }] },
      ],
      mos: [
        { index: 1, energyHa: -2.0, occ: 2, coeffs: [1, 0] },
        { index: 2, energyHa: -2.0, occ: 2, coeffs: [0, 1] },
      ],
    },
    [{ element: 'Li', x: -0.65, y: 0, z: 0 }, { element: 'Li', x: 0.65, y: 0, z: 0 }],
    28,
  );
  assert.ok(Math.abs(cLi2.elfBasinSummary!.totalElectrons - 4.0) < 0.01);

  // 2D: Diffuse shell (alpha=0.025 Bohr^-2, 1.000 e exact) adapts bounding box and reports exterior residual
  const cDiff = evaluateElfGrid(
    {
      shells: [{ atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 0.025, coeff: 1 }] }],
      mos: [{ index: 1, energyHa: -0.1, occ: 1, spin: 'Alpha' as const, coeffs: [1] }],
    },
    [{ element: 'H', x: 0, y: 0, z: 0 }],
    41,
  );
  assert.equal(cDiff.elfBasinSummary!.expectedElectrons, 1);
  assert.ok(Math.abs(cDiff.elfBasinSummary!.totalElectrons - 1.0) < 0.01);
  assert.ok((cDiff.elfBasinSummary!.exteriorElectrons ?? 1) < 0.01);

  // 2E: External basin.cube integration preserves cusp-corrected total electrons on H2O N=28
  const c28 = evaluateElfGrid(w.orbitalBasis!, w.frames[0].atoms, 28);
  const extIds = new Float32Array(c28.data.length);
  for (let i = 0; i < c28.data.length; i += 1) extIds[i] = c28.elfBasinData![i];
  const extVol = { ...c28, data: extIds };
  const extCls = classifyElfBasinCube(w.frames[0].atoms, c28, extVol);
  const extSum = summarizeExternalElfBasinCube(w.frames[0].atoms, c28, extVol, extCls, c28.elfDensityData!);
  assert.ok(Math.abs(extSum.totalElectrons - c28.elfBasinSummary!.totalElectrons) < 1e-4);
});

test('ELF refutation 3: limiting cases (singlet NOONs, spin-resolved η_α/η_β, 2H labels, and stretched C-C bridge)', () => {
  // 3A: Singlet fractional NOONs [1.80, 0.20] must match explicit S=0 Alpha=Beta=[0.90, 0.10] identically
  const h2Atoms = [{ element: 'H', x: 0, y: 0, z: -0.37 }, { element: 'H', x: 0, y: 0, z: 0.37 }];
  const s12 = Math.exp(-0.25 * (0.74 / 0.529177210903) ** 2);
  const cP = 1 / Math.sqrt(2 * (1 + s12));
  const cM = 1 / Math.sqrt(2 * (1 - s12));
  const shH2 = [
    { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 0.5, coeff: 1 }] },
    { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 0.5, coeff: 1 }] },
  ];
  const noonElf = evaluateElfGrid(
    {
      shells: shH2,
      mos: [
        { index: 1, energyHa: -0.6, occ: 1.8, coeffs: [cP, cP] },
        { index: 2, energyHa: 0.2, occ: 0.2, coeffs: [cM, -cM] },
      ],
    },
    h2Atoms,
    21,
  );
  const explicitS0 = evaluateElfGrid(
    {
      shells: shH2,
      mos: [
        { index: 1, energyHa: -0.6, occ: 0.9, spin: 'Alpha' as const, coeffs: [cP, cP] },
        { index: 2, energyHa: 0.2, occ: 0.1, spin: 'Alpha' as const, coeffs: [cM, -cM] },
        { index: 3, energyHa: -0.6, occ: 0.9, spin: 'Beta' as const, coeffs: [cP, cP] },
        { index: 4, energyHa: 0.2, occ: 0.1, spin: 'Beta' as const, coeffs: [cM, -cM] },
      ],
    },
    h2Atoms,
    21,
  );
  let maxNoonDiff = 0;
  for (let i = 0; i < noonElf.data.length; i += 1) {
    const d = Math.abs(noonElf.data[i] - explicitS0.data[i]);
    if (d > maxNoonDiff) maxNoonDiff = d;
  }
  assert.ok(maxNoonDiff < 1e-6, `Singlet NOON max|Δη|=${maxNoonDiff} >= 1e-6`);

  // Singlet NOON spin-channel symmetry: η_α ≡ η_β ≡ η_total
  const noonBasis = {
    shells: shH2,
    mos: [
      { index: 1, energyHa: -0.6, occ: 1.8, coeffs: [cP, cP] },
      { index: 2, energyHa: 0.2, occ: 0.2, coeffs: [cM, -cM] },
    ],
  };
  const noonA = evaluateElfGrid(noonBasis, h2Atoms, 21, { spinChannel: 'alpha' });
  const noonB = evaluateElfGrid(noonBasis, h2Atoms, 21, { spinChannel: 'beta' });
  let maxNoonAlphaDiff = 0;
  let maxNoonBetaDiff = 0;
  for (let i = 0; i < noonElf.data.length; i += 1) {
    const da = Math.abs(noonA.data[i] - noonElf.data[i]);
    const db = Math.abs(noonB.data[i] - noonElf.data[i]);
    if (da > maxNoonAlphaDiff) maxNoonAlphaDiff = da;
    if (db > maxNoonBetaDiff) maxNoonBetaDiff = db;
  }
  assert.ok(maxNoonAlphaDiff < 1e-6, `Singlet NOON max|η_α - η_total|=${maxNoonAlphaDiff} >= 1e-6`);
  assert.ok(maxNoonBetaDiff < 1e-6, `Singlet NOON max|η_β - η_total|=${maxNoonBetaDiff} >= 1e-6`);

  // Spin-resolved η_α / η_β channels on open-shell doublet (2α, 1β)
  const uhfBasis = {
    shells: shH2,
    mos: [
      { index: 1, energyHa: -0.6, occ: 1, spin: 'Alpha' as const, coeffs: [cP, cP] },
      { index: 2, energyHa: -0.1, occ: 1, spin: 'Alpha' as const, coeffs: [cM, -cM] },
      { index: 3, energyHa: -0.5, occ: 1, spin: 'Beta' as const, coeffs: [cP, cP] },
    ],
  };
  const elfTot = evaluateElfGrid(uhfBasis, h2Atoms, 21, { spinChannel: 'total' });
  const elfA = evaluateElfGrid(uhfBasis, h2Atoms, 21, { spinChannel: 'alpha' });
  const elfB = evaluateElfGrid(uhfBasis, h2Atoms, 21, { spinChannel: 'beta' });
  assert.equal(elfA.elfBasinSummary!.spinChannel, 'alpha');
  assert.equal(elfB.elfBasinSummary!.spinChannel, 'beta');
  assert.ok(Math.abs(elfA.elfBasinSummary!.totalElectrons - 2.0) < 0.05);
  assert.ok(Math.abs(elfB.elfBasinSummary!.totalElectrons - 1.0) < 0.05);

  // Spin-channel closure: ρ_α(r) + ρ_β(r) = ρ_total(r) and <N_α> + <N_β> = <N_total>
  let maxRhoClosureDiff = 0;
  for (let i = 0; i < elfTot.elfDensityData!.length; i += 1) {
    const diff = Math.abs(
      (elfA.elfDensityData![i] + elfB.elfDensityData![i]) - elfTot.elfDensityData![i],
    );
    if (diff > maxRhoClosureDiff) maxRhoClosureDiff = diff;
  }
  assert.ok(maxRhoClosureDiff < 1e-6, `UHF spin density closure max|ρ_α+ρ_β-ρ_tot|=${maxRhoClosureDiff}`);
  const spinPopDiff = Math.abs(
    (elfA.elfBasinSummary!.totalElectrons + elfB.elfBasinSummary!.totalElectrons) -
      elfTot.elfBasinSummary!.totalElectrons,
  );
  assert.ok(spinPopDiff < 1e-4, `UHF spin population closure |<N_α>+<N_β>-<N_tot>|=${spinPopDiff}`);

  // 3B: Two unbonded H radicals at d=3.0 Å must label distinctly as V(H1) and V(H2)
  const h2Rad = evaluateElfGrid(
    {
      shells: shH2,
      mos: [
        { index: 1, energyHa: -0.5, occ: 1, spin: 'Alpha' as const, coeffs: [1, 0] },
        { index: 2, energyHa: -0.5, occ: 1, spin: 'Alpha' as const, coeffs: [0, 1] },
      ],
    },
    [{ element: 'H', x: -1.5, y: 0, z: 0 }, { element: 'H', x: 1.5, y: 0, z: 0 }],
    25,
  );
  const hLabels = new Set((h2Rad.elfBasinSummary!.basins ?? []).map((b) => b.label));
  assert.ok(hLabels.has('V(H1)') && hLabels.has('V(H2)'), `Expected V(H1) and V(H2), got [${[...hLabels].join(', ')}]`);

  // 3C: Stretched C-C bond crossing 1.24*(rA+rB) = 1.885 Å retains disynaptic V(C1,C2) bridge
  for (const d of [1.86, 1.95]) {
    const cc = evaluateElfGrid(
      {
        shells: [
          { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 0.6, coeff: 1 }] },
          { atomIndex: 0, type: 'P' as const, primitives: [{ alpha: 0.6, coeff: 1 }] },
          { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 0.6, coeff: 1 }] },
          { atomIndex: 1, type: 'P' as const, primitives: [{ alpha: 0.6, coeff: 1 }] },
        ],
        mos: [{ index: 1, energyHa: -0.5, occ: 2, coeffs: [0.45, 0.45, 0, 0, 0.45, -0.45, 0, 0] }],
      },
      [
        { element: 'C', x: -d / 2, y: 0, z: 0, effectiveZ: 4 },
        { element: 'C', x: d / 2, y: 0, z: 0, effectiveZ: 4 },
      ],
      29,
    );
    const hasBond = (cc.elfBasinSummary!.basins ?? []).some((b) => b.kind === 'bond' && b.label === 'V(C1,C2)');
    assert.ok(hasBond, `Stretched C-C at d=${d} Å must retain disynaptic V(C1,C2) bond basin`);
  }

  // 3C negative control: genuinely dissociated triplet C-C diradical (same-spin Pauli node at midpoint)
  // inside the extended window (d = 2.45 Å => d/(rA+rB) = 1.61 ∈ (1.24, 1.80]) must NOT collapse into V(C1,C2)
  const dDissoc = 2.45;
  const ccBroken = evaluateElfGrid(
    {
      shells: [
        { atomIndex: 0, type: 'S' as const, primitives: [{ alpha: 0.6, coeff: 1 }] },
        { atomIndex: 0, type: 'P' as const, primitives: [{ alpha: 0.6, coeff: 1 }] },
        { atomIndex: 1, type: 'S' as const, primitives: [{ alpha: 0.6, coeff: 1 }] },
        { atomIndex: 1, type: 'P' as const, primitives: [{ alpha: 0.6, coeff: 1 }] },
      ],
      mos: [
        { index: 1, energyHa: -0.45, occ: 1, spin: 'Alpha' as const, coeffs: [0.65, 0.65, 0, 0, 0, 0, 0, 0] },
        { index: 2, energyHa: -0.45, occ: 1, spin: 'Alpha' as const, coeffs: [0, 0, 0, 0, 0.65, -0.65, 0, 0] },
      ],
    },
    [
      { element: 'C', x: -dDissoc / 2, y: 0, z: 0, effectiveZ: 4 },
      { element: 'C', x: dDissoc / 2, y: 0, z: 0, effectiveZ: 4 },
    ],
    29,
  );
  const midIdx =
    (Math.floor(ccBroken.nx / 2) * ccBroken.ny + Math.floor(ccBroken.ny / 2)) * ccBroken.nz +
    Math.floor(ccBroken.nz / 2);
  assert.ok(ccBroken.data[midIdx] < 0.05, `Expected Pauli dissociation node at midpoint, got η=${ccBroken.data[midIdx]}`);
  const brokenBasins = ccBroken.elfBasinSummary!.basins ?? [];
  const hasFalseBond = brokenBasins.some((b) => b.kind === 'bond');
  const brokenLabels = new Set(brokenBasins.map((b) => b.label));
  assert.ok(
    !hasFalseBond && brokenLabels.has('V(C1)') && brokenLabels.has('V(C2)'),
    `Dissociated C-C diradical at d=${dDissoc} Å must yield monosynaptic V(C1)/V(C2), got [${[...brokenLabels].join(', ')}]`,
  );
});





