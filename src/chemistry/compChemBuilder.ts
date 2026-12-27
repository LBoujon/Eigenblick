import { getElement, normalizeSymbol } from './elements';
import type { Atom as Atom3D, MeasurementKind } from '../types';

export type Engine = 'gaussian' | 'orca';
export type JobType =
  | 'opt_freq'
  | 'opt'
  | 'ts'
  | 'irc'
  | 'scan'
  | 'sp'
  | 'tddft'
  | 'opt_s1'
  | 'nmr'
  | 'nbo';
export type SolventModel = 'none' | 'smd' | 'pcm';
export type SpinStates = 'singlets' | 'triplets' | '50-50';
export type IrcDirection = 'both' | 'forward' | 'reverse';
export type MetalBasis = 'SDD' | 'LANL2DZ' | 'def2-TZVP' | 'def2-SVP';

export type FragmentChargeMult = {
  charge: number;
  mult: number;
};

export type ScanCoordinateConfig = {
  kind: MeasurementKind;
  atoms: number[]; // 0-based atom indices
  currentValue: number;
  steps: number;
  stepSize: number; // Å for distance, degrees for angle/dihedral
};

export type ElectronCheckResult = {
  totalElectrons: number;
  isParityValid: boolean;
  suggestedMult: number;
  metalElements: string[];
  hasMetals: boolean;
};

export type CompChemOptions = {
  engine: Engine;
  jobType: JobType;
  functional: string;
  basis: string;
  dispersion: boolean;
  counterpoise: boolean;
  solventModel: SolventModel;
  solventIdx: number;
  nstates: number;
  root: number;
  spinStates: SpinStates;
  useTda: boolean;
  wantNto: boolean;
  wantSoc: boolean;
  charge: number;
  mult: number;
  nprocs: number;
  memGb: number;
  title: string;
  atoms: Atom3D[];
  fragmentStates?: FragmentChargeMult[];
  // Advanced computational chemistry extensions
  ircDirection?: IrcDirection;
  ircMaxPoints?: number;
  ircStepSize?: number;
  scanCoord?: ScanCoordinateConfig | null;
  frozenAtoms?: number[];
  includeFrozen?: boolean;
  useMixedBasis?: boolean;
  metalBasis?: MetalBasis;
  extraKeywords?: string;
};

export type CompChemBuildResult = {
  input: string;
  warnings: string[];
  detectedFragCount: number;
  electronCheck: ElectronCheckResult;
};

export const METHOD_GROUPS: Array<{ labelEs: string; labelEn: string; methods: string[] }> = [
  {
    labelEs: 'DFT (Funcionales)',
    labelEn: 'DFT (Functionals)',
    methods: ['B3LYP', 'CAM-B3LYP', 'wB97X-D', 'M06-2X', 'PBE0', 'TPSSh', 'BLYP', 'M06-L', 'B2PLYP'],
  },
  {
    labelEs: 'Hartree–Fock',
    labelEn: 'Hartree–Fock',
    methods: ['HF'],
  },
  {
    labelEs: 'Perturbacionales (MPn)',
    labelEn: 'Perturbation Theory (MPn)',
    methods: ['MP2', 'SCS-MP2'],
  },
  {
    labelEs: 'Coupled Cluster',
    labelEn: 'Coupled Cluster',
    methods: ['CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)'],
  },
];

/** Methods that are only natively supported in ORCA (not Gaussian 16). */
export const ORCA_ONLY_METHODS = new Set(['SCS-MP2', 'DLPNO-CCSD(T)']);

/** Methods that already include dispersion or are wavefunction methods where D3BJ should not be added blindly. */
export const NO_DISP_METHODS = new Set([
  'HF', 'MP2', 'SCS-MP2', 'CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)', 'wB97X-D', 'M06-2X', 'M06-L',
]);

export const BASIS_SETS = [
  '6-31G(d,p)', '6-311+G(d,p)', '6-311++G(d,p)', 'def2-SVP', 'def2-TZVP', 'def2-TZVPP', 'cc-pVDZ', 'cc-pVTZ', 'aug-cc-pVDZ', 'aug-cc-pVTZ',
];

export const METAL_BASIS_SETS: MetalBasis[] = ['SDD', 'LANL2DZ', 'def2-TZVP', 'def2-SVP'];

