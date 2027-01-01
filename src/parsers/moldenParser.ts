import { computeFormula, getElement, normalizeSymbol } from '../chemistry/elements';
import { countBasisFunctions, evaluateMoGrid, findHomoIndex } from '../chemistry/moEvaluator';
import { BOHR_TO_ANGSTROM, HARTREE_TO_EV } from '../chemistry/units';
import type { Atom, ChemDataset, GtoPrimitive, GtoShell, GtoShellType, MolecularOrbital, OrbitalBasis } from '../types';

function parseFortranNum(raw: string): number {
  return Number(raw.replace(/[dD]/g, 'E'));
}

export function parseMolden(text: string, fileName = 'orbital.molden'): ChemDataset {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const atoms: Atom[] = [];
  const shells: GtoShell[] = [];
  const mos: MolecularOrbital[] = [];
  let sphericalD = false;
  let sphericalF = false;
  let sphericalG = false;

  // Detect spherical markers anywhere in header
  // In Molden spec, [5D] implies 5D+7F unless [10F] / [5D10F] is explicitly stated; [9G] enables 9G.
  for (const l of lines) {
    if (/^\s*\[5D10F\]/i.test(l)) {
      sphericalD = true;
      sphericalF = false;
    } else if (/^\s*\[5D7F\]/i.test(l)) {
      sphericalD = true;
      sphericalF = true;
    } else if (/^\s*\[5D\]/i.test(l)) {
      sphericalD = true;
      sphericalF = true;
    } else if (/^\s*\[7F\]/i.test(l)) {
      sphericalF = true;
    } else if (/^\s*\[10F\]/i.test(l)) {
      sphericalF = false;
    } else if (/^\s*\[9G\]/i.test(l)) {
      sphericalG = true;
    } else if (/^\s*\[15G\]/i.test(l)) {
      sphericalG = false;
    }
  }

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
        atomsScale = arg.startsWith('ang') ? 1 : BOHR_TO_ANGSTROM;
      }
      i += 1;
      continue;
    }

    if (section === 'atoms') {
      const toks = trimmed.split(/\s+/);
      // symbol index Z x y z
      if (toks.length >= 6) {
        const el = normalizeSymbol(toks[0]);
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
          atoms.push({
            element: el,
            x,
            y,
            z,
            ...(effectiveZ !== undefined ? { effectiveZ } : {}),
          });
        }
      }
      i += 1;
      continue;
    }

    if (section === 'gto') {
      // Atom header line: e.g. "  1 0" (Gaussian/ORCA) or "  1" (OpenMolcas)
      const atomHdr = trimmed.match(/^(\d+)(?:\s+\d+)?$/);
      if (atomHdr) {
        const atomIndex = parseInt(atomHdr[1], 10) - 1;
        i += 1;
        while (i < lines.length) {
          const sl = lines[i].trim();
          if (!sl) {
            i += 1;
            break;
          }
          if (sl.startsWith('[')) break;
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
      const coeffPairs: Array<{ idx: number; val: number }> = [];
      let maxIdx = 0;

      while (i < lines.length) {
        const ml = lines[i].trim();
        if (!ml) {
          i += 1;
          continue;
        }
        if (ml.startsWith('[')) break;
        const eq = ml.match(/^(Sym|Ene|Spin|Occup)\s*=\s*(.+)$/i);
        if (eq) {
          // If we already read coefficients, a new Sym=/Ene= starts the next MO
          if (coeffPairs.length > 0) break;
          const key = eq[1].toLowerCase();
          const val = eq[2].trim();
          if (key === 'sym') label = val;
          else if (key === 'ene') energyHa = parseFortranNum(val);
          else if (key === 'occup') occ = parseFortranNum(val);
          else if (key === 'spin') spin = val.toLowerCase().startsWith('beta') ? 'Beta' : 'Alpha';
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

      if (coeffPairs.length > 0) {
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

  const homoIndex = findHomoIndex(mos);
  const orbitalBasis: OrbitalBasis | undefined =
    shells.length > 0 && mos.length > 0
      ? { shells, mos, homoIndex, sphericalD }
      : undefined;

  let cube = undefined;
  if (orbitalBasis) {
    const nBf = countBasisFunctions(orbitalBasis);
    const targetIdx = homoIndex ?? 0;
    if (nBf > 0 && orbitalBasis.mos[targetIdx]?.coeffs.length >= Math.min(nBf, 1)) {
      try {
        cube = evaluateMoGrid(orbitalBasis, atoms, targetIdx, 26);
      } catch {
        cube = undefined;
      }
    }
  }

  const homoEv = homoIndex !== undefined ? mos[homoIndex].energyHa * HARTREE_TO_EV : undefined;
  const lumoIdx = homoIndex !== undefined && homoIndex + 1 < mos.length ? homoIndex + 1 : undefined;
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
