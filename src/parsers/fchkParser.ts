import { computeFormula, getElement } from '../chemistry/elements';
import { countBasisFunctions, evaluateMoGrid } from '../chemistry/moEvaluator';
import { BOHR_TO_ANGSTROM, HARTREE_TO_EV } from '../chemistry/units';
import type { Atom, ChemDataset, GtoPrimitive, GtoShell, GtoShellType, MolecularOrbital, OrbitalBasis } from '../types';

function readScalarInt(lines: string[], key: string): number | undefined {
  const line = lines.find((l) => l.startsWith(key));
  if (!line) return undefined;
  const m = line.match(/\bI\s+(-?\d+)/);
  return m ? parseInt(m[1], 10) : undefined;
}

function readScalarFloat(lines: string[], key: string): number | undefined {
  const line = lines.find((l) => l.startsWith(key));
  if (!line) return undefined;
  const m = line.match(/\bR\s+([+-]?\d+(?:\.\d+)?(?:[eEdD][+-]?\d+)?)/);
  return m ? Number(m[1].replace(/[dD]/g, 'E')) : undefined;
}

function readArray(lines: string[], key: string): number[] {
  const idx = lines.findIndex((l) => l.startsWith(key));
  if (idx < 0) return [];
  const hdr = lines[idx];
  const m = hdr.match(/\b[IR]\s+N=\s*(\d+)/);
  if (!m) return [];
  const count = parseInt(m[1], 10);
  const out: number[] = [];
  for (let i = idx + 1; i < lines.length && out.length < count; i += 1) {
    const toks = lines[i].trim().split(/\s+/);
    for (const tok of toks) {
      if (!tok || out.length >= count) continue;
      const v = Number(tok.replace(/[dD]/g, 'E'));
      if (Number.isFinite(v)) out.push(v);
    }
  }
  return out;
}

function fchkShellType(code: number): { type: GtoShellType; isSpherical: boolean } | null {
  switch (code) {
    case 0: return { type: 'S', isSpherical: false };
    case 1: return { type: 'P', isSpherical: false };
    case -1: return { type: 'SP', isSpherical: false };
    case 2: return { type: 'D', isSpherical: false };
    case -2: return { type: 'D', isSpherical: true };
    case 3: return { type: 'F', isSpherical: false };
    case -3: return { type: 'F', isSpherical: true };
    case 4: return { type: 'G', isSpherical: false };
    case -4: return { type: 'G', isSpherical: true };
    default: return null;
  }
}

