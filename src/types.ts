export type Lang = 'en' | 'es';
export type ThemeMode = 'dark' | 'light' | 'system';
export type SphereQuality = 'low' | 'medium' | 'high';
export type RenderPresetId =
  | 'paper-ink'
  | 'matte-studio'
  | 'glossy-ball-stick'
  | 'split-ball-stick'
  | 'ceramic'
  | 'metallic'
  | 'glass'
  | 'licorice'
  | 'wireframe'
  | 'spacefill';
export type OutputPresetId =
  | 'standard'
  | 'publication'
  | 'presentation'
  | 'dark-presentation'
  | 'poster'
  | 'thesis'
  | 'classic-studio';
export type CanvasBgId =
  | 'dark'
  | 'charcoal'
  | 'deep-teal'
  | 'mid-slate'
  | 'white'
  | 'warm-paper'
  | 'lavender-blue'
  | 'sage'
  | 'custom';
export type ToolMode = 'orbit' | 'pan' | 'select' | 'move' | 'add' | 'bond' | 'delete';
export type BondToolKind = 'single' | 'double' | 'triple' | 'partial' | 'remove';
export type CameraProjection = 'perspective' | 'orthographic';
export type EnergyUnit = 'kcal' | 'kj' | 'hartree' | 'ev';
export type DrawerTab = 'pes' | 'ir' | 'uv' | 'mo';
export type EspDisplayMode = 'mapped' | 'lobes';
export type ElfColorMode = 'basins' | 'solid';
export type ElfSliceAxis = 'xy' | 'xz' | 'yz' | 'atoms';
export type ElfSlicePalette = 'rainbow' | 'viridis' | 'grayscale';

export interface ElfBasinStats {
  count: number;
  electrons: number;
}

export interface ElfIndividualBasin {
  id: number;
  kind: 'core' | 'lone' | 'bond';
  label: string;
  electrons: number;
  /** Isosurface sub-volume where η >= 0.7 (in Å³). */
  volumeAng3: number;
  /** Integrated discrete basin volume over assigned voxels truncated at η >= 0.03 (in Å³). */
  basinVolumeAng3?: number;
  peakElf: number;
  peakPos: Vec3;
}

export interface ElfBasinSummary {
  /** Total density integral over the entire Cartesian box (incl. η < 0.03 exterior tail). */
  totalElectrons: number;
  /** Exact analytical occupied-orbital electron count sum_m n_m when evaluated from an OrbitalBasis. */
  expectedElectrons?: number;
  /** Electron charge leaked outside the finite volumetric bounding box: max(0, expectedElectrons - totalElectrons). */
  exteriorElectrons?: number;
  /** Evaluated spin channel ('total' Kohout–Savin ELF, or Becke–Edgecombe spin-resolved 'alpha' / 'beta'). */
  spinChannel?: 'total' | 'alpha' | 'beta';
  /** Sum of electrons assigned to Core + Lone + Bond basins (η >= 0.03). */
  assignedElectrons?: number;
  /** Unassigned exterior density integral inside the box where η < 0.03. */
  unassignedElectrons?: number;
  core: ElfBasinStats;
  lone: ElfBasinStats;
  bond: ElfBasinStats;
  basins?: ElfIndividualBasin[];
}
export type GifExportMode = 'rotate' | 'mode' | 'trajectory';

export type Vec3 = [number, number, number];

export interface Atom {
  element: string;
  x: number;
  y: number;
  z: number;
  charge?: number; // Mulliken / partial charge
  effectiveZ?: number; // Effective nuclear charge (Z_eff < Z when ECP/pseudopotential is used)
}

export interface Bond {
  a: number;
  b: number;
  order?: number;
  partial?: boolean;
}

export interface Frame {
  label?: string;
  atoms: Atom[];
  bonds?: Bond[];
  energy?: number; // Hartree
  scanCoordinate?: number;
  scanLabel?: string;
}

export interface VibrationalMode {
  index: number;
  frequency: number; // cm^-1 (negative for imaginary)
  irIntensity: number; // km/mol
  displacements: Vec3[]; // Cartesian displacement per atom
}

