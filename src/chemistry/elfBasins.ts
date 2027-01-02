import type {
  Atom,
  CubeVolume,
  ElfBasinSummary,
  ElfIndividualBasin,
  ElfSlicePalette,
  Vec3,
} from '../types';
import { getElement } from './elements';
import { ANGSTROM_TO_BOHR, BOHR_TO_ANGSTROM } from './units';

/** Synaptic ELF basin codes stored in CubeVolume.elfBasinData. */
export const ELF_BASIN_NONE = 0;
export const ELF_BASIN_CORE = 1;
export const ELF_BASIN_LONE = 2;
export const ELF_BASIN_BOND = 3;

export interface SimpleBondSegment {
  ax: number; ay: number; az: number;
  vx: number; vy: number; vz: number;
  len: number;
  invLen2: number;
  aIsH: boolean;
  bIsH: boolean;
  iIdx?: number;
  jIdx?: number;
  isExtended?: boolean;
}

/** Sparse fractional weights for voxels falling on numerically ambiguous saddle ridges. */
export type ElfBasinTieWeights = Map<number, Array<{ root: number; cls: number; weight: number }>>;

/**
 * Internal options controlling RK4 coordinate representation and numerical tie resolution.
 * Kept internal (not exposed as public UI settings) for reproducible ablation testing.
 */
export interface ElfBasinClassifyOptions {
  /** Integrate RK4 ascent directly in fractional index coordinates on orthogonal grids (default: true). */
  useFractionalCoords?: boolean;
  /**
   * Numerical ambiguity tolerance (in Å²) for equal-weight fractional splitting among
   * near-tied attractors in the proximity fallback (prev >= 0.45, not captured).
   * This is a numerical tie-resolution policy — not a universal ELF constant or a claim
   * that physical electron density is split across basins. Set to 0 to disable. Default: 1e-4.
   */
  tieSplitEps?: number;
  /**
   * Optional sub-voxel (3×3×3) quadrature callback on valence–valence separatrix voxels to eliminate
   * O(h) staircase quantization across high-density basin boundaries (e.g. V(O) vs V(O,H) near heavy cores).
   * Receives world coordinates (Å) of each sub-point and returns exact ρ(q) ≥ 0.
   */
  evalSubVoxelRhoAng?: (wx: number, wy: number, wz: number) => number;
  /** Raw voxel density array used to screen which separatrix voxels warrant 27-point sub-voxel integration. */
  voxelDensityForSeparatrix?: Float32Array;
}

/**
 * Approximate outer valence electron count for an element of atomic number Z
 * (used to distinguish large-core valence-only ECPs from small-core ECPs that retain semi-core shells).
 */
function nominalOuterValenceElectrons(zNum: number): number {
  if (zNum <= 2) return zNum;
  if (zNum <= 10) return zNum - 2;
  if (zNum <= 18) return zNum - 10;
  if (zNum <= 30) return zNum - 18;
  if (zNum <= 36) return zNum - 28;
  if (zNum <= 48) return zNum - 36;
  if (zNum <= 54) return zNum - 46;
  if (zNum <= 71) return zNum - 54;
  if (zNum <= 80) return zNum - 68;
  if (zNum <= 86) return zNum - 78;
  if (zNum <= 103) return zNum - 86;
  if (zNum <= 112) return zNum - 100;
  return zNum - 110;
}

/**
 * Physical radial ELF core–valence boundary radius (in Å) for each element,
 * based on Kohout & Savin (Int. J. Quantum Chem. 1996) / Becke–Edgecombe minima.
 * When an ECP/pseudopotential (`effectiveZ < Z`) removes all core shells (large-core ECP),
 * returns 0 so valence-only pseudodensity is not misclassified as a core basin.
 */
export function elfCoreRadiusAng(zNum: number, effectiveZ?: number): number {
  if (zNum <= 2) return 0;
  let baseR: number;
  const p2: Record<number, number> = {
    3: 0.85, 4: 0.58, 5: 0.43, 6: 0.32, 7: 0.26, 8: 0.22, 9: 0.18, 10: 0.16,
  };
  const p3: Record<number, number> = {
    11: 0.78, 12: 0.64, 13: 0.55, 14: 0.48, 15: 0.43, 16: 0.39, 17: 0.35, 18: 0.32,
  };
  if (p2[zNum] !== undefined) {
    baseR = p2[zNum];
  } else if (p3[zNum] !== undefined) {
    baseR = p3[zNum];
  } else {
    baseR = Math.max(0.32, Math.min(0.65, 0.52 * Math.pow(18 / zNum, 0.2)));
  }

  if (effectiveZ !== undefined && Number.isFinite(effectiveZ) && effectiveZ < zNum - 0.5) {
    const zEff = Math.max(0, effectiveZ);
    const outerValence = nominalOuterValenceElectrons(zNum);
    // Large-core ECP replaced all core shells -> no core basin remains
    if (zEff <= outerValence + 0.5) return 0;
    // Small-core ECP retains semi-core shells -> gently adapt boundary radius
    return baseR * Math.pow(zEff / zNum, 0.2);
  }
  return baseR;
}

interface InvertedGridAxes {
  ox: number;
  oy: number;
  oz: number;
  i00: number; i01: number; i02: number;
  i10: number; i11: number; i12: number;
  i20: number; i21: number; i22: number;
  valid: boolean;
}

function invertGridAxes(
  cube: Pick<CubeVolume, 'origin' | 'ax' | 'ay' | 'az'>,
): InvertedGridAxes {
  const { origin, ax, ay, az } = cube;
  const m00 = ax[0], m01 = ay[0], m02 = az[0];
  const m10 = ax[1], m11 = ay[1], m12 = az[1];
  const m20 = ax[2], m21 = ay[2], m22 = az[2];
  const c00 = m11 * m22 - m12 * m21;
  const c01 = -(m10 * m22 - m12 * m20);
  const c02 = m10 * m21 - m11 * m20;
  const det = m00 * c00 + m01 * c01 + m02 * c02;
  if (Math.abs(det) < 1e-18) {
    return {
      ox: origin[0], oy: origin[1], oz: origin[2],
      i00: 0, i01: 0, i02: 0,
      i10: 0, i11: 0, i12: 0,
      i20: 0, i21: 0, i22: 0,
      valid: false,
    };
  }
  const invDet = 1 / det;
  return {
    ox: origin[0],
    oy: origin[1],
    oz: origin[2],
    i00: c00 * invDet,
    i01: -(m01 * m22 - m02 * m21) * invDet,
    i02: (m01 * m12 - m02 * m11) * invDet,
    i10: c01 * invDet,
    i11: (m00 * m22 - m02 * m20) * invDet,
    i12: -(m00 * m12 - m02 * m10) * invDet,
    i20: c02 * invDet,
    i21: -(m00 * m21 - m01 * m20) * invDet,
    i22: (m00 * m11 - m01 * m10) * invDet,
    valid: true,
  };
}

function sampleCubeTrilinear(
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
  px: number,
  py: number,
  pz: number,
  preInv?: InvertedGridAxes,
): number {
  const { nx, ny, nz, data } = cube;
  if (nx < 2 || ny < 2 || nz < 2) return 0;
  const inv = preInv ?? invertGridAxes(cube);
  if (!inv.valid) return 0;
  const dx = px - inv.ox;
  const dy = py - inv.oy;
  const dz = pz - inv.oz;
  const fx = inv.i00 * dx + inv.i01 * dy + inv.i02 * dz;
  const fy = inv.i10 * dx + inv.i11 * dy + inv.i12 * dz;
  const fz = inv.i20 * dx + inv.i21 * dy + inv.i22 * dz;
  if (fx < -1e-6 || fy < -1e-6 || fz < -1e-6 || fx > nx - 1 + 1e-6 || fy > ny - 1 + 1e-6 || fz > nz - 1 + 1e-6) {
    return 0;
  }
  const fxc = Math.max(0, Math.min(nx - 1, fx));
  const fyc = Math.max(0, Math.min(ny - 1, fy));
  const fzc = Math.max(0, Math.min(nz - 1, fz));
  const x0 = Math.min(nx - 2, Math.max(0, Math.floor(fxc)));
  const y0 = Math.min(ny - 2, Math.max(0, Math.floor(fyc)));
  const z0 = Math.min(nz - 2, Math.max(0, Math.floor(fzc)));
  const tx = Math.min(1, Math.max(0, fxc - x0));
  const ty = Math.min(1, Math.max(0, fyc - y0));
  const tz = Math.min(1, Math.max(0, fzc - z0));
  const strideX = ny * nz;
  const strideY = nz;
  const at = (ix: number, iy: number, iz: number) => data[ix * strideX + iy * strideY + iz];
  const c00 = at(x0, y0, z0) * (1 - tx) + at(x0 + 1, y0, z0) * tx;
  const c10 = at(x0, y0 + 1, z0) * (1 - tx) + at(x0 + 1, y0 + 1, z0) * tx;
  const c01 = at(x0, y0, z0 + 1) * (1 - tx) + at(x0 + 1, y0, z0 + 1) * tx;
  const c11 = at(x0, y0 + 1, z0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1, z0 + 1) * tx;
  return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
}