export const SOLVENTS: Array<{ labelEs: string; labelEn: string; gaussian: string; orca: string }> = [
  { labelEs: 'Acetonitrilo (MeCN)', labelEn: 'Acetonitrile (MeCN)', gaussian: 'Acetonitrile', orca: 'Acetonitrile' },
  { labelEs: 'Agua (H₂O)', labelEn: 'Water (H₂O)', gaussian: 'Water', orca: 'Water' },
  { labelEs: 'DMSO', labelEn: 'DMSO', gaussian: 'DimethylSulfoxide', orca: 'DMSO' },
  { labelEs: 'Diclorometano (DCM)', labelEn: 'Dichloromethane (DCM)', gaussian: 'Dichloromethane', orca: 'CH2Cl2' },
  { labelEs: 'THF', labelEn: 'THF', gaussian: 'TetraHydroFuran', orca: 'THF' },
  { labelEs: 'Tolueno', labelEn: 'Toluene', gaussian: 'Toluene', orca: 'Toluene' },
  { labelEs: 'Metanol (MeOH)', labelEn: 'Methanol (MeOH)', gaussian: 'Methanol', orca: 'Methanol' },
  { labelEs: 'Cloroformo (CHCl₃)', labelEn: 'Chloroform (CHCl₃)', gaussian: 'Chloroform', orca: 'Chloroform' },
];

export function isMetalOrHeavyElement(symbol: string): boolean {
  const el = getElement(symbol);
  if (el.z < 21) return false;
  // Transition metals, lanthanides, actinides, post-transition metals & heavy atoms (exclude noble gases & lighter nonmetals Se/Br/Kr)
  const nonMetalsHeavy = new Set([33, 34, 35, 36, 52, 53, 54, 85, 86]);
  return !nonMetalsHeavy.has(el.z);
}

export function computeElectronCheck(atoms: Atom3D[], charge: number, mult: number): ElectronCheckResult {
  let totalZ = 0;
  const metalSet = new Set<string>();
  for (const a of atoms) {
    const el = getElement(a.element);
    totalZ += el.z || 6;
    if (isMetalOrHeavyElement(el.symbol)) {
      metalSet.add(el.symbol);
    }
  }
  const totalElectrons = totalZ - charge;
  const isEvenE = totalElectrons >= 0 && totalElectrons % 2 === 0;
  const suggestedMult = isEvenE ? 1 : 2;
  // Spin parity rule: even electrons -> odd multiplicity (1, 3, 5...); odd electrons -> even multiplicity (2, 4, 6...)
  const isParityValid = totalElectrons >= 0 && mult >= 1 && (totalElectrons % 2 === 0 ? mult % 2 === 1 : mult % 2 === 0);
  const metalElements = Array.from(metalSet).sort();
  return {
    totalElectrons,
    isParityValid,
    suggestedMult,
    metalElements,
    hasMetals: metalElements.length > 0,
  };
}

function inferDefaultMult(atoms: Atom3D[], charge: number): number {
  return computeElectronCheck(atoms, charge, 1).suggestedMult;
}

export function isMethodSupportedByEngine(method: string, engine: Engine): boolean {
  if (engine === 'gaussian' && ORCA_ONLY_METHODS.has(method)) return false;
  return true;
}

