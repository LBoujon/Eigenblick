import { computeFormula, getElement } from '../chemistry/elements';
import { HARTREE_TO_EV } from '../chemistry/units';
import type { Atom, ChemDataset, ExcitedState, Frame, LogDiagnostic, OptimizationStep, TerminationStatus, Vec3, VibrationalMode } from '../types';

function parseOrientationBlock(lines: string[], startIndex: number): Atom[] {
  const atoms: Atom[] = [];
  let i = startIndex + 1;
  let dashedSeen = 0;
  while (i < lines.length && dashedSeen < 2) {
    if (/^\s*-{10,}\s*$/.test(lines[i])) dashedSeen += 1;
    i += 1;
  }
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*-{10,}\s*$/.test(line) || !line.trim()) break;
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 6) {
      const atomicNumber = Number(parts[1]);
      const x = Number(parts[3]);
      const y = Number(parts[4]);
      const z = Number(parts[5]);
      if (Number.isInteger(atomicNumber) && [x, y, z].every(Number.isFinite)) {
        atoms.push({
          element: getElement(atomicNumber).symbol,
          x,
          y,
          z,
        });
      }
    }
    i += 1;
  }
  return atoms;
}

export function parseGaussianLog(text: string, fileName = 'gaussian.log'): ChemDataset {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  const standardGeoms: { atoms: Atom[]; energy?: number }[] = [];
  const inputGeoms: { atoms: Atom[]; energy?: number }[] = [];
  const zmatGeoms: { atoms: Atom[]; energy?: number }[] = [];
  const modes: VibrationalMode[] = [];
  const excitedStates: ExcitedState[] = [];
  let prevGaussianTdState = 0;
  const mullikenCharges: number[] = [];
  const convergence: OptimizationStep[] = [];

  let termination: TerminationStatus = 'unknown';
  let terminationMessage: string | undefined;
  let lastScfEnergy: number | undefined;
  let zpe: number | undefined;
  let thermalEnergy: number | undefined;
  let enthalpy: number | undefined;
  let gibbsFreeEnergy: number | undefined;
  let entropyCalMolK: number | undefined;
  let temperatureK: number | undefined;
  let alphaHomoHartree: number | undefined;
  let alphaLumoHartree: number | undefined;
  let betaHomoHartree: number | undefined;
  let betaLumoHartree: number | undefined;
  let inAlphaVirtBlock = false;
  let inBetaVirtBlock = false;
  let sawBetaBlock = false;
  let dipoleDebye: number | undefined;
  let dipoleVector: Vec3 | undefined;
  let charge: number | undefined;
  let multiplicity: number | undefined;
  let method: string | undefined;
  const fullRoutes: string[] = [];
  let hasStdForCurrentStep = false;
  let hasScfFailure = false;
  let hasOptMaxSteps = false;
  let hasMemoryError = false;
  let inThermalTable = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Charge and multiplicity
    const cm = line.match(/Charge\s*=\s*(-?\d+)\s+Multiplicity\s*=\s*(\d+)/);
    if (cm) {
      charge = Number(cm[1]);
      multiplicity = Number(cm[2]);
    }

    // Route section (multi-line support until dashed separator or blank line; keep full route for job detection)
    if (/^\s*#[pPnNtT]?\s+\S/.test(line) && !line.includes('----')) {
      const routeParts: string[] = [line.trim().replace(/^#\S*\s*/, '').trim()];
      let rj = i + 1;
      while (rj < lines.length && rj < i + 12) {
        const rl = lines[rj].trim();
        if (!rl || /^-{5,}/.test(rl)) break;
        routeParts.push(rl);
        rj += 1;
      }
      const joined = routeParts.join(' ').replace(/\s+/g, ' ').trim();
      if (joined.length > 2) {
        fullRoutes.push(joined);
        if (!method) method = joined.slice(0, 72);
      }
    }

    // Geometries (track Standard, Input, and Z-Matrix orientations separately without mixing frames)
    if (line.includes('Standard orientation:')) {
      const geom = parseOrientationBlock(lines, i);
      if (geom.length > 0) {
        standardGeoms.push({ atoms: geom });
        hasStdForCurrentStep = true;
      }
    } else if (line.includes('Input orientation:')) {
      const geom = parseOrientationBlock(lines, i);
      if (geom.length > 0) {
        inputGeoms.push({ atoms: geom });
        hasStdForCurrentStep = false;
      }
    } else if (line.includes('Z-Matrix orientation:')) {
      const geom = parseOrientationBlock(lines, i);
      if (geom.length > 0) {
        zmatGeoms.push({ atoms: geom });
      }
    }

    // Electronic energy: SCF Done, plus correlated post-HF (MP2, double-hybrid, CCSD, CCSD(T))
    // and TD-DFT excited-state total energies (which supersede the reference SCF energy for that step).
    let stepEnergy: number | undefined;
    const scf = line.match(/SCF Done:\s+E\([^)]+\)\s*=\s*(-?\d+\.\d+(?:[eEDd][+-]?\d+)?)/);
    if (scf) {
      stepEnergy = Number(scf[1].replace(/[Dd]/g, 'E'));
    } else {
      const corrMatch =
        line.match(/EUMP2\s*=\s*(-?\d+\.\d+(?:[eEDd][+-]?\d+)?)/) ||
        line.match(/E\((?:B2PLYP|mPW2PLYP|DSD-[^)]+|PBE0-DH|CORR)\)\s*=\s*(-?\d+\.\d+(?:[eEDd][+-]?\d+)?)/i) ||
        line.match(/CCSD\(T\)\s*=\s*(-?\d+\.\d+(?:[eEDd][+-]?\d+)?)/) ||
        line.match(/Total Energy,\s+E\(TD-HF\/TD-DFT\)\s*=\s*(-?\d+\.\d+(?:[eEDd][+-]?\d+)?)/);
      if (corrMatch) {
        stepEnergy = Number(corrMatch[1].replace(/[Dd]/g, 'E'));
      }
    }
    if (stepEnergy !== undefined && Number.isFinite(stepEnergy)) {
      lastScfEnergy = stepEnergy;
      if (standardGeoms.length > 0 && (hasStdForCurrentStep || inputGeoms.length === 0)) {
        standardGeoms[standardGeoms.length - 1].energy = stepEnergy;
      }
      if (inputGeoms.length > 0) {
        inputGeoms[inputGeoms.length - 1].energy = stepEnergy;
      }
      if (zmatGeoms.length > 0) {
        zmatGeoms[zmatGeoms.length - 1].energy = stepEnergy;
      }
    }

    // Thermochemistry
    const tempMatch = line.match(/Temperature\s+(\d+\.\d+)\s+Kelvin/i);
    if (tempMatch) temperatureK = Number(tempMatch[1]);

    const zpeMatch = line.match(/Zero-point correction=\s*(-?\d+\.\d+)/);
    if (zpeMatch) zpe = Number(zpeMatch[1]);

    const thermEMatch = line.match(/Sum of electronic and thermal Energies=\s*(-?\d+\.\d+)/);
    if (thermEMatch) thermalEnergy = Number(thermEMatch[1]);

    const enthMatch = line.match(/Sum of electronic and thermal Enthalpies=\s*(-?\d+\.\d+)/);
    if (enthMatch) enthalpy = Number(enthMatch[1]);

    const gibbsMatch = line.match(/Sum of electronic and thermal Free Energies=\s*(-?\d+\.\d+)/);
    if (gibbsMatch) gibbsFreeEnergy = Number(gibbsMatch[1]);

    if (line.includes('E (Thermal)') && line.includes('CV') && line.includes('S')) {
      inThermalTable = true;
    } else if (inThermalTable && /^\s*Total\s+/.test(line)) {
      const tp = line.trim().split(/\s+/);
      if (tp.length >= 4) {
        const sVal = Number(tp[3]);
        if (Number.isFinite(sVal)) entropyCalMolK = sVal;
      }
      inThermalTable = false;
    }

    // Frontier orbital energies (Alpha & Beta): reset on each new SCF eigenvalue block
    if (line.includes('Alpha  occ. eigenvalues --')) {
      if (inAlphaVirtBlock || sawBetaBlock) {
        alphaLumoHartree = undefined;
        betaHomoHartree = undefined;
        betaLumoHartree = undefined;
        inAlphaVirtBlock = false;
        inBetaVirtBlock = false;
        sawBetaBlock = false;
      }
      const nums = (line.split('--')[1]?.match(/-?\d+\.\d+/g) ?? []).map(Number).filter(Number.isFinite);
      if (nums.length > 0) alphaHomoHartree = nums[nums.length - 1];
    } else if (line.includes('Alpha virt. eigenvalues --')) {
      if (!inAlphaVirtBlock) {
        const nums = (line.split('--')[1]?.match(/-?\d+\.\d+/g) ?? []).map(Number).filter(Number.isFinite);
        if (nums.length > 0) alphaLumoHartree = nums[0];
        inAlphaVirtBlock = true;
      }
    } else if (line.includes('Beta  occ. eigenvalues --')) {
      sawBetaBlock = true;
      if (inBetaVirtBlock) {
        betaLumoHartree = undefined;
        inBetaVirtBlock = false;
      }
      const nums = (line.split('--')[1]?.match(/-?\d+\.\d+/g) ?? []).map(Number).filter(Number.isFinite);
      if (nums.length > 0) betaHomoHartree = nums[nums.length - 1];
    } else if (line.includes('Beta virt. eigenvalues --')) {
      sawBetaBlock = true;
      if (!inBetaVirtBlock) {
        const nums = (line.split('--')[1]?.match(/-?\d+\.\d+/g) ?? []).map(Number).filter(Number.isFinite);
        if (nums.length > 0) betaLumoHartree = nums[0];
        inBetaVirtBlock = true;
      }
    }

    // Dipole moment
    if (line.includes('Dipole moment (field-independent basis, Debye):')) {
      const next = lines[i + 1] ?? '';
      const dm = next.match(/X=\s*(-?\d+\.\d+)\s+Y=\s*(-?\d+\.\d+)\s+Z=\s*(-?\d+\.\d+)\s+Tot=\s*(-?\d+\.\d+)/);
      if (dm) {
        dipoleVector = [Number(dm[1]), Number(dm[2]), Number(dm[3])];
        dipoleDebye = Number(dm[4]);
      }
    }

    // Mulliken charges (overwrite with latest block)
    if (line.includes('Mulliken charges:') || line.includes('Mulliken atomic charges:')) {
      mullikenCharges.length = 0;
      let j = i + 2;
      while (j < lines.length) {
        const ql = lines[j].trim();
        if (!ql || ql.startsWith('Sum of Mulliken') || ql.startsWith('Electronic')) break;
        const qp = ql.split(/\s+/);
        if (qp.length >= 3) {
          const q = Number(qp[2]);
          if (Number.isFinite(q)) mullikenCharges.push(q);
        }
        j += 1;
      }
    }

    // Reset vibrational modes at the start of a new frequency calculation block (multi-step / --Link1--)
    if (line.includes('Harmonic frequencies')) {
      modes.length = 0;
    }

    // Harmonic frequencies & normal modes
    if (/^\s*Frequencies\s+--/.test(line)) {
      if (modes.length > 0) {
        const prev1 = lines[i - 1]?.trim() ?? '';
        const prev2 = lines[i - 2]?.trim() ?? '';
        if (/^1(?:\s+\d+)*$/.test(prev2) || /^1(?:\s+\d+)*$/.test(prev1)) {
          modes.length = 0;
        }
      }
      const freqs = line.split('--')[1]?.trim().split(/\s+/).map(Number).filter(Number.isFinite) ?? [];
      let irs: number[] = new Array(freqs.length).fill(0);
      let j = i + 1;
      while (j < lines.length && j < i + 12) {
        if (/^\s*IR Inten\s+--/.test(lines[j])) {
          irs = lines[j].split('--')[1]?.trim().split(/\s+/).map(Number).filter(Number.isFinite) ?? irs;
        }
        if (/^\s*Atom\s+AN\s+X\s+Y\s+Z/.test(lines[j])) {
          j += 1;
          break;
        }
        j += 1;
      }

      const dispSets: Vec3[][] = freqs.map(() => []);
      while (j < lines.length) {
        const dl = lines[j].trim();
        if (!dl) break;
        const toks = dl.split(/\s+/);
        if (toks.length < 5 || !/^\d+$/.test(toks[0])) break;
        for (let m = 0; m < freqs.length; m += 1) {
          const base = 2 + m * 3;
          if (base + 2 < toks.length) {
            dispSets[m].push([
              Number(toks[base]) || 0,
              Number(toks[base + 1]) || 0,
              Number(toks[base + 2]) || 0,
            ]);
          }
        }
        j += 1;
      }

      freqs.forEach((freq, m) => {
        modes.push({
          index: modes.length + 1,
          frequency: freq,
          irIntensity: irs[m] ?? 0,
          displacements: dispSets[m],
        });
      });
    }

    // Termination status & error patterns
    if (line.includes('Normal termination of Gaussian')) {
      termination = 'normal';
      terminationMessage = line.trim();
    } else if (line.includes('Error termination')) {
      termination = 'error';
      terminationMessage = line.trim();
    }
    if (line.includes('Convergence failure -- run terminated') || /l502\.exe/i.test(line)) {
      hasScfFailure = true;
    }
    if (line.includes('Number of steps exceeded') || line.includes('Optimization stopped')) {
      hasOptMaxSteps = true;
    }
    if (line.includes('galloc: could not allocate memory') || line.includes('Out of memory') || line.includes('NtrErr')) {
      hasMemoryError = true;
    }

    // Geometry optimization convergence criteria
    if (line.includes('Item') && line.includes('Value') && line.includes('Threshold') && line.includes('Converged')) {
      const stepObj: OptimizationStep = {
        step: convergence.length + 1,
        energy: lastScfEnergy,
      };
      let found = false;
      for (let cj = i + 1; cj < Math.min(lines.length, i + 8); cj += 1) {
        const cl = lines[cj].trim();
        const cm = cl.match(/^(Maximum Force|RMS\s+Force|Maximum Displacement|RMS\s+Displacement)\s+(-?\d+\.\d+(?:[eEdD][+-]?\d+)?)\s+(\d+\.\d+(?:[eEdD][+-]?\d+)?)\s+(YES|NO)/i);
        if (!cm) continue;
        const val = Number(cm[2].replace(/[dD]/g, 'E'));
        const thr = Number(cm[3].replace(/[dD]/g, 'E'));
        const ok = cm[4].toUpperCase() === 'YES';
        const key = cm[1].replace(/\s+/g, ' ').toLowerCase();
        if (key === 'maximum force') {
          stepObj.maxForce = val; stepObj.maxForceThresh = thr; stepObj.maxForceConverged = ok; found = true;
        } else if (key === 'rms force') {
          stepObj.rmsForce = val; stepObj.rmsForceThresh = thr; stepObj.rmsForceConverged = ok; found = true;
        } else if (key === 'maximum displacement') {
          stepObj.maxDisp = val; stepObj.maxDispThresh = thr; stepObj.maxDispConverged = ok; found = true;
        } else if (key === 'rms displacement') {
          stepObj.rmsDisp = val; stepObj.rmsDispThresh = thr; stepObj.rmsDispConverged = ok; found = true;
        }
      }
      if (found) convergence.push(stepObj);
    }

    // TD-DFT excited states + dominant MO transition composition (excitations -> and de-excitations <-)
    const td = line.match(/Excited State\s+(\d+):\s+(\S+)\s+(-?\d+\.\d+)\s+eV\s+(-?\d+\.\d+)\s+nm\s+f=\s*(-?\d+\.\d+)/);
    if (td) {
      const stateNum = Number(td[1]);
      if (excitedStates.length > 0 && stateNum <= prevGaussianTdState) {
        excitedStates.length = 0;
      }
      prevGaussianTdState = stateNum;
      const multToken = td[2];
      const stateMult: 'singlet' | 'triplet' | undefined = /^(?:triplet|3\.0+)/i.test(multToken)
        ? 'triplet'
        : /^(?:singlet|1\.0+)/i.test(multToken)
          ? 'singlet'
          : undefined;
      let dominantLabel: string | undefined;
      let bestCoeff = 0;
      const pairMap = new Map<
        string,
        { holeMoIdx: number; particleMoIdx: number; xCoeff: number; yCoeff: number; spin?: 'Alpha' | 'Beta' }
      >();
      let tj = i + 1;
      while (tj < lines.length) {
        const tr = lines[tj].match(/^\s*(\d+)([AB]?)\s*(->|<-)\s*(\d+)([AB]?)\s+(-?\d+\.\d+)/i);
        if (!tr) {
          if (lines[tj].includes('Excited State') || lines[tj].includes('SavETr') || !lines[tj].trim()) break;
          tj += 1;
          continue;
        }
        const rawCoeff = Number(tr[6]);
        const arrow = tr[3];
        const left1 = Number(tr[1]);
        const right1 = Number(tr[4]);
        const spinChar = (tr[2] || tr[5]).toUpperCase();
        const spin: 'Alpha' | 'Beta' | undefined =
          spinChar === 'A' ? 'Alpha' : spinChar === 'B' ? 'Beta' : undefined;
        if (Number.isInteger(left1) && Number.isInteger(right1) && left1 >= 1 && right1 >= 1 && Number.isFinite(rawCoeff) && rawCoeff !== 0) {
          // Gaussian prints both "occ -> virt" (X) and "occ <- virt" (Y); normalize if a file ever writes "virt <- occ".
          const isDeexc = arrow === '<-';
          const hole1 = isDeexc && left1 > right1 ? right1 : left1;
          const part1 = isDeexc && left1 > right1 ? left1 : right1;
          const key = `${spin ?? 'R'}:${hole1 - 1}:${part1 - 1}`;
          let entry = pairMap.get(key);
          if (!entry) {
            entry = { holeMoIdx: hole1 - 1, particleMoIdx: part1 - 1, xCoeff: 0, yCoeff: 0, spin };
            pairMap.set(key, entry);
          }
          if (isDeexc) {
            entry.yCoeff += rawCoeff;
          } else {
            entry.xCoeff += rawCoeff;
            if (Math.abs(rawCoeff) > bestCoeff) {
              bestCoeff = Math.abs(rawCoeff);
              dominantLabel = `${tr[1]}${tr[2]}→${tr[4]}${tr[5]} (${rawCoeff.toFixed(2)})`;
            }
          }
        }
        tj += 1;
      }
      const transitions: NonNullable<ExcitedState['transitions']> = [];
      for (const entry of pairMap.values()) {
        // Full TD-DFT 1TDM amplitude combines excitation X and de-excitation Y as (X + Y)
        // (Plasser, J. Chem. Phys. 2012, 137, 22A514). Reduces identically to X in TDA.
        const combined = entry.xCoeff + entry.yCoeff;
        if (Math.abs(combined) > 1e-12) {
          transitions.push({
            holeMoIdx: entry.holeMoIdx,
            particleMoIdx: entry.particleMoIdx,
            weight: combined * combined,
            coeff: combined,
            ...(entry.yCoeff !== 0 ? { deexcitationCoeff: entry.yCoeff } : {}),
            ...(entry.spin ? { spin: entry.spin } : {}),
          });
        }
      }
      excitedStates.push({
        state: Number(td[1]),
        energyEv: Number(td[3]),
        wavelengthNm: Number(td[4]),
        oscillatorStrength: Number(td[5]),
        label: dominantLabel,
        ...(stateMult ? { multiplicity: stateMult } : {}),
        ...(transitions.length > 0 ? { transitions } : {}),
      });
    }
  }

  const geoms =
    standardGeoms.length > 0 && standardGeoms.length >= inputGeoms.length
      ? standardGeoms
      : inputGeoms.length > 0
        ? inputGeoms
        : zmatGeoms;
  if (geoms.length === 0) {
    throw new Error('No Standard/Input/Z-Matrix orientation geometries found in Gaussian log.');
  }

  const frames: Frame[] = geoms.map((entry, idx) => {
    const cloned = entry.atoms.map((a, ai) => ({
      ...a,
      charge: idx === geoms.length - 1 && mullikenCharges[ai] !== undefined ? mullikenCharges[ai] : undefined,
    }));
    return {
      label: `Step ${idx + 1}`,
      atoms: cloned,
      energy: entry.energy,
    };
  });

  const lastAtoms = frames[frames.length - 1].atoms;
  const homoHartree =
    alphaHomoHartree !== undefined && betaHomoHartree !== undefined
      ? Math.max(alphaHomoHartree, betaHomoHartree)
      : (alphaHomoHartree ?? betaHomoHartree);
  const lumoHartree =
    alphaLumoHartree !== undefined && betaLumoHartree !== undefined
      ? Math.min(alphaLumoHartree, betaLumoHartree)
      : (alphaLumoHartree ?? betaLumoHartree);
  const homoEv = homoHartree !== undefined ? homoHartree * HARTREE_TO_EV : undefined;
  const lumoEv = lumoHartree !== undefined ? lumoHartree * HARTREE_TO_EV : undefined;
  const homoLumoGapEv = homoEv !== undefined && lumoEv !== undefined ? lumoEv - homoEv : undefined;
  const imaginaryCount = modes.filter((m) => m.frequency < 0).length;

  const diagnostics: LogDiagnostic[] = [];
  if (hasScfFailure) {
    diagnostics.push({
      severity: 'error',
      code: 'G16_SCF_FAIL',
      titleEn: 'SCF failed to converge (L502)',
      titleEs: 'Fallo de convergencia SCF (L502)',
      hintEn: 'Try SCF=(XQC,MaxCycle=256) or verify charge, spin multiplicity, and initial geometry.',
      hintEs: 'Prueba SCF=(XQC,MaxCycle=256) o revisa carga, multiplicidad y geometría inicial.',
    });
  }
  if (hasOptMaxSteps) {
    diagnostics.push({
      severity: 'error',
      code: 'G16_OPT_MAXSTEPS',
      titleEn: 'Geometry optimization exceeded maximum cycles',
      titleEs: 'La optimización superó el máximo de pasos',
      hintEn: 'Restart from the last frame using Opt=(MaxCycles=150,CalcFC) or check flat modes.',
      hintEs: 'Reinicia desde el último paso con Opt=(MaxCycles=150,CalcFC) o revisa modos planos.',
    });
  }
  if (hasMemoryError) {
    diagnostics.push({
      severity: 'error',
      code: 'G16_MEMORY',
      titleEn: 'Memory or scratch disk allocation failure',
      titleEs: 'Error de memoria o disco temporal',
      hintEn: 'Increase %mem or verify scratch disk space (%rwf / GAUSS_SCRDIR).',
      hintEs: 'Aumenta %mem o comprueba el espacio en disco temporal (%rwf / GAUSS_SCRDIR).',
    });
  }
  if (termination === 'error' && diagnostics.length === 0) {
    diagnostics.push({
      severity: 'error',
      code: 'G16_ERROR_TERM',
      titleEn: 'Gaussian terminated with an error',
      titleEs: 'Gaussian terminó con error',
      hintEn: terminationMessage || 'Inspect the end of the raw log for the failing link.',
      hintEs: terminationMessage || 'Revisa el final del log en bruto para ver el enlace que falló.',
    });
  }
  const isTsJob = fullRoutes.some((r) => /\b(ts|qst2|qst3|saddle)\b/i.test(r));
  if (imaginaryCount > 0 && !isTsJob) {
    diagnostics.push({
      severity: 'warning',
      code: 'IMAGINARY_MODES',
      titleEn: `${imaginaryCount} imaginary ${imaginaryCount === 1 ? 'frequency' : 'frequencies'} found`,
      titleEs: `${imaginaryCount} ${imaginaryCount === 1 ? 'frecuencia imaginaria detectada' : 'frecuencias imaginarias detectadas'}`,
      hintEn: 'Not a true minimum. Use the 3D TS Fixer (±Mode) to displace along the imaginary mode and re-optimize.',
      hintEs: 'No es un mínimo verdadero. Usa el TS Fixer (±Mode) en el panel 3D para desplazar el modo imaginario y reoptimizar.',
    });
  } else if (isTsJob && imaginaryCount > 1) {
    diagnostics.push({
      severity: 'warning',
      code: 'TS_MULTI_IMAG',
      titleEn: `Higher-order saddle point (${imaginaryCount} imaginary modes)`,
      titleEs: `Punto silla de orden superior (${imaginaryCount} modos imaginarios)`,
      hintEn: 'A true transition state has exactly 1 imaginary frequency. Displace along the undesired mode using TS Fixer.',
      hintEs: 'Un estado de transición verdadero tiene exactamente 1 frecuencia imaginaria. Desplaza el modo espurio con TS Fixer.',
    });
  }

  return {
    id: `gaussian-${Date.now()}`,
    name: fileName,
    source: 'gaussian',
    frames,
    modes,
    excitedStates,
    convergence: convergence.length > 0 ? convergence : undefined,
    summary: {
      method,
      formula: computeFormula(lastAtoms),
      charge,
      multiplicity,
      scfEnergy: lastScfEnergy,
      zpe,
      thermalEnergy,
      enthalpy,
      gibbsFreeEnergy,
      entropyCalMolK,
      temperatureK,
      homoEv,
      lumoEv,
      homoLumoGapEv,
      dipoleDebye,
      dipoleVector,
      imaginaryCount,
      termination,
      terminationMessage,
      diagnostics: diagnostics.length > 0 ? diagnostics : undefined,
    },
  };
}
