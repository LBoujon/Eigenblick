import type { Atom, CubeVolume, GtoShell, MolecularOrbital, OrbitalBasis, Vec3 } from '../types';
import { getElement } from './elements';
import { ANGSTROM_TO_BOHR, BOHR_TO_ANGSTROM, HARTREE_TO_EV } from './units';

const SQRT_3 = Math.sqrt(3);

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

export function formatMoTag(moIndex: number, homoIndex?: number): string {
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
  alphas: number[];
  coeffsS: number[]; // normalized radial part for S or D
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
    for (const p of sh.primitives) {
      alphas.push(p.alpha);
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
      }
    }
    prepared.push({
      cx: atom.x * ANGSTROM_TO_BOHR,
      cy: atom.y * ANGSTROM_TO_BOHR,
      cz: atom.z * ANGSTROM_TO_BOHR,
      type: sh.type,
      isSpherical: Boolean(sh.isSpherical),
      offset,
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
          // Fast screening for Gaussian tails
          if (r2 > 36) continue;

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
          }
        }

        data[ptr++] = psi;
        const abs = Math.abs(psi);
        if (abs > maxAbs) maxAbs = abs;
        if (psi < 0) hasNegative = true;
      }
    }
  }

  const tag = formatMoTag(moIndex, basis.homoIndex);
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

  const charges = atoms.map((a) => (Number.isFinite(a.charge) ? (a.charge as number) : 0));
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
    title: `ESP (lobes, ${BOHR_TO_ANGSTROM > 0 ? 'a.u.' : ''})`,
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

  const charges = atoms.map((a) => (Number.isFinite(a.charge) ? (a.charge as number) : 0));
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
    title: 'ESP (mapped, a.u.)',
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
    kind: 'esp-mapped',
  };
}