/** Infers connected molecular fragments (1-indexed) from 3D covalent radii for Counterpoise BSSE. */
export function detect3DFragments(atoms: Atom3D[]): number[] {
  const n = atoms.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i += 1) {
    const ri = getElement(atoms[i].element).covalentRadius;
    for (let j = i + 1; j < n; j += 1) {
      const rj = getElement(atoms[j].element).covalentRadius;
      const a = atoms[i], b = atoms[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (d > 0.35 && d <= ri + rj + 0.42) {
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }
  const frag = new Array<number>(n).fill(0);
  let fId = 0;
  for (let i = 0; i < n; i += 1) {
    if (frag[i] !== 0) continue;
    fId += 1;
    const q = [i];
    frag[i] = fId;
    while (q.length) {
      const cur = q.shift()!;
      for (const nb of adj[cur]) {
        if (frag[nb] === 0) { frag[nb] = fId; q.push(nb); }
      }
    }
  }
  return frag;
}

export function buildDefaultFragmentStates(atoms: Atom3D[], fragIds: number[]): FragmentChargeMult[] {
  const detectedCount = Math.max(1, ...fragIds);
  const nFrags = Math.max(2, detectedCount);
  const assignFrag = (idx: number) => (detectedCount >= 2 ? fragIds[idx] : (idx < Math.ceil(atoms.length / 2) ? 1 : 2));
  return Array.from({ length: nFrags }, (_, fIdx) => {
    const fAtoms = atoms.filter((_, idx) => assignFrag(idx) === fIdx + 1);
    return {
      charge: 0,
      mult: inferDefaultMult(fAtoms, 0),
    };
  });
}

function buildGaussianScanLine(scan: ScanCoordinateConfig): string {
  const code = scan.kind === 'distance' ? 'B' : scan.kind === 'angle' ? 'A' : 'D';
  const idxs = scan.atoms.map((i) => i + 1).join(' ');
  const steps = Math.max(1, Math.round(scan.steps));
  const stepVal = Number.isFinite(scan.stepSize) ? scan.stepSize : (scan.kind === 'distance' ? 0.1 : 10);
  return `${code} ${idxs} S ${steps} ${stepVal.toFixed(scan.kind === 'distance' ? 4 : 2)}`;
}

function buildOrcaScanLine(scan: ScanCoordinateConfig): string {
  const code = scan.kind === 'distance' ? 'B' : scan.kind === 'angle' ? 'A' : 'D';
  const idxs = scan.atoms.join(' '); // ORCA uses 0-based atom indices
  const steps = Math.max(1, Math.round(scan.steps));
  const stepVal = Number.isFinite(scan.stepSize) ? scan.stepSize : (scan.kind === 'distance' ? 0.1 : 10);
  const start = scan.currentValue;
  const end = start + steps * stepVal;
  const prec = scan.kind === 'distance' ? 4 : 2;
  return `${code} ${idxs} = ${start.toFixed(prec)}, ${end.toFixed(prec)}, ${steps + 1}`;
}

export function buildCompChemInput(opts: CompChemOptions): CompChemBuildResult {
  const {
    engine, jobType, functional, basis, dispersion, counterpoise,
    solventModel, solventIdx, nstates, root, spinStates, useTda, wantNto, wantSoc,
    charge, mult, nprocs, memGb, title, atoms, fragmentStates,
    ircDirection = 'both', ircMaxPoints = 30, ircStepSize = 10,
    scanCoord = null, frozenAtoms = [], includeFrozen = false,
    useMixedBasis = false, metalBasis = 'SDD', extraKeywords = '',
  } = opts;

  const warnings: string[] = [];
  const electronCheck = computeElectronCheck(atoms, charge, mult);
  if (!electronCheck.isParityValid) {
    warnings.push(
      `Electron parity mismatch: ${electronCheck.totalElectrons} e⁻ cannot have multiplicity ${mult} (suggested: ${electronCheck.suggestedMult}).`,
    );
  }

  const safeTitle = (title || 'molecula').replace(/[^a-zA-Z0-9_-]/g, '_');
  const isTd = jobType === 'tddft' || jobType === 'opt_s1';
  const fragIds = detect3DFragments(atoms);
  const detectedFragCount = Math.max(1, ...fragIds);
  const nFrags = Math.max(2, detectedFragCount);
  const assignFrag = (idx: number) => (detectedFragCount >= 2 ? fragIds[idx] : (idx < Math.ceil(atoms.length / 2) ? 1 : 2));
  const defaultFragStates = buildDefaultFragmentStates(atoms, fragIds);
  const resolvedFrags: FragmentChargeMult[] = Array.from({ length: nFrags }, (_, i) => (
    fragmentStates?.[i] ?? defaultFragStates[i] ?? { charge: 0, mult: 1 }
  ));

  const frozenSet = new Set(includeFrozen ? frozenAtoms.filter((i) => i >= 0 && i < atoms.length) : []);
  const hasFrozen = frozenSet.size > 0;
  const extraKwClean = extraKeywords.trim().replace(/\s+/g, ' ');

  const metalEls = electronCheck.metalElements;
  const uniqueEls = Array.from(new Set(atoms.map((a) => normalizeSymbol(a.element))));
  const lightEls = uniqueEls.filter((el) => !metalEls.includes(el));
  const applyMixedBasis = useMixedBasis && metalEls.length > 0;

  const formatCoordLine = (a: Atom3D, frag?: number, ghost = false, freezeFlag = false) => {
    const elPart = frag !== undefined
      ? `${a.element}(Fragment=${frag})`.padEnd(14)
      : ghost
        ? `${a.element} :`.padEnd(4)
        : a.element.padEnd(2);
    const freezeCol = freezeFlag ? '  -1' : '';
    return ` ${elPart}${freezeCol}  ${a.x.toFixed(6).padStart(12)}  ${a.y.toFixed(6).padStart(12)}  ${a.z.toFixed(6).padStart(12)}`;
  };

  const coords = atoms.map((a) => formatCoordLine(a)).join('\n');
  const solvent = SOLVENTS[solventIdx] ?? SOLVENTS[0];
  const dispAllowed = dispersion && !NO_DISP_METHODS.has(functional);

  if (engine === 'gaussian') {
    if (ORCA_ONLY_METHODS.has(functional)) {
      warnings.push(
        functional === 'DLPNO-CCSD(T)'
          ? 'DLPNO-CCSD(T) is ORCA-only; Gaussian 16 does not support DLPNO-CCSD(T). Switch to ORCA or select canonical CCSD(T).'
          : 'SCS-MP2 is not a native Gaussian 16 keyword. Switch to ORCA or select canonical MP2.',
      );
    }
    if (jobType === 'scan' && !scanCoord) {
      warnings.push('No 3D measurement selected for relaxed scan; create a distance, angle, or dihedral measurement in the 3D viewport.');
    }

    const gFunc = functional === 'wB97X-D'
      ? 'wB97XD'
      : functional === 'M06-2X'
        ? 'M062X'
        : functional === 'M06-L'
          ? 'M06L'
          : functional === 'SCS-MP2'
            ? 'MP2'
            : functional === 'DLPNO-CCSD(T)'
              ? 'CCSD(T)'
              : functional === 'B2PLYP' && dispersion
                ? 'B2PLYPD3'
                : functional;
    const gBasisSingle = basis.replace('def2-', 'Def2');
    const gMetalBasis = metalBasis.replace('def2-', 'Def2');
    const metalNeedsEcp = metalBasis === 'SDD' || metalBasis === 'LANL2DZ' || metalEls.some((el) => getElement(el).z >= 37);
    const gBasisRoute = applyMixedBasis ? (metalNeedsEcp ? 'GenECP' : 'Gen') : gBasisSingle;

    const dispKw = dispAllowed && gFunc !== 'B2PLYPD3' ? ' EmpiricalDispersion=GD3BJ' : '';
    const scrfKw = solventModel === 'none'
      ? ''
      : solventModel === 'smd'
        ? ` SCRF=(SMD,Solvent=${solvent.gaussian})`
        : ` SCRF=(PCM,Solvent=${solvent.gaussian})`;
    const cpKw = counterpoise ? ` Counterpoise=${nFrags}` : '';

    let jobKw = '';
    if (jobType === 'opt_freq') jobKw = 'Opt Freq';
    else if (jobType === 'opt') jobKw = 'Opt';
    else if (jobType === 'ts') jobKw = 'Opt=(TS,CalcFC,NoEigenTest) Freq';
    else if (jobType === 'irc') {
      const dirPart = ircDirection === 'forward' ? ',Forward' : ircDirection === 'reverse' ? ',Reverse' : '';
      jobKw = `IRC=(CalcFC,MaxPoints=${Math.max(5, Math.round(ircMaxPoints))},StepSize=${Math.max(1, Math.round(ircStepSize))}${dirPart})`;
    } else if (jobType === 'scan') {
      jobKw = 'Opt=ModRedundant';
    } else if (jobType === 'sp') jobKw = '';
    else if (jobType === 'nmr') jobKw = 'NMR=GIAO';
    else if (jobType === 'nbo') jobKw = 'Pop=NBO';
    else if (isTd) {
      const tdMode = useTda ? 'TDA' : 'TD';
      const spinKw = spinStates === 'triplets' ? 'Triplets,' : spinStates === '50-50' ? '50-50,' : 'Singlets,';
      const optPart = jobType === 'opt_s1' ? ' Opt' : '';
      const ntoPart = wantNto ? ' Density=Current Pop=(Full,NTO)' : '';
      jobKw = `${tdMode}=(${spinKw}NStates=${nstates},Root=${root})${optPart}${ntoPart}`;
    }

    const extraPart = extraKwClean ? ` ${extraKwClean}` : '';
    const route = `#p ${gFunc}/${gBasisRoute}${dispKw}${scrfKw}${cpKw}${jobKw ? ` ${jobKw}` : ''}${extraPart}`.replace(/\s+/g, ' ').trim();
    const chgMultLine = counterpoise
      ? `${charge} ${mult} ${resolvedFrags.map((f) => `${f.charge} ${f.mult}`).join(' ')}`
      : `${charge} ${mult}`;
    const gCoords = counterpoise
      ? atoms.map((a, idx) => formatCoordLine(a, assignFrag(idx), false, frozenSet.has(idx))).join('\n')
      : atoms.map((a, idx) => formatCoordLine(a, undefined, false, frozenSet.has(idx))).join('\n');
    const cpNote = counterpoise && detectedFragCount < 2
      ? ' (Check Fragment=1/2 assignments)'
      : '';

    const tailSections: string[] = [];
    if (jobType === 'scan' && scanCoord) {
      tailSections.push(buildGaussianScanLine(scanCoord));
    }
    if (applyMixedBasis) {
      const basisLines: string[] = [];
      if (lightEls.length > 0) {
        basisLines.push(`${lightEls.join(' ')} 0`);
        basisLines.push(gBasisSingle);
        basisLines.push('****');
      }
      basisLines.push(`${metalEls.join(' ')} 0`);
      basisLines.push(gMetalBasis);
      basisLines.push('****');
      tailSections.push(basisLines.join('\n'));
      if (metalNeedsEcp) {
        const ecpEls = metalBasis === 'SDD' || metalBasis === 'LANL2DZ'
          ? metalEls
          : metalEls.filter((el) => getElement(el).z >= 37);
        if (ecpEls.length > 0) {
          tailSections.push(`${ecpEls.join(' ')} 0\n${gMetalBasis}`);
        }
      }
    }

    const tail = tailSections.length > 0 ? `\n\n${tailSections.join('\n\n')}\n\n` : '\n\n';
    return {
      input: `%chk=${safeTitle}.chk\n%nprocshared=${nprocs}\n%mem=${memGb}GB\n${route}\n\n${safeTitle} - generated by Eigenblick${cpNote}\n\n${chgMultLine}\n${gCoords}${tail}`,
      warnings,
      detectedFragCount,
      electronCheck,
    };
  }

  // ORCA 5/6 input
  if (jobType === 'scan' && !scanCoord) {
    warnings.push('No 3D measurement selected for relaxed scan; create a distance, angle, or dihedral measurement in the 3D viewport.');
  }

  const needsCorrAux = ['MP2', 'SCS-MP2', 'B2PLYP', 'CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)'].includes(functional);
  const oFunc = functional === 'wB97X-D'
    ? 'wB97X-D3'
    : functional === 'M06-2X'
      ? 'M062X'
      : functional === 'M06-L'
        ? 'M06L'
        : functional === 'MP2'
          ? 'RI-MP2'
          : functional === 'SCS-MP2'
            ? 'RI-SCS-MP2'
            : functional === 'DLPNO-CCSD(T)'
              ? 'DLPNO-CCSD(T) TightPNO'
              : functional;
  const dispKw = dispAllowed ? ' D3BJ' : '';
  const riKw = needsCorrAux
    ? (basis.startsWith('def2') && !applyMixedBasis ? ` RIJCOSX def2/J ${basis}/C` : ' RIJCOSX AutoAux')
    : (basis.startsWith('def2') && !applyMixedBasis ? ' RIJCOSX def2/J' : ' RIJCOSX AutoAux');
  const solvKw = solventModel === 'none' ? '' : ` CPCM(${solvent.orca})`;
  let jobKw = '';
  if (jobType === 'opt_freq') jobKw = ' Opt Freq';
  else if (jobType === 'opt' || jobType === 'opt_s1' || jobType === 'scan') jobKw = ' Opt';
  else if (jobType === 'ts') jobKw = ' OptTS Freq';
  else if (jobType === 'irc') jobKw = ' IRC';
  else if (jobType === 'nmr') jobKw = ' NMR';
  else if (jobType === 'nbo') jobKw = ' NBO';

  const maxcoreMb = Math.max(500, Math.floor((memGb * 1024 * 0.75) / Math.max(1, nprocs)));
  const extraPart = extraKwClean ? ` ${extraKwClean}` : '';
  const headerLine = `! ${oFunc} ${basis}${dispKw}${riKw}${solvKw}${jobKw} TightSCF${extraPart}`.replace(/\s+/g, ' ').trim();
  const blocks: string[] = [
    headerLine,
    `%pal nprocs ${nprocs} end`,
    `%maxcore ${maxcoreMb}`,
  ];

  if (solventModel === 'smd') {
    blocks.push(`%cpcm\n  smd true\n  SMDsolvent "${solvent.orca}"\nend`);
  }

  if (applyMixedBasis) {
    const basisLines = ['%basis'];
    const orcaMetalGto = metalBasis === 'SDD' ? 'def2-TZVP' : metalBasis;
    for (const el of metalEls) {
      basisLines.push(`  NewGTO ${el} "${orcaMetalGto}" end`);
      const z = getElement(el).z;
      if (metalBasis === 'SDD') {
        basisLines.push(`  NewECP ${el} "SDD" end`);
      } else if (metalBasis === 'LANL2DZ') {
        basisLines.push(`  NewECP ${el} "HayWadt" end`);
      } else if (z >= 37) {
        basisLines.push(`  NewECP ${el} "def2-ECP" end`);
      }
    }
    basisLines.push('end');
    blocks.push(basisLines.join('\n'));
  }

  // %geom block (TS Hessian, relaxed Scan, or Frozen Cartesian constraints)
  const geomLines: string[] = [];
  if (jobType === 'ts') {
    geomLines.push('  Calc_Hess true');
    geomLines.push('  Recalc_Hess 5');
  }
  if (jobType === 'scan' && scanCoord) {
    geomLines.push('  Scan');
    geomLines.push(`    ${buildOrcaScanLine(scanCoord)}`);
    geomLines.push('  end');
  }
  if (hasFrozen) {
    geomLines.push('  Constraints');
    for (const idx of Array.from(frozenSet).sort((a, b) => a - b)) {
      geomLines.push(`    { C ${idx} C }`);
    }
    geomLines.push('  end');
  }
  if (geomLines.length > 0) {
    blocks.push(`%geom\n${geomLines.join('\n')}\nend`);
  }

  if (jobType === 'irc') {
    const dir = ircDirection === 'reverse' ? 'backward' : ircDirection;
    blocks.push(
      `%irc\n  MaxIter ${Math.max(5, Math.round(ircMaxPoints))}\n  InitHess calc_anfreq\n  Direction ${dir}\nend`,
    );
  }

  if (isTd) {
    const tdLines = [
      `%tddft`,
      `  nroots ${nstates}`,
      `  iroot ${root}`,
      `  tda ${useTda ? 'true' : 'false'}`,
    ];
    if (spinStates === 'triplets' || spinStates === '50-50' || wantSoc) {
      tdLines.push(`  triplets true`);
    }
    if (wantSoc) {
      tdLines.push(`  dosoc true`);
    }
    if (wantNto) {
      tdLines.push(`  DoNTO true`);
      tdLines.push(`  NTOStates ${root}`);
    }
    tdLines.push(`end`);
    blocks.push(tdLines.join('\n'));
  }

  if (counterpoise) {
    const spHeader = `! ${oFunc} ${basis}${dispKw}${riKw}${solvKw} TightSCF${extraPart}`.replace(/\s+/g, ' ').trim();
    blocks.push(`# Counterpoise BSSE Job 1: Full complex (${nFrags} fragments)\n* xyz ${charge} ${mult}\n${coords}\n*`);
    for (let f = 1; f <= nFrags; f += 1) {
      const fState = resolvedFrags[f - 1] ?? { charge: 0, mult: 1 };
      const fCoords = atoms.map((a, idx) => formatCoordLine(a, undefined, assignFrag(idx) !== f)).join('\n');
      blocks.push(`$new_job\n# Counterpoise BSSE Job ${f + 1}: Fragment ${f} with ghost atoms (:)\n${spHeader}\n* xyz ${fState.charge} ${fState.mult}\n${fCoords}\n*`);
    }
    return {
      input: `${blocks.join('\n\n')}\n`,
      warnings,
      detectedFragCount,
      electronCheck,
    };
  }

  blocks.push(`* xyz ${charge} ${mult}\n${coords}\n*`);
  return {
    input: `${blocks.join('\n\n')}\n`,
    warnings,
    detectedFragCount,
    electronCheck,
  };
}
