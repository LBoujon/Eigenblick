import { computeFormula, getElement, normalizeSymbol } from '../chemistry/elements';
import { computeFrontierOrbitals, countBasisFunctions, evaluateMoGrid } from '../chemistry/moEvaluator';
import { BOHR_TO_ANGSTROM, HARTREE_TO_EV } from '../chemistry/units';
import type { Atom, ChemDataset, GtoPrimitive, GtoShell, GtoShellType, MolecularOrbital, OrbitalBasis } from '../types';

function parseFortranNum(raw: string): number {
  return Number(raw.replace(/[dD]/g, 'E'));
}

function doubleFactorial(n: number): number {
  let r = 1;
  for (let i = n; i > 1; i -= 2) r *= i;
  return r;
}

/** Axial Cartesian primitive normalization N(alpha, L) for x^L exp(-alpha r^2). */
function axialPrimNorm(alpha: number, L: number): number {
  const pref = Math.pow((2 * alpha) / Math.PI, 0.75);
  const num = Math.pow(4 * alpha, L / 2);
  const den = Math.sqrt(doubleFactorial(2 * L - 1));
  return (pref * num) / den;
}

function shellAngularMomentum(type: GtoShellType): number {
  switch (type) {
    case 'S': return 0;
    case 'P': return 1;
    case 'D': return 2;
    case 'F': return 3;
    case 'G': return 4;
    default: return 0;
  }
}

function shellSelfOverlap(prims: GtoPrimitive[], L: number, unbakePrimNorm: boolean): number {
  let sum = 0;
  const powExp = L + 1.5;
  for (let i = 0; i < prims.length; i += 1) {
    const ai = prims[i].alpha;
    if (ai <= 0) continue;
    const ci = unbakePrimNorm ? prims[i].coeff / axialPrimNorm(ai, L) : prims[i].coeff;
    for (let j = 0; j < prims.length; j += 1) {
      const aj = prims[j].alpha;
      if (aj <= 0) continue;
      const cj = unbakePrimNorm ? prims[j].coeff / axialPrimNorm(aj, L) : prims[j].coeff;
      const ov = Math.pow((2 * Math.sqrt(ai * aj)) / (ai + aj), powExp);
      sum += ci * cj * ov;
    }
  }
  return sum;
}