export interface ExcitedState {
  state: number;
  energyEv: number;
  wavelengthNm: number;
  oscillatorStrength: number;
  label?: string;
  multiplicity?: 'singlet' | 'triplet';
  /** Parsed TD-DFT transition MO pairs (0-based MO indices, weight |c|^2, combined signed amplitude c = X + Y, optional de-excitation amplitude Y, and optional UHF/UKS spin channel). */
  transitions?: Array<{
    holeMoIdx: number;
    particleMoIdx: number;
    weight: number;
    coeff?: number;
    deexcitationCoeff?: number;
    spin?: 'Alpha' | 'Beta';
  }>;
}


export interface CubeVolume {
  title: string;
  atoms: Atom[];
  nx: number;
  ny: number;
  nz: number;
  origin: Vec3; // Angstroms
  ax: Vec3;     // step vector X (Angstroms)
  ay: Vec3;     // step vector Y (Angstroms)
  az: Vec3;     // step vector Z (Angstroms)
  data: Float32Array;
  maxAbs: number;
  hasNegative: boolean;
  /** Optional ESP potential field evaluated on the same grid for color-mapped surfaces. */
  espColorData?: Float32Array;
  /** Symmetric [min, max] range in a.u. for color-mapped ESP rendering. */
  espColorRange?: [number, number];
  /** Provenance of the electrostatic potential V(r): true GTO 1e QM integrals vs point-charge approximations. */
  espSource?: 'qm-exact' | 'point-charges' | 'pauling-estimated';
  /** Adaptive electron density band [rhoMin, rhoMax] where exact QM ESP was evaluated on the grid. */
  espBandRange?: [number, number];
  /** Optional ELF synaptic basin classification per voxel (0=none, 1=core, 2=lone pair, 3=bond). */
  elfBasinData?: Uint8Array;
  /** Whether ELF basin labels came from automatic heuristic classification or an external basin .cube file. */
  elfBasinSource?: 'auto' | 'cube';
  /** Integrated electron populations per ELF basin class (computed when electron density is available). */
  elfBasinSummary?: ElfBasinSummary;
  /** Optional total electron density rho(r) in e/Bohr^3 on the same grid (for re-integrating external basin cubes). */
  elfDensityData?: Float32Array;
  /** Semantic surface kind to distinguish MO, mapped ESP, bipolar ESP, ELF, and raw cubes. */
  kind?: 'mo' | 'esp-mapped' | 'esp-lobes' | 'elf' | 'cube';
}

export type GtoShellType = 'S' | 'P' | 'D' | 'F' | 'G' | 'SP';

export interface GtoPrimitive {
  alpha: number;
  coeff: number;
  coeffP?: number;
}

export interface GtoShell {
  atomIndex: number; // 0-based
  type: GtoShellType;
  primitives: GtoPrimitive[];
  isSpherical?: boolean;
}

export interface MolecularOrbital {
  index: number; // 1-based
  energyHa: number;
  occ: number;
  spin?: 'Alpha' | 'Beta';
  coeffs: number[];
  label?: string;
}

export interface OrbitalBasis {
  shells: GtoShell[];
  mos: MolecularOrbital[];
  homoIndex?: number; // 0-based index into mos
  sphericalD?: boolean;
  /** Spin multiplicity (2S + 1) when known; distinguishes singlet fractional NOONs (1) from ROHF (>1). */
  multiplicity?: number;
}

export type TerminationStatus = 'normal' | 'error' | 'unknown';

export interface OptimizationStep {
  step: number;
  energy?: number;
  maxForce?: number;
  maxForceThresh?: number;
  maxForceConverged?: boolean;
  rmsForce?: number;
  rmsForceThresh?: number;
  rmsForceConverged?: boolean;
  maxDisp?: number;
  maxDispThresh?: number;
  maxDispConverged?: boolean;
  rmsDisp?: number;
  rmsDispThresh?: number;
  rmsDispConverged?: boolean;
  energyChange?: number;
  energyChangeConverged?: boolean;
}

export interface HydrogenBond {
  donor: number;
  hydrogen: number;
  acceptor: number;
  distanceHA: number;
  distanceDA: number;
  angleDHA: number;
}

