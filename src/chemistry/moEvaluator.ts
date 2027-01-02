import type {
  Atom,
  CubeVolume,
  GtoShell,
  MolecularOrbital,
  OrbitalBasis,
  Vec3,
} from '../types';
import { getElement, resolveAtomicCharges } from './elements';
import {
  buildBondSegments,
  buildIndividualElfBasins,
  classifyElfBasinCube,
  classifyElfBasinsAuto,
  classifyElfBasinsWithCounts,
  cubeVoxelVolumeBohr3,
  ELF_BASIN_BOND,
  ELF_BASIN_CORE,
  ELF_BASIN_LONE,
  ELF_BASIN_NONE,
  elfCoreRadiusAng,
  elfValueToRgb,
  integrateElfBasinPopulations,
  summarizeExternalElfBasinCube,
} from './elfBasins';
import {
  buildHermiteDensityPairs,
  evaluateExactQmEspPoints,
  type HermitePairData,
} from './gtoIntegrals';
import { ANGSTROM_TO_BOHR, BOHR_TO_ANGSTROM, HARTREE_TO_EV } from './units';

export {
  classifyElfBasinCube,
  classifyElfBasinsAuto,
  ELF_BASIN_BOND,
  ELF_BASIN_CORE,
  ELF_BASIN_LONE,
  ELF_BASIN_NONE,
  elfCoreRadiusAng,
  elfValueToRgb,
  integrateElfBasinPopulations,
  summarizeExternalElfBasinCube,
};

const SQRT_3 = Math.sqrt(3);
const SQRT_5 = Math.sqrt(5);
const SQRT_7 = Math.sqrt(7);
const SQRT_15 = Math.sqrt(15);
const SQRT_35 = Math.sqrt(35);
const SQRT_35_3 = Math.sqrt(35 / 3);
const F7_C1 = Math.sqrt(6) / 4;
const F7_C2 = SQRT_15 / 2;
const F7_C3 = Math.sqrt(10) / 4;
const G9_C1 = Math.sqrt(10) / 4;
const G9_C2 = SQRT_5 / 4;
const G9_C2B = SQRT_5 / 2;
const G9_C3 = Math.sqrt(70) / 4;
const G9_C4 = SQRT_35 / 8;
const G9_C4B = SQRT_35 / 2;

function doubleFactorial(n: number): number {
  let r = 1;
  for (let i = n; i > 1; i -= 2) r *= i;
  return r;
}

/** Normalization constant for a Cartesian Gaussian primitive x^l y^m z^n exp(-alpha r^2). */
function normCartPrimitive(alpha: number, l: number, m: number, n: number): number {
  const L = l + m + n;
  const pref = Math.pow((2 * alpha) / Math.PI, 0.75);
  const num = Math.pow(4 * alpha, L / 2);
  const den = Math.sqrt(doubleFactorial(2 * l - 1) * doubleFactorial(2 * m - 1) * doubleFactorial(2 * n - 1));
  return (pref * num) / den;
}

export function shellBasisCount(shell: GtoShell): number {
  switch (shell.type) {
    case 'S': return 1;
    case 'P': return 3;
    case 'SP': return 4;
    case 'D': return shell.isSpherical ? 5 : 6;
    case 'F': return shell.isSpherical ? 7 : 10;
    case 'G': return shell.isSpherical ? 9 : 15;
    default: return 0;
  }
}

export function countBasisFunctions(basis: OrbitalBasis): number {
  let total = 0;
  for (const s of basis.shells) total += shellBasisCount(s);
  return total;
}

export function findHomoIndex(mos: MolecularOrbital[]): number | undefined {
  let homo = -1;
  let bestE = -Infinity;
  for (let i = 0; i < mos.length; i += 1) {
    if (mos[i].occ > 0) {
      const e = Number.isFinite(mos[i].energyHa) ? mos[i].energyHa : i;
      if (homo < 0 || e >= bestE) {
        bestE = e;
        homo = i;
      }
    }
  }
  return homo >= 0 ? homo : undefined;
}

export function findHomoIndexBySpin(mos: MolecularOrbital[], spin: 'Alpha' | 'Beta'): number | undefined {
  let homo = -1;
  let bestE = -Infinity;
  for (let i = 0; i < mos.length; i += 1) {
    const moSpin = mos[i].spin ?? 'Alpha';
    if (moSpin === spin && mos[i].occ > 0) {
      const e = Number.isFinite(mos[i].energyHa) ? mos[i].energyHa : i;
      if (homo < 0 || e >= bestE) {
        bestE = e;
        homo = i;
      }
    }
  }
  return homo >= 0 ? homo : undefined;
}

export interface FrontierOrbitalsResult {
  homoIndex?: number;
  lumoIndex?: number;
  homoAlphaIndex?: number;
  lumoAlphaIndex?: number;
  homoBetaIndex?: number;
  lumoBetaIndex?: number;
  hasBeta: boolean;
}

/**
 * Finds HOMO and LUMO indices strictly within the same spin channel, sorting by
 * orbital energy so symmetry-blocked (irrep-ordered) MO tables are handled accurately.
 * For open-shell UHF/UKS orbitals, prefers Alpha as the primary frontier pair
 * (falling back to Beta only if Alpha has no occupied orbitals) so LUMO never
 * leaks from the opposite spin block.
 */
export function computeFrontierOrbitals(mos: MolecularOrbital[]): FrontierOrbitalsResult {
  const hasBeta = mos.some((m) => m.spin === 'Beta');
  if (!hasBeta) {
    const homoIndex = findHomoIndex(mos);
    let lumoIndex: number | undefined;
    let bestLumoE = Infinity;
    if (homoIndex !== undefined) {
      for (let i = 0; i < mos.length; i += 1) {
        if (mos[i].occ <= 0) {
          const e = Number.isFinite(mos[i].energyHa) ? mos[i].energyHa : i;
          if (lumoIndex === undefined || e < bestLumoE) {
            bestLumoE = e;
            lumoIndex = i;
          }
        }
      }
    }
    return { homoIndex, lumoIndex, hasBeta: false };
  }

  const findPair = (spin: 'Alpha' | 'Beta'): [number | undefined, number | undefined] => {
    const h = findHomoIndexBySpin(mos, spin);
    let l: number | undefined;
    let bestLumoE = Infinity;
    if (h !== undefined) {
      for (let i = 0; i < mos.length; i += 1) {
        const moSpin: 'Alpha' | 'Beta' = mos[i].spin === 'Beta' ? 'Beta' : 'Alpha';
        if (moSpin === spin && mos[i].occ <= 0) {
          const e = Number.isFinite(mos[i].energyHa) ? mos[i].energyHa : i;
          if (l === undefined || e < bestLumoE) {
            bestLumoE = e;
            l = i;
          }
        }
      }
    }
    return [h, l];
  };

  const [homoAlphaIndex, lumoAlphaIndex] = findPair('Alpha');
  const [homoBetaIndex, lumoBetaIndex] = findPair('Beta');
  const useAlpha = homoAlphaIndex !== undefined;
  return {
    homoIndex: useAlpha ? homoAlphaIndex : homoBetaIndex,
    lumoIndex: useAlpha ? lumoAlphaIndex : lumoBetaIndex,
    homoAlphaIndex,
    lumoAlphaIndex,
    homoBetaIndex,
    lumoBetaIndex,
    hasBeta: true,
  };
}

export function formatMoTag(moIndex: number, homoIndex?: number, mos?: MolecularOrbital[]): string {
  if (mos && mos.some((m) => m.spin === 'Beta')) {
    const mo = mos[moIndex];
    if (mo) {
      const spin: 'Alpha' | 'Beta' = mo.spin === 'Beta' ? 'Beta' : 'Alpha';
      const spinSuffix = spin === 'Beta' ? 'β' : 'α';
      const spinIndices: number[] = [];
      for (let i = 0; i < mos.length; i += 1) {
        if ((mos[i].spin === 'Beta' ? 'Beta' : 'Alpha') === spin) spinIndices.push(i);
      }
      spinIndices.sort((a, b) => {
        const ea = Number.isFinite(mos[a].energyHa) ? mos[a].energyHa : a;
        const eb = Number.isFinite(mos[b].energyHa) ? mos[b].energyHa : b;
        return ea !== eb ? ea - eb : a - b;
      });
      const localIdx = spinIndices.indexOf(moIndex);
      const localHomo = findHomoIndexBySpin(mos, spin);
      const localHomoPos = localHomo !== undefined ? spinIndices.indexOf(localHomo) : -1;
      if (localHomoPos < 0) return `MO ${mo.index}${spinSuffix}`;
      const diff = localIdx - localHomoPos;
      if (diff === 0) return `HOMO${spinSuffix}`;
      if (diff < 0) return `HOMO${diff}${spinSuffix}`;
      if (diff === 1) return `LUMO${spinSuffix}`;
      return `LUMO+${diff - 1}${spinSuffix}`;
    }
  }
  if (homoIndex === undefined) return `MO ${moIndex + 1}`;
  if (mos && mos.length > 0) {
    const sorted = mos.map((_, idx) => idx).sort((a, b) => {
      const ea = Number.isFinite(mos[a].energyHa) ? mos[a].energyHa : a;
      const eb = Number.isFinite(mos[b].energyHa) ? mos[b].energyHa : b;
      return ea !== eb ? ea - eb : a - b;
    });
    const pos = sorted.indexOf(moIndex);
    const homoPos = sorted.indexOf(homoIndex);
    if (pos >= 0 && homoPos >= 0) {
      const diff = pos - homoPos;
      if (diff === 0) return 'HOMO';
      if (diff < 0) return `HOMO${diff}`;
      if (diff === 1) return 'LUMO';
      return `LUMO+${diff - 1}`;
    }
  }
  const diff = moIndex - homoIndex;
  if (diff === 0) return 'HOMO';
  if (diff < 0) return `HOMO${diff}`;
  if (diff === 1) return 'LUMO';
  return `LUMO+${diff - 1}`;
}

export const ELF_MAX_GRID_SIZE = 160;

function computeBoundingGrid(
  atoms: Atom[],
  gridSize: number,
  marginAng = 3.2,
  maxGridSize = 64,
): {
  origin: Vec3;
  ax: Vec3;
  ay: Vec3;
  az: Vec3;
  nx: number;
  ny: number;
  nz: number;
} {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const a of atoms) {
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.z < minZ) minZ = a.z;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
    if (a.z > maxZ) maxZ = a.z;
  }
  if (!Number.isFinite(minX)) {
    minX = minY = minZ = -2;
    maxX = maxY = maxZ = 2;
  }
  minX -= marginAng; minY -= marginAng; minZ -= marginAng;
  maxX += marginAng; maxY += marginAng; maxZ += marginAng;

  const n = Math.max(12, Math.min(maxGridSize, Math.round(gridSize)));
  const dx = (maxX - minX) / (n - 1);
  const dy = (maxY - minY) / (n - 1);
  const dz = (maxZ - minZ) / (n - 1);
  return {
    origin: [minX, minY, minZ],
    ax: [dx, 0, 0],
    ay: [0, dy, 0],
    az: [0, 0, dz],
    nx: n,
    ny: n,
    nz: n,
  };
}

interface PreparedShell {
  cx: number; // Bohr
  cy: number;
  cz: number;
  type: GtoShell['type'];
  isSpherical: boolean;
  offset: number;
  maxR2: number; // Adaptive Gaussian tail cutoff in Bohr^2
  alphas: number[];
  coeffsS: number[]; // normalized radial part for S, D, or F
  coeffsP: number[]; // normalized radial part for P
}

function prepareShells(shells: GtoShell[], atoms: Atom[]): PreparedShell[] {
  const prepared: PreparedShell[] = [];
  let offset = 0;
  for (const sh of shells) {
    const atom = atoms[sh.atomIndex];
    const count = shellBasisCount(sh);
    if (!atom || count === 0) {
      offset += count;
      continue;
    }
    const alphas: number[] = [];
    const coeffsS: number[] = [];
    const coeffsP: number[] = [];
    let minAlpha = Infinity;
    for (const p of sh.primitives) {
      alphas.push(p.alpha);
      if (p.alpha > 0 && p.alpha < minAlpha) minAlpha = p.alpha;
      if (sh.type === 'S') {
        coeffsS.push(p.coeff * normCartPrimitive(p.alpha, 0, 0, 0));
      } else if (sh.type === 'P') {
        coeffsP.push(p.coeff * normCartPrimitive(p.alpha, 1, 0, 0));
      } else if (sh.type === 'SP') {
        coeffsS.push(p.coeff * normCartPrimitive(p.alpha, 0, 0, 0));
        coeffsP.push((p.coeffP ?? 0) * normCartPrimitive(p.alpha, 1, 0, 0));
      } else if (sh.type === 'D') {
        // Axial (xx, yy, zz) normalization factor; cross terms (xy, xz, yz) multiply by sqrt(3)
        coeffsS.push(p.coeff * normCartPrimitive(p.alpha, 2, 0, 0));
      } else if (sh.type === 'F') {
        // Axial (xxx, yyy, zzz) normalization factor; mixed terms scale by sqrt(5) / sqrt(15)
        coeffsS.push(p.coeff * normCartPrimitive(p.alpha, 3, 0, 0));
      } else if (sh.type === 'G') {
        // Axial (xxxx, yyyy, zzzz) normalization factor; mixed terms scale by sqrt(7) / sqrt(35/3) / sqrt(35)
        coeffsS.push(p.coeff * normCartPrimitive(p.alpha, 4, 0, 0));
      }
    }
    // exp(-26) ~ 5e-12: raise ceiling to 1e5 Bohr^2 so diffuse / Rydberg / aug-cc-pVXZ shells
    // (alpha < 0.115 Bohr^-2) never suffer artificial spherical cutoff steps at r = 15 Bohr.
    const maxR2 = Number.isFinite(minAlpha)
      ? Math.min(1e5, Math.max(16, 26 / Math.max(minAlpha, 1e-5)))
      : 42;
    prepared.push({
      cx: atom.x * ANGSTROM_TO_BOHR,
      cy: atom.y * ANGSTROM_TO_BOHR,
      cz: atom.z * ANGSTROM_TO_BOHR,
      type: sh.type,
      isSpherical: Boolean(sh.isSpherical),
      offset,
      maxR2,
      alphas,
      coeffsS,
      coeffsP,
    });
    offset += count;
  }
  return prepared;
}

/**
 * Evaluates a single molecular orbital on a 3D Cartesian grid (on-the-fly Molden/FCHK engine).
 */
