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

function sampleCubeTrilinear(
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
  px: number,
  py: number,
  pz: number,
): number {
  const { nx, ny, nz, origin, ax, ay, az, data } = cube;
  const fx = (px - origin[0]) / (ax[0] || 1);
  const fy = (py - origin[1]) / (ay[1] || 1);
  const fz = (pz - origin[2]) / (az[2] || 1);
  if (fx < 0 || fy < 0 || fz < 0 || fx > nx - 1 || fy > ny - 1 || fz > nz - 1) return 0;
  const x0 = Math.min(nx - 2, Math.max(0, Math.floor(fx)));
  const y0 = Math.min(ny - 2, Math.max(0, Math.floor(fy)));
  const z0 = Math.min(nz - 2, Math.max(0, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - x0));
  const ty = Math.min(1, Math.max(0, fy - y0));
  const tz = Math.min(1, Math.max(0, fz - z0));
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
  const isOrthoGrid =
    Math.abs(cube.ax[1]) < 1e-6 &&
    Math.abs(cube.ax[2]) < 1e-6 &&
    Math.abs(cube.ay[0]) < 1e-6 &&
    Math.abs(cube.ay[2]) < 1e-6 &&
    Math.abs(cube.az[0]) < 1e-6 &&
    Math.abs(cube.az[1]) < 1e-6;
  const canDetectFineMin = isOrthoGrid && gridStepAng > 1e-4 && gridStepAng <= 0.14;
  const rays: Array<[number, number, number]> = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ];

  return atoms.map((a) => {
    const zNum = getElement(a.element).z;
    const physR = elfCoreRadiusAng(zNum, a.effectiveZ);
    if (physR <= 0) return 0;
    if (!canDetectFineMin) return Math.max(physR, minCoreR);

    const rLo = Math.max(minCoreR, 0.45 * physR);
    const rHi = 1.55 * physR;
    const dr = Math.max(0.015, 0.35 * gridStepAng);
    const nSteps = Math.max(6, Math.round((rHi - rLo) / dr));
    const radii = new Float64Array(nSteps + 1);
    const profile = new Float64Array(nSteps + 1);

    for (let s = 0; s <= nSteps; s += 1) {
      const r = rLo + (s / nSteps) * (rHi - rLo);
      radii[s] = r;
      let avg = 0;
      for (let d = 0; d < 6; d += 1) {
        avg += sampleCubeTrilinear(
          cube,
          a.x + r * rays[d][0],
          a.y + r * rays[d][1],
          a.z + r * rays[d][2],
        );
      }
      profile[s] = avg / 6;
    }

    let bestR = physR;
    // Prioritize the outermost core–valence radial valley (for Period 3+ atoms with
    // multiple core shells, inner core–core troughs can be deeper than the outer core–valence minimum).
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

export function buildBondSegments(atoms: Atom[], minCoreR = 0, customCoreRadii?: readonly number[]): {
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
    const hasH = seg.aIsH || seg.bIsH;
    const tMin = seg.aIsH ? -0.65 : hasH ? 0.15 : 0.2;
    const tMax = seg.bIsH ? 1.65 : hasH ? 0.85 : 0.8;
    if (t < tMin || t > tMax) continue;
    const qx = rx - t * seg.vx;
    const qy = ry - t * seg.vy;
    const qz = rz - t * seg.vz;
    const perp2 = qx * qx + qy * qy + qz * qz;
    // Tighter perpendicular cylinder for heavy-heavy bonds prevents polar/hypervalent lone pairs
    // (e.g. equatorial V(Cl) in ClF3 or F lone-pair shells in SF6) from misclassifying as bond attractors.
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
    totalVoxels: number;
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
        if (code === ELF_BASIN_CORE) {
          kind = 'core';
          const rid = rootIds && rootIds[idx] >= 0 ? rootIds[idx] : -1;
          if (rid >= 0) {
            key = `core:root:${rid}`;
          } else {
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
          }
        } else {
          kind = code === ELF_BASIN_LONE ? 'lone' : 'bond';
          const rid = rootIds && rootIds[idx] >= 0 ? rootIds[idx] : -1;
          key = `${kind}:${rid}`;
        }

        let acc = map.get(key);
        if (!acc) {
          acc = { kind, electrons: 0, voxels: 0, totalVoxels: 0, peakElf: -1, peakPos: [px, py, pz] };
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

  const kept: Array<[string, Acc]> = [];
  const dropped: Array<[string, Acc]> = [];
  for (const entry of map.entries()) {
    const [, acc] = entry;
    if (acc.electrons >= 0.08 || acc.peakElf >= 0.65) kept.push(entry);
    else dropped.push(entry);
  }

  // Fold negligible sub-threshold fragments into the nearest kept basin of the same class
  // so sum(summary.basins.electrons) remains coherent with class totals in integrateElfBasinPopulations.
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
    const label = buildSynapticLabel(acc.kind, acc.peakPos, atoms, bonds, atomPairs);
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
  tieWeights?: ElfBasinTieWeights;
} {
  const useFractionalCoords = options?.useFractionalCoords ?? true;
  const tieSplitEps = options?.tieSplitEps ?? 1e-4;
  const { nx, ny, nz, origin, ax, ay, az, data } = cube;
  const total = nx * ny * nz;
  const out = new Uint8Array(total);
  const emptyRoots = new Int32Array(total);
  emptyRoots.fill(-1);
  if (total === 0) {
    return { basins: out, counts: { core: 0, lone: 0, bond: 0 }, roots: emptyRoots, coreRadii: [] };
  }
  const gridStepAng = Math.min(
    Math.hypot(ax[0], ax[1], ax[2]),
    Math.hypot(ay[0], ay[1], ay[2]),
    Math.hypot(az[0], az[1], az[2]),
  );
  const coreRadii = customCoreRadii
    ? [...customCoreRadii]
    : detectRadialCoreRadiiAng(atoms, cube, gridStepAng);
  const { atomInfo, bonds } = buildBondSegments(atoms, 0.55 * gridStepAng, coreRadii);
  let coreAtomCount = 0;
  for (let i = 0; i < atomInfo.length; i += 1) {
    if (atomInfo[i].coreR2 > 0) coreAtomCount += 1;
  }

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
        for (let ai = 0; ai < atomInfo.length; ai += 1) {
          const a = atomInfo[ai];
          if (a.coreR2 <= 0) continue;
          const dx = px - a.x;
          const dy = py - a.y;
          const dz = pz - a.z;
          if (dx * dx + dy * dy + dz * dz <= a.coreR2) {
            isCoreVoxel[idx] = 1;
            out[idx] = ELF_BASIN_CORE;
            atomHasCoreVoxel[ai] = 1;
            break;
          }
        }
      }
    }
  }
  coreAtomCount = 0;
  for (let ai = 0; ai < atomInfo.length; ai += 1) {
    if (atomHasCoreVoxel[ai]) coreAtomCount += 1;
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
      cls = classifyPointSynaptic(px, py, pz, atomInfo, bonds);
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
        const t = Math.max(0, Math.min(1, (rx * seg.vx + ry * seg.vy + rz * seg.vz) * seg.invLen2));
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

    // Well-separated lone-pair attractors on the same heavy atom (e.g. H2O V(O1)
    // ~1.0 A apart with Δη ≈ 0.019) are genuine topological domains, not grid jitter.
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

  // Build merged valence attractor centroids (averages even-grid symmetric split peaks,
  // while preserving the highest-ELF canonical peak for toroidal/ring basins whose
  // geometric centroid falls into an empty/low-ELF hole on the symmetry axis).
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
    if (data[canon] < 0.5) continue;
    const cls = attractorClass.get(canon);
    if (cls !== ELF_BASIN_LONE && cls !== ELF_BASIN_BOND) continue;
    const pos = rootPos.get(origRoot)!;
    const list = rootMembers.get(canon);
    if (list) list.push({ root: origRoot, pos });
    else rootMembers.set(canon, [{ root: origRoot, pos }]);
  }
  const isOrthoForCentroid =
    Math.abs(ax[1]) < 1e-6 &&
    Math.abs(ax[2]) < 1e-6 &&
    Math.abs(ay[0]) < 1e-6 &&
    Math.abs(ay[2]) < 1e-6 &&
    Math.abs(az[0]) < 1e-6 &&
    Math.abs(az[1]) < 1e-6 &&
    Math.abs(ax[0]) > 1e-9 &&
    Math.abs(ay[1]) > 1e-9 &&
    Math.abs(az[2]) > 1e-9;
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
    if (members.length > 1 && isOrthoForCentroid) {
      const ixC = Math.round((cx - origin[0]) / ax[0]);
      const iyC = Math.round((cy - origin[1]) / ay[1]);
      const izC = Math.round((cz - origin[2]) / az[2]);
      if (ixC >= 0 && ixC < nx && iyC >= 0 && iyC < ny && izC >= 0 && izC < nz) {
        const centroidElf = data[ixC * strideX + iyC * strideY + izC];
        if (centroidElf < data[root] - 0.08) {
          const canonPos = rootPos.get(root)!;
          cx = canonPos[0];
          cy = canonPos[1];
          cz = canonPos[2];
        }
      }
    }
    mergedValenceRoots.push({
      root,
      cls: attractorClass.get(root)!,
      x: cx,
      y: cy,
      z: cz,
    });
  }

  // Refine discrete 26-neighbor watershed assignments using trilinear RK4 gradient ascent
  // on orthogonal grids. Eliminates grid-aligned tie-break bias (e.g. CH4 Td (100) planes)
  // while keeping fast watershed attractor discovery and union-find saddle merging.
  const isOrthoGrid =
    Math.abs(ax[1]) < 1e-6 &&
    Math.abs(ax[2]) < 1e-6 &&
    Math.abs(ay[0]) < 1e-6 &&
    Math.abs(ay[2]) < 1e-6 &&
    Math.abs(az[0]) < 1e-6 &&
    Math.abs(az[1]) < 1e-6;

  let tieWeights: ElfBasinTieWeights | undefined;

  if (isOrthoGrid && mergedValenceRoots.length >= 2 && nx >= 4 && ny >= 4 && nz >= 4) {
    // Note: fractional-index RK4 below assumes an orthogonal, uniformly spaced grid.
    // Non-Cartesian axis vectors would require an explicit fractional <-> physical transform.
    const ox = origin[0];
    const oy = origin[1];
    const oz = origin[2];
    const dxG = ax[0];
    const dyG = ay[1];
    const dzG = az[2];
    const invDx = 1 / dxG;
    const invDy = 1 / dyG;
    const invDz = 1 / dzG;
    const nxM = nx - 1.0001;
    const nyM = ny - 1.0001;
    const nzM = nz - 1.0001;
    const step = 0.45 * gridStepAng;
    const eps = 0.25 * gridStepAng;
    const inv2Eps = 1 / (2 * eps);
    const epsFx = eps * invDx;
    const epsFy = eps * invDy;
    const epsFz = eps * invDz;
    const stepFx = step * invDx;
    const stepFy = step * invDy;
    const stepFz = step * invDz;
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
      attFx[ai] = (attX[ai] - ox) * invDx;
      attFy[ai] = (attY[ai] - oy) * invDy;
      attFz[ai] = (attZ[ai] - oz) * invDz;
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

    const sampleEta = (px: number, py: number, pz: number): number =>
      sampleEtaFrac((px - ox) * invDx, (py - oy) * invDy, (pz - oz) * invDz);

    // Scale RK4 step budget with grid spacing so outer valence tails (>= 3.2 Å)
    // converge reliably on both coarse and fine grids without premature stall.
    const maxSteps = Math.max(36, Math.min(180, Math.ceil(3.2 / Math.max(1e-4, step))));
    for (let ix = 1; ix < nx - 1; ix += 1) {
      const baseX = ox + ix * dxG;
      const offX = ix * strideX;
      for (let iy = 1; iy < ny - 1; iy += 1) {
        const baseY = oy + iy * dyG;
        const offXY = offX + iy * strideY;
        for (let iz = 1; iz < nz - 1; iz += 1) {
          const idx = offXY + iz;
          const v0 = data[idx];
          if (v0 < 0.03 || isCoreVoxel[idx]) continue;
          const curCls = out[idx];
          if (curCls !== ELF_BASIN_LONE && curCls !== ELF_BASIN_BOND) continue;

          let prev = v0;
          let captured = -1;
          let endX = 0;
          let endY = 0;
          let endZ = 0;
          let endFx = 0;
          let endFy = 0;
          let endFz = 0;

          if (useFractionalCoords) {
            // Integrate directly in fractional grid-index coordinates (fx, fy, fz) so symmetric
            // voxels never suffer origin+i*dx cancellation or Math.floor cell-boundary jumps.
            let fx = ix;
            let fy = iy;
            let fz = iz;
            for (let s = 0; s < maxSteps; s += 1) {
              if (prev >= 0.8) {
                for (let ai = 0; ai < nAtt; ai += 1) {
                  const ddx = (fx - attFx[ai]) * dxG;
                  const ddy = (fy - attFy[ai]) * dyG;
                  const ddz = (fz - attFz[ai]) * dzG;
                  if (ddx * ddx + ddy * ddy + ddz * ddz <= attCapR2[ai]) {
                    captured = ai;
                    break;
                  }
                }
                if (captured >= 0) break;
              }
              const g1x = (sampleEtaFrac(fx + epsFx, fy, fz) - sampleEtaFrac(fx - epsFx, fy, fz)) * inv2Eps;
              const g1y = (sampleEtaFrac(fx, fy + epsFy, fz) - sampleEtaFrac(fx, fy - epsFy, fz)) * inv2Eps;
              const g1z = (sampleEtaFrac(fx, fy, fz + epsFz) - sampleEtaFrac(fx, fy, fz - epsFz)) * inv2Eps;
              const l1 = Math.hypot(g1x, g1y, g1z);
              if (l1 < 1e-3) break;
              const d1x = g1x / l1;
              const d1y = g1y / l1;
              const d1z = g1z / l1;

              const fx2 = fx + 0.5 * stepFx * d1x;
              const fy2 = fy + 0.5 * stepFy * d1y;
              const fz2 = fz + 0.5 * stepFz * d1z;
              const g2x = (sampleEtaFrac(fx2 + epsFx, fy2, fz2) - sampleEtaFrac(fx2 - epsFx, fy2, fz2)) * inv2Eps;
              const g2y = (sampleEtaFrac(fx2, fy2 + epsFy, fz2) - sampleEtaFrac(fx2, fy2 - epsFy, fz2)) * inv2Eps;
              const g2z = (sampleEtaFrac(fx2, fy2, fz2 + epsFz) - sampleEtaFrac(fx2, fy2, fz2 - epsFz)) * inv2Eps;
              const l2 = Math.hypot(g2x, g2y, g2z) || 1;
              const d2x = g2x / l2;
              const d2y = g2y / l2;
              const d2z = g2z / l2;

              const fx3 = fx + 0.5 * stepFx * d2x;
              const fy3 = fy + 0.5 * stepFy * d2y;
              const fz3 = fz + 0.5 * stepFz * d2z;
              const g3x = (sampleEtaFrac(fx3 + epsFx, fy3, fz3) - sampleEtaFrac(fx3 - epsFx, fy3, fz3)) * inv2Eps;
              const g3y = (sampleEtaFrac(fx3, fy3 + epsFy, fz3) - sampleEtaFrac(fx3, fy3 - epsFy, fz3)) * inv2Eps;
              const g3z = (sampleEtaFrac(fx3, fy3, fz3 + epsFz) - sampleEtaFrac(fx3, fy3, fz3 - epsFz)) * inv2Eps;
              const l3 = Math.hypot(g3x, g3y, g3z) || 1;
              const d3x = g3x / l3;
              const d3y = g3y / l3;
              const d3z = g3z / l3;

              const fx4 = fx + stepFx * d3x;
              const fy4 = fy + stepFy * d3y;
              const fz4 = fz + stepFz * d3z;
              const g4x = (sampleEtaFrac(fx4 + epsFx, fy4, fz4) - sampleEtaFrac(fx4 - epsFx, fy4, fz4)) * inv2Eps;
              const g4y = (sampleEtaFrac(fx4, fy4 + epsFy, fz4) - sampleEtaFrac(fx4, fy4 - epsFy, fz4)) * inv2Eps;
              const g4z = (sampleEtaFrac(fx4, fy4, fz4 + epsFz) - sampleEtaFrac(fx4, fy4, fz4 - epsFz)) * inv2Eps;
              const l4 = Math.hypot(g4x, g4y, g4z) || 1;
              const d4x = g4x / l4;
              const d4y = g4y / l4;
              const d4z = g4z / l4;

              const nfx = fx + (stepFx / 6) * (d1x + 2 * d2x + 2 * d3x + d4x);
              const nfy = fy + (stepFy / 6) * (d1y + 2 * d2y + 2 * d3y + d4y);
              const nfz = fz + (stepFz / 6) * (d1z + 2 * d2z + 2 * d3z + d4z);
              const vNext = sampleEtaFrac(nfx, nfy, nfz);
              if (vNext < prev - 1e-5) break;
              fx = nfx;
              fy = nfy;
              fz = nfz;
              prev = vNext;
            }
            endFx = fx;
            endFy = fy;
            endFz = fz;
          } else {
            let x = baseX;
            let y = baseY;
            let z = oz + iz * dzG;
            for (let s = 0; s < maxSteps; s += 1) {
              if (prev >= 0.8) {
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
              const g1x = (sampleEta(x + eps, y, z) - sampleEta(x - eps, y, z)) * inv2Eps;
              const g1y = (sampleEta(x, y + eps, z) - sampleEta(x, y - eps, z)) * inv2Eps;
              const g1z = (sampleEta(x, y, z + eps) - sampleEta(x, y, z - eps)) * inv2Eps;
              const l1 = Math.hypot(g1x, g1y, g1z);
              if (l1 < 1e-3) break;
              const d1x = g1x / l1;
              const d1y = g1y / l1;
              const d1z = g1z / l1;

              const x2 = x + 0.5 * step * d1x;
              const y2 = y + 0.5 * step * d1y;
              const z2 = z + 0.5 * step * d1z;
              const g2x = (sampleEta(x2 + eps, y2, z2) - sampleEta(x2 - eps, y2, z2)) * inv2Eps;
              const g2y = (sampleEta(x2, y2 + eps, z2) - sampleEta(x2, y2 - eps, z2)) * inv2Eps;
              const g2z = (sampleEta(x2, y2, z2 + eps) - sampleEta(x2, y2, z2 - eps)) * inv2Eps;
              const l2 = Math.hypot(g2x, g2y, g2z) || 1;
              const d2x = g2x / l2;
              const d2y = g2y / l2;
              const d2z = g2z / l2;

              const x3 = x + 0.5 * step * d2x;
              const y3 = y + 0.5 * step * d2y;
              const z3 = z + 0.5 * step * d2z;
              const g3x = (sampleEta(x3 + eps, y3, z3) - sampleEta(x3 - eps, y3, z3)) * inv2Eps;
              const g3y = (sampleEta(x3, y3 + eps, z3) - sampleEta(x3, y3 - eps, z3)) * inv2Eps;
              const g3z = (sampleEta(x3, y3, z3 + eps) - sampleEta(x3, y3, z3 - eps)) * inv2Eps;
              const l3 = Math.hypot(g3x, g3y, g3z) || 1;
              const d3x = g3x / l3;
              const d3y = g3y / l3;
              const d3z = g3z / l3;

              const x4 = x + step * d3x;
              const y4 = y + step * d3y;
              const z4 = z + step * d3z;
              const g4x = (sampleEta(x4 + eps, y4, z4) - sampleEta(x4 - eps, y4, z4)) * inv2Eps;
              const g4y = (sampleEta(x4, y4 + eps, z4) - sampleEta(x4, y4 - eps, z4)) * inv2Eps;
              const g4z = (sampleEta(x4, y4, z4 + eps) - sampleEta(x4, y4, z4 - eps)) * inv2Eps;
              const l4 = Math.hypot(g4x, g4y, g4z) || 1;
              const d4x = g4x / l4;
              const d4y = g4y / l4;
              const d4z = g4z / l4;

              const nxPos = x + (step / 6) * (d1x + 2 * d2x + 2 * d3x + d4x);
              const nyPos = y + (step / 6) * (d1y + 2 * d2y + 2 * d3y + d4y);
              const nzPos = z + (step / 6) * (d1z + 2 * d2z + 2 * d3z + d4z);
              const vNext = sampleEta(nxPos, nyPos, nzPos);
              if (vNext < prev - 1e-5) break;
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
              const ddx = useFractionalCoords ? (endFx - attFx[ai]) * dxG : endX - attX[ai];
              const ddy = useFractionalCoords ? (endFy - attFy[ai]) * dyG : endY - attY[ai];
              const ddz = useFractionalCoords ? (endFz - attFz[ai]) * dzG : endZ - attZ[ai];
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
              // Numerical tie-resolution policy on ambiguous saddle ridges (does not affect
              // early attractor captures and preserves total electron count exactly).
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
    if (tieMap.size > 0) tieWeights = tieMap;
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
    coreRadii,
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
