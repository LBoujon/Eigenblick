import type {
  Atom,
  CubeVolume,
  ElfBasinSummary,
  ElfIndividualBasin,
  ElfSlicePalette,
  GtoShell,
  MolecularOrbital,
  OrbitalBasis,
  Vec3,
} from '../types';
import { getElement, resolveAtomicCharges } from './elements';
import { buildHermiteDensityPairs, evaluateExactQmEspPoints } from './gtoIntegrals';
import { ANGSTROM_TO_BOHR, BOHR_TO_ANGSTROM, HARTREE_TO_EV } from './units';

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
  for (let i = 0; i < mos.length; i += 1) {
    if (mos[i].occ > 0) homo = i;
  }
  return homo >= 0 ? homo : undefined;
}

export function findHomoIndexBySpin(mos: MolecularOrbital[], spin: 'Alpha' | 'Beta'): number | undefined {
  let homo = -1;
  for (let i = 0; i < mos.length; i += 1) {
    const moSpin = mos[i].spin ?? 'Alpha';
    if (moSpin === spin && mos[i].occ > 0) homo = i;
  }
  return homo >= 0 ? homo : undefined;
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
  const diff = moIndex - homoIndex;
  if (diff === 0) return 'HOMO';
  if (diff < 0) return `HOMO${diff}`;
  if (diff === 1) return 'LUMO';
  return `LUMO+${diff - 1}`;
}