export function evaluateMoGrid(
  basis: OrbitalBasis,
  atoms: Atom[],
  moIndex: number,
  gridSize = 28,
): CubeVolume {
  const mo = basis.mos[moIndex];
  if (!mo) {
    throw new Error(`Molecular orbital index ${moIndex} out of range.`);
  }
  const { origin, ax, ay, az, nx, ny, nz } = computeBoundingGrid(atoms, gridSize, 3.0);
  const data = new Float32Array(nx * ny * nz);
  const shells = prepareShells(basis.shells, atoms);
  const coeffs = mo.coeffs;

  const oxB = origin[0] * ANGSTROM_TO_BOHR;
  const oyB = origin[1] * ANGSTROM_TO_BOHR;
  const ozB = origin[2] * ANGSTROM_TO_BOHR;
  const dxB = ax[0] * ANGSTROM_TO_BOHR;
  const dyB = ay[1] * ANGSTROM_TO_BOHR;
  const dzB = az[2] * ANGSTROM_TO_BOHR;

  let maxAbs = 0;
  let hasNegative = false;
  let ptr = 0;

  for (let ix = 0; ix < nx; ix += 1) {
    const px = oxB + ix * dxB;
    for (let iy = 0; iy < ny; iy += 1) {
      const py = oyB + iy * dyB;
      for (let iz = 0; iz < nz; iz += 1) {
        const pz = ozB + iz * dzB;
        let psi = 0;

        for (let si = 0; si < shells.length; si += 1) {
          const sh = shells[si];
          const dx = px - sh.cx;
          const dy = py - sh.cy;
          const dz = pz - sh.cz;
          const r2 = dx * dx + dy * dy + dz * dz;
          // Adaptive screening for Gaussian tails (accurate for diffuse shells, fast for core)
          if (r2 > sh.maxR2) continue;

          const off = sh.offset;
          const nP = sh.alphas.length;
          if (sh.type === 'S') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) {
              rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
            }
            psi += (coeffs[off] ?? 0) * rad;
          } else if (sh.type === 'P') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) {
              rad += sh.coeffsP[k] * Math.exp(-sh.alphas[k] * r2);
            }
            psi += rad * (
              (coeffs[off] ?? 0) * dx +
              (coeffs[off + 1] ?? 0) * dy +
              (coeffs[off + 2] ?? 0) * dz
            );
          } else if (sh.type === 'SP') {
            let radS = 0;
            let radP = 0;
            for (let k = 0; k < nP; k += 1) {
              const e = Math.exp(-sh.alphas[k] * r2);
              radS += sh.coeffsS[k] * e;
              radP += sh.coeffsP[k] * e;
            }
            psi += (coeffs[off] ?? 0) * radS;
            psi += radP * (
              (coeffs[off + 1] ?? 0) * dx +
              (coeffs[off + 2] ?? 0) * dy +
              (coeffs[off + 3] ?? 0) * dz
            );
          } else if (sh.type === 'D') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) {
              rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
            }
            const xx = dx * dx;
            const yy = dy * dy;
            const zz = dz * dz;
            if (sh.isSpherical) {
              // Standard Molden/Gaussian 5D ordering: d0, d+1, d-1, d+2, d-2
              const d0 = 0.5 * (2 * zz - xx - yy);
              const dp1 = SQRT_3 * dx * dz;
              const dm1 = SQRT_3 * dy * dz;
              const dp2 = 0.5 * SQRT_3 * (xx - yy);
              const dm2 = SQRT_3 * dx * dy;
              psi += rad * (
                (coeffs[off] ?? 0) * d0 +
                (coeffs[off + 1] ?? 0) * dp1 +
                (coeffs[off + 2] ?? 0) * dm1 +
                (coeffs[off + 3] ?? 0) * dp2 +
                (coeffs[off + 4] ?? 0) * dm2
              );
            } else {
              // Standard 6D ordering: xx, yy, zz, xy, xz, yz
              psi += rad * (
                (coeffs[off] ?? 0) * xx +
                (coeffs[off + 1] ?? 0) * yy +
                (coeffs[off + 2] ?? 0) * zz +
                (coeffs[off + 3] ?? 0) * SQRT_3 * dx * dy +
                (coeffs[off + 4] ?? 0) * SQRT_3 * dx * dz +
                (coeffs[off + 5] ?? 0) * SQRT_3 * dy * dz
              );
            }
          } else if (sh.type === 'F') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) {
              rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
            }
            const xx = dx * dx;
            const yy = dy * dy;
            const zz = dz * dz;
            if (sh.isSpherical) {
              // Standard Molden/Gaussian 7F ordering: f0, f+1, f-1, f+2, f-2, f+3, f-3
              const f0 = 0.5 * dz * (2 * zz - 3 * xx - 3 * yy);
              const fp1 = F7_C1 * dx * (4 * zz - xx - yy);
              const fm1 = F7_C1 * dy * (4 * zz - xx - yy);
              const fp2 = F7_C2 * dz * (xx - yy);
              const fm2 = SQRT_15 * dx * dy * dz;
              const fp3 = F7_C3 * dx * (xx - 3 * yy);
              const fm3 = F7_C3 * dy * (3 * xx - yy);
              psi += rad * (
                (coeffs[off] ?? 0) * f0 +
                (coeffs[off + 1] ?? 0) * fp1 +
                (coeffs[off + 2] ?? 0) * fm1 +
                (coeffs[off + 3] ?? 0) * fp2 +
                (coeffs[off + 4] ?? 0) * fm2 +
                (coeffs[off + 5] ?? 0) * fp3 +
                (coeffs[off + 6] ?? 0) * fm3
              );
            } else {
              // Standard 10F ordering: xxx, yyy, zzz, xyy, xxy, xxz, xzz, yzz, yyz, xyz
              psi += rad * (
                (coeffs[off] ?? 0) * xx * dx +
                (coeffs[off + 1] ?? 0) * yy * dy +
                (coeffs[off + 2] ?? 0) * zz * dz +
                (coeffs[off + 3] ?? 0) * SQRT_5 * dx * yy +
                (coeffs[off + 4] ?? 0) * SQRT_5 * xx * dy +
                (coeffs[off + 5] ?? 0) * SQRT_5 * xx * dz +
                (coeffs[off + 6] ?? 0) * SQRT_5 * dx * zz +
                (coeffs[off + 7] ?? 0) * SQRT_5 * dy * zz +
                (coeffs[off + 8] ?? 0) * SQRT_5 * yy * dz +
                (coeffs[off + 9] ?? 0) * SQRT_15 * dx * dy * dz
              );
            }
          } else if (sh.type === 'G') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) {
              rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
            }
            const xx = dx * dx;
            const yy = dy * dy;
            const zz = dz * dz;
            if (sh.isSpherical) {
              // Standard Molden/Gaussian 9G: g0, g+1, g-1, g+2, g-2, g+3, g-3, g+4, g-4
              const g0 = 0.125 * (8 * zz * zz + 3 * xx * xx + 3 * yy * yy - 24 * xx * zz - 24 * yy * zz + 6 * xx * yy);
              const w1 = 4 * zz - 3 * xx - 3 * yy;
              const gp1 = G9_C1 * dx * dz * w1;
              const gm1 = G9_C1 * dy * dz * w1;
              const w2 = 6 * zz - xx - yy;
              const gp2 = G9_C2 * (xx - yy) * w2;
              const gm2 = G9_C2B * dx * dy * w2;
              const gp3 = G9_C3 * dx * dz * (xx - 3 * yy);
              const gm3 = G9_C3 * dy * dz * (3 * xx - yy);
              const gp4 = G9_C4 * (xx * xx - 6 * xx * yy + yy * yy);
              const gm4 = G9_C4B * dx * dy * (xx - yy);
              psi += rad * (
                (coeffs[off] ?? 0) * g0 +
                (coeffs[off + 1] ?? 0) * gp1 +
                (coeffs[off + 2] ?? 0) * gm1 +
                (coeffs[off + 3] ?? 0) * gp2 +
                (coeffs[off + 4] ?? 0) * gm2 +
                (coeffs[off + 5] ?? 0) * gp3 +
                (coeffs[off + 6] ?? 0) * gm3 +
                (coeffs[off + 7] ?? 0) * gp4 +
                (coeffs[off + 8] ?? 0) * gm4
              );
            } else {
              // Standard 15G: xxxx, yyyy, zzzz, xxxy, xxxz, yyyx, yyyz, zzzx, zzzy, xxyy, xxzz, yyzz, xxyz, yyxz, zzxy
              psi += rad * (
                (coeffs[off] ?? 0) * xx * xx +
                (coeffs[off + 1] ?? 0) * yy * yy +
                (coeffs[off + 2] ?? 0) * zz * zz +
                (coeffs[off + 3] ?? 0) * SQRT_7 * xx * dx * dy +
                (coeffs[off + 4] ?? 0) * SQRT_7 * xx * dx * dz +
                (coeffs[off + 5] ?? 0) * SQRT_7 * yy * dy * dx +
                (coeffs[off + 6] ?? 0) * SQRT_7 * yy * dy * dz +
                (coeffs[off + 7] ?? 0) * SQRT_7 * zz * dz * dx +
                (coeffs[off + 8] ?? 0) * SQRT_7 * zz * dz * dy +
                (coeffs[off + 9] ?? 0) * SQRT_35_3 * xx * yy +
                (coeffs[off + 10] ?? 0) * SQRT_35_3 * xx * zz +
                (coeffs[off + 11] ?? 0) * SQRT_35_3 * yy * zz +
                (coeffs[off + 12] ?? 0) * SQRT_35 * xx * dy * dz +
                (coeffs[off + 13] ?? 0) * SQRT_35 * yy * dx * dz +
                (coeffs[off + 14] ?? 0) * SQRT_35 * zz * dx * dy
              );
            }
          }
        }

        data[ptr++] = psi;
        const abs = Math.abs(psi);
        if (abs > maxAbs) maxAbs = abs;
        if (psi < 0) hasNegative = true;
      }
    }
  }

  const tag = formatMoTag(moIndex, basis.homoIndex, basis.mos);
  const eEv = mo.energyHa * HARTREE_TO_EV;
  return {
    title: `${tag} (MO ${mo.index}, ${eEv.toFixed(2)} eV)`,
    atoms,
    nx,
    ny,
    nz,
    origin,
    ax,
    ay,
    az,
    data,
    maxAbs,
    hasNegative,
    kind: 'mo',
  };
}

/**
 * Evaluates a fast point-charge Electrostatic Potential (ESP) map on a 3D grid.
 * Uses partial charges (Mulliken/fitted) when present on atoms.
 * V(r) = sum_A q_A / sqrt(|r - R_A|^2 + eps^2)  [in Hartree/e, using Bohr distances].
 */
export function evaluateEspGrid(atoms: Atom[], gridSize = 28): CubeVolume {
  const { origin, ax, ay, az, nx, ny, nz } = computeBoundingGrid(atoms, gridSize, 2.8);
  const data = new Float32Array(nx * ny * nz);
  const eps2 = 0.35 * 0.35; // softening in Bohr^2 to avoid nuclear singularities

  const { charges, isEstimated } = resolveAtomicCharges(atoms);
  const coordsB = atoms.map((a) => [
    a.x * ANGSTROM_TO_BOHR,
    a.y * ANGSTROM_TO_BOHR,
    a.z * ANGSTROM_TO_BOHR,
  ] as Vec3);

  let maxAbs = 0;
  let hasNegative = false;
  let ptr = 0;

  for (let ix = 0; ix < nx; ix += 1) {
    const px = origin[0] * ANGSTROM_TO_BOHR + ix * ax[0] * ANGSTROM_TO_BOHR;
    for (let iy = 0; iy < ny; iy += 1) {
      const py = origin[1] * ANGSTROM_TO_BOHR + iy * ay[1] * ANGSTROM_TO_BOHR;
      for (let iz = 0; iz < nz; iz += 1) {
        const pz = origin[2] * ANGSTROM_TO_BOHR + iz * az[2] * ANGSTROM_TO_BOHR;
        let v = 0;
        for (let ai = 0; ai < atoms.length; ai += 1) {
          const q = charges[ai];
          if (q === 0) continue;
          const [cx, cy, cz] = coordsB[ai];
          const dx = px - cx;
          const dy = py - cy;
          const dz = pz - cz;
          v += q / Math.sqrt(dx * dx + dy * dy + dz * dz + eps2);
        }
        data[ptr++] = v;
        const abs = Math.abs(v);
        if (abs > maxAbs) maxAbs = abs;
        if (v < 0) hasNegative = true;
      }
    }
  }

  return {
    title: isEstimated
      ? `ESP approx. (Pauling q, lobes, ${BOHR_TO_ANGSTROM > 0 ? 'a.u.' : ''})`
      : `ESP approx. (point q, lobes, ${BOHR_TO_ANGSTROM > 0 ? 'a.u.' : ''})`,
    atoms,
    nx,
    ny,
    nz,
    origin,
    ax,
    ay,
    az,
    data,
    maxAbs,
    hasNegative,
    espSource: isEstimated ? 'pauling-estimated' : 'point-charges',
    kind: 'esp-lobes',
  };
}

/**
 * Evaluates a smooth van der Waals / promolecular density envelope (data) together with
 * the point-charge Electrostatic Potential V(r) on the exact same 3D grid (espColorData),
 * enabling standard red-white-blue ESP color-mapping onto the molecular surface.
 */