export interface LogDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  titleEn: string;
  titleEs: string;
  hintEn: string;
  hintEs: string;
}

export interface SummaryInfo {
  method?: string;
  formula?: string;
  charge?: number;
  multiplicity?: number;
  scfEnergy?: number;       // Hartree
  zpe?: number;             // Hartree
  thermalEnergy?: number;   // Hartree (E_elec + thermal energy)
  enthalpy?: number;        // Hartree (H)
  gibbsFreeEnergy?: number; // Hartree (G)
  entropyCalMolK?: number;  // cal/(mol*K)
  temperatureK?: number;    // K
  homoEv?: number;
  lumoEv?: number;
  homoLumoGapEv?: number;
  dipoleDebye?: number;
  dipoleVector?: Vec3;      // Debye components [x, y, z]
  imaginaryCount?: number;
  termination?: TerminationStatus;
  terminationMessage?: string;
  diagnostics?: LogDiagnostic[];
}

export interface ChemDataset {
  id: string;
  name: string;
  source: 'demo' | 'xyz' | 'gaussian' | 'orca' | 'cube' | 'mol' | 'sdf' | 'pdb' | 'cif' | 'molden' | 'fchk';
  description?: string;
  /** Optional TheoDORE-style TD-DFT fragment analysis data (MO weights & transition pairs). */
  theodoreData?: {
    defaultFragmentAAtoms: number[];
    moLabels: string[];
    transitions: Array<{
      state: number;
      energyEv: number;
      oscillatorStrength: number;
      pairs: Array<{
        holeMoIdx: number;
        particleMoIdx: number;
        weight: number;
        coeff?: number;
        deexcitationCoeff?: number;
        spin?: 'Alpha' | 'Beta';
      }>;
    }>;
  };
  rawText?: string;
  frames: Frame[];
  modes: VibrationalMode[];
  excitedStates: ExcitedState[];
  convergence?: OptimizationStep[];
  cube?: CubeVolume;
  orbitalBasis?: OrbitalBasis;
  summary: SummaryInfo;
  scanAxisLabel?: string;
}

export type MeasurementKind = 'distance' | 'angle' | 'dihedral';

export interface Measurement {
  id: string;
  kind: MeasurementKind;
  atoms: number[];
  value: number; // Å or degrees
  visible: boolean;
}

export interface RenderSettings {
  preset: RenderPresetId;
  outputPreset: OutputPresetId;
  canvasBgId: CanvasBgId;
  atomScale: number;
  bondScale: number;
  outlineWidth: number;
  ambientIntensity: number;
  lightIntensity: number;
  showLabels: boolean;
  labelMode: 'symbol-index' | 'index' | 'symbol' | 'charge';
  colorByCharge: boolean;
  showHBonds: boolean;
  showDipole: boolean;
  showIso: boolean;
  isoValue: number;
  isoOpacity: number;
  isoPosColor: string;
  isoNegColor: string;
  espDisplayMode: EspDisplayMode;
  elfColorMode: ElfColorMode;
  showElfSlice: boolean;
  elfSliceAxis: ElfSliceAxis;
  elfSliceOffset: number;
  elfSlicePalette?: ElfSlicePalette;
  elfSliceAtoms?: [number, number, number];
  showModeVectors: boolean;
  modeAmplitude: number;
  modeSpeed: number;
  customColors: Record<string, string>;
  canvasBgOverride: string | null;
  bondColorOverride?: string | null;
  showAxes: boolean;
  showGrid: boolean;
  showPartialBonds: boolean;
  sphereQuality: SphereQuality;
  depthCueing?: boolean;
  studioShadows?: boolean;
  renderPixelRatio?: 'auto' | 1 | 1.5 | 2;
  viewportAspect?: 'free' | '16:9' | '4:3' | '1:1';
  defaultPngScale?: 2 | 3 | 4;
}

export interface ExportOptions {
  scale: 2 | 3 | 4;
  transparent: boolean;
  includeLabels: boolean;
  includeScaleBar?: boolean;
}

export interface ProjectedLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  kind: 'atom' | 'measurement' | 'charge' | 'dipole';
  color?: string;
}
