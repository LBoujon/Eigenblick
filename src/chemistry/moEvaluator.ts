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

function buildBondSegments(atoms: Atom[]): {
  atomInfo: Array<{ x: number; y: number; z: number; zNum: number; coreR2: number }>;
  bonds: SimpleBondSegment[];
} {
  const atomInfo = atoms.map((a) => {
    const el = getElement(a.element);
    const zNum = el.z;
    const coreR = zNum <= 1 ? 0 : zNum <= 10 ? 0.46 : 0.62;
    return { x: a.x, y: a.y, z: a.z, zNum, coreR2: coreR * coreR };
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
 * Heuristic Chimera-style synaptic ELF domain classifier (Core / Lone Pair / Covalent Bond).
 */
export function classifyElfBasinsAuto(
  atoms: Atom[],
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
): Uint8Array {
  const { nx, ny, nz, origin, ax, ay, az, data } = cube;
  const out = new Uint8Array(nx * ny * nz);
  const { atomInfo, bonds } = buildBondSegments(atoms);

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
        const val = data[ptr];
        if (val >= 0.03) {
          const px = cy + iz * az[0];
          const py = cy2 + iz * az[1];
          const pz = cz2 + iz * az[2];
          out[ptr] = classifyPointSynaptic(px, py, pz, atomInfo, bonds);
        }
        ptr += 1;
      }
    }
  }
  return out;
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
          if (r2 > 42) continue;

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
          }
        }

        let elf = 0;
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
  };
  cube.elfBasinData = classifyElfBasinsAuto(atoms, cube);
  return cube;
}

/**
 * Classic Multiwfn / Chimera ELF rainbow colormap (0.0 -> 1.0) returning sRGB [0..255].
 */
export function elfValueToRgb(value: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, value));
  // 5-stop perceptual rainbow: deep indigo -> blue -> cyan/emerald -> yellow -> vivid red
  const stops: Array<[number, number, number, number]> = [
    [0.0, 14, 24, 92],
    [0.25, 32, 112, 224],
    [0.5, 22, 196, 152],
    [0.75, 245, 214, 48],
    [0.92, 242, 92, 34],
    [1.0, 214, 24, 42],
  ];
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
  return [214, 24, 42];
}