export function evaluateEspMappedGrid(atoms: Atom[], gridSize = 28): CubeVolume {
  const { origin, ax, ay, az, nx, ny, nz } = computeBoundingGrid(atoms, gridSize, 2.6);
  const total = nx * ny * nz;
  const densityData = new Float32Array(total);
  const espData = new Float32Array(total);
  const eps2 = 0.45 * 0.45; // Bohr^2 softening

  const { charges, isEstimated } = resolveAtomicCharges(atoms);
  const vdwRadii = atoms.map((a) => Math.max(1.1, getElement(a.element).vdwRadius));
  const coordsA = atoms.map((a) => [a.x, a.y, a.z] as Vec3);
  const coordsB = atoms.map((a) => [
    a.x * ANGSTROM_TO_BOHR,
    a.y * ANGSTROM_TO_BOHR,
    a.z * ANGSTROM_TO_BOHR,
  ] as Vec3);

  let maxDensity = 0;
  let surfaceMaxAbsV = 0;
  let ptr = 0;

  for (let ix = 0; ix < nx; ix += 1) {
    const pxA = origin[0] + ix * ax[0];
    const pxB = pxA * ANGSTROM_TO_BOHR;
    for (let iy = 0; iy < ny; iy += 1) {
      const pyA = origin[1] + iy * ay[1];
      const pyB = pyA * ANGSTROM_TO_BOHR;
      for (let iz = 0; iz < nz; iz += 1) {
        const pzA = origin[2] + iz * az[2];
        const pzB = pzA * ANGSTROM_TO_BOHR;

        let rho = 0;
        let v = 0;
        for (let ai = 0; ai < atoms.length; ai += 1) {
          const [cxA, cyA, czA] = coordsA[ai];
          const dxA = pxA - cxA;
          const dyA = pyA - cyA;
          const dzA = pzA - czA;
          const r2A = dxA * dxA + dyA * dyA + dzA * dzA;
          const rVdw = vdwRadii[ai];
          // Smooth promolecular envelope: equals ~0.25 around 0.8 * R_vdW
          const normR2 = r2A / (rVdw * rVdw);
          if (normR2 < 9) {
            rho += Math.exp(-2.15 * normR2);
          }

          const q = charges[ai];
          if (q !== 0) {
            const [cxB, cyB, czB] = coordsB[ai];
            const dxB = pxB - cxB;
            const dyB = pyB - cyB;
            const dzB = pzB - czB;
            v += q / Math.sqrt(dxB * dxB + dyB * dyB + dzB * dzB + eps2);
          }
        }

        densityData[ptr] = rho;
        espData[ptr] = v;
        ptr += 1;
        if (rho > maxDensity) maxDensity = rho;
        // Sample ESP magnitude specifically near the molecular surface shell
        if (rho >= 0.14 && rho <= 0.42) {
          const av = Math.abs(v);
          if (av > surfaceMaxAbsV) surfaceMaxAbsV = av;
        }
      }
    }
  }

  const span = surfaceMaxAbsV > 1e-4 ? Number((surfaceMaxAbsV * 0.9).toFixed(4)) : 0.05;

  return {
    title: isEstimated
      ? 'ESP approx. (Pauling q / promolecular, a.u.)'
      : 'ESP approx. (point q / promolecular, a.u.)',
    atoms,
    nx,
    ny,
    nz,
    origin,
    ax,
    ay,
    az,
    data: densityData,
    maxAbs: maxDensity,
    hasNegative: false,
    espColorData: espData,
    espColorRange: [-span, span],
    espSource: isEstimated ? 'pauling-estimated' : 'point-charges',
    kind: 'esp-mapped',
  };
}

/**
 * Evaluates exact total electron density rho(r) = sum_i n_i |psi_i(r)|^2 [e/Bohr^3]
 * from occupied MOs on a 3D grid (supports S, P, SP, D, F, G; RHF & UHF).
 */
export function evaluateDensityGrid(
  basis: OrbitalBasis,
  atoms: Atom[],
  gridSize = 26,
): CubeVolume {
  const { origin, ax, ay, az, nx, ny, nz } = computeBoundingGrid(atoms, gridSize, 2.8);
  const data = new Float32Array(nx * ny * nz);
  const shells = prepareShells(basis.shells, atoms);
  const nBasis = countBasisFunctions(basis);

  let occMos = basis.mos.filter((m) => m.occ > 1e-4);
  if (occMos.length === 0 && basis.mos.length > 0) {
    const end = basis.homoIndex !== undefined ? basis.homoIndex + 1 : Math.max(1, Math.floor(basis.mos.length / 2));
    occMos = basis.mos.slice(0, end).map((m) => ({ ...m, occ: 2 }));
  }
  if (occMos.length === 0 || nBasis === 0) {
    throw new Error('No occupied molecular orbitals available for electron density calculation.');
  }

  const moOcc = new Float64Array(occMos.length);
  const moCoeffs: Float64Array[] = new Array(occMos.length);
  for (let m = 0; m < occMos.length; m += 1) {
    moOcc[m] = occMos[m].occ;
    const arr = new Float64Array(nBasis);
    const src = occMos[m].coeffs;
    const lim = Math.min(nBasis, src.length);
    for (let i = 0; i < lim; i += 1) arr[i] = src[i];
    moCoeffs[m] = arr;
  }

  const aoVal = new Float64Array(nBasis);
  const activeIdx = new Int32Array(nBasis);
  const oxB = origin[0] * ANGSTROM_TO_BOHR;
  const oyB = origin[1] * ANGSTROM_TO_BOHR;
  const ozB = origin[2] * ANGSTROM_TO_BOHR;
  const dxB = ax[0] * ANGSTROM_TO_BOHR;
  const dyB = ay[1] * ANGSTROM_TO_BOHR;
  const dzB = az[2] * ANGSTROM_TO_BOHR;

  let maxRho = 0;
  let ptr = 0;

  for (let ix = 0; ix < nx; ix += 1) {
    const px = oxB + ix * dxB;
    for (let iy = 0; iy < ny; iy += 1) {
      const py = oyB + iy * dyB;
      for (let iz = 0; iz < nz; iz += 1) {
        const pz = ozB + iz * dzB;
        let activeCount = 0;

        for (let si = 0; si < shells.length; si += 1) {
          const sh = shells[si];
          const dx = px - sh.cx;
          const dy = py - sh.cy;
          const dz = pz - sh.cz;
          const r2 = dx * dx + dy * dy + dz * dz;
          if (r2 > sh.maxR2) continue;
          const off = sh.offset;
          const nP = sh.alphas.length;

          if (sh.type === 'S') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
            aoVal[off] = rad;
            activeIdx[activeCount++] = off;
          } else if (sh.type === 'P') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) rad += sh.coeffsP[k] * Math.exp(-sh.alphas[k] * r2);
            aoVal[off] = dx * rad;
            aoVal[off + 1] = dy * rad;
            aoVal[off + 2] = dz * rad;
            activeIdx[activeCount++] = off;
            activeIdx[activeCount++] = off + 1;
            activeIdx[activeCount++] = off + 2;
          } else if (sh.type === 'SP') {
            let radS = 0;
            let radP = 0;
            for (let k = 0; k < nP; k += 1) {
              const e = Math.exp(-sh.alphas[k] * r2);
              radS += sh.coeffsS[k] * e;
              radP += sh.coeffsP[k] * e;
            }
            aoVal[off] = radS;
            aoVal[off + 1] = dx * radP;
            aoVal[off + 2] = dy * radP;
            aoVal[off + 3] = dz * radP;
            activeIdx[activeCount++] = off;
            activeIdx[activeCount++] = off + 1;
            activeIdx[activeCount++] = off + 2;
            activeIdx[activeCount++] = off + 3;
          } else if (sh.type === 'D') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
            const xx = dx * dx, yy = dy * dy, zz = dz * dz;
            if (sh.isSpherical) {
              aoVal[off] = 0.5 * (2 * zz - xx - yy) * rad;
              aoVal[off + 1] = SQRT_3 * dx * dz * rad;
              aoVal[off + 2] = SQRT_3 * dy * dz * rad;
              aoVal[off + 3] = 0.5 * SQRT_3 * (xx - yy) * rad;
              aoVal[off + 4] = SQRT_3 * dx * dy * rad;
              for (let j = 0; j < 5; j += 1) activeIdx[activeCount++] = off + j;
            } else {
              aoVal[off] = xx * rad;
              aoVal[off + 1] = yy * rad;
              aoVal[off + 2] = zz * rad;
              aoVal[off + 3] = SQRT_3 * dx * dy * rad;
              aoVal[off + 4] = SQRT_3 * dx * dz * rad;
              aoVal[off + 5] = SQRT_3 * dy * dz * rad;
              for (let j = 0; j < 6; j += 1) activeIdx[activeCount++] = off + j;
            }
          } else if (sh.type === 'F') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
            const xx = dx * dx, yy = dy * dy, zz = dz * dz;
            if (sh.isSpherical) {
              aoVal[off] = 0.5 * dz * (2 * zz - 3 * xx - 3 * yy) * rad;
              aoVal[off + 1] = F7_C1 * dx * (4 * zz - xx - yy) * rad;
              aoVal[off + 2] = F7_C1 * dy * (4 * zz - xx - yy) * rad;
              aoVal[off + 3] = F7_C2 * dz * (xx - yy) * rad;
              aoVal[off + 4] = SQRT_15 * dx * dy * dz * rad;
              aoVal[off + 5] = F7_C3 * dx * (xx - 3 * yy) * rad;
              aoVal[off + 6] = F7_C3 * dy * (3 * xx - yy) * rad;
              for (let j = 0; j < 7; j += 1) activeIdx[activeCount++] = off + j;
            } else {
              aoVal[off] = xx * dx * rad;
              aoVal[off + 1] = yy * dy * rad;
              aoVal[off + 2] = zz * dz * rad;
              aoVal[off + 3] = SQRT_5 * dx * yy * rad;
              aoVal[off + 4] = SQRT_5 * xx * dy * rad;
              aoVal[off + 5] = SQRT_5 * xx * dz * rad;
              aoVal[off + 6] = SQRT_5 * dx * zz * rad;
              aoVal[off + 7] = SQRT_5 * dy * zz * rad;
              aoVal[off + 8] = SQRT_5 * yy * dz * rad;
              aoVal[off + 9] = SQRT_15 * dx * dy * dz * rad;
              for (let j = 0; j < 10; j += 1) activeIdx[activeCount++] = off + j;
            }
          } else if (sh.type === 'G') {
            let rad = 0;
            for (let k = 0; k < nP; k += 1) rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
            const xx = dx * dx, yy = dy * dy, zz = dz * dz;
            if (sh.isSpherical) {
              const w1 = 4 * zz - 3 * xx - 3 * yy;
              const w2 = 6 * zz - xx - yy;
              aoVal[off] = 0.125 * (8 * zz * zz + 3 * xx * xx + 3 * yy * yy - 24 * xx * zz - 24 * yy * zz + 6 * xx * yy) * rad;
              aoVal[off + 1] = G9_C1 * dx * dz * w1 * rad;
              aoVal[off + 2] = G9_C1 * dy * dz * w1 * rad;
              aoVal[off + 3] = G9_C2 * (xx - yy) * w2 * rad;
              aoVal[off + 4] = G9_C2B * dx * dy * w2 * rad;
              aoVal[off + 5] = G9_C3 * dx * dz * (xx - 3 * yy) * rad;
              aoVal[off + 6] = G9_C3 * dy * dz * (3 * xx - yy) * rad;
              aoVal[off + 7] = G9_C4 * (xx * xx - 6 * xx * yy + yy * yy) * rad;
              aoVal[off + 8] = G9_C4B * dx * dy * (xx - yy) * rad;
              for (let j = 0; j < 9; j += 1) activeIdx[activeCount++] = off + j;
            } else {
              aoVal[off] = xx * xx * rad;
              aoVal[off + 1] = yy * yy * rad;
              aoVal[off + 2] = zz * zz * rad;
              aoVal[off + 3] = SQRT_7 * xx * dx * dy * rad;
              aoVal[off + 4] = SQRT_7 * xx * dx * dz * rad;
              aoVal[off + 5] = SQRT_7 * yy * dy * dx * rad;
              aoVal[off + 6] = SQRT_7 * yy * dy * dz * rad;
              aoVal[off + 7] = SQRT_7 * zz * dz * dx * rad;
              aoVal[off + 8] = SQRT_7 * zz * dz * dy * rad;
              aoVal[off + 9] = SQRT_35_3 * xx * yy * rad;
              aoVal[off + 10] = SQRT_35_3 * xx * zz * rad;
              aoVal[off + 11] = SQRT_35_3 * yy * zz * rad;
              aoVal[off + 12] = SQRT_35 * xx * dy * dz * rad;
              aoVal[off + 13] = SQRT_35 * yy * dx * dz * rad;
              aoVal[off + 14] = SQRT_35 * zz * dx * dy * rad;
              for (let j = 0; j < 15; j += 1) activeIdx[activeCount++] = off + j;
            }
          }
        }

        let rho = 0;
        if (activeCount > 0) {
          for (let m = 0; m < occMos.length; m += 1) {
            const c = moCoeffs[m];
            let psi = 0;
            for (let a = 0; a < activeCount; a += 1) {
              const mu = activeIdx[a];
              const cm = c[mu];
              if (cm !== 0) psi += cm * aoVal[mu];
            }
            rho += moOcc[m] * psi * psi;
          }
        }
        data[ptr++] = rho;
        if (rho > maxRho) maxRho = rho;
      }
    }
  }

  return {
    title: 'Electron density (exact, e/Bohr³)',
    atoms,
    nx,
    ny,
    nz,
    origin,
    ax,
    ay,
    az,
    data,
    maxAbs: Math.max(0.01, maxRho),
    hasNegative: false,
    kind: 'cube',
  };
}

/**
 * Evaluates the exact wavefunction electron density rho(r) [e/Bohr^3] as the isosurface
 * envelope and maps the Electrostatic Potential V(r) [Hartree/e] onto it.
 *
 * Uses exact analytical McMurchie–Davidson GTO 1e integrals:
 *   V_QM(r) = sum_A Z_eff,A / |r - R_A| - integral rho(r') / |r - r'| dr'
 * over a narrow adaptive density band centered on `targetIso` ([0.45*iso, 2.2*iso] + crossing-cell
 * corners + 6-neighbors) so Marching Cubes interpolation on the active isosurface is 100% exact
 * while evaluating 3–5× fewer voxels on 36³–48³ grids.
 * Falls back transparently to softened point charges only for very large bases (>60,000 pairs).
 */