export function parseMolden(text: string, fileName = 'orbital.molden'): ChemDataset {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const atoms: Atom[] = [];
  const atomIdToIdx = new Map<number, number>();
  const shells: GtoShell[] = [];
  const mos: MolecularOrbital[] = [];
  let sphericalD = false;
  let sphericalF = false;
  let sphericalG = false;
  let isOrca2MklHeader = false;

  // Detect spherical markers anywhere in file while protecting explicit F/D/G overrides against marker order.
  // In Molden spec, [5D] implies 5D+7F unless [10F] / [5D10F] / [6D10F] is explicitly stated; [9G] enables 9G.
  let explicitF: boolean | undefined;
  for (const l of lines) {
    if (/^\s*\[5D10F\]\s*$/i.test(l)) {
      sphericalD = true;
      explicitF = false;
    } else if (/^\s*\[5D7F\]\s*$/i.test(l)) {
      sphericalD = true;
      explicitF = true;
    } else if (/^\s*\[6D10F\]\s*$/i.test(l)) {
      sphericalD = false;
      explicitF = false;
    } else if (/^\s*\[6D7F\]\s*$/i.test(l)) {
      sphericalD = false;
      explicitF = true;
    } else if (/^\s*\[5D\]\s*$/i.test(l)) {
      sphericalD = true;
    } else if (/^\s*\[6D\]\s*$/i.test(l)) {
      sphericalD = false;
    } else if (/^\s*\[7F\]\s*$/i.test(l)) {
      explicitF = true;
    } else if (/^\s*\[10F\]\s*$/i.test(l)) {
      explicitF = false;
    } else if (/^\s*\[9G\]\s*$/i.test(l)) {
      sphericalG = true;
    } else if (/^\s*\[15G\]\s*$/i.test(l)) {
      sphericalG = false;
    }
  }
  sphericalF = explicitF !== undefined ? explicitF : sphericalD;

  let section = '';
  let atomsScale = BOHR_TO_ANGSTROM;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    const secMatch = trimmed.match(/^\[([^\]]+)\]\s*(.*)$/);
    if (secMatch) {
      section = secMatch[1].trim().toLowerCase();
      const arg = secMatch[2].trim().toLowerCase();
      if (section === 'atoms') {
        // Handle both "[Atoms] Angs" and parenthesized "[Atoms] (Angs)" / "[Atoms] (AU)"
        const argClean = arg.replace(/^[(\s]+|[)\s]+$/g, '');
        atomsScale = argClean.startsWith('ang') ? 1 : BOHR_TO_ANGSTROM;
      }
      i += 1;
      continue;
    }

    if (section === 'title') {
      if (/orca_2mkl|created by orca/i.test(trimmed)) {
        isOrca2MklHeader = true;
      }
      i += 1;
      continue;
    }

    if (section === 'atoms') {
      const toks = trimmed.split(/\s+/);
      // symbol index Z x y z
      if (toks.length >= 6) {
        const el = normalizeSymbol(toks[0]);
        const atomNum = parseInt(toks[1], 10);
        const colZ = parseFortranNum(toks[2]);
        const x = parseFortranNum(toks[3]) * atomsScale;
        const y = parseFortranNum(toks[4]) * atomsScale;
        const z = parseFortranNum(toks[5]) * atomsScale;
        if ([x, y, z].every(Number.isFinite)) {
          const fullZ = getElement(el).z;
          const effectiveZ =
            Number.isFinite(colZ) && colZ >= 0 && Math.abs(colZ - fullZ) > 1e-3
              ? colZ
              : undefined;
          const idx = atoms.length;
          atoms.push({
            element: el,
            x,
            y,
            z,
            ...(effectiveZ !== undefined ? { effectiveZ } : {}),
          });
          if (Number.isInteger(atomNum) && atomNum > 0) {
            atomIdToIdx.set(atomNum, idx);
          }
        }
      }
      i += 1;
      continue;
    }

    if (section === 'gto') {
      // Atom header line: e.g. "  1 0" (Gaussian/ORCA) or "  1" (OpenMolcas)
      const atomHdr = trimmed.match(/^(\d+)(?:\s+\d+)?$/);
      if (atomHdr) {
        const rawAtomId = parseInt(atomHdr[1], 10);
        const atomIndex = atomIdToIdx.get(rawAtomId) ?? (rawAtomId - 1);
        i += 1;
        while (i < lines.length) {
          const sl = lines[i].trim();
          if (!sl) {
            i += 1;
            break;
          }
          if (sl.startsWith('[')) break;
          // Next atom header without a separating blank line
          if (/^(\d+)(?:\s+\d+)?$/.test(sl)) break;
          const shHdr = sl.match(/^(s|p|d|f|g|sp)\s+(\d+)/i);
          if (!shHdr) {
            const unsupportedHdr = sl.match(/^([h-z])\s+(\d+)/i);
            if (unsupportedHdr) {
              throw new Error(
                `Unsupported angular momentum shell '${unsupportedHdr[1].toUpperCase()}' in .molden file (supported: S, P, SP, D, F, G).`,
              );
            }
            i += 1;
            continue;
          }
          const shType = shHdr[1].toUpperCase() as GtoShellType;
          const nPrim = parseInt(shHdr[2], 10);
          const primitives: GtoPrimitive[] = [];
          i += 1;
          for (let p = 0; p < nPrim && i < lines.length; p += 1) {
            const pToks = lines[i].trim().split(/\s+/);
            if (pToks.length >= 2) {
              const alpha = parseFortranNum(pToks[0]);
              const coeff = parseFortranNum(pToks[1]);
              const coeffP = shType === 'SP' && pToks.length >= 3 ? parseFortranNum(pToks[2]) : undefined;
              if (Number.isFinite(alpha) && Number.isFinite(coeff)) {
                primitives.push({ alpha, coeff, coeffP });
              }
            }
            i += 1;
          }
          if (primitives.length > 0 && atomIndex >= 0) {
            shells.push({
              atomIndex,
              type: shType,
              primitives,
              isSpherical: shType === 'D' ? sphericalD : shType === 'F' ? sphericalF : shType === 'G' ? sphericalG : false,
            });
          }
        }
        continue;
      }
      i += 1;
      continue;
    }

    if (section === 'mo') {
      let energyHa = 0;
      let occ = 0;
      let spin: 'Alpha' | 'Beta' | undefined;
      let label: string | undefined;
      const seenKeys = new Set<string>();
      const coeffPairs: Array<{ idx: number; val: number }> = [];
      let maxIdx = 0;

      while (i < lines.length) {
        const ml = lines[i].trim();
        if (!ml) {
          i += 1;
          continue;
        }
        if (ml.startsWith('[')) break;
        const eq = ml.match(/^(Sym|Ene|Spin|Occup)\s*=\s*(.*)$/i);
        if (eq) {
          const key = eq[1].toLowerCase();
          // Start next MO if we already read coefficients, saw this header key, or already finished Occup=
          if (
            coeffPairs.length > 0 ||
            seenKeys.has(key) ||
            (seenKeys.has('occup') && (key === 'sym' || key === 'ene' || key === 'spin'))
          ) {
            break;
          }
          seenKeys.add(key);
          const val = eq[2].trim();
          if (key === 'sym') label = val || undefined;
          else if (key === 'ene') {
            const parsed = parseFortranNum(val);
            if (Number.isFinite(parsed)) energyHa = parsed;
          } else if (key === 'occup') {
            const parsed = parseFortranNum(val);
            if (Number.isFinite(parsed)) occ = parsed;
          } else if (key === 'spin') spin = val.toLowerCase().startsWith('beta') ? 'Beta' : 'Alpha';
          i += 1;
          continue;
        }
        const cToks = ml.split(/\s+/);
        if (cToks.length >= 2) {
          const idx = parseInt(cToks[0], 10);
          const val = parseFortranNum(cToks[1]);
          if (Number.isInteger(idx) && idx > 0 && Number.isFinite(val)) {
            coeffPairs.push({ idx, val });
            if (idx > maxIdx) maxIdx = idx;
          }
        }
        i += 1;
      }

      if (coeffPairs.length > 0 || seenKeys.size > 0) {
        const coeffs = new Array<number>(maxIdx).fill(0);
        for (const pair of coeffPairs) coeffs[pair.idx - 1] = pair.val;
        mos.push({
          index: mos.length + 1,
          energyHa,
          occ,
          spin,
          coeffs,
          label,
        });
      }
      continue;
    }

    i += 1;
  }

  if (atoms.length === 0) {
    throw new Error('No atoms found in .molden file.');
  }

  // Detect pre-normalized primitive contraction coefficients (e.g., ORCA's orca_2mkl)
  // via exact shell self-overlap comparison so moEvaluator does not double-normalize.
  if (shells.length > 0) {
    let stdErrSum = 0;
    let unbakedErrSum = 0;
    let testedShells = 0;
    for (const sh of shells) {
      if (sh.type === 'SP' || sh.primitives.length === 0) continue;
      const L = shellAngularMomentum(sh.type);
      const sStd = shellSelfOverlap(sh.primitives, L, false);
      const sUnb = shellSelfOverlap(sh.primitives, L, true);
      if (sStd > 1e-12 && sUnb > 1e-12) {
        stdErrSum += Math.abs(Math.log10(sStd));
        unbakedErrSum += Math.abs(Math.log10(sUnb));
        testedShells += 1;
      }
    }
    if (testedShells > 0) {
      const meanStdErr = stdErrSum / testedShells;
      const meanUnbErr = unbakedErrSum / testedShells;
      const shouldUnbake =
        (isOrca2MklHeader && meanUnbErr < meanStdErr) ||
        (testedShells >= 2 && meanUnbErr < 0.08 && meanStdErr > 0.35);
      if (shouldUnbake) {
        for (const sh of shells) {
          if (sh.type === 'SP') {
            for (const p of sh.primitives) {
              if (p.alpha > 0) {
                p.coeff /= axialPrimNorm(p.alpha, 0);
                if (p.coeffP !== undefined) p.coeffP /= axialPrimNorm(p.alpha, 1);
              }
            }
          } else {
            const L = shellAngularMomentum(sh.type);
            for (const p of sh.primitives) {
              if (p.alpha > 0) p.coeff /= axialPrimNorm(p.alpha, L);
            }
          }
        }
      }
    }
  }

  // Pad sparse MOs to the full basis size nBf so trailing zero coefficients are not truncated by maxIdx
  const nBf = shells.length > 0 ? countBasisFunctions({ shells, mos: [] }) : 0;
  if (nBf > 0) {
    for (const mo of mos) {
      if (mo.coeffs.length < nBf) {
        const padded = new Array<number>(nBf).fill(0);
        for (let k = 0; k < mo.coeffs.length; k += 1) padded[k] = mo.coeffs[k];
        mo.coeffs = padded;
      }
    }
  }

  const frontier = computeFrontierOrbitals(mos);
  const homoIndex = frontier.homoIndex;
  const basisAligned =
    shells.length > 0 &&
    mos.length > 0 &&
    nBf > 0 &&
    mos.every((mo) => mo.coeffs.length === nBf);
  const orbitalBasis: OrbitalBasis | undefined = basisAligned
    ? { shells, mos, homoIndex, sphericalD }
    : undefined;

  let cube = undefined;
  if (orbitalBasis) {
    const targetIdx = homoIndex ?? 0;
    if (nBf > 0 && orbitalBasis.mos[targetIdx]?.coeffs.length === nBf) {
      try {
        cube = evaluateMoGrid(orbitalBasis, atoms, targetIdx, 26);
      } catch {
        cube = undefined;
      }
    }
  }

  const homoEv = homoIndex !== undefined ? mos[homoIndex].energyHa * HARTREE_TO_EV : undefined;
  const lumoIdx = frontier.lumoIndex;
  const lumoEv = lumoIdx !== undefined ? mos[lumoIdx].energyHa * HARTREE_TO_EV : undefined;
  const homoLumoGapEv = homoEv !== undefined && lumoEv !== undefined ? lumoEv - homoEv : undefined;

  return {
    id: `molden-${Date.now()}`,
    name: fileName,
    source: 'molden',
    frames: [{ label: 'Molden Geometry', atoms }],
    modes: [],
    excitedStates: [],
    cube,
    orbitalBasis,
    summary: {
      formula: computeFormula(atoms),
      method: `Molden (${mos.length} MO${mos.length === 1 ? '' : 's'})`,
      homoEv,
      lumoEv,
      homoLumoGapEv,
    },
  };
}