function computeBoundingGrid(atoms: Atom[], gridSize: number, marginAng = 3.2): {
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

  const n = Math.max(12, Math.min(64, Math.round(gridSize)));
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
    // exp(-26) ~ 5e-12: avoids truncating diffuse shells while screening tight core shells faster
    const maxR2 = Number.isFinite(minAlpha)
      ? Math.min(225, Math.max(16, 26 / Math.max(minAlpha, 1e-4)))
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
 *   V_QM(r) = sum_A Z_A / |r - R_A| - integral rho(r') / |r - r'| dr'
 * across the entire chemical density isosurface band (rho in [0.0002, 0.08] + 6-neighbors),
 * falling back transparently to softened point charges only for very large bases (>24,000 pairs).
 */
export function evaluateEspOnExactDensityGrid(
  basis: OrbitalBasis,
  atoms: Atom[],
  gridSize = 26,
  useExactQm = true,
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

  // Try exact McMurchie-Davidson QM electrostatic potential on the isosurface band
  const pairs = useExactQm ? buildHermiteDensityPairs(basis, atoms, 24000) : null;

  if (pairs && pairs.length > 0) {
    // Identify voxels in the chemical isosurface band [0.0002, 0.08] and their 6-neighbors
    // so Marching Cubes interpolation for any isoValue in [0.0005, 0.05] uses 100% exact V_QM.
    const activeMask = new Uint8Array(total);
    const strideX = ny * nz;
    const strideY = nz;
    for (let ix = 0; ix < nx; ix += 1) {
      for (let iy = 0; iy < ny; iy += 1) {
        for (let iz = 0; iz < nz; iz += 1) {
          const idx = ix * strideX + iy * strideY + iz;
          const rho = data[idx];
          if (rho >= 0.0002 && rho <= 0.08) {
            activeMask[idx] = 1;
            if (ix > 0) activeMask[idx - strideX] = 1;
            if (ix + 1 < nx) activeMask[idx + strideX] = 1;
            if (iy > 0) activeMask[idx - strideY] = 1;
            if (iy + 1 < ny) activeMask[idx + strideY] = 1;
            if (iz > 0) activeMask[idx - 1] = 1;
            if (iz + 1 < nz) activeMask[idx + 1] = 1;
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
    for (let j = 0; j < nActive; j += 1) {
      const idx = activeIndices[j];
      const v = qmVals[j];
      espData[idx] = v;
      const rho = data[idx];
      if (rho >= 0.0008 && rho <= 0.008) {
        const av = Math.abs(v);
        if (av > surfaceMaxAbsV) surfaceMaxAbsV = av;
      }
    }

    const span = surfaceMaxAbsV > 1e-4 ? Number((surfaceMaxAbsV * 0.9).toFixed(4)) : 0.05;
    return {
      ...densityCube,
      title: 'ESP (exact QM / exact ρ, a.u.)',
      espColorData: espData,
      espColorRange: [-span, span],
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

/** Synaptic ELF basin codes stored in CubeVolume.elfBasinData. */
export const ELF_BASIN_NONE = 0;
export const ELF_BASIN_CORE = 1;
export const ELF_BASIN_LONE = 2;
export const ELF_BASIN_BOND = 3;

const CF_CLOSED = 0.3 * Math.pow(3 * Math.PI * Math.PI, 2 / 3); // 2.871234000...
const CF_SPIN = 0.3 * Math.pow(6 * Math.PI * Math.PI, 2 / 3);   // 4.557800161...
const ELF_VACUUM_REG = 1e-5; // Multiwfn standard regularizer so vacuum tails decay smoothly to 0

interface SimpleBondSegment {
  ax: number; ay: number; az: number;
  vx: number; vy: number; vz: number;
  len: number;
  invLen2: number;
  aIsH: boolean;
  bIsH: boolean;
}

/**
 * Physical radial ELF core–valence boundary radius (in Å) for each element,
 * based on Kohout & Savin (Int. J. Quantum Chem. 1996) / Becke–Edgecombe minima.
 */
function elfCoreRadiusAng(zNum: number): number {
  if (zNum <= 2) return 0;
  const p2: Record<number, number> = {
    3: 0.85, 4: 0.58, 5: 0.43, 6: 0.32, 7: 0.26, 8: 0.22, 9: 0.18, 10: 0.16,
  };
  if (p2[zNum] !== undefined) return p2[zNum];
  const p3: Record<number, number> = {
    11: 0.78, 12: 0.64, 13: 0.55, 14: 0.48, 15: 0.43, 16: 0.39, 17: 0.35, 18: 0.32,
  };
  if (p3[zNum] !== undefined) return p3[zNum];
  return Math.max(0.32, Math.min(0.65, 0.52 * Math.pow(18 / zNum, 0.2)));
}

function buildBondSegments(atoms: Atom[], minCoreR = 0): {
  atomInfo: Array<{ x: number; y: number; z: number; zNum: number; coreR: number; coreR2: number }>;
  bonds: SimpleBondSegment[];
} {
  const atomInfo = atoms.map((a) => {
    const el = getElement(a.element);
    const zNum = el.z;
    const physR = elfCoreRadiusAng(zNum);
    const coreR = physR > 0 ? Math.max(physR, minCoreR) : 0;
    return { x: a.x, y: a.y, z: a.z, zNum, coreR, coreR2: coreR * coreR };
  });
  const covRadii = atoms.map((a) => getElement(a.element).covalentRadius);
  const bonds: SimpleBondSegment[] = [];
  for (let i = 0; i < atoms.length; i += 1) {
    for (let j = i + 1; j < atoms.length; j += 1) {
      const vx = atoms[j].x - atoms[i].x;
      const vy = atoms[j].y - atoms[i].y;
      const vz = atoms[j].z - atoms[i].z;
      const d2 = vx * vx + vy * vy + vz * vz;
      const maxD = (covRadii[i] + covRadii[j]) * 1.24;
      if (d2 > 0.16 && d2 <= maxD * maxD) {
        const len = Math.sqrt(d2);
        bonds.push({
          ax: atoms[i].x,
          ay: atoms[i].y,
          az: atoms[i].z,
          vx,
          vy,
          vz,
          len,
          invLen2: 1 / d2,
          aIsH: atomInfo[i].zNum === 1,
          bIsH: atomInfo[j].zNum === 1,
        });
      }
    }
  }
  return { atomInfo, bonds };
}

function classifyPointSynaptic(
  px: number,
  py: number,
  pz: number,
  atomInfo: Array<{ x: number; y: number; z: number; zNum: number; coreR2: number }>,
  bonds: SimpleBondSegment[],
): number {
  for (let i = 0; i < atomInfo.length; i += 1) {
    const a = atomInfo[i];
    if (a.coreR2 <= 0) continue;
    const dx = px - a.x;
    const dy = py - a.y;
    const dz = pz - a.z;
    if (dx * dx + dy * dy + dz * dz <= a.coreR2) {
      return ELF_BASIN_CORE;
    }
  }

  for (let b = 0; b < bonds.length; b += 1) {
    const seg = bonds[b];
    const rx = px - seg.ax;
    const ry = py - seg.ay;
    const rz = pz - seg.az;
    const t = (rx * seg.vx + ry * seg.vy + rz * seg.vz) * seg.invLen2;
    const tMin = seg.aIsH ? -0.65 : 0.15;
    const tMax = seg.bIsH ? 1.65 : 0.85;
    if (t < tMin || t > tMax) continue;
    const qx = rx - t * seg.vx;
    const qy = ry - t * seg.vy;
    const qz = rz - t * seg.vz;
    const perp2 = qx * qx + qy * qy + qz * qz;
    const maxPerp = seg.aIsH || seg.bIsH ? 0.92 : Math.max(0.85, 0.65 * seg.len);
    if (perp2 <= maxPerp * maxPerp) {
      return ELF_BASIN_BOND;
    }
  }

  return ELF_BASIN_LONE;
}

/**
 * Computes the voxel volume in Bohr^3 from the cube axis vectors (stored in Angstrom).
 */
function cubeVoxelVolumeBohr3(cube: Pick<CubeVolume, 'ax' | 'ay' | 'az'>): number {
  const { ax, ay, az } = cube;
  const cx = ay[1] * az[2] - ay[2] * az[1];
  const cy = ay[2] * az[0] - ay[0] * az[2];
  const cz = ay[0] * az[1] - ay[1] * az[0];
  const detAng3 = Math.abs(ax[0] * cx + ax[1] * cy + ax[2] * cz);
  const scale = ANGSTROM_TO_BOHR * ANGSTROM_TO_BOHR * ANGSTROM_TO_BOHR;
  return detAng3 * scale;
}

/**
 * Integrates electron populations over ELF synaptic basins using rho(r) [e/Bohr^3]
 * and counts distinct connected/attractor domains per class.
 */
export function integrateElfBasinPopulations(
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'ax' | 'ay' | 'az' | 'data'>,
  basinData: Uint8Array,
  densityData: Float32Array,
  basinCounts?: { core: number; lone: number; bond: number },
): ElfBasinSummary {
  const dV = cubeVoxelVolumeBohr3(cube);
  let eCore = 0;
  let eLone = 0;
  let eBond = 0;
  let eTotal = 0;

  const n = Math.min(basinData.length, densityData.length);
  for (let i = 0; i < n; i += 1) {
    const rho = densityData[i];
    if (rho <= 0) continue;
    const ne = rho * dV;
    eTotal += ne;
    const code = basinData[i];
    if (code === ELF_BASIN_CORE) eCore += ne;
    else if (code === ELF_BASIN_LONE) eLone += ne;
    else if (code === ELF_BASIN_BOND) eBond += ne;
  }

  return {
    totalElectrons: eTotal,
    core: { count: basinCounts?.core ?? (eCore > 0.05 ? 1 : 0), electrons: eCore },
    lone: { count: basinCounts?.lone ?? (eLone > 0.05 ? 1 : 0), electrons: eLone },
    bond: { count: basinCounts?.bond ?? (eBond > 0.05 ? 1 : 0), electrons: eBond },
  };
}

/**
 * Computes individual ELF basin descriptors (class, label, integrated electron count,
 * volume in Å³, peak η, and attractor position) for the ELF basin table.
 */
function buildSynapticLabel(
  kind: 'core' | 'lone' | 'bond',
  pos: Vec3,
  atoms: Atom[],
  bonds: SimpleBondSegment[],
  atomPairs: Array<[number, number]>,
): string {
  const atomTag = (idx: number) => `${atoms[idx].element}${idx + 1}`;
  if (kind === 'core' || kind === 'lone') {
    let bestA = 0;
    let bestD2 = Infinity;
    for (let a = 0; a < atoms.length; a += 1) {
      if (getElement(atoms[a].element).z <= 1) continue;
      const dx = pos[0] - atoms[a].x;
      const dy = pos[1] - atoms[a].y;
      const dz = pos[2] - atoms[a].z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestA = a;
      }
    }
    return kind === 'core' ? `C(${atomTag(bestA)})` : `V(${atomTag(bestA)})`;
  }

  // Disynaptic bond basin: find closest bond segment
  let bestB = -1;
  let bestDist2 = Infinity;
  for (let b = 0; b < bonds.length; b += 1) {
    const seg = bonds[b];
    const rx = pos[0] - seg.ax;
    const ry = pos[1] - seg.ay;
    const rz = pos[2] - seg.az;
    const tRaw = (rx * seg.vx + ry * seg.vy + rz * seg.vz) * seg.invLen2;
    const t = Math.max(0, Math.min(1, tRaw));
    const qx = rx - t * seg.vx;
    const qy = ry - t * seg.vy;
    const qz = rz - t * seg.vz;
    const d2 = qx * qx + qy * qy + qz * qz;
    if (d2 < bestDist2) {
      bestDist2 = d2;
      bestB = b;
    }
  }
  if (bestB >= 0 && atomPairs[bestB]) {
    const [i, j] = atomPairs[bestB];
    return `V(${atomTag(i)},${atomTag(j)})`;
  }
  return 'V(bond)';
}

function buildIndividualElfBasins(
  atoms: Atom[],
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
  basinData: Uint8Array,
  densityData: Float32Array,
  rootIds?: Int32Array,
): ElfIndividualBasin[] {
  const { nx, ny, nz, origin, ax, ay, az, data } = cube;
  const strideX = ny * nz;
  const strideY = nz;
  const dV_bohr3 = cubeVoxelVolumeBohr3(cube);
  const dV_ang3 = dV_bohr3 * (BOHR_TO_ANGSTROM * BOHR_TO_ANGSTROM * BOHR_TO_ANGSTROM);

  const { bonds } = buildBondSegments(atoms);
  const covRadii = atoms.map((a) => getElement(a.element).covalentRadius);
  const atomPairs: Array<[number, number]> = [];
  for (let i = 0; i < atoms.length; i += 1) {
    for (let j = i + 1; j < atoms.length; j += 1) {
      const dx = atoms[j].x - atoms[i].x;
      const dy = atoms[j].y - atoms[i].y;
      const dz = atoms[j].z - atoms[i].z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const maxD = (covRadii[i] + covRadii[j]) * 1.24;
      if (d2 > 0.16 && d2 <= maxD * maxD) atomPairs.push([i, j]);
    }
  }

  type Acc = {
    kind: 'core' | 'lone' | 'bond';
    electrons: number;
    voxels: number;
    peakElf: number;
    peakPos: Vec3;
  };
  const map = new Map<string, Acc>();

  for (let ix = 0; ix < nx; ix += 1) {
    const bx = origin[0] + ix * ax[0];
    const by = origin[1] + ix * ax[1];
    const bz = origin[2] + ix * ax[2];
    for (let iy = 0; iy < ny; iy += 1) {
      const cy = bx + iy * ay[0];
      const cy2 = by + iy * ay[1];
      const cz2 = bz + iy * ay[2];
      for (let iz = 0; iz < nz; iz += 1) {
        const idx = ix * strideX + iy * strideY + iz;
        const code = basinData[idx];
        if (code === 0) continue;
        const elf = data[idx];
        const rho = densityData[idx];
        const px = cy + iz * az[0];
        const py = cy2 + iz * az[1];
        const pz = cz2 + iz * az[2];

        let key = '';
        let kind: 'core' | 'lone' | 'bond' = 'bond';
        if (code === ELF_BASIN_CORE) {
          kind = 'core';
          // Group core voxels by nearest heavy atom
          let bestA = 0;
          let bestD2 = Infinity;
          for (let a = 0; a < atoms.length; a += 1) {
            if (getElement(atoms[a].element).z <= 1) continue;
            const dx = px - atoms[a].x;
            const dy = py - atoms[a].y;
            const dz = pz - atoms[a].z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestA = a;
            }
          }
          key = `core:${bestA}`;
        } else {
          kind = code === ELF_BASIN_LONE ? 'lone' : 'bond';
          const rid = rootIds && rootIds[idx] >= 0 ? rootIds[idx] : -1;
          key = `${kind}:${rid}`;
        }

        let acc = map.get(key);
        if (!acc) {
          acc = { kind, electrons: 0, voxels: 0, peakElf: -1, peakPos: [px, py, pz] };
          map.set(key, acc);
        }
        if (rho > 0) acc.electrons += rho * dV_bohr3;
        if (elf >= 0.7) acc.voxels += 1;
        if (elf > acc.peakElf) {
          acc.peakElf = elf;
          acc.peakPos = [px, py, pz];
        }
      }
    }
  }

  const results: ElfIndividualBasin[] = [];
  const sorted = Array.from(map.entries())
    .filter(([, acc]) => acc.electrons >= 0.08 || acc.peakElf >= 0.65)
    .sort((a, b) => {
      const order = { core: 0, lone: 1, bond: 2 };
      if (order[a[1].kind] !== order[b[1].kind]) return order[a[1].kind] - order[b[1].kind];
      return b[1].electrons - a[1].electrons;
    });

  for (const [, acc] of sorted) {
    const label = buildSynapticLabel(acc.kind, acc.peakPos, atoms, bonds, atomPairs);
    results.push({
      id: results.length + 1,
      kind: acc.kind,
      label,
      electrons: acc.electrons,
      volumeAng3: acc.voxels * dV_ang3,
      peakElf: Math.max(0, acc.peakElf),
      peakPos: acc.peakPos,
    });
  }
  return results;
}

/**
 * Topological steepest-ascent (26-neighbor discrete watershed) synaptic ELF basin classifier.
 * Every voxel ascends to its local ELF maximum (attractor) via path compression so each
 * localization domain receives a single uniform synaptic class (Core / Lone Pair / Bond),
 * eliminating mid-lobe color seams.
 */
export function classifyElfBasinsAuto(
  atoms: Atom[],
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
): Uint8Array {
  return classifyElfBasinsWithCounts(atoms, cube).basins;
}

function classifyElfBasinsWithCounts(
  atoms: Atom[],
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
): { basins: Uint8Array; counts: { core: number; lone: number; bond: number }; roots: Int32Array } {
  const { nx, ny, nz, origin, ax, ay, az, data } = cube;
  const total = nx * ny * nz;
  const out = new Uint8Array(total);
  const emptyRoots = new Int32Array(total);
  emptyRoots.fill(-1);
  if (total === 0) return { basins: out, counts: { core: 0, lone: 0, bond: 0 }, roots: emptyRoots };
  const gridStepAng = Math.min(
    Math.hypot(ax[0], ax[1], ax[2]),
    Math.hypot(ay[0], ay[1], ay[2]),
    Math.hypot(az[0], az[1], az[2]),
  );
  // Ensure every heavy atom captures at least its nuclear voxel even on coarse 22^3-28^3 grids
  const { atomInfo, bonds } = buildBondSegments(atoms, 0.55 * gridStepAng);
  let coreAtomCount = 0;
  for (let i = 0; i < atomInfo.length; i += 1) {
    if (atomInfo[i].coreR2 > 0) coreAtomCount += 1;
  }

  // Precompute step lengths for all 26 neighbor offsets so slope accounts for anisotropic grids
  const nbDx: number[] = [];
  const nbDy: number[] = [];
  const nbDz: number[] = [];
  const nbInvDist: number[] = [];
  for (let ddx = -1; ddx <= 1; ddx += 1) {
    for (let ddy = -1; ddy <= 1; ddy += 1) {
      for (let ddz = -1; ddz <= 1; ddz += 1) {
        if (ddx === 0 && ddy === 0 && ddz === 0) continue;
        const wx = ddx * ax[0] + ddy * ay[0] + ddz * az[0];
        const wy = ddx * ax[1] + ddy * ay[1] + ddz * az[1];
        const wz = ddx * ax[2] + ddy * ay[2] + ddz * az[2];
        const dist = Math.hypot(wx, wy, wz);
        if (dist > 1e-9) {
          nbDx.push(ddx);
          nbDy.push(ddy);
          nbDz.push(ddz);
          nbInvDist.push(1 / dist);
        }
      }
    }
  }
  const nNb = nbDx.length;
  const strideX = ny * nz;
  const strideY = nz;

  // Step 1: separate heavy-atom core spheres (so coarse 22^3-36^3 grids never jump across
  // the thin 1s-2s radial saddle), then run steepest-ascent on the valence domain.
  const isCoreVoxel = new Uint8Array(total);
  for (let ix = 0; ix < nx; ix += 1) {
    const bx = origin[0] + ix * ax[0];
    const by = origin[1] + ix * ax[1];
    const bz = origin[2] + ix * ax[2];
    const offX = ix * strideX;
    for (let iy = 0; iy < ny; iy += 1) {
      const cx = bx + iy * ay[0];
      const cy = by + iy * ay[1];
      const cz = bz + iy * ay[2];
      const offXY = offX + iy * strideY;
      for (let iz = 0; iz < nz; iz += 1) {
        const idx = offXY + iz;
        if (data[idx] < 0.03) continue;
        const px = cx + iz * az[0];
        const py = cy + iz * az[1];
        const pz = cz + iz * az[2];
        for (let ai = 0; ai < atomInfo.length; ai += 1) {
          const a = atomInfo[ai];
          if (a.coreR2 <= 0) continue;
          const dx = px - a.x;
          const dy = py - a.y;
          const dz = pz - a.z;
          if (dx * dx + dy * dy + dz * dz <= a.coreR2) {
            isCoreVoxel[idx] = 1;
            out[idx] = ELF_BASIN_CORE;
            break;
          }
        }
      }
    }
  }

  // Step 2: point every valence voxel to its steepest-ascent 26-neighbor (or itself if local max)
  const parent = new Int32Array(total);
  parent.fill(-1);

  for (let ix = 0; ix < nx; ix += 1) {
    const offX = ix * strideX;
    for (let iy = 0; iy < ny; iy += 1) {
      const offXY = offX + iy * strideY;
      for (let iz = 0; iz < nz; iz += 1) {
        const idx = offXY + iz;
        const val = data[idx];
        if (val < 0.03 || isCoreVoxel[idx]) continue;

        let bestIdx = idx;
        let bestSlope = 0;
        for (let k = 0; k < nNb; k += 1) {
          const jx = ix + nbDx[k];
          if (jx < 0 || jx >= nx) continue;
          const jy = iy + nbDy[k];
          if (jy < 0 || jy >= ny) continue;
          const jz = iz + nbDz[k];
          if (jz < 0 || jz >= nz) continue;
          const nbIdx = jx * strideX + jy * strideY + jz;
          if (isCoreVoxel[nbIdx]) continue;
          const diff = data[nbIdx] - val;
          if (diff > 0) {
            const slope = diff * nbInvDist[k];
            if (slope > bestSlope) {
              bestSlope = slope;
              bestIdx = nbIdx;
            }
          }
        }
        parent[idx] = bestIdx;
      }
    }
  }

  // Step 3: path-compressed root lookup (valence attractor voxel index for each valence voxel)
  const attractorClass = new Map<number, number>();
  const stack: number[] = [];

  for (let idx = 0; idx < total; idx += 1) {
    let cur = parent[idx];
    if (cur < 0) continue;
    stack.length = 0;
    while (cur !== parent[cur] && parent[cur] >= 0) {
      stack.push(cur);
      cur = parent[cur];
    }
    const root = cur;
    parent[idx] = root;
    for (let s = 0; s < stack.length; s += 1) {
      parent[stack[s]] = root;
    }

    let cls = attractorClass.get(root);
    if (cls === undefined) {
      const rix = Math.floor(root / strideX);
      const rem = root - rix * strideX;
      const riy = Math.floor(rem / strideY);
      const riz = rem - riy * strideY;
      const px = origin[0] + rix * ax[0] + riy * ay[0] + riz * az[0];
      const py = origin[1] + rix * ax[1] + riy * ay[1] + riz * az[1];
      const pz = origin[2] + rix * ax[2] + riy * ay[2] + riz * az[2];
      cls = classifyPointSynaptic(px, py, pz, atomInfo, bonds);
      attractorClass.set(root, cls);
    }
    out[idx] = cls;
  }

  // Step 3b: TopMod / Multiwfn saddle-connected super-attractor merging.
  // Collapse discrete grid sub-maxima belonging to the same physical valence basin
  // (e.g., lone-pair torus around F/O/N or shallow discretization ripples on aromatic bonds).
  const rootPos = new Map<number, Vec3>();
  for (const root of attractorClass.keys()) {
    const rix = Math.floor(root / strideX);
    const rem = root - rix * strideX;
    const riy = Math.floor(rem / strideY);
    const riz = rem - riy * strideY;
    rootPos.set(root, [
      origin[0] + rix * ax[0] + riy * ay[0] + riz * az[0],
      origin[1] + rix * ax[1] + riy * ay[1] + riz * az[1],
      origin[2] + rix * ax[2] + riy * ay[2] + riz * az[2],
    ]);
  }

  // Track maximum boundary saddle ELF between every pair of adjacent same-class roots
  const saddleMax = new Map<string, number>();
  const faceNbrs: Array<[number, number, number]> = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let ix = 0; ix < nx; ix += 1) {
    const offX = ix * strideX;
    for (let iy = 0; iy < ny; iy += 1) {
      const offXY = offX + iy * strideY;
      for (let iz = 0; iz < nz; iz += 1) {
        const idx = offXY + iz;
        const rA = parent[idx];
        if (rA < 0) continue;
        const cA = out[idx];
        const vA = data[idx];
        if (vA < 0.35) continue;
        for (let f = 0; f < 3; f += 1) {
          const jx = ix + faceNbrs[f][0];
          const jy = iy + faceNbrs[f][1];
          const jz = iz + faceNbrs[f][2];
          if (jx >= nx || jy >= ny || jz >= nz) continue;
          const nbIdx = jx * strideX + jy * strideY + jz;
          const rB = parent[nbIdx];
          if (rB < 0 || rB === rA) continue;
          if (out[nbIdx] !== cA) continue;
          const saddle = vA < data[nbIdx] ? vA : data[nbIdx];
          const lo = rA < rB ? rA : rB;
          const hi = rA < rB ? rB : rA;
          const key = `${lo}:${hi}`;
          const prev = saddleMax.get(key);
          if (prev === undefined || saddle > prev) saddleMax.set(key, saddle);
        }
      }
    }
  }

  // Union-find merging: strongest attractor always becomes the canonical representative
  const uf = new Map<number, number>();
  for (const r of attractorClass.keys()) uf.set(r, r);
  const findUf = (x: number): number => {
    let cur = x;
    while (uf.get(cur) !== cur) cur = uf.get(cur)!;
    let p = x;
    while (uf.get(p) !== cur) {
      const next = uf.get(p)!;
      uf.set(p, cur);
      p = next;
    }
    return cur;
  };

  const mergeDistAng = Math.max(0.36, 2.35 * gridStepAng);
  const mergeDist2 = mergeDistAng * mergeDistAng;
  for (const [key, saddle] of saddleMax.entries()) {
    const sep = key.indexOf(':');
    const r1 = parseInt(key.slice(0, sep), 10);
    const r2 = parseInt(key.slice(sep + 1), 10);
    const u1 = findUf(r1);
    const u2 = findUf(r2);
    if (u1 === u2) continue;
    const minPeak = Math.min(data[u1], data[u2]);
    const p1 = rootPos.get(u1)!;
    const p2 = rootPos.get(u2)!;
    const dx = p1[0] - p2[0];
    const dy = p1[1] - p2[1];
    const dz = p1[2] - p2[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    // Merge if saddle is shallow (<= 0.045 below weaker peak) OR adjacent sub-maxima
    // within mergeDist sharing a high ridge (<= 0.09 below weaker peak).
    if (saddle >= minPeak - 0.045 || (d2 <= mergeDist2 && saddle >= minPeak - 0.09)) {
      if (data[u1] >= data[u2]) uf.set(u2, u1);
      else uf.set(u1, u2);
    }
  }

  // Remap all valence voxels to their canonical merged super-attractor root
  const mergedRoots = new Set<number>();
  for (let idx = 0; idx < total; idx += 1) {
    const r = parent[idx];
    if (r < 0) continue;
    const canon = findUf(r);
    parent[idx] = canon;
    mergedRoots.add(canon);
  }

  let loneAttractors = 0;
  let bondAttractors = 0;
  for (const root of mergedRoots) {
    if (data[root] < 0.5) continue;
    const cls = attractorClass.get(root);
    if (cls === ELF_BASIN_LONE) loneAttractors += 1;
    else if (cls === ELF_BASIN_BOND) bondAttractors += 1;
  }

  return {
    basins: out,
    counts: {
      core: coreAtomCount,
      lone: loneAttractors,
      bond: bondAttractors,
    },
    roots: parent,
  };
}

/**
 * Maps an external TopMod / Multiwfn integer basin .cube onto an active ELF volume,
 * classifying each discrete basin ID into Core (1), Monosynaptic / Lone pair (2), or Disynaptic / Bond (3).
 */
export function classifyElfBasinCube(
  atoms: Atom[],
  elfCube: CubeVolume,
  basinCube: CubeVolume,
): Uint8Array {
  if (
    basinCube.nx !== elfCube.nx ||
    basinCube.ny !== elfCube.ny ||
    basinCube.nz !== elfCube.nz
  ) {
    throw new Error(
      `Basin grid (${basinCube.nx}×${basinCube.ny}×${basinCube.nz}) does not match ELF grid (${elfCube.nx}×${elfCube.ny}×${elfCube.nz}).`,
    );
  }

  const { nx, ny, nz, origin, ax, ay, az } = elfCube;
  const total = nx * ny * nz;
  const { atomInfo, bonds } = buildBondSegments(atoms);

  // Accumulate ELF-weighted centroid and peak position for every discrete basin ID (> 0)
  const stats = new Map<number, {
    sx: number; sy: number; sz: number; sw: number;
    peakElf: number; peakX: number; peakY: number; peakZ: number;
  }>();

  let ptr = 0;
  for (let ix = 0; ix < nx; ix += 1) {
    const bx = origin[0] + ix * ax[0];
    const by = origin[1] + ix * ax[1];
    const bz = origin[2] + ix * ax[2];
    for (let iy = 0; iy < ny; iy += 1) {
      const cy = bx + iy * ay[0];
      const cy2 = by + iy * ay[1];
      const cz2 = bz + iy * ay[2];
      for (let iz = 0; iz < nz; iz += 1) {
        const rawId = Math.round(basinCube.data[ptr]);
        if (rawId > 0) {
          const px = cy + iz * az[0];
          const py = cy2 + iz * az[1];
          const pz = cz2 + iz * az[2];
          const elf = elfCube.data[ptr] ?? 0;
          const w = elf > 0.5 ? elf * elf : 0.01;
          let st = stats.get(rawId);
          if (!st) {
            st = { sx: 0, sy: 0, sz: 0, sw: 0, peakElf: -1, peakX: px, peakY: py, peakZ: pz };
            stats.set(rawId, st);
          }
          st.sx += px * w;
          st.sy += py * w;
          st.sz += pz * w;
          st.sw += w;
          if (elf > st.peakElf) {
            st.peakElf = elf;
            st.peakX = px;
            st.peakY = py;
            st.peakZ = pz;
          }
        }
        ptr += 1;
      }
    }
  }

  const basinClass = new Map<number, number>();
  for (const [id, st] of stats.entries()) {
    const cx = st.sw > 0 ? st.sx / st.sw : st.peakX;
    const cy = st.sw > 0 ? st.sy / st.sw : st.peakY;
    const cz = st.sw > 0 ? st.sz / st.sw : st.peakZ;
    // Prefer peak attractor location for sharp core detection, falling back to centroid
    const atPeak = classifyPointSynaptic(st.peakX, st.peakY, st.peakZ, atomInfo, bonds);
    const atCentroid = classifyPointSynaptic(cx, cy, cz, atomInfo, bonds);
    basinClass.set(id, atPeak === ELF_BASIN_CORE ? ELF_BASIN_CORE : atCentroid);
  }

  const out = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const rawId = Math.round(basinCube.data[i]);
    if (rawId > 0) {
      out[i] = basinClass.get(rawId) ?? ELF_BASIN_LONE;
    }
  }
  return out;
}

/**
 * Integrates electron populations and individual basin descriptors from an external
 * TopMod / Multiwfn integer basin.cub paired with an ELF volume and density grid.
 */
export function summarizeExternalElfBasinCube(
  atoms: Atom[],
  elfCube: CubeVolume,
  basinCube: CubeVolume,
  elfBasinData: Uint8Array,
  densityData: Float32Array,
): ElfBasinSummary {
  const total = elfCube.nx * elfCube.ny * elfCube.nz;
  const rootIds = new Int32Array(total).fill(-1);
  const coreIds = new Set<number>();
  const loneIds = new Set<number>();
  const bondIds = new Set<number>();

  for (let i = 0; i < total; i += 1) {
    const rawId = Math.round(basinCube.data[i]);
    if (rawId <= 0) continue;
    rootIds[i] = rawId;
    const cls = elfBasinData[i];
    if (cls === ELF_BASIN_CORE) coreIds.add(rawId);
    else if (cls === ELF_BASIN_LONE) loneIds.add(rawId);
    else if (cls === ELF_BASIN_BOND) bondIds.add(rawId);
  }

  const summary = integrateElfBasinPopulations(elfCube, elfBasinData, densityData, {
    core: coreIds.size,
    lone: loneIds.size,
    bond: bondIds.size,
  });
  summary.basins = buildIndividualElfBasins(atoms, elfCube, elfBasinData, densityData, rootIds);
  return summary;
}

/**
 * Evaluates the Becke-Edgecombe Electron Localization Function (ELF) in [0, 1]
 * on a 3D Cartesian grid directly from occupied MOs and analytical GTO gradients.
 */
export function evaluateElfGrid(
  basis: OrbitalBasis,
  atoms: Atom[],
  gridSize = 28,
): CubeVolume {
  const { origin, ax, ay, az, nx, ny, nz } = computeBoundingGrid(atoms, gridSize, 2.8);
  const data = new Float32Array(nx * ny * nz);
  const rhoData = new Float32Array(nx * ny * nz);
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

  const hasBeta = occMos.some((m) => m.spin === 'Beta');
  const moOcc = new Float64Array(occMos.length);
  const moIsBeta = new Uint8Array(occMos.length);
  const moCoeffs: Float64Array[] = new Array(occMos.length);
  for (let m = 0; m < occMos.length; m += 1) {
    moOcc[m] = occMos[m].occ;
    moIsBeta[m] = occMos[m].spin === 'Beta' ? 1 : 0;
    const arr = new Float64Array(nBasis);
    const src = occMos[m].coeffs;
    const lim = Math.min(nBasis, src.length);
    for (let i = 0; i < lim; i += 1) arr[i] = src[i];
    moCoeffs[m] = arr;
  }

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
          if (!hasBeta) {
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

            if (rho > 1e-8) {
              const grad2 = gx * gx + gy * gy + gz * gz;
              const d = Math.max(0, tau - 0.125 * (grad2 / rho)) + ELF_VACUUM_REG;
              const dh = CF_CLOSED * Math.pow(rho, 5 / 3);
              if (dh > 1e-12) {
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
              const n = moOcc[m];
              const twoNPsi = 2 * n * psi;
              const tTerm = 0.5 * n * (dpx * dpx + dpy * dpy + dpz * dpz);
              if (moIsBeta[m] === 0) {
                rhoA += n * psi * psi;
                gxA += twoNPsi * dpx;
                gyA += twoNPsi * dpy;
                gzA += twoNPsi * dpz;
                tauA += tTerm;
              } else {
                rhoB += n * psi * psi;
                gxB += twoNPsi * dpx;
                gyB += twoNPsi * dpy;
                gzB += twoNPsi * dpz;
                tauB += tTerm;
              }
            }
            totalRho = rhoA + rhoB;

            const dA = rhoA > 1e-10 ? Math.max(0, tauA - 0.125 * ((gxA * gxA + gyA * gyA + gzA * gzA) / rhoA)) : 0;
            const dB = rhoB > 1e-10 ? Math.max(0, tauB - 0.125 * ((gxB * gxB + gyB * gyB + gzB * gzB) / rhoB)) : 0;
            const dh = CF_SPIN * (
              (rhoA > 1e-10 ? Math.pow(rhoA, 5 / 3) : 0) +
              (rhoB > 1e-10 ? Math.pow(rhoB, 5 / 3) : 0)
            );
            if (dh > 1e-12) {
              const ratio = (dA + dB + ELF_VACUUM_REG) / dh;
              elf = 1 / (1 + ratio * ratio);
            }
          }
        }

        rhoData[ptr] = totalRho;
        data[ptr++] = elf;
        if (elf > maxVal) maxVal = elf;
      }
    }
  }

  const cube: CubeVolume = {
    title: 'ELF (Becke-Edgecombe)',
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
  const classified = classifyElfBasinsWithCounts(atoms, cube);
  cube.elfBasinData = classified.basins;
  const summary = integrateElfBasinPopulations(cube, classified.basins, rhoData, classified.counts);
  summary.basins = buildIndividualElfBasins(atoms, cube, classified.basins, rhoData, classified.roots);

  // Composite core-cusp quadrature: replace coarse Cartesian integration inside each heavy-atom
  // core sphere with a high-accuracy local radial×spherical quadrature (24 radial × 14 angular
  // nodes = 336 pts/atom) so sharp 1s/2s nuclear cusps (e.g. F, S, Cl) conserve total electrons.
  const gridStepAng = Math.min(
    Math.hypot(ax[0], ax[1], ax[2]),
    Math.hypot(ay[0], ay[1], ay[2]),
    Math.hypot(az[0], az[1], az[2]),
  );
  const { atomInfo: coreAtoms } = buildBondSegments(atoms, 0.55 * gridStepAng);
  const dV = cubeVoxelVolumeBohr3(cube);
  const strideX = ny * nz;
  const strideY = nz;

  // 14-point octahedral + cubic Lebedev-like spherical quadrature (exact through l=5, sum w = 1)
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
      }
    }
    if (activeCount === 0) return 0;
    let rho = 0;
    for (let m = 0; m < occMos.length; m += 1) {
      const c = moCoeffs[m];
      let psi = 0;
      for (let a = 0; a < activeCount; a += 1) {
        const idx = activeIdx[a];
        psi += c[idx] * aoVal[idx];
      }
      rho += moOcc[m] * psi * psi;
    }
    return rho;
  };

  let totalCoreDelta = 0;
  const nRad = 24;
  for (let ai = 0; ai < coreAtoms.length; ai += 1) {
    const ca = coreAtoms[ai];
    if (ca.coreR <= 0) continue;
    const rMaxBohr = ca.coreR * ANGSTROM_TO_BOHR;
    const axB = ca.x * ANGSTROM_TO_BOHR;
    const ayB = ca.y * ANGSTROM_TO_BOHR;
    const azB = ca.z * ANGSTROM_TO_BOHR;

    // 1. Exact local radial×spherical integral inside r <= rMaxBohr using cubic radial mapping r = R u^3
    let exactCore = 0;
    const du = 1 / nRad;
    for (let ir = 0; ir < nRad; ir += 1) {
      const u = (ir + 0.5) * du;
      const u2 = u * u;
      const r = rMaxBohr * u2 * u;
      const dr = 3 * rMaxBohr * u2 * du;
      const shellVol = 4 * Math.PI * r * r * dr;
      let rhoAvg = 0;
      for (let d = 0; d < SPH_DIRS.length; d += 1) {
        const [ux, uy, uz, w] = SPH_DIRS[d];
        rhoAvg += w * evalDensityAtBohr(axB + r * ux, ayB + r * uy, azB + r * uz);
      }
      exactCore += shellVol * rhoAvg;
    }

    // 2. Coarse Cartesian sum over core voxels belonging to atom ai
    let gridCore = 0;
    for (let ix = 0; ix < nx; ix += 1) {
      const px = origin[0] + ix * ax[0];
      if (Math.abs(px - ca.x) > ca.coreR) continue;
      const offX = ix * strideX;
      for (let iy = 0; iy < ny; iy += 1) {
        const py = origin[1] + iy * ay[1];
        if (Math.abs(py - ca.y) > ca.coreR) continue;
        const offXY = offX + iy * strideY;
        for (let iz = 0; iz < nz; iz += 1) {
          const pz = origin[2] + iz * az[2];
          const dx = px - ca.x;
          const dy = py - ca.y;
          const dz = pz - ca.z;
          if (dx * dx + dy * dy + dz * dz <= ca.coreR2) {
            const idx = offXY + iz;
            if (classified.basins[idx] === ELF_BASIN_CORE) {
              gridCore += rhoData[idx] * dV;
            }
          }
        }
      }
    }

    const delta = exactCore - gridCore;
    if (Number.isFinite(delta) && Math.abs(delta) < 12) {
      totalCoreDelta += delta;
      // Update matching individual core basin descriptor
      if (summary.basins) {
        let bestB = -1;
        let bestD2 = Infinity;
        for (let bi = 0; bi < summary.basins.length; bi += 1) {
          const b = summary.basins[bi];
          if (b.kind !== 'core') continue;
          const ddx = b.peakPos[0] - ca.x;
          const ddy = b.peakPos[1] - ca.y;
          const ddz = b.peakPos[2] - ca.z;
          const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestB = bi;
          }
        }
        if (bestB >= 0) {
          summary.basins[bestB].electrons = Math.max(0, summary.basins[bestB].electrons + delta);
        }
      }
    }
  }

  summary.core.electrons = Math.max(0, summary.core.electrons + totalCoreDelta);
  summary.totalElectrons = Math.max(0, summary.totalElectrons + totalCoreDelta);
  cube.elfBasinSummary = summary;
  return cube;
}