export function evaluateEspOnExactDensityGrid(
  basis: OrbitalBasis,
  atoms: Atom[],
  gridSize = 26,
  useExactQm = true,
  targetIso = 0.002,
): CubeVolume {
  const densityCube = evaluateDensityGrid(basis, atoms, gridSize);
  const { nx, ny, nz, origin, ax, ay, az, data } = densityCube;
  const total = nx * ny * nz;
  const espData = new Float32Array(total);
  const eps2 = 0.45 * 0.45;
  const { charges, isEstimated } = resolveAtomicCharges(atoms);
  const coordsB = atoms.map((a) => [
    a.x * ANGSTROM_TO_BOHR,
    a.y * ANGSTROM_TO_BOHR,
    a.z * ANGSTROM_TO_BOHR,
  ] as Vec3);

  // Try exact McMurchie-Davidson QM electrostatic potential on the adaptive isosurface band
  const pairs = useExactQm ? buildHermiteDensityPairs(basis, atoms, 60000) : null;

  if (pairs && pairs.length > 0) {
    // Initialize uncomputed voxels to NaN (never 0.0) so missing corners can never silently bias ESP to neutral
    espData.fill(Number.NaN);
    const iso = Math.max(0.0005, Math.min(0.05, Number.isFinite(targetIso) ? targetIso : 0.002));
    const bandMin = Math.max(0.00015, 0.45 * iso);
    const bandMax = Math.min(0.08, 2.2 * iso);
    const activeMask = new Uint8Array(total);
    const strideX = ny * nz;
    const strideY = nz;

    // 1. Mark voxels inside the adaptive band [bandMin, bandMax] and all 26 neighbors (3x3x3)
    //    so diagonal cell corners straddling any iso inside the band are also evaluated exactly.
    for (let ix = 0; ix < nx; ix += 1) {
      for (let iy = 0; iy < ny; iy += 1) {
        for (let iz = 0; iz < nz; iz += 1) {
          const idx = ix * strideX + iy * strideY + iz;
          const rho = data[idx];
          if (rho >= bandMin && rho <= bandMax) {
            const xLo = ix > 0 ? ix - 1 : ix;
            const xHi = ix + 1 < nx ? ix + 1 : ix;
            const yLo = iy > 0 ? iy - 1 : iy;
            const yHi = iy + 1 < ny ? iy + 1 : iy;
            const zLo = iz > 0 ? iz - 1 : iz;
            const zHi = iz + 1 < nz ? iz + 1 : iz;
            for (let jx = xLo; jx <= xHi; jx += 1) {
              const ox = jx * strideX;
              for (let jy = yLo; jy <= yHi; jy += 1) {
                const oxy = ox + jy * strideY;
                for (let jz = zLo; jz <= zHi; jz += 1) {
                  activeMask[oxy + jz] = 1;
                }
              }
            }
          }
        }
      }
    }

    // 2. Also mark all 8 corners of any cell straddling `iso` so steep density gradients
    //    always have 100% exact V_QM on every Marching Cubes edge.
    for (let ix = 0; ix < nx - 1; ix += 1) {
      const ox = ix * strideX;
      for (let iy = 0; iy < ny - 1; iy += 1) {
        const oxy = ox + iy * strideY;
        for (let iz = 0; iz < nz - 1; iz += 1) {
          const i000 = oxy + iz;
          const i100 = i000 + strideX;
          const i010 = i000 + strideY;
          const i110 = i100 + strideY;
          const i001 = i000 + 1;
          const i101 = i100 + 1;
          const i011 = i010 + 1;
          const i111 = i110 + 1;
          const c0 = data[i000] >= iso ? 1 : 0;
          if (
            (data[i100] >= iso ? 1 : 0) !== c0 ||
            (data[i010] >= iso ? 1 : 0) !== c0 ||
            (data[i110] >= iso ? 1 : 0) !== c0 ||
            (data[i001] >= iso ? 1 : 0) !== c0 ||
            (data[i101] >= iso ? 1 : 0) !== c0 ||
            (data[i011] >= iso ? 1 : 0) !== c0 ||
            (data[i111] >= iso ? 1 : 0) !== c0
          ) {
            activeMask[i000] = 1;
            activeMask[i100] = 1;
            activeMask[i010] = 1;
            activeMask[i110] = 1;
            activeMask[i001] = 1;
            activeMask[i101] = 1;
            activeMask[i011] = 1;
            activeMask[i111] = 1;
          }
        }
      }
    }

    let nActive = 0;
    for (let i = 0; i < total; i += 1) {
      if (activeMask[i]) nActive += 1;
    }

    const activeIndices = new Int32Array(nActive);
    const ptsBohr = new Float64Array(nActive * 3);
    let k = 0;
    for (let ix = 0; ix < nx; ix += 1) {
      const pxB = (origin[0] + ix * ax[0]) * ANGSTROM_TO_BOHR;
      for (let iy = 0; iy < ny; iy += 1) {
        const pyB = (origin[1] + iy * ay[1]) * ANGSTROM_TO_BOHR;
        for (let iz = 0; iz < nz; iz += 1) {
          const idx = ix * strideX + iy * strideY + iz;
          if (!activeMask[idx]) continue;
          activeIndices[k] = idx;
          ptsBohr[3 * k] = pxB;
          ptsBohr[3 * k + 1] = pyB;
          ptsBohr[3 * k + 2] = (origin[2] + iz * az[2]) * ANGSTROM_TO_BOHR;
          k += 1;
        }
      }
    }

    const qmVals = evaluateExactQmEspPoints(pairs, atoms, ptsBohr);
    let surfaceMaxAbsV = 0;
    let fallbackMaxAbsV = 0;
    const rangeLo = Math.max(bandMin, 0.5 * iso);
    const rangeHi = Math.min(bandMax, 2.0 * iso);
    for (let j = 0; j < nActive; j += 1) {
      const idx = activeIndices[j];
      const v = qmVals[j];
      espData[idx] = v;
      const av = Math.abs(v);
      if (av > fallbackMaxAbsV) fallbackMaxAbsV = av;
      const rho = data[idx];
      if (rho >= rangeLo && rho <= rangeHi) {
        if (av > surfaceMaxAbsV) surfaceMaxAbsV = av;
      }
    }

    const refMax = surfaceMaxAbsV > 1e-4 ? surfaceMaxAbsV : fallbackMaxAbsV;
    const span = refMax > 1e-4 ? Number((refMax * 0.9).toFixed(4)) : 0.05;
    return {
      ...densityCube,
      title: 'ESP (exact QM / exact ρ, a.u.)',
      espColorData: espData,
      espColorRange: [-span, span],
      espBandRange: [bandMin, bandMax],
      espSource: 'qm-exact',
      kind: 'esp-mapped',
    };
  }

  // Fallback for very large bases: exact rho(r) surface + softened point-charge potential
  let surfaceMaxAbsV = 0;
  let ptr = 0;
  for (let ix = 0; ix < nx; ix += 1) {
    const pxB = (origin[0] + ix * ax[0]) * ANGSTROM_TO_BOHR;
    for (let iy = 0; iy < ny; iy += 1) {
      const pyB = (origin[1] + iy * ay[1]) * ANGSTROM_TO_BOHR;
      for (let iz = 0; iz < nz; iz += 1) {
        const pzB = (origin[2] + iz * az[2]) * ANGSTROM_TO_BOHR;
        let v = 0;
        for (let ai = 0; ai < atoms.length; ai += 1) {
          const q = charges[ai];
          if (q === 0) continue;
          const [cxB, cyB, czB] = coordsB[ai];
          const dxB = pxB - cxB;
          const dyB = pyB - cyB;
          const dzB = pzB - czB;
          v += q / Math.sqrt(dxB * dxB + dyB * dyB + dzB * dzB + eps2);
        }
        espData[ptr] = v;
        const rho = data[ptr];
        if (rho >= 0.0008 && rho <= 0.008) {
          const av = Math.abs(v);
          if (av > surfaceMaxAbsV) surfaceMaxAbsV = av;
        }
        ptr += 1;
      }
    }
  }

  const span = surfaceMaxAbsV > 1e-4 ? Number((surfaceMaxAbsV * 0.9).toFixed(4)) : 0.05;
  return {
    ...densityCube,
    title: isEstimated
      ? 'ESP approx. (exact ρ / Pauling q, a.u.)'
      : 'ESP approx. (exact ρ / point q, a.u.)',
    espColorData: espData,
    espColorRange: [-span, span],
    espSource: isEstimated ? 'pauling-estimated' : 'point-charges',
    kind: 'esp-mapped',
  };
}

function srgbChannelToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Evaluates exact McMurchie–Davidson V_QM(r) [Hartree/e] directly on extracted isosurface
 * mesh vertices (given in Angstrom as flat [x0, y0, z0, ...]), welding coincident vertices
 * so shared triangle corners are evaluated only once.
 */
export function evaluateExactQmEspOnMeshVertices(
  basis: OrbitalBasis,
  atoms: Atom[],
  positionsAng: Float32Array,
  prebuiltPairs?: readonly HermitePairData[] | null,
): {
  values: Float32Array;
  colors: Float32Array;
  span: number;
  minVal: number;
  maxVal: number;
  uniqueCount: number;
} | null {
  const nVerts = Math.floor(positionsAng.length / 3);
  if (nVerts === 0) {
    return {
      values: new Float32Array(0),
      colors: new Float32Array(0),
      span: 0.05,
      minVal: 0,
      maxVal: 0,
      uniqueCount: 0,
    };
  }
  const pairs = prebuiltPairs ?? buildHermiteDensityPairs(basis, atoms, 60000);
  if (!pairs || pairs.length === 0) return null;

  // Weld coincident triangle vertices (1e-4 Å quantization) to avoid redundant 1e evaluations
  const keyToUnique = new Map<string, number>();
  const vertToUnique = new Int32Array(nVerts);
  const uniqueCoordsBohr: number[] = [];
  for (let i = 0; i < nVerts; i += 1) {
    const x = positionsAng[3 * i];
    const y = positionsAng[3 * i + 1];
    const z = positionsAng[3 * i + 2];
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let uid = keyToUnique.get(key);
    if (uid === undefined) {
      uid = uniqueCoordsBohr.length / 3;
      keyToUnique.set(key, uid);
      uniqueCoordsBohr.push(x * ANGSTROM_TO_BOHR, y * ANGSTROM_TO_BOHR, z * ANGSTROM_TO_BOHR);
    }
    vertToUnique[i] = uid;
  }

  const ptsBohr = new Float64Array(uniqueCoordsBohr);
  const uniqueVals = evaluateExactQmEspPoints(pairs, atoms, ptsBohr);
  let maxAbs = 0;
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let u = 0; u < uniqueVals.length; u += 1) {
    const v = uniqueVals[u];
    const av = Math.abs(v);
    if (av > maxAbs) maxAbs = av;
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }
  if (!Number.isFinite(minVal)) minVal = 0;
  if (!Number.isFinite(maxVal)) maxVal = 0;
  const span = maxAbs > 1e-4 ? Number((maxAbs * 0.9).toFixed(4)) : 0.05;

  const values = new Float32Array(nVerts);
  const colors = new Float32Array(nVerts * 3);
  for (let i = 0; i < nVerts; i += 1) {
    const v = uniqueVals[vertToUnique[i]];
    values[i] = v;
    const t = Math.max(-1, Math.min(1, span > 1e-8 ? v / span : 0));
    let r: number;
    let g: number;
    let b: number;
    if (t < 0) {
      const a = -t;
      r = 0.972 + (0.863 - 0.972) * a;
      g = 0.980 + (0.149 - 0.980) * a;
      b = 0.988 + (0.149 - 0.988) * a;
    } else {
      const a = t;
      r = 0.972 + (0.145 - 0.972) * a;
      g = 0.980 + (0.388 - 0.980) * a;
      b = 0.988 + (0.922 - 0.988) * a;
    }
    colors[3 * i] = srgbChannelToLinear(r);
    colors[3 * i + 1] = srgbChannelToLinear(g);
    colors[3 * i + 2] = srgbChannelToLinear(b);
  }

  return { values, colors, span, minVal, maxVal, uniqueCount: uniqueVals.length };
}

const CF_CLOSED = 0.3 * Math.pow(3 * Math.PI * Math.PI, 2 / 3); // 2.871234000...
const CF_SPIN = 0.3 * Math.pow(6 * Math.PI * Math.PI, 2 / 3);   // 4.557800161...
const ELF_VACUUM_REG = 1e-5; // Multiwfn standard regularizer so vacuum tails decay smoothly to 0

export interface EvaluateElfOptions {
  /** Spin channel to evaluate: 'total' (Kohout–Savin, default) or spin-resolved 'alpha' / 'beta' (Becke–Edgecombe). */
  spinChannel?: 'total' | 'alpha' | 'beta';
  /** Optional override for the vacuum decay regularizer (default: scale-invariant 1e-5). */
  vacuumReg?: number;
}

/**
 * Evaluates the Becke-Edgecombe Electron Localization Function (ELF) in [0, 1]
 * on a 3D Cartesian grid directly from occupied MOs and analytical GTO gradients.
 */
