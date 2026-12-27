import { computeFormula, getElement } from '../chemistry/elements';
import { HARTREE_TO_EV } from '../chemistry/units';
import type { Atom, ChemDataset, ExcitedState, Frame, OptimizationStep, TerminationStatus, Vec3, VibrationalMode } from '../types';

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
  const modes: VibrationalMode[] = [];
  const excitedStates: ExcitedState[] = [];
  const mullikenCharges: number[] = [];
  const convergence: OptimizationStep[] = [];

  let termination: TerminationStatus = 'unknown';
  let terminationMessage: string | undefined;
  let lastScfEnergy: number | undefined;
  let zpe: number | undefined;
  let gibbsFreeEnergy: number | undefined;
  let homoHartree: number | undefined;
  let lumoHartree: number | undefined;
  let inVirtBlock = false;
  let dipoleDebye: number | undefined;
  let dipoleVector: Vec3 | undefined;
  let charge: number | undefined;
  let multiplicity: number | undefined;
  let method: string | undefined;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Charge and multiplicity
    const cm = line.match(/Charge\s*=\s*(-?\d+)\s+Multiplicity\s*=\s*(\d+)/);
    if (cm) {
      charge = Number(cm[1]);
      multiplicity = Number(cm[2]);
    }

    // Route section (multi-line support until dashed separator or blank line)
    if (!method && /^\s*#[pPnNtT]?\s+\S/.test(line) && !line.includes('----')) {
      const routeParts: string[] = [line.trim().replace(/^#\S*\s*/, '').trim()];
      let rj = i + 1;
      while (rj < lines.length && rj < i + 8) {
        const rl = lines[rj].trim();
        if (!rl || /^-{5,}/.test(rl)) break;
        routeParts.push(rl);
        rj += 1;
      }
      const joined = routeParts.join(' ').replace(/\s+/g, ' ').trim();
      if (joined.length > 2) method = joined.slice(0, 72);
    }

    // Geometries
    if (line.includes('Standard orientation:')) {
      const geom = parseOrientationBlock(lines, i);
      if (geom.length > 0) standardGeoms.push({ atoms: geom });
    } else if (line.includes('Input orientation:')) {
      const geom = parseOrientationBlock(lines, i);
      if (geom.length > 0) inputGeoms.push({ atoms: geom });
    }

    // SCF energy — associate with the most recent geometry so indices stay aligned in Opt/Scan
    const scf = line.match(/SCF Done:\s+E\([^)]+\)\s*=\s*(-?\d+\.\d+(?:[eEDd][+-]?\d+)?)/);
    if (scf) {
      const val = Number(scf[1].replace(/[Dd]/g, 'E'));
      lastScfEnergy = val;
      if (standardGeoms.length > 0) standardGeoms[standardGeoms.length - 1].energy = val;
      if (inputGeoms.length > 0) inputGeoms[inputGeoms.length - 1].energy = val;
    }

    // Thermochemistry
    const zpeMatch = line.match(/Zero-point correction=\s*(-?\d+\.\d+)/);
    if (zpeMatch) zpe = Number(zpeMatch[1]);

    const gibbsMatch = line.match(/Sum of electronic and thermal Free Energies=\s*(-?\d+\.\d+)/);
    if (gibbsMatch) gibbsFreeEnergy = Number(gibbsMatch[1]);

    // Frontier orbital energies: reset lumoHartree whenever a new occupied eigenvalue block begins
    if (line.includes('Alpha  occ. eigenvalues --')) {
      if (inVirtBlock) {
        lumoHartree = undefined;
        inVirtBlock = false;
      }
      const nums = line.split('--')[1]?.trim().split(/\s+/).map(Number).filter(Number.isFinite) ?? [];
      if (nums.length > 0) homoHartree = nums[nums.length - 1];
    } else if (line.includes('Alpha virt. eigenvalues --')) {
      if (!inVirtBlock) {
        const nums = line.split('--')[1]?.trim().split(/\s+/).map(Number).filter(Number.isFinite) ?? [];
        if (nums.length > 0) lumoHartree = nums[0];
        inVirtBlock = true;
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

    // Harmonic frequencies & normal modes
    if (/^\s*Frequencies\s+--/.test(line)) {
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

    // Termination status
    if (line.includes('Normal termination of Gaussian')) {
      termination = 'normal';
      terminationMessage = line.trim();
    } else if (line.includes('Error termination')) {
      termination = 'error';
      terminationMessage = line.trim();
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

    // TD-DFT excited states + dominant MO transition composition
    const td = line.match(/Excited State\s+(\d+):\s+\S+\s+(-?\d+\.\d+)\s+eV\s+(-?\d+\.\d+)\s+nm\s+f=\s*(-?\d+\.\d+)/);
    if (td) {
      let dominantLabel: string | undefined;
      let bestCoeff = 0;
      let tj = i + 1;
      while (tj < lines.length && tj < i + 12) {
        const tr = lines[tj].match(/^\s*(\d+[AB]?)\s*->\s*(\d+[AB]?)\s+(-?\d+\.\d+)/);
        if (!tr) {
          if (lines[tj].includes('Excited State') || lines[tj].includes('SavETr') || !lines[tj].trim()) break;
          tj += 1;
          continue;
        }
        const coeff = Math.abs(Number(tr[3]));
        if (coeff > bestCoeff) {
          bestCoeff = coeff;
          dominantLabel = `${tr[1]}→${tr[2]} (${Number(tr[3]).toFixed(2)})`;
        }
        tj += 1;
      }
      excitedStates.push({
        state: Number(td[1]),
        energyEv: Number(td[2]),
        wavelengthNm: Number(td[3]),
        oscillatorStrength: Number(td[4]),
        label: dominantLabel,
      });
    }
  }

  const geoms = standardGeoms.length > 0 ? standardGeoms : inputGeoms;
  if (geoms.length === 0) {
    throw new Error('No Standard/Input orientation geometries found in Gaussian log.');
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
  const homoEv = homoHartree !== undefined ? homoHartree * HARTREE_TO_EV : undefined;
  const lumoEv = lumoHartree !== undefined ? lumoHartree * HARTREE_TO_EV : undefined;
  const homoLumoGapEv = homoEv !== undefined && lumoEv !== undefined ? lumoEv - homoEv : undefined;
  const imaginaryCount = modes.filter((m) => m.frequency < 0).length;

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
      gibbsFreeEnergy,
      homoEv,
      lumoEv,
      homoLumoGapEv,
      dipoleDebye,
      dipoleVector,
      imaginaryCount,
      termination,
      terminationMessage,
    },
  };
}