/**
 * Dynamically detects the local radial minimum of η(r) around each heavy atom when the
 * mesh is fine enough (gridStepAng <= 0.14 Å) to resolve the core–valence radial shell trough,
 * falling back cleanly to the Kohout–Savin physical radius on coarser grids.
 */
export function detectRadialCoreRadiiAng(
  atoms: Atom[],
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
  gridStepAng: number,
): number[] {
  const minCoreR = 0.55 * gridStepAng;
  const inv = invertGridAxes(cube);
  const canDetectFineMin = inv.valid && gridStepAng > 1e-4 && gridStepAng <= 0.14;
  // 14-direction octahedral + cubic spherical average for SO(3) rotation resilience
  const s3 = 1 / Math.sqrt(3);
  const rays: Array<[number, number, number, number]> = [
    [1, 0, 0, 1 / 15], [-1, 0, 0, 1 / 15],
    [0, 1, 0, 1 / 15], [0, -1, 0, 1 / 15],
    [0, 0, 1, 1 / 15], [0, 0, -1, 1 / 15],
    [s3, s3, s3, 9 / 120], [s3, s3, -s3, 9 / 120],
    [s3, -s3, s3, 9 / 120], [s3, -s3, -s3, 9 / 120],
    [-s3, s3, s3, 9 / 120], [-s3, s3, -s3, 9 / 120],
    [-s3, -s3, s3, 9 / 120], [-s3, -s3, -s3, 9 / 120],
  ];

  return atoms.map((a) => {
    const zNum = getElement(a.element).z;
    const physR = elfCoreRadiusAng(zNum, a.effectiveZ);
    if (physR <= 0) return 0;
    if (!canDetectFineMin) return Math.max(physR, minCoreR);

    const rLo = Math.max(minCoreR, 0.45 * physR);
    const rHi = 1.55 * physR;
    const dr = Math.max(0.012, 0.3 * gridStepAng);
    const nSteps = Math.max(8, Math.round((rHi - rLo) / dr));
    const radii = new Float64Array(nSteps + 1);
    const profile = new Float64Array(nSteps + 1);

    for (let s = 0; s <= nSteps; s += 1) {
      const r = rLo + (s / nSteps) * (rHi - rLo);
      radii[s] = r;
      let avg = 0;
      for (let d = 0; d < rays.length; d += 1) {
        avg += rays[d][3] * sampleCubeTrilinear(
          cube,
          a.x + r * rays[d][0],
          a.y + r * rays[d][1],
          a.z + r * rays[d][2],
          inv,
        );
      }
      profile[s] = avg;
    }

    let bestR = physR;
    for (let s = nSteps - 1; s >= 1; s -= 1) {
      const v = profile[s];
      if (v < profile[s - 1] - 1e-4 && v <= profile[s + 1] && v < 0.72) {
        bestR = radii[s];
        break;
      }
    }
    return Math.max(minCoreR, Math.min(1.45 * physR, Math.max(0.55 * physR, bestR)));
  });
}