export function evaluateElfGrid(
  basis: OrbitalBasis,
  atoms: Atom[],
  gridSize = 28,
  options?: EvaluateElfOptions,
): CubeVolume {
  const spinChannel = options?.spinChannel ?? 'total';
  const shells = prepareShells(basis.shells, atoms);
  const nBasis = countBasisFunctions(basis);

  let occMos = basis.mos.filter((m) => m.occ > 1e-4);
  if (occMos.length === 0 && basis.mos.length > 0) {
    const end = basis.homoIndex !== undefined ? basis.homoIndex + 1 : Math.max(1, Math.floor(basis.mos.length / 2));
    occMos = basis.mos.slice(0, end).map((m) => ({ ...m, occ: 2 }));
  }
  if (occMos.length === 0 || nBasis === 0) {
    throw new Error('No occupied molecular orbitals available for ELF calculation.');
  }

  // Adaptive bounding box & scale-invariant vacuum regularizer for diffuse shells:
  // keeps marginAng = 2.8 Å and elfReg = 1e-5 untouched for standard valence bases (alpha >= 0.1605),
  // while expanding smoothly to 3/sqrt(2*alpha) Bohr (>99.99% charge) on diffuse/anion/Rydberg shells.
  let minOccAlpha = Infinity;
  for (let si = 0; si < shells.length; si += 1) {
    const sh = shells[si];
    const bSh = basis.shells[si];
    const count = bSh ? shellBasisCount(bSh) : 1;
    let active = false;
    for (let m = 0; m < occMos.length && !active; m += 1) {
      const c = occMos[m].coeffs;
      for (let j = 0; j < count; j += 1) {
        if (Math.abs(c[sh.offset + j] ?? 0) > 1e-3) {
          active = true;
          break;
        }
      }
    }
    if (!active) continue;
    for (let k = 0; k < sh.alphas.length; k += 1) {
      const a = sh.alphas[k];
      if (a > 0 && a < minOccAlpha) minOccAlpha = a;
    }
  }
  const adaptiveMarginAng = Number.isFinite(minOccAlpha)
    ? Math.max(2.8, Math.min(16.0, BOHR_TO_ANGSTROM * Math.sqrt(4.5 / Math.max(minOccAlpha, 1e-4))))
    : 2.8;
  const elfReg =
    options?.vacuumReg !== undefined
      ? options.vacuumReg
      : Number.isFinite(minOccAlpha) && minOccAlpha < 0.16
        ? Math.max(1e-9, ELF_VACUUM_REG * Math.pow(minOccAlpha / 0.16, 2.5))
        : ELF_VACUUM_REG;

  const { origin, ax, ay, az, nx, ny, nz } = computeBoundingGrid(
    atoms,
    gridSize,
    adaptiveMarginAng,
    ELF_MAX_GRID_SIZE,
  );
  const data = new Float32Array(nx * ny * nz);
  const rhoData = new Float32Array(nx * ny * nz);

  const hasExplicitBeta = basis.mos.some((m) => m.spin === 'Beta');
  const hasNonIntegerOcc = occMos.some((m) => Math.abs(m.occ - Math.round(m.occ)) > 1e-3);
  const isExplicitSinglet = !hasExplicitBeta && basis.multiplicity === 1;
  const hasIntegerSomo =
    !hasExplicitBeta &&
    !isExplicitSinglet &&
    !hasNonIntegerOcc &&
    occMos.some((m) => Math.abs(m.occ - 1) <= 1e-3);
  // Spin-restricted fractional occupations (NOON / CASSCF / RKS Fermi smearing without Beta MOs and mult=1/unset)
  // must split n_{i,alpha} = n_{i,beta} = n_i / 2 instead of fabricating fake spin polarization.
  const isSpinPolarized =
    hasExplicitBeta ||
    hasIntegerSomo ||
    (!hasExplicitBeta && (basis.multiplicity ?? 1) > 1);
  const useSpinLoop = isSpinPolarized || spinChannel !== 'total';

  const moOcc = new Float64Array(occMos.length);
  const moOccAlpha = new Float64Array(occMos.length);
  const moOccBeta = new Float64Array(occMos.length);
  const moCoeffs: Float64Array[] = new Array(occMos.length);
  let expectedTotalE = 0;
  let expectedAlphaE = 0;
  let expectedBetaE = 0;
  for (let m = 0; m < occMos.length; m += 1) {
    const occ = occMos[m].occ;
    moOcc[m] = occ;
    if (hasExplicitBeta) {
      if (occMos[m].spin === 'Beta') {
        moOccAlpha[m] = 0;
        moOccBeta[m] = occ;
      } else {
        moOccAlpha[m] = occ;
        moOccBeta[m] = 0;
      }
    } else if (isSpinPolarized) {
      // ROHF spatial orbital: doubly occupied (occ=2) -> 1α + 1β; SOMO (occ=1) -> 1α + 0β
      moOccAlpha[m] = Math.min(1, occ);
      moOccBeta[m] = Math.max(0, occ - 1);
    } else {
      // Closed-shell RHF/RKS and spin-restricted correlated NOONs: exact α/β spin symmetry
      moOccAlpha[m] = 0.5 * occ;
      moOccBeta[m] = 0.5 * occ;
    }
    expectedTotalE += occ;
    expectedAlphaE += moOccAlpha[m];
    expectedBetaE += moOccBeta[m];
    const arr = new Float64Array(nBasis);
    const src = occMos[m].coeffs;
    const lim = Math.min(nBasis, src.length);
    for (let i = 0; i < lim; i += 1) arr[i] = src[i];
    moCoeffs[m] = arr;
  }
  const activeChannelOcc =
    spinChannel === 'alpha' ? moOccAlpha : spinChannel === 'beta' ? moOccBeta : moOcc;
  const expectedElectrons =
    spinChannel === 'alpha' ? expectedAlphaE : spinChannel === 'beta' ? expectedBetaE : expectedTotalE;

  const aoVal = new Float64Array(nBasis);
  const aoDx = new Float64Array(nBasis);
  const aoDy = new Float64Array(nBasis);
  const aoDz = new Float64Array(nBasis);
  const activeIdx = new Int32Array(nBasis);

  const oxB = origin[0] * ANGSTROM_TO_BOHR;
  const oyB = origin[1] * ANGSTROM_TO_BOHR;
  const ozB = origin[2] * ANGSTROM_TO_BOHR;
  const dxB = ax[0] * ANGSTROM_TO_BOHR;
  const dyB = ay[1] * ANGSTROM_TO_BOHR;
  const dzB = az[2] * ANGSTROM_TO_BOHR;

  let maxVal = 0;
  let ptr = 0;

  for (let ix = 0; ix < nx; ix += 1) {
    const px = oxB + ix * dxB;
    for (let iy = 0; iy < ny; iy += 1) {
      const py = oyB + iy * dyB;
      for (let iz = 0; iz < nz; iz += 1) {
        const pz = ozB + iz * dzB;

        let activeCount = 0;
        for (let si = 0; si < shells.length; si += 1) {
          const sh = shells[si];
          const dx = px - sh.cx;
          const dy = py - sh.cy;
          const dz = pz - sh.cz;
          const r2 = dx * dx + dy * dy + dz * dz;
          if (r2 > sh.maxR2) continue;

          const off = sh.offset;
          const nP = sh.alphas.length;

          if (sh.type === 'S') {
            let rad = 0;
            let drad = 0;
            for (let k = 0; k < nP; k += 1) {
              const alpha = sh.alphas[k];
              const term = sh.coeffsS[k] * Math.exp(-alpha * r2);
              rad += term;
              drad += -2 * alpha * term;
            }
            aoVal[off] = rad;
            aoDx[off] = dx * drad;
            aoDy[off] = dy * drad;
            aoDz[off] = dz * drad;
            activeIdx[activeCount++] = off;
          } else if (sh.type === 'P') {
            let rad = 0;
            let drad = 0;
            for (let k = 0; k < nP; k += 1) {
              const alpha = sh.alphas[k];
              const term = sh.coeffsP[k] * Math.exp(-alpha * r2);
              rad += term;
              drad += -2 * alpha * term;
            }
            const dxDrad = dx * drad;
            const dyDrad = dy * drad;
            const dzDrad = dz * drad;
            aoVal[off] = dx * rad;
            aoDx[off] = rad + dx * dxDrad;
            aoDy[off] = dx * dyDrad;
            aoDz[off] = dx * dzDrad;

            aoVal[off + 1] = dy * rad;
            aoDx[off + 1] = dy * dxDrad;
            aoDy[off + 1] = rad + dy * dyDrad;
            aoDz[off + 1] = dy * dzDrad;

            aoVal[off + 2] = dz * rad;
            aoDx[off + 2] = dz * dxDrad;
            aoDy[off + 2] = dz * dyDrad;
            aoDz[off + 2] = rad + dz * dzDrad;

            activeIdx[activeCount++] = off;
            activeIdx[activeCount++] = off + 1;
            activeIdx[activeCount++] = off + 2;
          } else if (sh.type === 'SP') {
            let radS = 0;
            let dradS = 0;
            let radP = 0;
            let dradP = 0;
            for (let k = 0; k < nP; k += 1) {
              const alpha = sh.alphas[k];
              const e = Math.exp(-alpha * r2);
              const tS = sh.coeffsS[k] * e;
              const tP = sh.coeffsP[k] * e;
              radS += tS;
              dradS += -2 * alpha * tS;
              radP += tP;
              dradP += -2 * alpha * tP;
            }
            aoVal[off] = radS;
            aoDx[off] = dx * dradS;
            aoDy[off] = dy * dradS;
            aoDz[off] = dz * dradS;

            const dxDrad = dx * dradP;
            const dyDrad = dy * dradP;
            const dzDrad = dz * dradP;
            aoVal[off + 1] = dx * radP;
            aoDx[off + 1] = radP + dx * dxDrad;
            aoDy[off + 1] = dx * dyDrad;
            aoDz[off + 1] = dx * dzDrad;

            aoVal[off + 2] = dy * radP;
            aoDx[off + 2] = dy * dxDrad;
            aoDy[off + 2] = radP + dy * dyDrad;
            aoDz[off + 2] = dy * dzDrad;

            aoVal[off + 3] = dz * radP;
            aoDx[off + 3] = dz * dxDrad;
            aoDy[off + 3] = dz * dyDrad;
            aoDz[off + 3] = radP + dz * dzDrad;

            activeIdx[activeCount++] = off;
            activeIdx[activeCount++] = off + 1;
            activeIdx[activeCount++] = off + 2;
            activeIdx[activeCount++] = off + 3;
          } else if (sh.type === 'D') {
            let rad = 0;
            let drad = 0;
            for (let k = 0; k < nP; k += 1) {
              const alpha = sh.alphas[k];
              const term = sh.coeffsS[k] * Math.exp(-alpha * r2);
              rad += term;
              drad += -2 * alpha * term;
            }
            const xx = dx * dx;
            const yy = dy * dy;
            const zz = dz * dz;
            const dxDrad = dx * drad;
            const dyDrad = dy * drad;
            const dzDrad = dz * drad;

            if (sh.isSpherical) {
              const p0 = 0.5 * (2 * zz - xx - yy);
              aoVal[off] = p0 * rad;
              aoDx[off] = -dx * rad + p0 * dxDrad;
              aoDy[off] = -dy * rad + p0 * dyDrad;
              aoDz[off] = 2 * dz * rad + p0 * dzDrad;

              const p1 = SQRT_3 * dx * dz;
              aoVal[off + 1] = p1 * rad;
              aoDx[off + 1] = SQRT_3 * dz * rad + p1 * dxDrad;
              aoDy[off + 1] = p1 * dyDrad;
              aoDz[off + 1] = SQRT_3 * dx * rad + p1 * dzDrad;

              const p2 = SQRT_3 * dy * dz;
              aoVal[off + 2] = p2 * rad;
              aoDx[off + 2] = p2 * dxDrad;
              aoDy[off + 2] = SQRT_3 * dz * rad + p2 * dyDrad;
              aoDz[off + 2] = SQRT_3 * dy * rad + p2 * dzDrad;

              const p3 = 0.5 * SQRT_3 * (xx - yy);
              aoVal[off + 3] = p3 * rad;
              aoDx[off + 3] = SQRT_3 * dx * rad + p3 * dxDrad;
              aoDy[off + 3] = -SQRT_3 * dy * rad + p3 * dyDrad;
              aoDz[off + 3] = p3 * dzDrad;

              const p4 = SQRT_3 * dx * dy;
              aoVal[off + 4] = p4 * rad;
              aoDx[off + 4] = SQRT_3 * dy * rad + p4 * dxDrad;
              aoDy[off + 4] = SQRT_3 * dx * rad + p4 * dyDrad;
              aoDz[off + 4] = p4 * dzDrad;

              for (let j = 0; j < 5; j += 1) activeIdx[activeCount++] = off + j;
            } else {
              aoVal[off] = xx * rad;
              aoDx[off] = 2 * dx * rad + xx * dxDrad;
              aoDy[off] = xx * dyDrad;
              aoDz[off] = xx * dzDrad;

              aoVal[off + 1] = yy * rad;
              aoDx[off + 1] = yy * dxDrad;
              aoDy[off + 1] = 2 * dy * rad + yy * dyDrad;
              aoDz[off + 1] = yy * dzDrad;

              aoVal[off + 2] = zz * rad;
              aoDx[off + 2] = zz * dxDrad;
              aoDy[off + 2] = zz * dyDrad;
              aoDz[off + 2] = 2 * dz * rad + zz * dzDrad;

              const p3 = SQRT_3 * dx * dy;
              aoVal[off + 3] = p3 * rad;
              aoDx[off + 3] = SQRT_3 * dy * rad + p3 * dxDrad;
              aoDy[off + 3] = SQRT_3 * dx * rad + p3 * dyDrad;
              aoDz[off + 3] = p3 * dzDrad;

              const p4 = SQRT_3 * dx * dz;
              aoVal[off + 4] = p4 * rad;
              aoDx[off + 4] = SQRT_3 * dz * rad + p4 * dxDrad;
              aoDy[off + 4] = p4 * dyDrad;
              aoDz[off + 4] = SQRT_3 * dx * rad + p4 * dzDrad;

              const p5 = SQRT_3 * dy * dz;
              aoVal[off + 5] = p5 * rad;
              aoDx[off + 5] = p5 * dxDrad;
              aoDy[off + 5] = SQRT_3 * dz * rad + p5 * dyDrad;
              aoDz[off + 5] = SQRT_3 * dy * rad + p5 * dzDrad;

              for (let j = 0; j < 6; j += 1) activeIdx[activeCount++] = off + j;
            }
          } else if (sh.type === 'F') {
            let rad = 0;
            let drad = 0;
            for (let k = 0; k < nP; k += 1) {
              const alpha = sh.alphas[k];
              const term = sh.coeffsS[k] * Math.exp(-alpha * r2);
              rad += term;
              drad += -2 * alpha * term;
            }
            const xx = dx * dx;
            const yy = dy * dy;
            const zz = dz * dz;
            const dxDrad = dx * drad;
            const dyDrad = dy * drad;
            const dzDrad = dz * drad;

            if (sh.isSpherical) {
              // Standard Molden/Gaussian 7F: f0, f+1, f-1, f+2, f-2, f+3, f-3
              const p0 = 0.5 * dz * (2 * zz - 3 * xx - 3 * yy);
              aoVal[off] = p0 * rad;
              aoDx[off] = -3 * dx * dz * rad + p0 * dxDrad;
              aoDy[off] = -3 * dy * dz * rad + p0 * dyDrad;
              aoDz[off] = (3 * zz - 1.5 * (xx + yy)) * rad + p0 * dzDrad;

              const w1 = 4 * zz - xx - yy;
              const p1 = F7_C1 * dx * w1;
              aoVal[off + 1] = p1 * rad;
              aoDx[off + 1] = F7_C1 * (4 * zz - 3 * xx - yy) * rad + p1 * dxDrad;
              aoDy[off + 1] = F7_C1 * (-2 * dx * dy) * rad + p1 * dyDrad;
              aoDz[off + 1] = F7_C1 * (8 * dx * dz) * rad + p1 * dzDrad;

              const p2 = F7_C1 * dy * w1;
              aoVal[off + 2] = p2 * rad;
              aoDx[off + 2] = F7_C1 * (-2 * dx * dy) * rad + p2 * dxDrad;
              aoDy[off + 2] = F7_C1 * (4 * zz - xx - 3 * yy) * rad + p2 * dyDrad;
              aoDz[off + 2] = F7_C1 * (8 * dy * dz) * rad + p2 * dzDrad;

              const p3 = F7_C2 * dz * (xx - yy);
              aoVal[off + 3] = p3 * rad;
              aoDx[off + 3] = F7_C2 * (2 * dx * dz) * rad + p3 * dxDrad;
              aoDy[off + 3] = F7_C2 * (-2 * dy * dz) * rad + p3 * dyDrad;
              aoDz[off + 3] = F7_C2 * (xx - yy) * rad + p3 * dzDrad;

              const p4 = SQRT_15 * dx * dy * dz;
              aoVal[off + 4] = p4 * rad;
              aoDx[off + 4] = SQRT_15 * dy * dz * rad + p4 * dxDrad;
              aoDy[off + 4] = SQRT_15 * dx * dz * rad + p4 * dyDrad;
              aoDz[off + 4] = SQRT_15 * dx * dy * rad + p4 * dzDrad;

              const p5 = F7_C3 * dx * (xx - 3 * yy);
              aoVal[off + 5] = p5 * rad;
              aoDx[off + 5] = F7_C3 * (3 * xx - 3 * yy) * rad + p5 * dxDrad;
              aoDy[off + 5] = F7_C3 * (-6 * dx * dy) * rad + p5 * dyDrad;
              aoDz[off + 5] = p5 * dzDrad;

              const p6 = F7_C3 * dy * (3 * xx - yy);
              aoVal[off + 6] = p6 * rad;
              aoDx[off + 6] = F7_C3 * (6 * dx * dy) * rad + p6 * dxDrad;
              aoDy[off + 6] = F7_C3 * (3 * xx - 3 * yy) * rad + p6 * dyDrad;
              aoDz[off + 6] = p6 * dzDrad;

              for (let j = 0; j < 7; j += 1) activeIdx[activeCount++] = off + j;
            } else {
              // Standard 10F: xxx, yyy, zzz, xyy, xxy, xxz, xzz, yzz, yyz, xyz
              const p0 = xx * dx;
              aoVal[off] = p0 * rad;
              aoDx[off] = 3 * xx * rad + p0 * dxDrad;
              aoDy[off] = p0 * dyDrad;
              aoDz[off] = p0 * dzDrad;

              const p1 = yy * dy;
              aoVal[off + 1] = p1 * rad;
              aoDx[off + 1] = p1 * dxDrad;
              aoDy[off + 1] = 3 * yy * rad + p1 * dyDrad;
              aoDz[off + 1] = p1 * dzDrad;

              const p2 = zz * dz;
              aoVal[off + 2] = p2 * rad;
              aoDx[off + 2] = p2 * dxDrad;
              aoDy[off + 2] = p2 * dyDrad;
              aoDz[off + 2] = 3 * zz * rad + p2 * dzDrad;

              const p3 = SQRT_5 * dx * yy;
              aoVal[off + 3] = p3 * rad;
              aoDx[off + 3] = SQRT_5 * yy * rad + p3 * dxDrad;
              aoDy[off + 3] = SQRT_5 * 2 * dx * dy * rad + p3 * dyDrad;
              aoDz[off + 3] = p3 * dzDrad;

              const p4 = SQRT_5 * xx * dy;
              aoVal[off + 4] = p4 * rad;
              aoDx[off + 4] = SQRT_5 * 2 * dx * dy * rad + p4 * dxDrad;
              aoDy[off + 4] = SQRT_5 * xx * rad + p4 * dyDrad;
              aoDz[off + 4] = p4 * dzDrad;

              const p5 = SQRT_5 * xx * dz;
              aoVal[off + 5] = p5 * rad;
              aoDx[off + 5] = SQRT_5 * 2 * dx * dz * rad + p5 * dxDrad;
              aoDy[off + 5] = p5 * dyDrad;
              aoDz[off + 5] = SQRT_5 * xx * rad + p5 * dzDrad;

              const p6 = SQRT_5 * dx * zz;
              aoVal[off + 6] = p6 * rad;
              aoDx[off + 6] = SQRT_5 * zz * rad + p6 * dxDrad;
              aoDy[off + 6] = p6 * dyDrad;
              aoDz[off + 6] = SQRT_5 * 2 * dx * dz * rad + p6 * dzDrad;

              const p7 = SQRT_5 * dy * zz;
              aoVal[off + 7] = p7 * rad;
              aoDx[off + 7] = p7 * dxDrad;
              aoDy[off + 7] = SQRT_5 * zz * rad + p7 * dyDrad;
              aoDz[off + 7] = SQRT_5 * 2 * dy * dz * rad + p7 * dzDrad;

              const p8 = SQRT_5 * yy * dz;
              aoVal[off + 8] = p8 * rad;
              aoDx[off + 8] = p8 * dxDrad;
              aoDy[off + 8] = SQRT_5 * 2 * dy * dz * rad + p8 * dyDrad;
              aoDz[off + 8] = SQRT_5 * yy * rad + p8 * dzDrad;

              const p9 = SQRT_15 * dx * dy * dz;
              aoVal[off + 9] = p9 * rad;
              aoDx[off + 9] = SQRT_15 * dy * dz * rad + p9 * dxDrad;
              aoDy[off + 9] = SQRT_15 * dx * dz * rad + p9 * dyDrad;
              aoDz[off + 9] = SQRT_15 * dx * dy * rad + p9 * dzDrad;

              for (let j = 0; j < 10; j += 1) activeIdx[activeCount++] = off + j;
            }
          } else if (sh.type === 'G') {
            let rad = 0;
            let drad = 0;
            for (let k = 0; k < nP; k += 1) {
              const alpha = sh.alphas[k];
              const term = sh.coeffsS[k] * Math.exp(-alpha * r2);
              rad += term;
              drad += -2 * alpha * term;
            }
            const xx = dx * dx;
            const yy = dy * dy;
            const zz = dz * dz;
            const dxDrad = dx * drad;
            const dyDrad = dy * drad;
            const dzDrad = dz * drad;

            if (sh.isSpherical) {
              // Standard Molden/Gaussian 9G: g0, g+1, g-1, g+2, g-2, g+3, g-3, g+4, g-4
              const p0 = 0.125 * (8 * zz * zz + 3 * xx * xx + 3 * yy * yy - 24 * xx * zz - 24 * yy * zz + 6 * xx * yy);
              const xyMinus4z = xx + yy - 4 * zz;
              aoVal[off] = p0 * rad;
              aoDx[off] = 1.5 * dx * xyMinus4z * rad + p0 * dxDrad;
              aoDy[off] = 1.5 * dy * xyMinus4z * rad + p0 * dyDrad;
              aoDz[off] = dz * (4 * zz - 6 * xx - 6 * yy) * rad + p0 * dzDrad;

              const w1 = 4 * zz - 3 * xx - 3 * yy;
              const p1 = G9_C1 * dx * dz * w1;
              aoVal[off + 1] = p1 * rad;
              aoDx[off + 1] = G9_C1 * dz * (4 * zz - 9 * xx - 3 * yy) * rad + p1 * dxDrad;
              aoDy[off + 1] = G9_C1 * (-6 * dx * dy * dz) * rad + p1 * dyDrad;
              aoDz[off + 1] = G9_C1 * dx * (12 * zz - 3 * xx - 3 * yy) * rad + p1 * dzDrad;

              const p2 = G9_C1 * dy * dz * w1;
              aoVal[off + 2] = p2 * rad;
              aoDx[off + 2] = G9_C1 * (-6 * dx * dy * dz) * rad + p2 * dxDrad;
              aoDy[off + 2] = G9_C1 * dz * (4 * zz - 3 * xx - 9 * yy) * rad + p2 * dyDrad;
              aoDz[off + 2] = G9_C1 * dy * (12 * zz - 3 * xx - 3 * yy) * rad + p2 * dzDrad;

              const w2 = 6 * zz - xx - yy;
              const p3 = G9_C2 * (xx - yy) * w2;
              aoVal[off + 3] = p3 * rad;
              aoDx[off + 3] = G9_C2 * 4 * dx * (3 * zz - xx) * rad + p3 * dxDrad;
              aoDy[off + 3] = G9_C2 * 4 * dy * (yy - 3 * zz) * rad + p3 * dyDrad;
              aoDz[off + 3] = G9_C2 * 12 * dz * (xx - yy) * rad + p3 * dzDrad;

              const p4 = G9_C2B * dx * dy * w2;
              aoVal[off + 4] = p4 * rad;
              aoDx[off + 4] = G9_C2B * dy * (6 * zz - 3 * xx - yy) * rad + p4 * dxDrad;
              aoDy[off + 4] = G9_C2B * dx * (6 * zz - xx - 3 * yy) * rad + p4 * dyDrad;
              aoDz[off + 4] = G9_C2B * (12 * dx * dy * dz) * rad + p4 * dzDrad;

              const p5 = G9_C3 * dx * dz * (xx - 3 * yy);
              aoVal[off + 5] = p5 * rad;
              aoDx[off + 5] = G9_C3 * dz * (3 * xx - 3 * yy) * rad + p5 * dxDrad;
              aoDy[off + 5] = G9_C3 * (-6 * dx * dy * dz) * rad + p5 * dyDrad;
              aoDz[off + 5] = G9_C3 * dx * (xx - 3 * yy) * rad + p5 * dzDrad;

              const p6 = G9_C3 * dy * dz * (3 * xx - yy);
              aoVal[off + 6] = p6 * rad;
              aoDx[off + 6] = G9_C3 * (6 * dx * dy * dz) * rad + p6 * dxDrad;
              aoDy[off + 6] = G9_C3 * dz * (3 * xx - 3 * yy) * rad + p6 * dyDrad;
              aoDz[off + 6] = G9_C3 * dy * (3 * xx - yy) * rad + p6 * dzDrad;

              const p7 = G9_C4 * (xx * xx - 6 * xx * yy + yy * yy);
              aoVal[off + 7] = p7 * rad;
              aoDx[off + 7] = G9_C4 * (4 * xx * dx - 12 * dx * yy) * rad + p7 * dxDrad;
              aoDy[off + 7] = G9_C4 * (-12 * xx * dy + 4 * yy * dy) * rad + p7 * dyDrad;
              aoDz[off + 7] = p7 * dzDrad;

              const p8 = G9_C4B * dx * dy * (xx - yy);
              aoVal[off + 8] = p8 * rad;
              aoDx[off + 8] = G9_C4B * dy * (3 * xx - yy) * rad + p8 * dxDrad;
              aoDy[off + 8] = G9_C4B * dx * (xx - 3 * yy) * rad + p8 * dyDrad;
              aoDz[off + 8] = p8 * dzDrad;

              for (let j = 0; j < 9; j += 1) activeIdx[activeCount++] = off + j;
            } else {
              // Standard 15G: xxxx, yyyy, zzzz, xxxy, xxxz, yyyx, yyyz, zzzx, zzzy, xxyy, xxzz, yyzz, xxyz, yyxz, zzxy
              const p0 = xx * xx;
              aoVal[off] = p0 * rad;
              aoDx[off] = 4 * xx * dx * rad + p0 * dxDrad;
              aoDy[off] = p0 * dyDrad;
              aoDz[off] = p0 * dzDrad;

              const p1 = yy * yy;
              aoVal[off + 1] = p1 * rad;
              aoDx[off + 1] = p1 * dxDrad;
              aoDy[off + 1] = 4 * yy * dy * rad + p1 * dyDrad;
              aoDz[off + 1] = p1 * dzDrad;

              const p2 = zz * zz;
              aoVal[off + 2] = p2 * rad;
              aoDx[off + 2] = p2 * dxDrad;
              aoDy[off + 2] = p2 * dyDrad;
              aoDz[off + 2] = 4 * zz * dz * rad + p2 * dzDrad;

              const p3 = SQRT_7 * xx * dx * dy;
              aoVal[off + 3] = p3 * rad;
              aoDx[off + 3] = SQRT_7 * 3 * xx * dy * rad + p3 * dxDrad;
              aoDy[off + 3] = SQRT_7 * xx * dx * rad + p3 * dyDrad;
              aoDz[off + 3] = p3 * dzDrad;

              const p4 = SQRT_7 * xx * dx * dz;
              aoVal[off + 4] = p4 * rad;
              aoDx[off + 4] = SQRT_7 * 3 * xx * dz * rad + p4 * dxDrad;
              aoDy[off + 4] = p4 * dyDrad;
              aoDz[off + 4] = SQRT_7 * xx * dx * rad + p4 * dzDrad;

              const p5 = SQRT_7 * yy * dy * dx;
              aoVal[off + 5] = p5 * rad;
              aoDx[off + 5] = SQRT_7 * yy * dy * rad + p5 * dxDrad;
              aoDy[off + 5] = SQRT_7 * 3 * yy * dx * rad + p5 * dyDrad;
              aoDz[off + 5] = p5 * dzDrad;

              const p6 = SQRT_7 * yy * dy * dz;
              aoVal[off + 6] = p6 * rad;
              aoDx[off + 6] = p6 * dxDrad;
              aoDy[off + 6] = SQRT_7 * 3 * yy * dz * rad + p6 * dyDrad;
              aoDz[off + 6] = SQRT_7 * yy * dy * rad + p6 * dzDrad;

              const p7 = SQRT_7 * zz * dz * dx;
              aoVal[off + 7] = p7 * rad;
              aoDx[off + 7] = SQRT_7 * zz * dz * rad + p7 * dxDrad;
              aoDy[off + 7] = p7 * dyDrad;
              aoDz[off + 7] = SQRT_7 * 3 * zz * dx * rad + p7 * dzDrad;

              const p8 = SQRT_7 * zz * dz * dy;
              aoVal[off + 8] = p8 * rad;
              aoDx[off + 8] = p8 * dxDrad;
              aoDy[off + 8] = SQRT_7 * zz * dz * rad + p8 * dyDrad;
              aoDz[off + 8] = SQRT_7 * 3 * zz * dy * rad + p8 * dzDrad;

              const p9 = SQRT_35_3 * xx * yy;
              aoVal[off + 9] = p9 * rad;
              aoDx[off + 9] = SQRT_35_3 * 2 * dx * yy * rad + p9 * dxDrad;
              aoDy[off + 9] = SQRT_35_3 * 2 * xx * dy * rad + p9 * dyDrad;
              aoDz[off + 9] = p9 * dzDrad;

              const p10 = SQRT_35_3 * xx * zz;
              aoVal[off + 10] = p10 * rad;
              aoDx[off + 10] = SQRT_35_3 * 2 * dx * zz * rad + p10 * dxDrad;
              aoDy[off + 10] = p10 * dyDrad;
              aoDz[off + 10] = SQRT_35_3 * 2 * xx * dz * rad + p10 * dzDrad;

              const p11 = SQRT_35_3 * yy * zz;
              aoVal[off + 11] = p11 * rad;
              aoDx[off + 11] = p11 * dxDrad;
              aoDy[off + 11] = SQRT_35_3 * 2 * dy * zz * rad + p11 * dyDrad;
              aoDz[off + 11] = SQRT_35_3 * 2 * yy * dz * rad + p11 * dzDrad;

              const p12 = SQRT_35 * xx * dy * dz;
              aoVal[off + 12] = p12 * rad;
              aoDx[off + 12] = SQRT_35 * 2 * dx * dy * dz * rad + p12 * dxDrad;
              aoDy[off + 12] = SQRT_35 * xx * dz * rad + p12 * dyDrad;
              aoDz[off + 12] = SQRT_35 * xx * dy * rad + p12 * dzDrad;

              const p13 = SQRT_35 * yy * dx * dz;
              aoVal[off + 13] = p13 * rad;
              aoDx[off + 13] = SQRT_35 * yy * dz * rad + p13 * dxDrad;
              aoDy[off + 13] = SQRT_35 * 2 * dy * dx * dz * rad + p13 * dyDrad;
              aoDz[off + 13] = SQRT_35 * yy * dx * rad + p13 * dzDrad;

              const p14 = SQRT_35 * zz * dx * dy;
              aoVal[off + 14] = p14 * rad;
              aoDx[off + 14] = SQRT_35 * zz * dy * rad + p14 * dxDrad;
              aoDy[off + 14] = SQRT_35 * zz * dx * rad + p14 * dyDrad;
              aoDz[off + 14] = SQRT_35 * 2 * dz * dx * dy * rad + p14 * dzDrad;

              for (let j = 0; j < 15; j += 1) activeIdx[activeCount++] = off + j;
            }
          }
        }

        let elf = 0;
        let totalRho = 0;
        if (activeCount > 0) {
          if (!useSpinLoop) {
            let rho = 0;
            let gx = 0;
            let gy = 0;
            let gz = 0;
            let tau = 0;

            for (let m = 0; m < occMos.length; m += 1) {
              const c = moCoeffs[m];
              let psi = 0;
              let dpx = 0;
              let dpy = 0;
              let dpz = 0;
              for (let a = 0; a < activeCount; a += 1) {
                const mu = activeIdx[a];
                const cm = c[mu];
                if (cm === 0) continue;
                psi += cm * aoVal[mu];
                dpx += cm * aoDx[mu];
                dpy += cm * aoDy[mu];
                dpz += cm * aoDz[mu];
              }
              const n = moOcc[m];
              const twoNPsi = 2 * n * psi;
              rho += n * psi * psi;
              gx += twoNPsi * dpx;
              gy += twoNPsi * dpy;
              gz += twoNPsi * dpz;
              tau += 0.5 * n * (dpx * dpx + dpy * dpy + dpz * dpz);
            }
            totalRho = rho;

            if (rho > 1e-10) {
              const grad2 = gx * gx + gy * gy + gz * gz;
              const d = Math.max(0, tau - 0.125 * (grad2 / rho)) + elfReg;
              const dh = CF_CLOSED * Math.pow(rho, 5 / 3);
              if (dh > 1e-14) {
                const ratio = d / dh;
                elf = 1 / (1 + ratio * ratio);
              }
            }
          } else {
            let rhoA = 0, gxA = 0, gyA = 0, gzA = 0, tauA = 0;
            let rhoB = 0, gxB = 0, gyB = 0, gzB = 0, tauB = 0;

            for (let m = 0; m < occMos.length; m += 1) {
              const c = moCoeffs[m];
              let psi = 0, dpx = 0, dpy = 0, dpz = 0;
              for (let a = 0; a < activeCount; a += 1) {
                const mu = activeIdx[a];
                const cm = c[mu];
                if (cm === 0) continue;
                psi += cm * aoVal[mu];
                dpx += cm * aoDx[mu];
                dpy += cm * aoDy[mu];
                dpz += cm * aoDz[mu];
              }
              const nA = moOccAlpha[m];
              const nB = moOccBeta[m];
              const psi2 = psi * psi;
              const gradSq = dpx * dpx + dpy * dpy + dpz * dpz;
              if (nA > 0) {
                const twoNPsi = 2 * nA * psi;
                rhoA += nA * psi2;
                gxA += twoNPsi * dpx;
                gyA += twoNPsi * dpy;
                gzA += twoNPsi * dpz;
                tauA += 0.5 * nA * gradSq;
              }
              if (nB > 0) {
                const twoNPsi = 2 * nB * psi;
                rhoB += nB * psi2;
                gxB += twoNPsi * dpx;
                gyB += twoNPsi * dpy;
                gzB += twoNPsi * dpz;
                tauB += 0.5 * nB * gradSq;
              }
            }

            if (spinChannel === 'alpha') {
              totalRho = rhoA;
              if (rhoA > 1e-10) {
                const dA = Math.max(0, tauA - 0.125 * ((gxA * gxA + gyA * gyA + gzA * gzA) / rhoA));
                const dhA = CF_SPIN * Math.pow(rhoA, 5 / 3);
                if (dhA > 1e-14) {
                  const ratio = (dA + 0.5 * elfReg) / dhA;
                  elf = 1 / (1 + ratio * ratio);
                }
              }
            } else if (spinChannel === 'beta') {
              totalRho = rhoB;
              if (rhoB > 1e-10) {
                const dB = Math.max(0, tauB - 0.125 * ((gxB * gxB + gyB * gyB + gzB * gzB) / rhoB));
                const dhB = CF_SPIN * Math.pow(rhoB, 5 / 3);
                if (dhB > 1e-14) {
                  const ratio = (dB + 0.5 * elfReg) / dhB;
                  elf = 1 / (1 + ratio * ratio);
                }
              }
            } else {
              totalRho = rhoA + rhoB;
              const dA = rhoA > 1e-10 ? Math.max(0, tauA - 0.125 * ((gxA * gxA + gyA * gyA + gzA * gzA) / rhoA)) : 0;
              const dB = rhoB > 1e-10 ? Math.max(0, tauB - 0.125 * ((gxB * gxB + gyB * gyB + gzB * gzB) / rhoB)) : 0;
              const dh = CF_SPIN * (
                (rhoA > 1e-10 ? Math.pow(rhoA, 5 / 3) : 0) +
                (rhoB > 1e-10 ? Math.pow(rhoB, 5 / 3) : 0)
              );
              if (dh > 1e-14) {
                const ratio = (dA + dB + elfReg) / dh;
                elf = 1 / (1 + ratio * ratio);
              }
            }
          }
        }

        rhoData[ptr] = totalRho;
        data[ptr++] = elf;
        if (elf > maxVal) maxVal = elf;
      }
    }
  }

  const cubeTitle =
    spinChannel === 'alpha'
      ? 'ELF α (Becke-Edgecombe)'
      : spinChannel === 'beta'
        ? 'ELF β (Becke-Edgecombe)'
        : 'ELF (Becke-Edgecombe)';

  const cube: CubeVolume = {
    title: cubeTitle,
    atoms,
    nx,
    ny,
    nz,
    origin,
    ax,
    ay,
    az,
    data,
    maxAbs: Math.max(0.05, maxVal),
    hasNegative: false,
    kind: 'elf',
    elfBasinSource: 'auto',
    elfDensityData: rhoData,
  };
  const evalDensityAtBohr = (px: number, py: number, pz: number): number => {
    let activeCount = 0;
    for (let si = 0; si < shells.length; si += 1) {
      const sh = shells[si];
      const dx = px - sh.cx;
      const dy = py - sh.cy;
      const dz = pz - sh.cz;
      const r2 = dx * dx + dy * dy + dz * dz;
      if (r2 > sh.maxR2) continue;
      const off = sh.offset;
      const nP = sh.alphas.length;
      if (sh.type === 'S') {
        let rad = 0;
        for (let k = 0; k < nP; k += 1) rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
        aoVal[off] = rad;
        activeIdx[activeCount++] = off;
      } else if (sh.type === 'P') {
        let rad = 0;
        for (let k = 0; k < nP; k += 1) rad += sh.coeffsP[k] * Math.exp(-sh.alphas[k] * r2);
        aoVal[off] = dx * rad;
        aoVal[off + 1] = dy * rad;
        aoVal[off + 2] = dz * rad;
        activeIdx[activeCount++] = off;
        activeIdx[activeCount++] = off + 1;
        activeIdx[activeCount++] = off + 2;
      } else if (sh.type === 'SP') {
        let radS = 0;
        let radP = 0;
        for (let k = 0; k < nP; k += 1) {
          const ex = Math.exp(-sh.alphas[k] * r2);
          radS += sh.coeffsS[k] * ex;
          radP += sh.coeffsP[k] * ex;
        }
        aoVal[off] = radS;
        aoVal[off + 1] = dx * radP;
        aoVal[off + 2] = dy * radP;
        aoVal[off + 3] = dz * radP;
        activeIdx[activeCount++] = off;
        activeIdx[activeCount++] = off + 1;
        activeIdx[activeCount++] = off + 2;
        activeIdx[activeCount++] = off + 3;
      } else if (sh.type === 'D') {
        let rad = 0;
        for (let k = 0; k < nP; k += 1) rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
        const xx = dx * dx, yy = dy * dy, zz = dz * dz;
        if (sh.isSpherical) {
          aoVal[off] = 0.5 * (2 * zz - xx - yy) * rad;
          aoVal[off + 1] = SQRT_3 * dx * dz * rad;
          aoVal[off + 2] = SQRT_3 * dy * dz * rad;
          aoVal[off + 3] = 0.5 * SQRT_3 * (xx - yy) * rad;
          aoVal[off + 4] = SQRT_3 * dx * dy * rad;
          for (let j = 0; j < 5; j += 1) activeIdx[activeCount++] = off + j;
        } else {
          aoVal[off] = xx * rad;
          aoVal[off + 1] = yy * rad;
          aoVal[off + 2] = zz * rad;
          aoVal[off + 3] = SQRT_3 * dx * dy * rad;
          aoVal[off + 4] = SQRT_3 * dx * dz * rad;
          aoVal[off + 5] = SQRT_3 * dy * dz * rad;
          for (let j = 0; j < 6; j += 1) activeIdx[activeCount++] = off + j;
        }
      } else if (sh.type === 'F') {
        let rad = 0;
        for (let k = 0; k < nP; k += 1) rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
        const xx = dx * dx, yy = dy * dy, zz = dz * dz;
        if (sh.isSpherical) {
          aoVal[off] = 0.5 * dz * (2 * zz - 3 * xx - 3 * yy) * rad;
          aoVal[off + 1] = F7_C1 * dx * (4 * zz - xx - yy) * rad;
          aoVal[off + 2] = F7_C1 * dy * (4 * zz - xx - yy) * rad;
          aoVal[off + 3] = F7_C2 * dz * (xx - yy) * rad;
          aoVal[off + 4] = SQRT_15 * dx * dy * dz * rad;
          aoVal[off + 5] = F7_C3 * dx * (xx - 3 * yy) * rad;
          aoVal[off + 6] = F7_C3 * dy * (3 * xx - yy) * rad;
          for (let j = 0; j < 7; j += 1) activeIdx[activeCount++] = off + j;
        } else {
          aoVal[off] = xx * dx * rad;
          aoVal[off + 1] = yy * dy * rad;
          aoVal[off + 2] = zz * dz * rad;
          aoVal[off + 3] = SQRT_5 * dx * yy * rad;
          aoVal[off + 4] = SQRT_5 * xx * dy * rad;
          aoVal[off + 5] = SQRT_5 * xx * dz * rad;
          aoVal[off + 6] = SQRT_5 * dx * zz * rad;
          aoVal[off + 7] = SQRT_5 * dy * zz * rad;
          aoVal[off + 8] = SQRT_5 * yy * dz * rad;
          aoVal[off + 9] = SQRT_15 * dx * dy * dz * rad;
          for (let j = 0; j < 10; j += 1) activeIdx[activeCount++] = off + j;
        }
      } else if (sh.type === 'G') {
        let rad = 0;
        for (let k = 0; k < nP; k += 1) rad += sh.coeffsS[k] * Math.exp(-sh.alphas[k] * r2);
        const xx = dx * dx, yy = dy * dy, zz = dz * dz;
        if (sh.isSpherical) {
          const w1 = 4 * zz - 3 * xx - 3 * yy;
          const w2 = 6 * zz - xx - yy;
          aoVal[off] = 0.125 * (8 * zz * zz + 3 * xx * xx + 3 * yy * yy - 24 * xx * zz - 24 * yy * zz + 6 * xx * yy) * rad;
          aoVal[off + 1] = G9_C1 * dx * dz * w1 * rad;
          aoVal[off + 2] = G9_C1 * dy * dz * w1 * rad;
          aoVal[off + 3] = G9_C2 * (xx - yy) * w2 * rad;
          aoVal[off + 4] = G9_C2B * dx * dy * w2 * rad;
          aoVal[off + 5] = G9_C3 * dx * dz * (xx - 3 * yy) * rad;
          aoVal[off + 6] = G9_C3 * dy * dz * (3 * xx - yy) * rad;
          aoVal[off + 7] = G9_C4 * (xx * xx - 6 * xx * yy + yy * yy) * rad;
          aoVal[off + 8] = G9_C4B * dx * dy * (xx - yy) * rad;
          for (let j = 0; j < 9; j += 1) activeIdx[activeCount++] = off + j;
        } else {
          aoVal[off] = xx * xx * rad;
          aoVal[off + 1] = yy * yy * rad;
          aoVal[off + 2] = zz * zz * rad;
          aoVal[off + 3] = SQRT_7 * xx * dx * dy * rad;
          aoVal[off + 4] = SQRT_7 * xx * dx * dz * rad;
          aoVal[off + 5] = SQRT_7 * yy * dy * dx * rad;
          aoVal[off + 6] = SQRT_7 * yy * dy * dz * rad;
          aoVal[off + 7] = SQRT_7 * zz * dz * dx * rad;
          aoVal[off + 8] = SQRT_7 * zz * dz * dy * rad;
          aoVal[off + 9] = SQRT_35_3 * xx * yy * rad;
          aoVal[off + 10] = SQRT_35_3 * xx * zz * rad;
          aoVal[off + 11] = SQRT_35_3 * yy * zz * rad;
          aoVal[off + 12] = SQRT_35 * xx * dy * dz * rad;
          aoVal[off + 13] = SQRT_35 * yy * dx * dz * rad;
          aoVal[off + 14] = SQRT_35 * zz * dx * dy * rad;
          for (let j = 0; j < 15; j += 1) activeIdx[activeCount++] = off + j;
        }
      }
    }
    if (activeCount === 0) return 0;
    let rho = 0;
    for (let m = 0; m < occMos.length; m += 1) {
      const occW = activeChannelOcc[m];
      if (occW <= 0) continue;
      const c = moCoeffs[m];
      let psi = 0;
      for (let a = 0; a < activeCount; a += 1) {
        const idx = activeIdx[a];
        psi += c[idx] * aoVal[idx];
      }
      rho += occW * psi * psi;
    }
    return rho;
  };

  const classified = classifyElfBasinsWithCounts(atoms, cube, undefined, {
    voxelDensityForSeparatrix: rhoData,
    evalSubVoxelRhoAng: (wx, wy, wz) =>
      evalDensityAtBohr(wx * ANGSTROM_TO_BOHR, wy * ANGSTROM_TO_BOHR, wz * ANGSTROM_TO_BOHR),
  });
  cube.elfBasinData = classified.basins;

  // Disjoint multi-center core-cusp quadrature + 3D trapezoidal boundary weighting:
  // 1) Partitions overlapping/adjacent core spheres into disjoint Voronoi-clipped domains U_core(r)
  //    so neighboring heavy atoms never double-subtract or steal each other's 1s/2s core electrons.
  // 2) Evaluates each core sphere via 24-radial (r = R u^3) × 14-point spherical quadrature.
  // 3) Performs a single global sub-voxel pass over straddling boundary voxels to build an exact
  //    cusp-corrected effectiveRhoData (reused consistently by external TopMod/Multiwfn basin.cube imports).
  const gridStepAng = Math.min(
    Math.hypot(ax[0], ax[1], ax[2]),
    Math.hypot(ay[0], ay[1], ay[2]),
    Math.hypot(az[0], az[1], az[2]),
  );
  const { atomInfo: coreAtoms } = buildBondSegments(atoms, 0.55 * gridStepAng, classified.coreRadii);
  const dV = cubeVoxelVolumeBohr3(cube);
  const strideX = ny * nz;
  const strideY = nz;

  const INV_S3 = 1 / Math.sqrt(3);
  const SPH_DIRS: Array<[number, number, number, number]> = [
    [1, 0, 0, 1 / 15], [-1, 0, 0, 1 / 15],
    [0, 1, 0, 1 / 15], [0, -1, 0, 1 / 15],
    [0, 0, 1, 1 / 15], [0, 0, -1, 1 / 15],
    [INV_S3, INV_S3, INV_S3, 9 / 120], [INV_S3, INV_S3, -INV_S3, 9 / 120],
    [INV_S3, -INV_S3, INV_S3, 9 / 120], [INV_S3, -INV_S3, -INV_S3, 9 / 120],
    [-INV_S3, INV_S3, INV_S3, 9 / 120], [-INV_S3, INV_S3, -INV_S3, 9 / 120],
    [-INV_S3, -INV_S3, INV_S3, 9 / 120], [-INV_S3, -INV_S3, -INV_S3, 9 / 120],
  ];

  const activeCoreIndices: number[] = [];
  for (let ai = 0; ai < coreAtoms.length; ai += 1) {
    if (coreAtoms[ai].coreR > 0) activeCoreIndices.push(ai);
  }

  const coreOwnerAtAng = (qx: number, qy: number, qz: number): number => {
    let bestAi = -1;
    let bestNorm = Infinity;
    for (let k = 0; k < activeCoreIndices.length; k += 1) {
      const ai = activeCoreIndices[k];
      const ca = coreAtoms[ai];
      const dx = qx - ca.x;
      const dy = qy - ca.y;
      const dz = qz - ca.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 <= ca.coreR2) {
        const norm = d2 / ca.coreR2;
        if (norm < bestNorm) {
          bestNorm = norm;
          bestAi = ai;
        }
      }
    }
    return bestAi;
  };

  const nRad = 24;
  const exactCoreByAtom = new Float64Array(coreAtoms.length);
  for (let k = 0; k < activeCoreIndices.length; k += 1) {
    const ai = activeCoreIndices[k];
    const ca = coreAtoms[ai];
    const rMaxBohr = ca.coreR * ANGSTROM_TO_BOHR;
    const axB = ca.x * ANGSTROM_TO_BOHR;
    const ayB = ca.y * ANGSTROM_TO_BOHR;
    const azB = ca.z * ANGSTROM_TO_BOHR;

    let exactCore = 0;
    const du = 1 / nRad;
    for (let ir = 0; ir < nRad; ir += 1) {
      const u = (ir + 0.5) * du;
      const u2 = u * u;
      const rB = rMaxBohr * u2 * u;
      const rAng = rB * BOHR_TO_ANGSTROM;
      const dr = 3 * rMaxBohr * u2 * du;
      const shellVol = 4 * Math.PI * rB * rB * dr;
      let rhoAvg = 0;
      for (let d = 0; d < SPH_DIRS.length; d += 1) {
        const [ux, uy, uz, w] = SPH_DIRS[d];
        if (activeCoreIndices.length > 1) {
          const owner = coreOwnerAtAng(ca.x + rAng * ux, ca.y + rAng * uy, ca.z + rAng * uz);
          if (owner !== ai) continue;
        }
        rhoAvg += w * evalDensityAtBohr(axB + rB * ux, ayB + rB * uy, azB + rB * uz);
      }
      exactCore += shellVol * rhoAvg;
    }
    exactCoreByAtom[ai] = exactCore;
  }

  // Also capture any core-assigned voxels that RK4 captured slightly outside the spherical R_core
  // (anisotropic core zero-flux lobes) using 27-point sub-voxel integration.
  const hx = 0.5 * Math.hypot(ax[0], ax[1], ax[2]);
  const hy = 0.5 * Math.hypot(ay[0], ay[1], ay[2]);
  const hz = 0.5 * Math.hypot(az[0], az[1], az[2]);
  const halfDiag = Math.hypot(hx, hy, hz);
  const subOffsets = [-1 / 3, 0, 1 / 3];

  const effectiveRhoData = new Float32Array(rhoData.length);
  const coreVoxelLists: number[][] = Array.from({ length: coreAtoms.length }, () => []);
  const coreSliverTransfer = new Map<number, number>();

  for (let ix = 0; ix < nx; ix += 1) {
    const wxX = (ix === 0 || ix === nx - 1) ? 0.5 : 1.0;
    const bx = origin[0] + ix * ax[0];
    const by = origin[1] + ix * ax[1];
    const bz = origin[2] + ix * ax[2];
    const offX = ix * strideX;
    for (let iy = 0; iy < ny; iy += 1) {
      const wxXY = wxX * ((iy === 0 || iy === ny - 1) ? 0.5 : 1.0);
      const cx = bx + iy * ay[0];
      const cy = by + iy * ay[1];
      const cz = bz + iy * ay[2];
      const offXY = offX + iy * strideY;
      for (let iz = 0; iz < nz; iz += 1) {
        const trapW = wxXY * ((iz === 0 || iz === nz - 1) ? 0.5 : 1.0);
        const idx = offXY + iz;
        effectiveRhoData[idx] = rhoData[idx] * trapW;
        if (classified.basins[idx] === ELF_BASIN_CORE) {
          const owner = classified.coreOwners[idx];
          if (owner >= 0) coreVoxelLists[owner].push(idx);
        }

        if (activeCoreIndices.length === 0) continue;
        const px = cx + iz * az[0];
        const py = cy + iz * az[1];
        const pz = cz + iz * az[2];

        let nearAnyCore = classified.basins[idx] === ELF_BASIN_CORE;
        if (!nearAnyCore) {
          for (let k = 0; k < activeCoreIndices.length; k += 1) {
            const ca = coreAtoms[activeCoreIndices[k]];
            const padR = ca.coreR + halfDiag;
            const dx = px - ca.x;
            if (Math.abs(dx) > padR) continue;
            const dy = py - ca.y;
            if (Math.abs(dy) > padR) continue;
            const dz = pz - ca.z;
            if (Math.abs(dz) > padR) continue;
            if (dx * dx + dy * dy + dz * dz <= padR * padR) {
              nearAnyCore = true;
              break;
            }
          }
        }
        if (!nearAnyCore) continue;

        // 27-point sub-voxel split across the union of all core spheres (single visit per voxel)
        let inCount = 0;
        let outRhoSum = 0;
        for (let sx = 0; sx < 3; sx += 1) {
          const oxS = subOffsets[sx];
          for (let sy = 0; sy < 3; sy += 1) {
            const oyS = subOffsets[sy];
            for (let sz = 0; sz < 3; sz += 1) {
              const ozS = subOffsets[sz];
              const qx = px + oxS * ax[0] + oyS * ay[0] + ozS * az[0];
              const qy = py + oxS * ax[1] + oyS * ay[1] + ozS * az[1];
              const qz = pz + oxS * ax[2] + oyS * ay[2] + ozS * az[2];
              const subOwner = coreOwnerAtAng(qx, qy, qz);
              if (subOwner >= 0) {
                inCount += 1;
              } else {
                outRhoSum += evalDensityAtBohr(
                  qx * ANGSTROM_TO_BOHR,
                  qy * ANGSTROM_TO_BOHR,
                  qz * ANGSTROM_TO_BOHR,
                );
              }
            }
          }
        }

        if (classified.basins[idx] === ELF_BASIN_CORE) {
          effectiveRhoData[idx] = 0;
          // Credit the outside valence sliver (r > R_core) of a core-centered boundary voxel
          // to the nearest non-core neighbor voxel so exactCore + valence partitions unity cleanly.
          if (outRhoSum > 0) {
            const outMean = (outRhoSum / 27) * trapW;
            let bestDist2 = Infinity;
            let bestValNeighbor = -1;
            let bestAnyNeighbor = -1;
            let bestAnyDist2 = Infinity;
            for (let ddx = -1; ddx <= 1; ddx += 1) {
              const jx = ix + ddx;
              if (jx < 0 || jx >= nx) continue;
              for (let ddy = -1; ddy <= 1; ddy += 1) {
                const jy = iy + ddy;
                if (jy < 0 || jy >= ny) continue;
                for (let ddz = -1; ddz <= 1; ddz += 1) {
                  if (ddx === 0 && ddy === 0 && ddz === 0) continue;
                  const jz = iz + ddz;
                  if (jz < 0 || jz >= nz) continue;
                  const nIdx = jx * strideX + jy * strideY + jz;
                  const nCode = classified.basins[nIdx];
                  if (nCode === ELF_BASIN_CORE) continue;
                  const wx = ddx * ax[0] + ddy * ay[0] + ddz * az[0];
                  const wy = ddx * ax[1] + ddy * ay[1] + ddz * az[1];
                  const wz = ddx * ax[2] + ddy * ay[2] + ddz * az[2];
                  const nd2 = wx * wx + wy * wy + wz * wz;
                  if ((nCode === ELF_BASIN_LONE || nCode === ELF_BASIN_BOND) && nd2 < bestDist2) {
                    bestDist2 = nd2;
                    bestValNeighbor = nIdx;
                  }
                  if (nd2 < bestAnyDist2) {
                    bestAnyDist2 = nd2;
                    bestAnyNeighbor = nIdx;
                  }
                }
              }
            }
            const targetIdx = bestValNeighbor >= 0 ? bestValNeighbor : bestAnyNeighbor;
            if (targetIdx >= 0) {
              // Note: targetIdx may be processed earlier or later in the triple loop; accumulate into a separate delta buffer
              coreSliverTransfer.set(targetIdx, (coreSliverTransfer.get(targetIdx) ?? 0) + outMean);
            }
          }
        } else if (inCount > 0) {
          effectiveRhoData[idx] = (outRhoSum / 27) * trapW;
        }
      }
    }
  }

  for (const [tIdx, addRho] of coreSliverTransfer.entries()) {
    effectiveRhoData[tIdx] += addRho;
  }

  // Deposit exactCoreByAtom back into effectiveRhoData (onto each atom's core voxels, or nearest
  // grid voxel as density carrier for external basin.cube re-integration when 0 vertices hit R_core)
  for (let k = 0; k < activeCoreIndices.length; k += 1) {
    const ai = activeCoreIndices[k];
    const voxList = coreVoxelLists[ai];
    const coreRhoTotal = exactCoreByAtom[ai] / Math.max(1e-12, dV);
    if (voxList.length > 0) {
      const perVox = coreRhoTotal / voxList.length;
      for (let vi = 0; vi < voxList.length; vi += 1) {
        effectiveRhoData[voxList[vi]] = perVox;
      }
    }
  }

  // Compute unassigned (<0.03 ELF) density inside the box
  let unassignedElectrons = 0;
  for (let i = 0; i < effectiveRhoData.length; i += 1) {
    if (classified.basins[i] === ELF_BASIN_NONE && effectiveRhoData[i] > 0) {
      unassignedElectrons += effectiveRhoData[i] * dV;
    }
  }

  const basins = buildIndividualElfBasins(
    atoms,
    cube,
    classified.basins,
    effectiveRhoData,
    classified.roots,
    classified.tieWeights,
    classified.coreOwners,
    exactCoreByAtom,
    classified.coreRadii,
  );

  // Store cusp-corrected density for external TopMod/Multiwfn basin.cube imports (including 0-voxel cores)
  const extDensityData = new Float32Array(effectiveRhoData);
  for (let k = 0; k < activeCoreIndices.length; k += 1) {
    const ai = activeCoreIndices[k];
    if (coreVoxelLists[ai].length === 0 && exactCoreByAtom[ai] > 0) {
      // Deposit onto nearest voxel to nucleus ai so external basin.cube (which has finer/matching core IDs) conserves total charge
      const ca = coreAtoms[ai];
      let bestIdx = 0;
      let bestD2 = Infinity;
      for (let ix = 0; ix < nx; ix += 1) {
        const bx = origin[0] + ix * ax[0];
        const by = origin[1] + ix * ax[1];
        const bz = origin[2] + ix * ax[2];
        for (let iy = 0; iy < ny; iy += 1) {
          const cx = bx + iy * ay[0];
          const cy = by + iy * ay[1];
          const cz = bz + iy * ay[2];
          for (let iz = 0; iz < nz; iz += 1) {
            const dx = cx + iz * az[0] - ca.x;
            const dy = cy + iz * az[1] - ca.y;
            const dz = cz + iz * az[2] - ca.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestIdx = ix * strideX + iy * strideY + iz;
            }
          }
        }
      }
      extDensityData[bestIdx] += exactCoreByAtom[ai] / Math.max(1e-12, dV);
    }
  }
  cube.elfDensityData = extDensityData;

  // Derive class counts and class electron sums strictly from the final kept basins list
  // so summary.{core,lone,bond} and assignedElectrons agree with sum(summary.basins) to < 1e-14.
  let coreCount = 0;
  let loneCount = 0;
  let bondCount = 0;
  let coreE = 0;
  let loneE = 0;
  let bondE = 0;
  for (let bi = 0; bi < basins.length; bi += 1) {
    const b = basins[bi];
    if (b.kind === 'core') {
      coreCount += 1;
      coreE += b.electrons;
    } else if (b.kind === 'lone') {
      loneCount += 1;
      loneE += b.electrons;
    } else {
      bondCount += 1;
      bondE += b.electrons;
    }
  }
  const assignedElectrons = coreE + loneE + bondE;
  const totalElectrons = assignedElectrons + unassignedElectrons;

  cube.elfBasinSummary = {
    totalElectrons,
    expectedElectrons,
    exteriorElectrons: Math.max(0, expectedElectrons - totalElectrons),
    spinChannel,
    assignedElectrons,
    unassignedElectrons,
    core: { count: coreCount, electrons: coreE },
    lone: { count: loneCount, electrons: loneE },
    bond: { count: bondCount, electrons: bondE },
    basins,
  };
  return cube;
}
