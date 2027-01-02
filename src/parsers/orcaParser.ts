import { computeFormula, normalizeSymbol } from '../chemistry/elements';
import type { Atom, ChemDataset, ExcitedState, Frame, LogDiagnostic, OptimizationStep, TerminationStatus, Vec3, VibrationalMode } from '../types';

export function parseOrcaOut(text: string, fileName = 'orca.out'): ChemDataset {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  const geoms: { atoms: Atom[]; energy?: number }[] = [];
  const rawFreqs: number[] = [];
  const irByMode = new Map<number, number>();
  const normalModesCols = new Map<number, number[]>();
  const excitedStates: ExcitedState[] = [];
  type OrcaMultiplicity = 'singlet' | 'triplet' | 'unknown';
  const orcaKey = (mult: OrcaMultiplicity, stateNum: number) =>
    `${mult === 'triplet' ? 'T' : mult === 'singlet' ? 'S' : 'U'}:${stateNum}`;
  const clearOrcaMult = (prefix: string) => {
    for (const k of Array.from(orcaStateTransitions.keys())) {
      if (k.startsWith(prefix)) orcaStateTransitions.delete(k);
    }
    for (const k of Array.from(orcaStateMeta.keys())) {
      if (k.startsWith(prefix)) orcaStateMeta.delete(k);
    }
  };
  const orcaStateTransitions = new Map<string, NonNullable<ExcitedState['transitions']>>();
  const orcaStateMeta = new Map<string, { state: number; mult: OrcaMultiplicity; energyEv: number; wavelengthNm: number; label?: string }>();
  const matchedOrcaKeys = new Set<string>();
  let currentOrcaMult: OrcaMultiplicity = 'unknown';
  const mullikenCharges: number[] = [];
  const convergence: OptimizationStep[] = [];

  let termination: TerminationStatus = 'unknown';
  let terminationMessage: string | undefined;
  let lastEnergy: number | undefined;
  let zpe: number | undefined;
  let thermalEnergy: number | undefined;
  let enthalpy: number | undefined;
  let gibbsFreeEnergy: number | undefined;
  let finalEntropyTermEh: number | undefined;
  let temperatureK: number | undefined;
  let homoEv: number | undefined;
  let lumoEv: number | undefined;
  let dipoleDebye: number | undefined;
  let dipoleVector: Vec3 | undefined;
  let charge: number | undefined;
  let multiplicity: number | undefined;
  let method: string | undefined;
  let hasScfFailure = false;
  let hasOptFailure = false;
  let hasMemoryError = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Input keyword line
    if (!method && /^\|\s*\d+>\s*!/.test(line)) {
      method = line.replace(/^\|\s*\d+>\s*!\s*/, '').trim().slice(0, 72);
    }
    const cm = line.match(/Total Charge\s+Charge\s+\.+\s+(-?\d+)/);
    if (cm) charge = Number(cm[1]);
    const mm = line.match(/Multiplicity\s+Mult\s+\.+\s+(\d+)/);
    if (mm) multiplicity = Number(mm[1]);

    // Geometries
    if (line.includes('CARTESIAN COORDINATES (ANGSTROEM)')) {
      const atoms: Atom[] = [];
      let j = i + 2;
      while (j < lines.length) {
        const cl = lines[j].trim();
        if (!cl || cl.startsWith('---')) break;
        const p = cl.split(/\s+/);
        if (p.length >= 4) {
          const x = Number(p[1]);
          const y = Number(p[2]);
          const z = Number(p[3]);
          if ([x, y, z].every(Number.isFinite)) {
            atoms.push({ element: normalizeSymbol(p[0]), x, y, z });
          }
        }
        j += 1;
      }
      if (atoms.length > 0) geoms.push({ atoms });
    }

    // Final single point energy (attach to latest geometry)
    const spe = line.match(/FINAL SINGLE POINT ENERGY\s+(-?\d+\.\d+)/);
    if (spe) {
      const val = Number(spe[1]);
      lastEnergy = val;
      if (geoms.length > 0) geoms[geoms.length - 1].energy = val;
    }

    // Orbital energies (ORCA 5 & 6: NO OCC E(Eh) E(eV), including SPIN UP & SPIN DOWN) — overwrite with latest SCF block
    if (line.trim() === 'ORBITAL ENERGIES') {
      let j = i + 1;
      let blockHomo: number | undefined;
      let blockLumo: number | undefined;
      let chanHomo: number | undefined;
      let chanLumo: number | undefined;
      const flushChannel = () => {
        if (chanHomo !== undefined) {
          blockHomo = blockHomo === undefined ? chanHomo : Math.max(blockHomo, chanHomo);
        }
        if (chanLumo !== undefined) {
          blockLumo = blockLumo === undefined ? chanLumo : Math.min(blockLumo, chanLumo);
        }
        chanHomo = undefined;
        chanLumo = undefined;
      };
      while (j < lines.length && !/^\s*NO\s+OCC\s+E\(Eh\)/i.test(lines[j])) {
        if (j > i + 6) break;
        j += 1;
      }
      j += 1;
      while (j < lines.length) {
        const ol = lines[j].trim();
        if (ol.startsWith('---')) break;
        if (ol.startsWith('*')) {
          if (/^\*\s*only the first\b/i.test(ol)) {
            j += 1;
            continue;
          }
          break;
        }
        if (!ol) {
          // Look ahead for SPIN DOWN ORBITALS separated by blank line(s)
          let peek = j + 1;
          while (peek < lines.length && !lines[peek].trim()) peek += 1;
          if (peek < lines.length && /^SPIN\s+DOWN/i.test(lines[peek].trim())) {
            j = peek;
            continue;
          }
          break;
        }
        if (/^SPIN\s+DOWN/i.test(ol)) {
          flushChannel();
          j += 1;
          while (j < lines.length && !/^\s*NO\s+OCC\s+E\(Eh\)/i.test(lines[j])) {
            if (lines[j].trim().startsWith('---') || lines[j].trim().startsWith('*')) break;
            j += 1;
          }
          j += 1;
          continue;
        }
        if (/^NO\s+OCC\s+E\(Eh\)/i.test(ol) || /^SPIN\s+UP/i.test(ol)) {
          j += 1;
          continue;
        }
        const p = ol.split(/\s+/);
        if (p.length >= 4 && /^\d+$/.test(p[0])) {
          const occ = Number(p[1]);
          const ev = Number(p[3]);
          if (Number.isFinite(occ) && Number.isFinite(ev)) {
            if (occ > 0.5) {
              chanHomo = ev;
            } else if (chanLumo === undefined) {
              chanLumo = ev;
            }
          }
        }
        j += 1;
      }
      flushChannel();
      if (blockHomo !== undefined) homoEv = blockHomo;
      if (blockLumo !== undefined) lumoEv = blockLumo;
    }

    // Thermochemistry (ORCA 5 & 6: some lines use '...' and others use plain whitespace)
    const tempM = line.match(/Temperature\s+(?:\.+\s+)?(\d+\.\d+)\s+K/);
    if (tempM) temperatureK = Number(tempM[1]);
    const zpeM = line.match(/Zero point energy\s+(?:\.+\s+)?(-?\d+\.\d+)\s+Eh/);
    if (zpeM) zpe = Number(zpeM[1]);
    const uM = line.match(/Total thermal energy\s+(?:\.+\s+)?(-?\d+\.\d+)\s+Eh/i);
    if (uM) thermalEnergy = Number(uM[1]);
    const hM = line.match(/Total Enthalpy\s+(?:\.+\s+)?(-?\d+\.\d+)\s+Eh/i);
    if (hM) enthalpy = Number(hM[1]);
    const sM = line.match(/Final entropy term\s+(?:\.+\s+)?(-?\d+\.\d+)\s+Eh/i);
    if (sM) finalEntropyTermEh = Number(sM[1]);
    const gM = line.match(/Final Gibbs free energy\s+(?:\.+\s+)?(-?\d+\.\d+)\s+Eh/i);
    if (gM) gibbsFreeEnergy = Number(gM[1]);

    // Dipole moment (ORCA 5 & 6: a.u. line or Debye components line)
    const dVec = line.match(/Total Dipole Moment\s*:\s*(-?\d+\.\d+)\s+(-?\d+\.\d+)\s+(-?\d+\.\d+)/);
    if (dVec) {
      dipoleVector = [
        Number(dVec[1]) * 2.541746473,
        Number(dVec[2]) * 2.541746473,
        Number(dVec[3]) * 2.541746473,
      ];
      if (dipoleDebye === undefined) {
        dipoleDebye = Math.hypot(dipoleVector[0], dipoleVector[1], dipoleVector[2]);
      }
    }
    const dMag = line.match(/Magnitude \(Debye\)\s*:\s*(-?\d+\.\d+)/);
    if (dMag) dipoleDebye = Number(dMag[1]);

    // Mulliken atomic charges
    if (line.includes('MULLIKEN ATOMIC CHARGES')) {
      mullikenCharges.length = 0;
      let j = i + 2;
      while (j < lines.length) {
        const ql = lines[j].trim();
        if (!ql || ql.startsWith('Sum of atomic')) break;
        const qp = ql.match(/^\d+\s+[A-Za-z]+\s*:\s*(-?\d+\.\d+)/);
        if (qp) mullikenCharges.push(Number(qp[1]));
        j += 1;
      }
    }

    // Vibrational frequencies
    if (line.includes('VIBRATIONAL FREQUENCIES')) {
      rawFreqs.length = 0;
      irByMode.clear();
      let j = i + 1;
      while (j < lines.length && !/^\s*\d+:\s+/.test(lines[j])) j += 1;
      while (j < lines.length) {
        const fm = lines[j].match(/^\s*\d+:\s+(-?\d+\.\d+)\s+cm\*\*-1/);
        if (!fm) break;
        rawFreqs.push(Number(fm[1]));
        j += 1;
      }
    }

    // IR spectrum
    if (line.includes('IR SPECTRUM')) {
      irByMode.clear();
      let j = i + 1;
      while (j < lines.length && !/^\s*\d+:\s+/.test(lines[j])) j += 1;
      while (j < lines.length) {
        const im = lines[j].match(/^\s*(\d+):\s+(-?\d+\.\d+)\s+(-?\d+\.\d+)\s+(-?\d+\.\d+)/);
        if (!im) break;
        const modeIdx = Number(im[1]);
        const intKmMol = Number(im[4]);
        irByMode.set(modeIdx, intKmMol);
        j += 1;
      }
    }

    // Normal modes matrix
    if (line.includes('NORMAL MODES') && lines[i + 1]?.includes('---')) {
      normalModesCols.clear();
      let j = i + 2;
      while (j < lines.length && !/^\s*0\s+/.test(lines[j])) j += 1;
      while (j < lines.length) {
        const headerLine = lines[j].trim();
        if (!headerLine || headerLine.includes('IR SPECTRUM') || headerLine.includes('---')) break;
        const cols = headerLine.split(/\s+/).map(Number);
        if (!cols.every((c) => Number.isInteger(c) && c >= 0)) break;
        cols.forEach((c) => {
          if (!normalModesCols.has(c)) normalModesCols.set(c, []);
        });
        j += 1;
        while (j < lines.length) {
          const row = lines[j].trim();
          if (!row) break;
          const parts = row.split(/\s+/);
          if (parts.length !== cols.length + 1 || !/^\d+$/.test(parts[0])) break;
          for (let k = 0; k < cols.length; k += 1) {
            normalModesCols.get(cols[k])?.push(Number(parts[k + 1]) || 0);
          }
          j += 1;
        }
      }
    }

    // Termination & HURRAY status
    if (line.includes('ORCA TERMINATED NORMALLY')) {
      termination = 'normal';
      terminationMessage = line.replace(/\*/g, '').trim();
    } else if (line.includes('HURRAY') && termination === 'unknown') {
      terminationMessage = 'THE OPTIMIZATION HAS CONVERGED (HURRAY)';
    } else if (line.includes('ABORTING THE RUN') || line.includes('ORCA finished by error termination')) {
      termination = 'error';
      terminationMessage = line.trim();
    }
    if (line.includes('SCF NOT CONVERGED')) {
      hasScfFailure = true;
    }
    if (line.includes('The optimization did not converge') || line.includes('OPTIMIZATION DID NOT CONVERGE')) {
      hasOptFailure = true;
    }
    if (/not enough memory|out of memory|Cannot allocate memory/i.test(line)) {
      hasMemoryError = true;
    }

    // Geometry convergence table (ORCA 5 & 6)
    if (/Geometry convergence/i.test(line)) {
      const stepObj: OptimizationStep = {
        step: convergence.length + 1,
        energy: lastEnergy,
      };
      let found = false;
      for (let cj = i + 1; cj < Math.min(lines.length, i + 14); cj += 1) {
        const cl = lines[cj].trim();
        if (!cl) {
          if (found) break;
          continue;
        }
        const cm = cl.match(/^(Energy change|RMS gradient|MAX gradient|RMS step|MAX step)\s+(-?\d+\.\d+(?:[eE][+-]?\d+)?)\s+(\d+\.\d+(?:[eE][+-]?\d+)?)\s+(YES|NO)/i);
        if (!cm) continue;
        const val = Number(cm[2]);
        const thr = Number(cm[3]);
        const ok = cm[4].toUpperCase() === 'YES';
        const key = cm[1].toLowerCase();
        if (key === 'energy change') {
          stepObj.energyChange = val; stepObj.energyChangeConverged = ok; found = true;
        } else if (key === 'rms gradient') {
          stepObj.rmsForce = val; stepObj.rmsForceThresh = thr; stepObj.rmsForceConverged = ok; found = true;
        } else if (key === 'max gradient') {
          stepObj.maxForce = val; stepObj.maxForceThresh = thr; stepObj.maxForceConverged = ok; found = true;
        } else if (key === 'rms step') {
          stepObj.rmsDisp = val; stepObj.rmsDispThresh = thr; stepObj.rmsDispConverged = ok; found = true;
        } else if (key === 'max step') {
          stepObj.maxDisp = val; stepObj.maxDispThresh = thr; stepObj.maxDispConverged = ok; found = true;
        }
      }
      if (found) convergence.push(stepObj);
    }

    // ORCA TD-DFT/TDA multiplicity section header (prevents triplet STATE 1..N overwriting singlet STATE 1..N)
    const orcaMultHeader = line.match(/EXCITED STATES\s*\(\s*(SINGLETS|TRIPLETS)\s*\)/i);
    if (orcaMultHeader) {
      currentOrcaMult = orcaMultHeader[1].toLowerCase() === 'triplets' ? 'triplet' : 'singlet';
      clearOrcaMult(currentOrcaMult === 'triplet' ? 'T:' : 'S:');
      continue;
    }

    // ORCA TD-DFT/TDA state orbital transition compositions ("STATE  1: E= ...")
    const orcaStateHeader = line.match(
      /^\s*STATE\s+(\d+):\s+E=\s+(-?\d+\.\d+)\s+au(?:\s+(-?\d+\.\d+)\s+eV)?(?:\s+(-?\d+\.\d+)\s+cm\*\*-1)?/,
    );
    if (orcaStateHeader) {
      const stateNum = Number(orcaStateHeader[1]);
      const energyAu = Number(orcaStateHeader[2]);
      const energyEv =
        orcaStateHeader[3] !== undefined && Number.isFinite(Number(orcaStateHeader[3]))
          ? Number(orcaStateHeader[3])
          : energyAu * 27.211386245988;
      const wavelengthNm = energyEv > 1e-6 ? 1239.841984 / energyEv : 0;
      const s2Match = line.match(/<S\*\*2>\s*=\s*(-?\d+\.\d+)/i);
      const isTriplet = s2Match ? Number(s2Match[1]) > 1.2 : currentOrcaMult === 'triplet';
      const stateMult: OrcaMultiplicity =
        currentOrcaMult !== 'unknown'
          ? currentOrcaMult
          : s2Match
            ? isTriplet
              ? 'triplet'
              : 'singlet'
            : 'unknown';
      if (stateMult === 'unknown' && stateNum === 1 && orcaStateMeta.has('U:1')) {
        clearOrcaMult('U:');
      }
      const key = orcaKey(stateMult, stateNum);
      if (Number.isFinite(energyEv)) {
        orcaStateMeta.set(key, {
          state: stateNum,
          mult: stateMult,
          energyEv,
          wavelengthNm,
          ...(isTriplet ? { label: `T${stateNum}` } : {}),
        });
      }
      const pairMap = new Map<
        string,
        {
          holeMoIdx: number;
          particleMoIdx: number;
          xWeight: number;
          yWeight: number;
          xCoeff?: number;
          yCoeff?: number;
          spin?: 'Alpha' | 'Beta';
        }
      >();
      let sj = i + 1;
      while (sj < lines.length) {
        const sl = lines[sj].trim();
        if (!sl || /^STATE\s+\d+:/i.test(sl) || /^-{4,}/.test(sl)) break;
        // ORCA format: "35a -> 36a  :  0.912345 (c= -0.95516750)" or de-excitation "35a <- 36a  :  0.012345 (c= 0.11110800)"
        const tm = sl.match(
          /^(\d+)([ab]?)\s*(->|<-)\s*(\d+)([ab]?)\s*:\s*(-?\d+\.\d+)(?:\s*\(\s*c\s*=\s*(-?\d+\.\d+)\s*\))?/i,
        );
        if (tm) {
          const left0 = Number(tm[1]);
          const arrow = tm[3];
          const right0 = Number(tm[4]);
          const rawWeight = Number(tm[6]);
          const signedCoeff = tm[7] !== undefined ? Number(tm[7]) : undefined;
          const spinChar = (tm[2] || tm[5]).toLowerCase();
          const spin: 'Alpha' | 'Beta' | undefined =
            spinChar === 'b' ? 'Beta' : spinChar === 'a' ? 'Alpha' : undefined;
          if (
            Number.isInteger(left0) &&
            Number.isInteger(right0) &&
            left0 >= 0 &&
            right0 >= 0 &&
            Number.isFinite(rawWeight) &&
            rawWeight !== 0
          ) {
            const isDeexc = arrow === '<-';
            const hole0 = isDeexc && left0 > right0 ? right0 : left0;
            const part0 = isDeexc && left0 > right0 ? left0 : right0;
            const pairKey = `${spin ?? 'R'}:${hole0}:${part0}`;
            let entry = pairMap.get(pairKey);
            if (!entry) {
              entry = { holeMoIdx: hole0, particleMoIdx: part0, xWeight: 0, yWeight: 0, spin };
              pairMap.set(pairKey, entry);
            }
            if (isDeexc) {
              entry.yWeight += rawWeight;
              if (signedCoeff !== undefined && Number.isFinite(signedCoeff)) {
                entry.yCoeff = (entry.yCoeff ?? 0) + signedCoeff;
              }
            } else {
              entry.xWeight += rawWeight;
              if (signedCoeff !== undefined && Number.isFinite(signedCoeff)) {
                entry.xCoeff = (entry.xCoeff ?? 0) + signedCoeff;
              }
            }
          }
        }
        sj += 1;
      }
      const pairs: NonNullable<ExcitedState['transitions']> = [];
      for (const entry of pairMap.values()) {
        const hasX = entry.xWeight !== 0 || (entry.xCoeff !== undefined && entry.xCoeff !== 0);
        const hasY = entry.yWeight !== 0 || (entry.yCoeff !== undefined && entry.yCoeff !== 0);
        if (!hasY) {
          pairs.push({
            holeMoIdx: entry.holeMoIdx,
            particleMoIdx: entry.particleMoIdx,
            weight: entry.xWeight,
            ...(entry.xCoeff !== undefined ? { coeff: entry.xCoeff } : {}),
            ...(entry.spin ? { spin: entry.spin } : {}),
          });
        } else {
          const hasXCoeff = !hasX || (entry.xCoeff !== undefined && Number.isFinite(entry.xCoeff));
          const hasYCoeff = entry.yCoeff !== undefined && Number.isFinite(entry.yCoeff);
          if (hasXCoeff && hasYCoeff) {
            const xC = hasX ? entry.xCoeff! : 0;
            const yC = entry.yCoeff!;
            const combined = xC + yC;
            if (Math.abs(combined) > 1e-12) {
              pairs.push({
                holeMoIdx: entry.holeMoIdx,
                particleMoIdx: entry.particleMoIdx,
                weight: combined * combined,
                coeff: combined,
                deexcitationCoeff: yC,
                ...(entry.spin ? { spin: entry.spin } : {}),
              });
            }
          } else {
            const combinedWeight = entry.xWeight + entry.yWeight;
            if (combinedWeight !== 0) {
              pairs.push({
                holeMoIdx: entry.holeMoIdx,
                particleMoIdx: entry.particleMoIdx,
                weight: combinedWeight,
                ...(entry.spin ? { spin: entry.spin } : {}),
              });
            }
          }
        }
      }
      if (pairs.length > 0) {
        orcaStateTransitions.set(key, pairs);
      }
    }

    // Spin-free TD-DFT absorption spectrum (supports ORCA 5 & 6; exclude SOC-corrected tables so they don't overwrite spin-free states)
    if (
      line.includes('ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS') &&
      !/\bSOC\b/i.test(line)
    ) {
      excitedStates.length = 0;
      matchedOrcaKeys.clear();
      const resolveOrcaKey = (targetStateNum: number, multHint: OrcaMultiplicity): string | undefined => {
        const candidates =
          multHint === 'triplet'
            ? [`T:${targetStateNum}`, `U:${targetStateNum}`]
            : [`S:${targetStateNum}`, `U:${targetStateNum}`];
        for (const ck of candidates) {
          if (orcaStateTransitions.has(ck) || orcaStateMeta.has(ck)) return ck;
        }
        return undefined;
      };
      let j = i + 1;
      while (j < lines.length && j < i + 12) {
        if (/^\s*\d+\s+(-?\d+\.\d+)/.test(lines[j]) || /^\s*\S+\s*->\s*\S+\s+(-?\d+\.\d+)/.test(lines[j])) {
          break;
        }
        j += 1;
      }
      while (j < lines.length) {
        const trimmed = lines[j].trim();
        if (!trimmed || trimmed.startsWith('---')) break;

        // ORCA 6 format: "0-1A  ->  1-1A   5.241  42271.5   236.6   0.084200000 ..."
        const orca6 = trimmed.match(
          /^(\S+\s*->\s*\S+)\s+(-?\d+\.\d+)\s+(-?\d+\.\d+)\s+(-?\d+\.\d+)\s+(-?\d+\.\d+)/
        );
        if (orca6) {
          const energyEv = Number(orca6[2]);
          const wavelengthNm = Number(orca6[4]);
          const fosc = Number(orca6[5]);
          if ([energyEv, wavelengthNm, fosc].every(Number.isFinite)) {
            const stateNum = excitedStates.length + 1;
            const targetTok = orca6[1].split('->')[1]?.trim() ?? '';
            const targetStateMatch = targetTok.match(/^(\d+)-/);
            const targetStateNum = targetStateMatch ? Number(targetStateMatch[1]) : stateNum;
            const multHint: OrcaMultiplicity = /-\s*3[A-Za-z0-9']*$/i.test(targetTok)
              ? 'triplet'
              : 'singlet';
            const mk = resolveOrcaKey(targetStateNum, multHint);
            if (mk) matchedOrcaKeys.add(mk);
            const trs = mk ? orcaStateTransitions.get(mk) : undefined;
            excitedStates.push({
              state: stateNum,
              energyEv,
              wavelengthNm,
              oscillatorStrength: fosc,
              label: orca6[1].replace(/\s+/g, ' '),
              multiplicity: multHint === 'triplet' ? 'triplet' : 'singlet',
              ...(trs && trs.length > 0 ? { transitions: trs } : {}),
            });
          }
          j += 1;
          continue;
        }

        // ORCA 5 format: "1   58200.0   171.8   0.042000 ..."
        const p = trimmed.split(/\s+/);
        if (p.length >= 4 && /^\d+$/.test(p[0])) {
          const state = Number(p[0]);
          const energyCm = Number(p[1]);
          const wavelengthNm = Number(p[2]);
          const fosc = Number(p[3]);
          if ([energyCm, wavelengthNm, fosc].every(Number.isFinite)) {
            const mk = resolveOrcaKey(state, 'singlet');
            if (mk) matchedOrcaKeys.add(mk);
            const trs = mk ? orcaStateTransitions.get(mk) : undefined;
            excitedStates.push({
              state,
              energyEv: energyCm / 8065.54429,
              wavelengthNm,
              oscillatorStrength: fosc,
              ...(mk?.startsWith('S:') ? { multiplicity: 'singlet' as const } : {}),
              ...(trs && trs.length > 0 ? { transitions: trs } : {}),
            });
          }
          j += 1;
          continue;
        }
        break;
      }
    }
  }

  if (geoms.length === 0) {
    throw new Error('No CARTESIAN COORDINATES (ANGSTROEM) block found in ORCA output.');
  }

  const frames: Frame[] = geoms.map((entry, idx) => ({
    label: `Step ${idx + 1}`,
    atoms: entry.atoms.map((a, ai) => ({
      ...a,
      charge: idx === geoms.length - 1 && mullikenCharges[ai] !== undefined ? mullikenCharges[ai] : undefined,
    })),
    energy: entry.energy,
  }));

  const nAtoms = geoms[geoms.length - 1].atoms.length;
  const modes: VibrationalMode[] = [];
  rawFreqs.forEach((freq, idx) => {
    if (Math.abs(freq) < 1e-2) return;
    const colVec = normalModesCols.get(idx);
    const displacements: Vec3[] = [];
    if (colVec && colVec.length >= nAtoms * 3) {
      for (let a = 0; a < nAtoms; a += 1) {
        displacements.push([colVec[a * 3], colVec[a * 3 + 1], colVec[a * 3 + 2]]);
      }
    }
    modes.push({
      index: modes.length + 1,
      frequency: freq,
      irIntensity: irByMode.get(idx) ?? 0,
      displacements,
    });
  });

  // Retain parsed STATE n: blocks even when the absorption spectrum table is absent
  // or omits spin-forbidden triplets.
  if (orcaStateMeta.size > 0) {
    const existingStates = new Set(excitedStates.map((es) => es.state));
    let nextUnusedState = existingStates.size > 0 ? Math.max(...existingStates) + 1 : 1;
    const multRank = (m: OrcaMultiplicity) => (m === 'triplet' ? 1 : 0);
    const missingEntries = Array.from(orcaStateMeta.entries())
      .filter(([k]) => !matchedOrcaKeys.has(k))
      .sort((a, b) => multRank(a[1].mult) - multRank(b[1].mult) || a[1].state - b[1].state);
    for (const [k, meta] of missingEntries) {
      const trs = orcaStateTransitions.get(k);
      let assignedState = meta.state;
      if (existingStates.has(assignedState)) {
        assignedState = nextUnusedState;
        nextUnusedState += 1;
      }
      existingStates.add(assignedState);
      if (assignedState >= nextUnusedState) nextUnusedState = assignedState + 1;
      excitedStates.push({
        state: assignedState,
        energyEv: meta.energyEv,
        wavelengthNm: meta.wavelengthNm,
        oscillatorStrength: 0,
        ...(meta.label ? { label: meta.label } : {}),
        ...(meta.mult !== 'unknown' ? { multiplicity: meta.mult } : {}),
        ...(trs && trs.length > 0 ? { transitions: trs } : {}),
      });
    }
    if (missingEntries.length > 0) {
      excitedStates.sort((a, b) => a.state - b.state);
    }
  }

  const lastAtoms = frames[frames.length - 1].atoms;
  const homoLumoGapEv = homoEv !== undefined && lumoEv !== undefined ? lumoEv - homoEv : undefined;
  const imaginaryCount = modes.filter((m) => m.frequency < 0).length;
  const resolvedTemp = temperatureK ?? 298.15;
  const entropyCalMolK = finalEntropyTermEh !== undefined
    ? (finalEntropyTermEh * 627509.474) / resolvedTemp
    : undefined;

  const diagnostics: LogDiagnostic[] = [];
  if (hasScfFailure) {
    diagnostics.push({
      severity: 'error',
      code: 'ORCA_SCF_FAIL',
      titleEn: 'ORCA SCF did not converge',
      titleEs: 'El SCF de ORCA no convergió',
      hintEn: 'Try SlowConv or KDIIS/SOSCF in ! keywords, or check charge and spin multiplicity.',
      hintEs: 'Prueba SlowConv o KDIIS/SOSCF en la línea !, o revisa la carga y multiplicidad.',
    });
  }
  if (hasOptFailure) {
    diagnostics.push({
      severity: 'error',
      code: 'ORCA_OPT_FAIL',
      titleEn: 'Geometry optimization did not converge',
      titleEs: 'La optimización de geometría no convergió',
      hintEn: 'Restart from the final frame with %geom MaxIter 150 Calc_Hess true end.',
      hintEs: 'Reinicia desde el último paso con %geom MaxIter 150 Calc_Hess true end.',
    });
  }
  if (hasMemoryError) {
    diagnostics.push({
      severity: 'error',
      code: 'ORCA_MEMORY',
      titleEn: 'Insufficient memory (%maxcore)',
      titleEs: 'Memoria insuficiente (%maxcore)',
      hintEn: 'Increase %maxcore per MPI rank or reduce %pal nprocs so total RAM fits.',
      hintEs: 'Aumenta %maxcore por núcleo o reduce %pal nprocs para ajustar la RAM total.',
    });
  }
  if (termination === 'error' && diagnostics.length === 0) {
    diagnostics.push({
      severity: 'error',
      code: 'ORCA_ERROR_TERM',
      titleEn: 'ORCA terminated with an error',
      titleEs: 'ORCA terminó con error',
      hintEn: terminationMessage || 'Check the end of the raw output for the failing module.',
      hintEs: terminationMessage || 'Revisa el final de la salida en bruto para ver el módulo que falló.',
    });
  }
  const isTsJob = Boolean(method && /\b(optts|neb-ts)\b/i.test(method));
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
    id: `orca-${Date.now()}`,
    name: fileName,
    source: 'orca',
    frames,
    modes,
    excitedStates,
    convergence: convergence.length > 0 ? convergence : undefined,
    summary: {
      method,
      formula: computeFormula(lastAtoms),
      charge,
      multiplicity,
      scfEnergy: lastEnergy,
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