const ELF_PALETTE_STOPS: Record<ElfSlicePalette, Array<[number, number, number, number]>> = {
  rainbow: [
    [0.0, 14, 24, 92],
    [0.25, 32, 112, 224],
    [0.5, 22, 196, 152],
    [0.75, 245, 214, 48],
    [0.92, 242, 92, 34],
    [1.0, 214, 24, 42],
  ],
  viridis: [
    [0.0, 68, 1, 84],
    [0.25, 59, 82, 139],
    [0.5, 33, 145, 140],
    [0.75, 94, 201, 98],
    [1.0, 253, 231, 37],
  ],
  grayscale: [
    [0.0, 18, 22, 30],
    [0.5, 132, 140, 152],
    [1.0, 250, 252, 255],
  ],
};

/**
 * Maps an ELF scalar in [0, 1] to sRGB [0..255] using the chosen 2D slice palette.
 */
export function elfValueToRgb(value: number, palette: ElfSlicePalette = 'rainbow'): [number, number, number] {
  const t = Math.max(0, Math.min(1, value));
  const stops = ELF_PALETTE_STOPS[palette] ?? ELF_PALETTE_STOPS.rainbow;
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i];
    const b = stops[i + 1];
    if (t <= b[0]) {
      const f = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return [
        Math.round(a[1] + (b[1] - a[1]) * f),
        Math.round(a[2] + (b[2] - a[2]) * f),
        Math.round(a[3] + (b[3] - a[3]) * f),
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3]];
}