export function buildBondSegments(
  atoms: Atom[],
  minCoreR = 0,
  customCoreRadii?: readonly number[],
  includeExtendedBridges = false,
): {
  atomInfo: Array<{ x: number; y: number; z: number; zNum: number; zEff: number; coreR: number; coreR2: number }>;
  bonds: SimpleBondSegment[];
} {
  const atomInfo = atoms.map((a, idx) => {
    const el = getElement(a.element);
    const zNum = el.z;
    const zEff =
      a.effectiveZ !== undefined && Number.isFinite(a.effectiveZ) && a.effectiveZ > 0
        ? a.effectiveZ
        : zNum;
    const physR = elfCoreRadiusAng(zNum, a.effectiveZ);
    const customR = customCoreRadii && customCoreRadii[idx] !== undefined ? customCoreRadii[idx] : undefined;
    const coreR = physR > 0 ? Math.max(customR ?? physR, minCoreR) : 0;
    return { x: a.x, y: a.y, z: a.z, zNum, zEff, coreR, coreR2: coreR * coreR };
  });
  const covRadii = atoms.map((a) => getElement(a.element).covalentRadius);
  const bonds: SimpleBondSegment[] = [];
  for (let i = 0; i < atoms.length; i += 1) {
    for (let j = i + 1; j < atoms.length; j += 1) {
      const vx = atoms[j].x - atoms[i].x;
      const vy = atoms[j].y - atoms[i].y;
      const vz = atoms[j].z - atoms[i].z;
      const d2 = vx * vx + vy * vy + vz * vz;
      const stdMaxD = (covRadii[i] + covRadii[j]) * 1.24;
      const extMaxD = includeExtendedBridges ? (covRadii[i] + covRadii[j]) * 1.80 : stdMaxD;
      if (d2 > 0.16 && d2 <= extMaxD * extMaxD) {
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
          iIdx: i,
          jIdx: j,
          isExtended: d2 > stdMaxD * stdMaxD,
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
  cube?: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
  invAxes?: InvertedGridAxes,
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
    if (seg.isExtended) {
      // Stretched covalent / transition-state bridge (1.24 < d/(rA+rB) <= 1.80):
      // require genuine interatomic attractor placement (never atomic/lone-pair ends)
      // plus sustained localization along the interatomic segment.
      if (t < 0.22 || t > 0.78) continue;
      const qx = rx - t * seg.vx;
      const qy = ry - t * seg.vy;
      const qz = rz - t * seg.vz;
      const maxExtPerp = Math.min(0.52, Math.max(0.36, 0.30 * seg.len));
      if (qx * qx + qy * qy + qz * qz > maxExtPerp * maxExtPerp) continue;
      if (cube) {
        const etaPeak = sampleCubeTrilinear(cube, px, py, pz, invAxes);
        if (etaPeak < 0.35) continue;
        const e1 = sampleCubeTrilinear(cube, seg.ax + 0.30 * seg.vx, seg.ay + 0.30 * seg.vy, seg.az + 0.30 * seg.vz, invAxes);
        const e2 = sampleCubeTrilinear(cube, seg.ax + 0.50 * seg.vx, seg.ay + 0.50 * seg.vy, seg.az + 0.50 * seg.vz, invAxes);
        const e3 = sampleCubeTrilinear(cube, seg.ax + 0.70 * seg.vx, seg.ay + 0.70 * seg.vy, seg.az + 0.70 * seg.vz, invAxes);
        if (Math.min(e1, e2, e3) < Math.max(0.22, 0.42 * etaPeak)) continue;
      }
      return ELF_BASIN_BOND;
    }
    const hasH = seg.aIsH || seg.bIsH;
    const tMin = seg.aIsH ? -0.65 : hasH ? 0.15 : 0.2;
    const tMax = seg.bIsH ? 1.65 : hasH ? 0.85 : 0.8;
    if (t < tMin || t > tMax) continue;
    const qx = rx - t * seg.vx;
    const qy = ry - t * seg.vy;
    const qz = rz - t * seg.vz;
    const perp2 = qx * qx + qy * qy + qz * qz;
    const maxPerp = hasH ? 0.92 : Math.min(0.68, Math.max(0.45, 0.4 * seg.len));
    if (perp2 <= maxPerp * maxPerp) {
      return ELF_BASIN_BOND;
    }
  }

  return ELF_BASIN_LONE;
}

/**
 * Computes the voxel volume in Bohr^3 from the cube axis vectors (stored in Angstrom).
 */
export function cubeVoxelVolumeBohr3(cube: Pick<CubeVolume, 'ax' | 'ay' | 'az'>): number {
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
  tieWeights?: ElfBasinTieWeights,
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
    const tied = tieWeights && tieWeights.size > 0 ? tieWeights.get(i) : undefined;
    if (tied) {
      for (let ti = 0; ti < tied.length; ti += 1) {
        const entry = tied[ti];
        const wne = ne * entry.weight;
        if (entry.cls === ELF_BASIN_CORE) eCore += wne;
        else if (entry.cls === ELF_BASIN_LONE) eLone += wne;
        else if (entry.cls === ELF_BASIN_BOND) eBond += wne;
      }
      continue;
    }
    const code = basinData[i];
    if (code === ELF_BASIN_CORE) eCore += ne;
    else if (code === ELF_BASIN_LONE) eLone += ne;
    else if (code === ELF_BASIN_BOND) eBond += ne;
  }

  const assigned = eCore + eLone + eBond;
  return {
    totalElectrons: eTotal,
    assignedElectrons: assigned,
    unassignedElectrons: Math.max(0, eTotal - assigned),
    core: { count: basinCounts?.core ?? (eCore > 0.05 ? 1 : 0), electrons: eCore },
    lone: { count: basinCounts?.lone ?? (eLone > 0.05 ? 1 : 0), electrons: eLone },
    bond: { count: basinCounts?.bond ?? (eBond > 0.05 ? 1 : 0), electrons: eBond },
  };
}

function buildSynapticLabel(
  kind: 'core' | 'lone' | 'bond',
  pos: Vec3,
  atoms: Atom[],
  bonds: SimpleBondSegment[],
  atomPairs: Array<[number, number]>,
  explicitAtomIdx?: number,
): string {
  const atomTag = (idx: number) => `${atoms[idx].element}${idx + 1}`;
  if (kind === 'core') {
    if (explicitAtomIdx !== undefined && explicitAtomIdx >= 0 && explicitAtomIdx < atoms.length) {
      return `C(${atomTag(explicitAtomIdx)})`;
    }
    let bestA = 0;
    let bestD2 = Infinity;
    for (let a = 0; a < atoms.length; a += 1) {
      if (getElement(atoms[a].element).z <= 2) continue;
      const dx = pos[0] - atoms[a].x;
      const dy = pos[1] - atoms[a].y;
      const dz = pos[2] - atoms[a].z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestA = a;
      }
    }
    return `C(${atomTag(bestA)})`;
  }

  if (kind === 'lone') {
    // Exclude only H atoms that are covalently bonded to a heavy atom so lone pairs on X
    // never mislabel as V(H), while unbonded H radicals / H- hydrides label accurately as V(Hi).
    const bondedH = new Set<number>();
    for (let b = 0; b < bonds.length; b += 1) {
      const seg = bonds[b];
      if (seg.isExtended) continue;
      const i = seg.iIdx;
      const j = seg.jIdx;
      if (i !== undefined && j !== undefined) {
        if (seg.aIsH && !seg.bIsH) bondedH.add(i);
        if (seg.bIsH && !seg.aIsH) bondedH.add(j);
      }
    }
    let bestA = -1;
    let bestD2 = Infinity;
    for (let a = 0; a < atoms.length; a += 1) {
      if (bondedH.has(a)) continue;
      const dx = pos[0] - atoms[a].x;
      const dy = pos[1] - atoms[a].y;
      const dz = pos[2] - atoms[a].z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestA = a;
      }
    }
    if (bestA < 0) {
      bestA = 0;
      for (let a = 0; a < atoms.length; a += 1) {
        const dx = pos[0] - atoms[a].x;
        const dy = pos[1] - atoms[a].y;
        const dz = pos[2] - atoms[a].z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestA = a;
        }
      }
    }
    return `V(${atomTag(bestA)})`;
  }

  // Disynaptic bond basin: find closest bond/bridge segment (prefer standard covalent unless peak sits inside an extended bridge)
  let bestB = -1;
  let bestDist2 = Infinity;
  for (let b = 0; b < bonds.length; b += 1) {
    const seg = bonds[b];
    const rx = pos[0] - seg.ax;
    const ry = pos[1] - seg.ay;
    const rz = pos[2] - seg.az;
    const tRaw = (rx * seg.vx + ry * seg.vy + rz * seg.vz) * seg.invLen2;
    if (seg.isExtended && (tRaw < 0.15 || tRaw > 0.85)) continue;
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

/**
 * Computes individual ELF basin descriptors (class, label, integrated electron count,
 * volume in Å³, peak η, and attractor position) for the ELF basin table.
 */
export function buildIndividualElfBasins(
  atoms: Atom[],
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
  basinData: Uint8Array,
  densityData: Float32Array,
  rootIds?: Int32Array,
  tieWeights?: ElfBasinTieWeights,
  coreOwners?: Int16Array,
  exactCoreElectronsByAtom?: Float64Array,
  coreRadii?: readonly number[],
): ElfIndividualBasin[] {
  const { nx, ny, nz, origin, ax, ay, az, data } = cube;
  const strideX = ny * nz;
  const strideY = nz;
  const dV_bohr3 = cubeVoxelVolumeBohr3(cube);
  const dV_ang3 = dV_bohr3 * (BOHR_TO_ANGSTROM * BOHR_TO_ANGSTROM * BOHR_TO_ANGSTROM);

  const { bonds } = buildBondSegments(atoms, 0, coreRadii, true);
  const atomPairs: Array<[number, number]> = bonds.map((b) => [b.iIdx ?? 0, b.jIdx ?? 0]);

  type Acc = {
    kind: 'core' | 'lone' | 'bond';
    electrons: number;
    voxels: number;
    totalVoxels: number;
    peakElf: number;
    peakPos: Vec3;
    coreAtomIdx?: number;
  };
  const map = new Map<string, Acc>();
  const invAxes = invertGridAxes(cube);

  // Seed physical heavy-atom core basins even when 0 discrete grid vertices fall inside R_core
  // on coarse/even meshes, preventing core electron loss or cross-atom core teleportation.
  if (coreRadii) {
    for (let ai = 0; ai < atoms.length; ai += 1) {
      const rCore = coreRadii[ai] ?? 0;
      if (rCore <= 0) continue;
      const nucElf = sampleCubeTrilinear(cube, atoms[ai].x, atoms[ai].y, atoms[ai].z, invAxes);
      const exactE = exactCoreElectronsByAtom ? exactCoreElectronsByAtom[ai] : 0;
      if (nucElf >= 0.03 || exactE > 1e-4) {
        map.set(`core:atom:${ai}`, {
          kind: 'core',
          electrons: 0,
          voxels: 0,
          totalVoxels: 0,
          peakElf: Math.max(0.95, nucElf),
          peakPos: [atoms[ai].x, atoms[ai].y, atoms[ai].z],
          coreAtomIdx: ai,
        });
      }
    }
  }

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

        const tied =
          code !== ELF_BASIN_CORE && tieWeights && tieWeights.size > 0
            ? tieWeights.get(idx)
            : undefined;
        if (tied) {
          for (let ti = 0; ti < tied.length; ti += 1) {
            const entry = tied[ti];
            const tKind: 'lone' | 'bond' = entry.cls === ELF_BASIN_LONE ? 'lone' : 'bond';
            const tKey = `${tKind}:${entry.root}`;
            let acc = map.get(tKey);
            if (!acc) {
              acc = { kind: tKind, electrons: 0, voxels: 0, totalVoxels: 0, peakElf: -1, peakPos: [px, py, pz] };
              map.set(tKey, acc);
            }
            if (rho > 0) acc.electrons += rho * dV_bohr3 * entry.weight;
            acc.totalVoxels += entry.weight;
            if (elf >= 0.7) acc.voxels += entry.weight;
            if (elf > acc.peakElf) {
              acc.peakElf = elf;
              acc.peakPos = [px, py, pz];
            }
          }
          continue;
        }

        let key = '';
        let kind: 'core' | 'lone' | 'bond' = 'bond';
        let coreAtomIdx: number | undefined;
        if (code === ELF_BASIN_CORE) {
          kind = 'core';
          const ownedAtom = coreOwners && coreOwners[idx] >= 0 ? coreOwners[idx] : -1;
          const rid = rootIds && rootIds[idx] >= 0 ? rootIds[idx] : -1;
          if (ownedAtom >= 0) {
            key = `core:atom:${ownedAtom}`;
            coreAtomIdx = ownedAtom;
          } else if (rid >= 0) {
            key = `core:root:${rid}`;
          } else {
            let bestA = 0;
            let bestD2 = Infinity;
            for (let a = 0; a < atoms.length; a += 1) {
              if (getElement(atoms[a].element).z <= 2) continue;
              const dx = px - atoms[a].x;
              const dy = py - atoms[a].y;
              const dz = pz - atoms[a].z;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 < bestD2) {
                bestD2 = d2;
                bestA = a;
              }
            }
            key = `core:atom:${bestA}`;
            coreAtomIdx = bestA;
          }
        } else {
          kind = code === ELF_BASIN_LONE ? 'lone' : 'bond';
          const rid = rootIds && rootIds[idx] >= 0 ? rootIds[idx] : -1;
          key = `${kind}:${rid}`;
        }

        let acc = map.get(key);
        if (!acc) {
          acc = { kind, electrons: 0, voxels: 0, totalVoxels: 0, peakElf: -1, peakPos: [px, py, pz], coreAtomIdx };
          map.set(key, acc);
        }
        if (rho > 0) acc.electrons += rho * dV_bohr3;
        acc.totalVoxels += 1;
        if (elf >= 0.7) acc.voxels += 1;
        if (elf > acc.peakElf) {
          acc.peakElf = elf;
          acc.peakPos = [px, py, pz];
        }
      }
    }
  }

  // Override discrete core electron sums with exact analytical multi-center core quadrature when provided
  if (exactCoreElectronsByAtom) {
    for (let ai = 0; ai < exactCoreElectronsByAtom.length; ai += 1) {
      const acc = map.get(`core:atom:${ai}`);
      if (acc) {
        acc.electrons = exactCoreElectronsByAtom[ai];
        if (acc.totalVoxels === 0 && coreRadii && coreRadii[ai] > 0) {
          const sphVol = (4 / 3) * Math.PI * Math.pow(coreRadii[ai], 3);
          acc.totalVoxels = sphVol / Math.max(1e-9, dV_ang3);
          acc.voxels = acc.totalVoxels;
        }
      }
    }
  }

  const kept: Array<[string, Acc]> = [];
  const dropped: Array<[string, Acc]> = [];
  for (const entry of map.entries()) {
    const [, acc] = entry;
    if (acc.kind === 'core' || acc.electrons >= 0.08 || acc.peakElf >= 0.65) kept.push(entry);
    else dropped.push(entry);
  }

  // Fold negligible sub-threshold fragments into the nearest kept basin of the same class
  // (or nearest kept valence basin if no basin of the exact same class exists)
  // so sum(summary.basins.electrons) matches assignedElectrons to machine precision.
  for (const [, dAcc] of dropped) {
    let bestTarget: Acc | null = null;
    let bestD2 = Infinity;
    for (const [, kAcc] of kept) {
      if (kAcc.kind !== dAcc.kind) continue;
      const dx = dAcc.peakPos[0] - kAcc.peakPos[0];
      const dy = dAcc.peakPos[1] - kAcc.peakPos[1];
      const dz = dAcc.peakPos[2] - kAcc.peakPos[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestTarget = kAcc;
      }
    }
    if (!bestTarget) {
      for (const [, kAcc] of kept) {
        if (kAcc.kind === 'core') continue;
        const dx = dAcc.peakPos[0] - kAcc.peakPos[0];
        const dy = dAcc.peakPos[1] - kAcc.peakPos[1];
        const dz = dAcc.peakPos[2] - kAcc.peakPos[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestTarget = kAcc;
        }
      }
    }
    if (bestTarget) {
      bestTarget.electrons += dAcc.electrons;
      bestTarget.voxels += dAcc.voxels;
      bestTarget.totalVoxels += dAcc.totalVoxels;
    }
  }

  const results: ElfIndividualBasin[] = [];
  const sorted = kept.sort((a, b) => {
    const order = { core: 0, lone: 1, bond: 2 };
    if (order[a[1].kind] !== order[b[1].kind]) return order[a[1].kind] - order[b[1].kind];
    return b[1].electrons - a[1].electrons;
  });

  for (const [, acc] of sorted) {
    const label = buildSynapticLabel(acc.kind, acc.peakPos, atoms, bonds, atomPairs, acc.coreAtomIdx);
    results.push({
      id: results.length + 1,
      kind: acc.kind,
      label,
      electrons: acc.electrons,
      volumeAng3: acc.voxels * dV_ang3,
      basinVolumeAng3: acc.totalVoxels * dV_ang3,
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

export function classifyElfBasinsWithCounts(
  atoms: Atom[],
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
  customCoreRadii?: readonly number[],
  options?: ElfBasinClassifyOptions,
): {
  basins: Uint8Array;
  counts: { core: number; lone: number; bond: number };
  roots: Int32Array;
  coreRadii: number[];
  coreOwners: Int16Array;
  tieWeights?: ElfBasinTieWeights;
} {
  const useFractionalCoords = options?.useFractionalCoords ?? true;
  const tieSplitEps = options?.tieSplitEps ?? 1e-4;
  const { nx, ny, nz, origin, ax, ay, az, data } = cube;
  const total = nx * ny * nz;
  const out = new Uint8Array(total);
  const emptyRoots = new Int32Array(total);
  emptyRoots.fill(-1);
  const coreOwners = new Int16Array(total);
  coreOwners.fill(-1);
  if (total === 0) {
    return {
      basins: out,
      counts: { core: 0, lone: 0, bond: 0 },
      roots: emptyRoots,
      coreRadii: [],
      coreOwners,
    };
  }
  const gridStepAng = Math.min(
    Math.hypot(ax[0], ax[1], ax[2]),
    Math.hypot(ay[0], ay[1], ay[2]),
    Math.hypot(az[0], az[1], az[2]),
  );
  const invAxes = invertGridAxes(cube);
  const coreRadii = customCoreRadii
    ? [...customCoreRadii]
    : detectRadialCoreRadiiAng(atoms, cube, gridStepAng);
  const { atomInfo, bonds } = buildBondSegments(atoms, 0.55 * gridStepAng, coreRadii, true);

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

  const atomHasCoreVoxel = new Uint8Array(atomInfo.length);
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
        let bestCoreAtom = -1;
        let bestNormD2 = Infinity;
        for (let ai = 0; ai < atomInfo.length; ai += 1) {
          const a = atomInfo[ai];
          if (a.coreR2 <= 0) continue;
          const dx = px - a.x;
          const dy = py - a.y;
          const dz = pz - a.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 <= a.coreR2) {
            const normD2 = d2 / a.coreR2;
            if (normD2 < bestNormD2) {
              bestNormD2 = normD2;
              bestCoreAtom = ai;
            }
          }
        }
        if (bestCoreAtom >= 0) {
          isCoreVoxel[idx] = 1;
          coreOwners[idx] = bestCoreAtom;
          out[idx] = ELF_BASIN_CORE;
          atomHasCoreVoxel[bestCoreAtom] = 1;
        }
      }
    }
  }
  let coreAtomCount = 0;
  for (let ai = 0; ai < atomInfo.length; ai += 1) {
    if (atomHasCoreVoxel[ai]) {
      coreAtomCount += 1;
    } else if (atomInfo[ai].coreR2 > 0) {
      // Preserve heavy-atom core count even when 0 discrete grid nodes hit R_core on coarse/even grids
      const nucElf = sampleCubeTrilinear(cube, atomInfo[ai].x, atomInfo[ai].y, atomInfo[ai].z, invAxes);
      if (nucElf >= 0.03) coreAtomCount += 1;
    }
  }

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
      cls = classifyPointSynaptic(px, py, pz, atomInfo, bonds, cube, invAxes);
      attractorClass.set(root, cls);
    }
    out[idx] = cls;
  }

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

  const rootOwner = new Map<number, number>();
  for (const [root, cls] of attractorClass.entries()) {
    const pos = rootPos.get(root)!;
    if (cls === ELF_BASIN_BOND) {
      let bestBond = -1;
      let bestScore = Infinity;
      for (let b = 0; b < bonds.length; b += 1) {
        const seg = bonds[b];
        const rx = pos[0] - seg.ax;
        const ry = pos[1] - seg.ay;
        const rz = pos[2] - seg.az;
        const tRaw = (rx * seg.vx + ry * seg.vy + rz * seg.vz) * seg.invLen2;
        if (seg.isExtended && (tRaw < 0.15 || tRaw > 0.85)) continue;
        const t = Math.max(0, Math.min(1, tRaw));
        const qx = rx - t * seg.vx;
        const qy = ry - t * seg.vy;
        const qz = rz - t * seg.vz;
        const d2 = qx * qx + qy * qy + qz * qz;
        if (d2 < bestScore) {
          bestScore = d2;
          bestBond = b;
        }
      }
      rootOwner.set(root, bestBond);
    } else if (cls === ELF_BASIN_LONE) {
      let bestAtom = -1;
      let bestD2 = Infinity;
      for (let ai = 0; ai < atomInfo.length; ai += 1) {
        const dx = pos[0] - atomInfo[ai].x;
        const dy = pos[1] - atomInfo[ai].y;
        const dz = pos[2] - atomInfo[ai].z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestAtom = ai;
        }
      }
      rootOwner.set(root, bestAtom);
    }
  }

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

  const sortedSaddles = Array.from(saddleMax.entries()).sort((a, b) => b[1] - a[1]);
  const mergeDistAng = Math.max(0.36, 2.35 * gridStepAng);
  const mergeDist2 = mergeDistAng * mergeDistAng;
  const crossOwnerDist2 = 0.28 * 0.28;

  for (let si = 0; si < sortedSaddles.length; si += 1) {
    const [key, saddle] = sortedSaddles[si];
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

    const o1 = rootOwner.get(u1);
    const o2 = rootOwner.get(u2);
    const sameOwner = o1 !== undefined && o2 !== undefined && o1 >= 0 && o1 === o2;
    const bothLone =
      attractorClass.get(u1) === ELF_BASIN_LONE &&
      attractorClass.get(u2) === ELF_BASIN_LONE;

    const sameOwnerFarTol = bothLone ? 0.012 : 0.045;
    const shouldMerge = sameOwner
      ? saddle >= minPeak - sameOwnerFarTol || (d2 <= mergeDist2 && saddle >= minPeak - 0.09)
      : d2 <= crossOwnerDist2 && saddle >= minPeak - 0.012;

    if (shouldMerge) {
      if (data[u1] >= data[u2]) uf.set(u2, u1);
      else uf.set(u1, u2);
    }
  }

  const mergedRoots = new Set<number>();
  for (let idx = 0; idx < total; idx += 1) {
    const r = parent[idx];
    if (r < 0) continue;
    const canon = findUf(r);
    parent[idx] = canon;
    mergedRoots.add(canon);
  }

  const mergedValenceRoots: Array<{
    root: number;
    cls: number;
    x: number;
    y: number;
    z: number;
  }> = [];
  const rootMembers = new Map<number, Array<{ root: number; pos: [number, number, number] }>>();
  for (const [origRoot] of attractorClass.entries()) {
    const canon = findUf(origRoot);
    if (data[canon] < 0.35) continue;
    const cls = attractorClass.get(canon);
    if (cls !== ELF_BASIN_LONE && cls !== ELF_BASIN_BOND) continue;
    const pos = rootPos.get(origRoot)!;
    const list = rootMembers.get(canon);
    if (list) list.push({ root: origRoot, pos });
    else rootMembers.set(canon, [{ root: origRoot, pos }]);
  }

  for (const [root, members] of rootMembers.entries()) {
    let sx = 0, sy = 0, sz = 0;
    for (const m of members) {
      sx += m.pos[0];
      sy += m.pos[1];
      sz += m.pos[2];
    }
    const inv = 1 / members.length;
    let cx = sx * inv;
    let cy = sy * inv;
    let cz = sz * inv;
    if (members.length > 1 && invAxes.valid) {
      const centroidElf = sampleCubeTrilinear(cube, cx, cy, cz, invAxes);
      if (centroidElf < data[root] - 0.08) {
        const canonPos = rootPos.get(root)!;
        cx = canonPos[0];
        cy = canonPos[1];
        cz = canonPos[2];
      }
    }

    // Polish merged discrete peak to its true continuous sub-voxel critical point (∇η = 0)
    // so even-grid off-plane lattice shifts (e.g. H2O N=28 y=-0.13 Å) vanish before RK4 capture.
    if (invAxes.valid && nx >= 4 && ny >= 4 && nz >= 4) {
      const baseX = cx;
      const baseY = cy;
      const baseZ = cz;
      const maxDrift2 = Math.pow(1.15 * gridStepAng, 2);
      const pEps = 0.2 * gridStepAng;
      const inv2PEps = 1 / (2 * pEps);
      let pStep = 0.22 * gridStepAng;
      let curVal = sampleCubeTrilinear(cube, cx, cy, cz, invAxes);
      for (let ps = 0; ps < 14; ps += 1) {
        const gx = (sampleCubeTrilinear(cube, cx + pEps, cy, cz, invAxes) - sampleCubeTrilinear(cube, cx - pEps, cy, cz, invAxes)) * inv2PEps;
        const gy = (sampleCubeTrilinear(cube, cx, cy + pEps, cz, invAxes) - sampleCubeTrilinear(cube, cx, cy - pEps, cz, invAxes)) * inv2PEps;
        const gz = (sampleCubeTrilinear(cube, cx, cy, cz + pEps, invAxes) - sampleCubeTrilinear(cube, cx, cy, cz - pEps, invAxes)) * inv2PEps;
        const gl = Math.hypot(gx, gy, gz);
        if (gl < 1e-5) break;
        const nxP = cx + pStep * (gx / gl);
        const nyP = cy + pStep * (gy / gl);
        const nzP = cz + pStep * (gz / gl);
        const drift2 = (nxP - baseX) ** 2 + (nyP - baseY) ** 2 + (nzP - baseZ) ** 2;
        if (drift2 > maxDrift2) break;
        const nVal = sampleCubeTrilinear(cube, nxP, nyP, nzP, invAxes);
        if (nVal >= curVal - 1e-7) {
          cx = nxP;
          cy = nyP;
          cz = nzP;
          curVal = nVal;
        } else {
          pStep *= 0.5;
        }
      }
    }

    const refinedCls = classifyPointSynaptic(cx, cy, cz, atomInfo, bonds, cube, invAxes);
    const finalCls = refinedCls === ELF_BASIN_CORE ? attractorClass.get(root)! : refinedCls;
    attractorClass.set(root, finalCls);

    mergedValenceRoots.push({
      root,
      cls: finalCls,
      x: cx,
      y: cy,
      z: cz,
    });
  }

  // Continuous RK4 gradient-ascent refinement supporting both orthogonal and general invertible
  // non-orthogonal grids, full boundary coverage (0..n-1), adaptive ridge step-halving,
  // core-sphere inward-trajectory capture (preventing core-to-lone-pair hijacking),
  // and unstable-manifold saddle continuation.
  let tieWeights: ElfBasinTieWeights | undefined;

  if (invAxes.valid && mergedValenceRoots.length >= 2 && nx >= 4 && ny >= 4 && nz >= 4) {
    const ox = origin[0];
    const oy = origin[1];
    const oz = origin[2];
    const nxM = nx - 1.0001;
    const nyM = ny - 1.0001;
    const nzM = nz - 1.0001;
    const step = 0.42 * gridStepAng;
    const epsFrac = 0.25;
    const inv2EpsFrac = 1 / (2 * epsFrac);
    const epsWorld = 0.25 * gridStepAng;
    const inv2EpsWorld = 1 / (2 * epsWorld);

    // Core centers for smooth radial zero-flux projection (g·r_hat >= 0 inside 1.35*R_core)
    // so unresolved nuclear 1s spikes (η≈1) on coarse grids never bleed radially inward across [0, h]
    // without introducing a discrete grid-parity-dependent isCoreVoxel=0 step cliff.
    const activeCores: Array<{ x: number; y: number; z: number; zoneR2: number; coreR2: number }> = [];
    for (let ai = 0; ai < atomInfo.length; ai += 1) {
      const a = atomInfo[ai];
      if (a.coreR2 <= 0) continue;
      activeCores.push({
        x: a.x,
        y: a.y,
        z: a.z,
        zoneR2: a.coreR2 * 1.85,
        coreR2: a.coreR2,
      });
    }
    const nCores = activeCores.length;

    const nAtt = mergedValenceRoots.length;
    const attR = new Int32Array(nAtt);
    const attC = new Uint8Array(nAtt);
    const attX = new Float64Array(nAtt);
    const attY = new Float64Array(nAtt);
    const attZ = new Float64Array(nAtt);
    const attFx = new Float64Array(nAtt);
    const attFy = new Float64Array(nAtt);
    const attFz = new Float64Array(nAtt);
    const attCapR2 = new Float64Array(nAtt);
    const attD2Buf = new Float64Array(nAtt);
    const tieMap: ElfBasinTieWeights = new Map();

    for (let ai = 0; ai < nAtt; ai += 1) {
      attR[ai] = mergedValenceRoots[ai].root;
      attC[ai] = mergedValenceRoots[ai].cls;
      attX[ai] = mergedValenceRoots[ai].x;
      attY[ai] = mergedValenceRoots[ai].y;
      attZ[ai] = mergedValenceRoots[ai].z;
      const rdx = attX[ai] - ox;
      const rdy = attY[ai] - oy;
      const rdz = attZ[ai] - oz;
      attFx[ai] = invAxes.i00 * rdx + invAxes.i01 * rdy + invAxes.i02 * rdz;
      attFy[ai] = invAxes.i10 * rdx + invAxes.i11 * rdy + invAxes.i12 * rdz;
      attFz[ai] = invAxes.i20 * rdx + invAxes.i21 * rdy + invAxes.i22 * rdz;
    }
    for (let ai = 0; ai < nAtt; ai += 1) {
      let minD2 = Infinity;
      for (let bi = 0; bi < nAtt; bi += 1) {
        if (ai === bi) continue;
        const ddx = attX[ai] - attX[bi];
        const ddy = attY[ai] - attY[bi];
        const ddz = attZ[ai] - attZ[bi];
        const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
        if (d2 < minD2) minD2 = d2;
      }
      const capR = Math.min(0.28, 0.3 * Math.sqrt(minD2));
      attCapR2[ai] = capR * capR;
    }

    const sampleEtaFrac = (fxIn: number, fyIn: number, fzIn: number): number => {
      let fx = fxIn;
      let fy = fyIn;
      let fz = fzIn;
      if (fx < 0) fx = 0; else if (fx > nxM) fx = nxM;
      if (fy < 0) fy = 0; else if (fy > nyM) fy = nyM;
      if (fz < 0) fz = 0; else if (fz > nzM) fz = nzM;
      const i0 = Math.floor(fx);
      const j0 = Math.floor(fy);
      const k0 = Math.floor(fz);
      const tx = fx - i0;
      const ty = fy - j0;
      const tz = fz - k0;
      const omTx = 1 - tx;
      const o00 = i0 * strideX + j0 * strideY + k0;
      const o10 = o00 + strideY;
      const o01 = o00 + 1;
      const o11 = o10 + 1;
      const c00 = data[o00] * omTx + data[o00 + strideX] * tx;
      const c10 = data[o10] * omTx + data[o10 + strideX] * tx;
      const c01 = data[o01] * omTx + data[o01 + strideX] * tx;
      const c11 = data[o11] * omTx + data[o11 + strideX] * tx;
      const c0 = c00 + (c10 - c00) * ty;
      const c1 = c01 + (c11 - c01) * ty;
      return c0 + (c1 - c0) * tz;
    };

    const sampleEtaWorld = (px: number, py: number, pz: number): number => {
      const rdx = px - ox;
      const rdy = py - oy;
      const rdz = pz - oz;
      return sampleEtaFrac(
        invAxes.i00 * rdx + invAxes.i01 * rdy + invAxes.i02 * rdz,
        invAxes.i10 * rdx + invAxes.i11 * rdy + invAxes.i12 * rdz,
        invAxes.i20 * rdx + invAxes.i21 * rdy + invAxes.i22 * rdz,
      );
    };

    const isOrthoFast =
      Math.abs(ax[1]) < 1e-6 &&
      Math.abs(ax[2]) < 1e-6 &&
      Math.abs(ay[0]) < 1e-6 &&
      Math.abs(ay[2]) < 1e-6 &&
      Math.abs(az[0]) < 1e-6 &&
      Math.abs(az[1]) < 1e-6;

    const projectOutInwardCore = (wx: number, wy: number, wz: number, gx: number, gy: number, gz: number): [number, number, number] => {
      let rxG = gx;
      let ryG = gy;
      let rzG = gz;
      for (let ci = 0; ci < nCores; ci += 1) {
        const c = activeCores[ci];
        const dx = wx - c.x;
        const dy = wy - c.y;
        const dz = wz - c.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 1e-10 && d2 <= c.zoneR2) {
          const invR = 1 / Math.sqrt(d2);
          const rx = dx * invR;
          const ry = dy * invR;
          const rz = dz * invR;
          const gRad = rxG * rx + ryG * ry + rzG * rz;
          if (gRad < 0) {
            rxG -= gRad * rx;
            ryG -= gRad * ry;
            rzG -= gRad * rz;
            const gTan = Math.hypot(rxG, ryG, rzG);
            const push = Math.max(1e-3, 0.22 * gTan);
            rxG += push * rx;
            ryG += push * ry;
            rzG += push * rz;
          }
        }
      }
      return [rxG, ryG, rzG];
    };

    const fracUnitDir = (fx: number, fy: number, fz: number, outDir: Float64Array): number => {
      const dfx = (sampleEtaFrac(fx + epsFrac, fy, fz) - sampleEtaFrac(fx - epsFrac, fy, fz)) * inv2EpsFrac;
      const dfy = (sampleEtaFrac(fx, fy + epsFrac, fz) - sampleEtaFrac(fx, fy - epsFrac, fz)) * inv2EpsFrac;
      const dfz = (sampleEtaFrac(fx, fy, fz + epsFrac) - sampleEtaFrac(fx, fy, fz - epsFrac)) * inv2EpsFrac;
      let gx: number;
      let gy: number;
      let gz: number;
      if (isOrthoFast) {
        gx = dfx * invAxes.i00;
        gy = dfy * invAxes.i11;
        gz = dfz * invAxes.i22;
      } else {
        gx = invAxes.i00 * dfx + invAxes.i10 * dfy + invAxes.i20 * dfz;
        gy = invAxes.i01 * dfx + invAxes.i11 * dfy + invAxes.i21 * dfz;
        gz = invAxes.i02 * dfx + invAxes.i12 * dfy + invAxes.i22 * dfz;
      }
      if (nCores > 0) {
        const wx = ox + fx * ax[0] + fy * ay[0] + fz * az[0];
        const wy = oy + fx * ax[1] + fy * ay[1] + fz * az[1];
        const wz = oz + fx * ax[2] + fy * ay[2] + fz * az[2];
        [gx, gy, gz] = projectOutInwardCore(wx, wy, wz, gx, gy, gz);
      }
      const len = Math.hypot(gx, gy, gz);
      if (len < 1e-12) {
        outDir[0] = 0; outDir[1] = 0; outDir[2] = 0;
        return 0;
      }
      const ux = gx / len;
      const uy = gy / len;
      const uz = gz / len;
      if (isOrthoFast) {
        outDir[0] = ux * invAxes.i00;
        outDir[1] = uy * invAxes.i11;
        outDir[2] = uz * invAxes.i22;
      } else {
        outDir[0] = invAxes.i00 * ux + invAxes.i01 * uy + invAxes.i02 * uz;
        outDir[1] = invAxes.i10 * ux + invAxes.i11 * uy + invAxes.i12 * uz;
        outDir[2] = invAxes.i20 * ux + invAxes.i21 * uy + invAxes.i22 * uz;
      }
      return len;
    };

    const dir1 = new Float64Array(3);
    const dir2 = new Float64Array(3);
    const dir3 = new Float64Array(3);
    const dir4 = new Float64Array(3);

    const maxSteps = Math.max(40, Math.min(180, Math.ceil(4.2 / Math.max(1e-4, step))));

    const traceFromFrac = (
      sfx: number,
      sfy: number,
      sfz: number,
      budget: number,
    ): { captured: number; endFx: number; endFy: number; endFz: number; endVal: number } => {
      let fx = sfx;
      let fy = sfy;
      let fz = sfz;
      let prev = sampleEtaFrac(fx, fy, fz);
      let curStep = step;
      let halvings = 0;
      const maxHalvings = prev >= 0.22 ? 3 : 0;
      const gradStop = prev >= 0.22 ? 1e-4 : 8e-4;

      for (let s = 0; s < budget; s += 1) {
        if (prev >= 0.75) {
          const wx = ox + fx * ax[0] + fy * ay[0] + fz * az[0];
          const wy = oy + fx * ax[1] + fy * ay[1] + fz * az[1];
          const wz = oz + fx * ax[2] + fy * ay[2] + fz * az[2];
          for (let ai = 0; ai < nAtt; ai += 1) {
            const ddx = wx - attX[ai];
            const ddy = wy - attY[ai];
            const ddz = wz - attZ[ai];
            if (ddx * ddx + ddy * ddy + ddz * ddz <= attCapR2[ai]) {
              return { captured: ai, endFx: fx, endFy: fy, endFz: fz, endVal: prev };
            }
          }
        }

        const l1 = fracUnitDir(fx, fy, fz, dir1);
        if (l1 < gradStop) break;

        const fx2 = fx + 0.5 * curStep * dir1[0];
        const fy2 = fy + 0.5 * curStep * dir1[1];
        const fz2 = fz + 0.5 * curStep * dir1[2];
        if (fracUnitDir(fx2, fy2, fz2, dir2) < 1e-12) {
          dir2[0] = dir1[0]; dir2[1] = dir1[1]; dir2[2] = dir1[2];
        }

        const fx3 = fx + 0.5 * curStep * dir2[0];
        const fy3 = fy + 0.5 * curStep * dir2[1];
        const fz3 = fz + 0.5 * curStep * dir2[2];
        if (fracUnitDir(fx3, fy3, fz3, dir3) < 1e-12) {
          dir3[0] = dir2[0]; dir3[1] = dir2[1]; dir3[2] = dir2[2];
        }

        const fx4 = fx + curStep * dir3[0];
        const fy4 = fy + curStep * dir3[1];
        const fz4 = fz + curStep * dir3[2];
        if (fracUnitDir(fx4, fy4, fz4, dir4) < 1e-12) {
          dir4[0] = dir3[0]; dir4[1] = dir3[1]; dir4[2] = dir3[2];
        }

        const s6 = curStep / 6;
        const nfx = Math.max(0, Math.min(nxM, fx + s6 * (dir1[0] + 2 * dir2[0] + 2 * dir3[0] + dir4[0])));
        const nfy = Math.max(0, Math.min(nyM, fy + s6 * (dir1[1] + 2 * dir2[1] + 2 * dir3[1] + dir4[1])));
        const nfz = Math.max(0, Math.min(nzM, fz + s6 * (dir1[2] + 2 * dir2[2] + 2 * dir3[2] + dir4[2])));
        const vNext = sampleEtaFrac(nfx, nfy, nfz);
        if (vNext < prev - 1e-6) {
          if (halvings < maxHalvings) {
            curStep *= 0.5;
            halvings += 1;
            continue;
          }
          break;
        }
        fx = nfx;
        fy = nfy;
        fz = nfz;
        prev = vNext;
      }
      return { captured: -1, endFx: fx, endFy: fy, endFz: fz, endVal: prev };
    };

    for (let ix = 0; ix < nx; ix += 1) {
      const bx = ox + ix * ax[0];
      const by = oy + ix * ax[1];
      const bz = oz + ix * ax[2];
      const offX = ix * strideX;
      for (let iy = 0; iy < ny; iy += 1) {
        const cxW = bx + iy * ay[0];
        const cyW = by + iy * ay[1];
        const czW = bz + iy * ay[2];
        const offXY = offX + iy * strideY;
        for (let iz = 0; iz < nz; iz += 1) {
          const idx = offXY + iz;
          const v0 = data[idx];
          if (v0 < 0.03 || isCoreVoxel[idx]) continue;
          const curCls = out[idx];
          if (curCls !== ELF_BASIN_LONE && curCls !== ELF_BASIN_BOND) continue;

          const startWx = cxW + iz * az[0];
          const startWy = cyW + iz * az[1];
          const startWz = czW + iz * az[2];

          let captured = -1;
          let endX = 0;
          let endY = 0;
          let endZ = 0;
          let prev = v0;

          if (useFractionalCoords) {
            const res = traceFromFrac(ix, iy, iz, maxSteps);
            captured = res.captured;
            prev = res.endVal;
            endX = ox + res.endFx * ax[0] + res.endFy * ay[0] + res.endFz * az[0];
            endY = oy + res.endFx * ax[1] + res.endFy * ay[1] + res.endFz * az[1];
            endZ = oz + res.endFx * ax[2] + res.endFy * ay[2] + res.endFz * az[2];
          } else {
            let x = startWx;
            let y = startWy;
            let z = startWz;
            let curStep = step;
            let halvings = 0;
            const maxHalvings = v0 >= 0.22 ? 3 : 0;
            const gradStop = v0 >= 0.22 ? 1e-4 : 8e-4;
            for (let s = 0; s < maxSteps; s += 1) {
              if (prev >= 0.75) {
                for (let ai = 0; ai < nAtt; ai += 1) {
                  const ddx = x - attX[ai];
                  const ddy = y - attY[ai];
                  const ddz = z - attZ[ai];
                  if (ddx * ddx + ddy * ddy + ddz * ddz <= attCapR2[ai]) {
                    captured = ai;
                    break;
                  }
                }
                if (captured >= 0) break;
              }
              const g1x = (sampleEtaWorld(x + epsWorld, y, z) - sampleEtaWorld(x - epsWorld, y, z)) * inv2EpsWorld;
              const g1y = (sampleEtaWorld(x, y + epsWorld, z) - sampleEtaWorld(x, y - epsWorld, z)) * inv2EpsWorld;
              const g1z = (sampleEtaWorld(x, y, z + epsWorld) - sampleEtaWorld(x, y, z - epsWorld)) * inv2EpsWorld;
              const l1 = Math.hypot(g1x, g1y, g1z);
              if (l1 < gradStop) break;
              const d1x = g1x / l1;
              const d1y = g1y / l1;
              const d1z = g1z / l1;

              const x2 = x + 0.5 * curStep * d1x;
              const y2 = y + 0.5 * curStep * d1y;
              const z2 = z + 0.5 * curStep * d1z;
              const g2x = (sampleEtaWorld(x2 + epsWorld, y2, z2) - sampleEtaWorld(x2 - epsWorld, y2, z2)) * inv2EpsWorld;
              const g2y = (sampleEtaWorld(x2, y2 + epsWorld, z2) - sampleEtaWorld(x2, y2 - epsWorld, z2)) * inv2EpsWorld;
              const g2z = (sampleEtaWorld(x2, y2, z2 + epsWorld) - sampleEtaWorld(x2, y2, z2 - epsWorld)) * inv2EpsWorld;
              const l2 = Math.hypot(g2x, g2y, g2z) || 1;
              const d2x = g2x / l2;
              const d2y = g2y / l2;
              const d2z = g2z / l2;

              const x3 = x + 0.5 * curStep * d2x;
              const y3 = y + 0.5 * curStep * d2y;
              const z3 = z + 0.5 * curStep * d2z;
              const g3x = (sampleEtaWorld(x3 + epsWorld, y3, z3) - sampleEtaWorld(x3 - epsWorld, y3, z3)) * inv2EpsWorld;
              const g3y = (sampleEtaWorld(x3, y3 + epsWorld, z3) - sampleEtaWorld(x3, y3 - epsWorld, z3)) * inv2EpsWorld;
              const g3z = (sampleEtaWorld(x3, y3, z3 + epsWorld) - sampleEtaWorld(x3, y3, z3 - epsWorld)) * inv2EpsWorld;
              const l3 = Math.hypot(g3x, g3y, g3z) || 1;
              const d3x = g3x / l3;
              const d3y = g3y / l3;
              const d3z = g3z / l3;

              const x4 = x + curStep * d3x;
              const y4 = y + curStep * d3y;
              const z4 = z + curStep * d3z;
              const g4x = (sampleEtaWorld(x4 + epsWorld, y4, z4) - sampleEtaWorld(x4 - epsWorld, y4, z4)) * inv2EpsWorld;
              const g4y = (sampleEtaWorld(x4, y4 + epsWorld, z4) - sampleEtaWorld(x4, y4 - epsWorld, z4)) * inv2EpsWorld;
              const g4z = (sampleEtaWorld(x4, y4, z4 + epsWorld) - sampleEtaWorld(x4, y4, z4 - epsWorld)) * inv2EpsWorld;
              const l4 = Math.hypot(g4x, g4y, g4z) || 1;
              const d4x = g4x / l4;
              const d4y = g4y / l4;
              const d4z = g4z / l4;

              const nxPos = x + (curStep / 6) * (d1x + 2 * d2x + 2 * d3x + d4x);
              const nyPos = y + (curStep / 6) * (d1y + 2 * d2y + 2 * d3y + d4y);
              const nzPos = z + (curStep / 6) * (d1z + 2 * d2z + 2 * d3z + d4z);
              const vNext = sampleEtaWorld(nxPos, nyPos, nzPos);
              if (vNext < prev - 1e-6) {
                if (halvings < maxHalvings) {
                  curStep *= 0.5;
                  halvings += 1;
                  continue;
                }
                break;
              }
              x = nxPos;
              y = nyPos;
              z = nzPos;
              prev = vNext;
            }
            endX = x;
            endY = y;
            endZ = z;
          }

          if (captured >= 0) {
            parent[idx] = attR[captured];
            out[idx] = attC[captured];
          } else if (prev >= 0.45) {
            let bestA = -1;
            let bestD2 = Infinity;
            for (let ai = 0; ai < nAtt; ai += 1) {
              const ddx = endX - attX[ai];
              const ddy = endY - attY[ai];
              const ddz = endZ - attZ[ai];
              const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
              attD2Buf[ai] = d2;
              if (d2 < bestD2) {
                bestD2 = d2;
                bestA = ai;
              }
            }
            if (bestA >= 0) {
              parent[idx] = attR[bestA];
              out[idx] = attC[bestA];
              if (tieSplitEps > 0) {
                let tieCount = 0;
                const thresh = bestD2 + tieSplitEps;
                for (let ai = 0; ai < nAtt; ai += 1) {
                  if (attD2Buf[ai] <= thresh) tieCount += 1;
                }
                if (tieCount > 1) {
                  const w = 1 / tieCount;
                  const entries: Array<{ root: number; cls: number; weight: number }> = [];
                  for (let ai = 0; ai < nAtt; ai += 1) {
                    if (attD2Buf[ai] <= thresh) {
                      entries.push({ root: attR[ai], cls: attC[ai], weight: w });
                    }
                  }
                  tieMap.set(idx, entries);
                }
              }
            }
          }
        }
      }
    }
    // Sub-voxel (3x3x3) density-weighted quadrature on high-density valence–valence separatrix voxels:
    // eliminates O(h) staircase quantization when high-density voxel centers near heavy cores
    // shift across the zero-flux separatrix under even/odd grid parity or SO(3) molecular rotations.
    const sepRho = options?.voxelDensityForSeparatrix;
    const evalSubRho = options?.evalSubVoxelRhoAng;
    if (sepRho && sepRho.length === total && useFractionalCoords) {
      const dVBohr = cubeVoxelVolumeBohr3(cube);
      const minSepCharge = 2.5e-4;
      const subOff = [-1 / 3, 0, 1 / 3];
      const subWeights = new Float64Array(nAtt);

      const resolveSubPoint = (sfx: number, sfy: number, sfz: number): number => {
        const res = traceFromFrac(sfx, sfy, sfz, maxSteps);
        if (res.captured >= 0) return res.captured;
        if (res.endVal < 0.35) return -1;
        const ex = ox + res.endFx * ax[0] + res.endFy * ay[0] + res.endFz * az[0];
        const ey = oy + res.endFx * ax[1] + res.endFy * ay[1] + res.endFz * az[1];
        const ez = oz + res.endFx * ax[2] + res.endFy * ay[2] + res.endFz * az[2];
        let bestA = -1;
        let bestD2 = Infinity;
        for (let ai = 0; ai < nAtt; ai += 1) {
          const d2 = (ex - attX[ai]) ** 2 + (ey - attY[ai]) ** 2 + (ez - attZ[ai]) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestA = ai;
          }
        }
        return bestA;
      };

      const sepVoxels: Array<[number, number, number, number]> = [];
      for (let ix = 0; ix < nx; ix += 1) {
        const offX = ix * strideX;
        for (let iy = 0; iy < ny; iy += 1) {
          const offXY = offX + iy * strideY;
          for (let iz = 0; iz < nz; iz += 1) {
            const idx = offXY + iz;
            const cls = out[idx];
            if (cls !== ELF_BASIN_LONE && cls !== ELF_BASIN_BOND) continue;
            if (sepRho[idx] * dVBohr < minSepCharge) continue;
            const myRoot = parent[idx];
            let straddles = tieMap.has(idx);
            if (!straddles) {
              for (let k = 0; k < nNb; k += 1) {
                const jx = ix + nbDx[k];
                if (jx < 0 || jx >= nx) continue;
                const jy = iy + nbDy[k];
                if (jy < 0 || jy >= ny) continue;
                const jz = iz + nbDz[k];
                if (jz < 0 || jz >= nz) continue;
                const nbIdx = jx * strideX + jy * strideY + jz;
                const nbCls = out[nbIdx];
                if ((nbCls === ELF_BASIN_LONE || nbCls === ELF_BASIN_BOND) && parent[nbIdx] !== myRoot) {
                  straddles = true;
                  break;
                }
              }
            }
            if (straddles) sepVoxels.push([ix, iy, iz, idx]);
          }
        }
      }

      for (let vi = 0; vi < sepVoxels.length; vi += 1) {
        const [ix, iy, iz, idx] = sepVoxels[vi];
        subWeights.fill(0);
        let wSum = 0;
        for (let sx = 0; sx < 3; sx += 1) {
          const sfx = ix + subOff[sx];
          if (sfx < 0 || sfx > nxM) continue;
          for (let sy = 0; sy < 3; sy += 1) {
            const sfy = iy + subOff[sy];
            if (sfy < 0 || sfy > nyM) continue;
            for (let sz = 0; sz < 3; sz += 1) {
              const sfz = iz + subOff[sz];
              if (sfz < 0 || sfz > nzM) continue;
              const wx = ox + sfx * ax[0] + sfy * ay[0] + sfz * az[0];
              const wy = oy + sfx * ax[1] + sfy * ay[1] + sfz * az[1];
              const wz = oz + sfx * ax[2] + sfy * ay[2] + sfz * az[2];
              let insideCore = false;
              for (let ci = 0; ci < nCores; ci += 1) {
                const c = activeCores[ci];
                const d2 = (wx - c.x) ** 2 + (wy - c.y) ** 2 + (wz - c.z) ** 2;
                if (d2 <= c.coreR2) {
                  insideCore = true;
                  break;
                }
              }
              if (insideCore) continue;
              const ai = resolveSubPoint(sfx, sfy, sfz);
              if (ai < 0) continue;
              const w = evalSubRho ? Math.max(0, evalSubRho(wx, wy, wz)) : 1;
              if (w > 0) {
                subWeights[ai] += w;
                wSum += w;
              }
            }
          }
        }
        if (wSum > 0) {
          let bestA = -1;
          let bestW = -1;
          let nonZero = 0;
          for (let ai = 0; ai < nAtt; ai += 1) {
            if (subWeights[ai] > 0) {
              nonZero += 1;
              if (subWeights[ai] > bestW) {
                bestW = subWeights[ai];
                bestA = ai;
              }
            }
          }
          if (bestA >= 0) {
            parent[idx] = attR[bestA];
            out[idx] = attC[bestA];
            if (nonZero > 1) {
              const invW = 1 / wSum;
              const entries: Array<{ root: number; cls: number; weight: number }> = [];
              for (let ai = 0; ai < nAtt; ai += 1) {
                if (subWeights[ai] > 0) {
                  entries.push({ root: attR[ai], cls: attC[ai], weight: subWeights[ai] * invW });
                }
              }
              tieMap.set(idx, entries);
            } else {
              tieMap.delete(idx);
            }
          }
        }
      }
    }

    if (tieMap.size > 0) tieWeights = tieMap;
  }

  let loneAttractors = 0;
  let bondAttractors = 0;
  for (const root of mergedRoots) {
    if (data[root] < 0.35) continue;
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
    coreRadii,
    coreOwners,
    tieWeights,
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
  const basins = buildIndividualElfBasins(atoms, elfCube, elfBasinData, densityData, rootIds);
  let coreCount = 0;
  let loneCount = 0;
  let bondCount = 0;
  let coreE = 0;
  let loneE = 0;
  let bondE = 0;
  for (const b of basins) {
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
  summary.core = { count: coreCount, electrons: coreE };
  summary.lone = { count: loneCount, electrons: loneE };
  summary.bond = { count: bondCount, electrons: bondE };
  summary.assignedElectrons = coreE + loneE + bondE;
  summary.unassignedElectrons = Math.max(0, summary.totalElectrons - summary.assignedElectrons);
  summary.basins = basins;
  return summary;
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