export function parseFchk(text: string, fileName = 'checkpoint.fchk'): ChemDataset {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const title = lines[0]?.trim() || fileName;

  const nAtoms = readScalarInt(lines, 'Number of atoms') ?? 0;
  const charge = readScalarInt(lines, 'Charge');
  const multiplicity = readScalarInt(lines, 'Multiplicity');
  const nAlpha = readScalarInt(lines, 'Number of alpha electrons') ?? 0;
  const nBeta = readScalarInt(lines, 'Number of beta electrons') ?? 0;
  const totalEnergy = readScalarFloat(lines, 'Total Energy');

  const atomicNums = readArray(lines, 'Atomic numbers');
  const nuclearCharges = readArray(lines, 'Nuclear charges');
  const cartCoords = readArray(lines, 'Current cartesian coordinates');
  const mulliken = readArray(lines, 'Mulliken Charges');

  if (nAtoms <= 0 || atomicNums.length < nAtoms || cartCoords.length < nAtoms * 3) {
    throw new Error('Missing atomic coordinates in .fchk file.');
  }

  const atoms: Atom[] = [];
  for (let i = 0; i < nAtoms; i += 1) {
    const zInt = Math.trunc(atomicNums[i]);
    const nucQ = nuclearCharges.length > i ? nuclearCharges[i] : undefined;
    const effectiveZ =
      nucQ !== undefined && Number.isFinite(nucQ) && nucQ >= 0 && nucQ < zInt - 1e-3
        ? nucQ
        : undefined;
    atoms.push({
      element: getElement(zInt).symbol,
      x: cartCoords[i * 3] * BOHR_TO_ANGSTROM,
      y: cartCoords[i * 3 + 1] * BOHR_TO_ANGSTROM,
      z: cartCoords[i * 3 + 2] * BOHR_TO_ANGSTROM,
      charge: mulliken.length > i ? mulliken[i] : undefined,
      ...(effectiveZ !== undefined ? { effectiveZ } : {}),
    });
  }

  const shellTypes = readArray(lines, 'Shell types');
  const primsPerShell = readArray(lines, 'Number of primitives per shell');
  const shellToAtom = readArray(lines, 'Shell to atom map');
  const exponents = readArray(lines, 'Primitive exponents');
  const coeffs = readArray(lines, 'Contraction coefficients');
  const coeffsP = readArray(lines, 'P(S=P) Contraction coefficients');

  const shells: GtoShell[] = [];
  let primCursor = 0;
  let sphericalD = false;

  for (let s = 0; s < shellTypes.length; s += 1) {
    const nPrim = Math.trunc(primsPerShell[s] ?? 0);
    const rawCode = Math.trunc(shellTypes[s]);
    const info = fchkShellType(rawCode);
    if (!info) {
      throw new Error(
        `Unsupported shell type code ${rawCode} in .fchk file (supported: S, P, SP, D, F, G).`,
      );
    }
    const atomIndex = Math.trunc(shellToAtom[s] ?? 1) - 1;
    const primitives: GtoPrimitive[] = [];
    for (let p = 0; p < nPrim; p += 1) {
      const idx = primCursor + p;
      primitives.push({
        alpha: exponents[idx] ?? 0,
        coeff: coeffs[idx] ?? 0,
        coeffP: coeffsP.length > idx ? coeffsP[idx] : undefined,
      });
    }
    primCursor += nPrim;
    if (primitives.length > 0) {
      if (info.type === 'D' && info.isSpherical) sphericalD = true;
      shells.push({ atomIndex, type: info.type, primitives, isSpherical: info.isSpherical });
    }
  }

  // Gaussian FCHK stores Cartesian 15G (code 4) in reverse-lex order:
  //   0:zzzz 1:yzzz 2:yyzz 3:yyyz 4:yyyy 5:xzzz 6:xyzz 7:xyyz 8:xyyy
  //   9:xxzz 10:xxyz 11:xxyy 12:xxxz 13:xxxy 14:xxxx
  // Map into Eigenblick/Molden 15G order:
  //   0:xxxx 1:yyyy 2:zzzz 3:xxxy 4:xxxz 5:xyyy 6:yyyz 7:xzzz 8:yzzz
  //   9:xxyy 10:xxzz 11:yyzz 12:xxyz 13:xyyz 14:xyzz
  const FCHK_15G_TO_MOLDEN = [14, 4, 0, 13, 12, 8, 3, 5, 1, 11, 9, 2, 10, 7, 6];
  const cart15GOffsets: number[] = [];
  {
    let off = 0;
    for (const sh of shells) {
      if (sh.type === 'G' && !sh.isSpherical) cart15GOffsets.push(off);
      off += countBasisFunctions({ shells: [sh], mos: [] });
    }
  }
  const reorderFchkMoCoeffs = (raw: number[]): number[] => {
    if (cart15GOffsets.length === 0) return raw;
    const out = raw.slice();
    for (const off of cart15GOffsets) {
      if (off + 15 > raw.length) continue;
      for (let k = 0; k < 15; k += 1) {
        out[off + k] = raw[off + FCHK_15G_TO_MOLDEN[k]];
      }
    }
    return out;
  };

  const alphaE = readArray(lines, 'Alpha Orbital Energies');
  const alphaMoRaw = readArray(lines, 'Alpha MO coefficients');
  const betaE = readArray(lines, 'Beta Orbital Energies');
  const betaMoRaw = readArray(lines, 'Beta MO coefficients');
  const nBasisFromShells = countBasisFunctions({ shells, mos: [] });
  const nBasis = readScalarInt(lines, 'Number of basis functions') ?? (nBasisFromShells > 0 ? nBasisFromShells : alphaE.length);
  const nAlphaMo = nBasis > 0 ? Math.min(alphaE.length, Math.floor(alphaMoRaw.length / nBasis)) : 0;
  const nBetaMo = nBasis > 0 ? Math.min(betaE.length, Math.floor(betaMoRaw.length / nBasis)) : 0;
  const mos: MolecularOrbital[] = [];
  const hasUnrestrictedBeta = nBetaMo > 0;

  if (nBasis > 0 && nAlphaMo > 0) {
    const isClosedShell = !hasUnrestrictedBeta && (multiplicity === 1 || multiplicity === undefined);
    for (let m = 0; m < nAlphaMo; m += 1) {
      const occ = m < nAlpha ? (isClosedShell ? 2 : 1) : 0;
      mos.push({
        index: m + 1,
        energyHa: alphaE[m],
        occ,
        spin: 'Alpha',
        coeffs: reorderFchkMoCoeffs(alphaMoRaw.slice(m * nBasis, (m + 1) * nBasis)),
      });
    }
    if (hasUnrestrictedBeta) {
      for (let m = 0; m < nBetaMo; m += 1) {
        const occ = m < nBeta ? 1 : 0;
        mos.push({
          index: m + 1,
          energyHa: betaE[m],
          occ,
          spin: 'Beta',
          coeffs: reorderFchkMoCoeffs(betaMoRaw.slice(m * nBasis, (m + 1) * nBasis)),
        });
      }
    }
  }

  const homoIndex = nAlpha > 0 && nAlpha <= nAlphaMo ? nAlpha - 1 : undefined;
  const orbitalBasis: OrbitalBasis | undefined =
    shells.length > 0 && mos.length > 0
      ? { shells, mos, homoIndex, sphericalD }
      : undefined;

  let cube = undefined;
  if (orbitalBasis && countBasisFunctions(orbitalBasis) === nBasis) {
    try {
      cube = evaluateMoGrid(orbitalBasis, atoms, homoIndex ?? 0, 26);
    } catch {
      cube = undefined;
    }
  }

  const homoEv = homoIndex !== undefined ? mos[homoIndex].energyHa * HARTREE_TO_EV : undefined;
  const lumoIdx = homoIndex !== undefined && homoIndex + 1 < mos.length ? homoIndex + 1 : undefined;
  const lumoEv = lumoIdx !== undefined ? mos[lumoIdx].energyHa * HARTREE_TO_EV : undefined;
  const homoLumoGapEv = homoEv !== undefined && lumoEv !== undefined ? lumoEv - homoEv : undefined;

  return {
    id: `fchk-${Date.now()}`,
    name: fileName,
    source: 'fchk',
    frames: [{ label: title, atoms, energy: totalEnergy }],
    modes: [],
    excitedStates: [],
    cube,
    orbitalBasis,
    summary: {
      formula: computeFormula(atoms),
      charge,
      multiplicity,
      scfEnergy: totalEnergy,
      method: `Gaussian FCHK (${mos.length} MO${mos.length === 1 ? '' : 's'})`,
      homoEv,
      lumoEv,
      homoLumoGapEv,
    },
  };
}
