import type { Atom, CubeVolume, Vec3 } from '../types';

export interface ThreeAtomSlicePlane {
  p00: Vec3;
  p10: Vec3;
  p11: Vec3;
  p01: Vec3;
  center: Vec3;
  uVec: Vec3;
  vVec: Vec3;
  nVec: Vec3;
  nShift: number;
  atomIndices: [number, number] | [number, number, number];
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-12) return [1, 0, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Resolves 3 valid distinct atom indices for a molecular plane slice.
 */
export function resolveThreeAtomIndices(
  atoms: readonly Atom[],
  requested?: readonly number[],
): [number, number, number] | null {
  if (atoms.length < 3) return null;
  const picked: number[] = [];
  if (requested) {
    for (const idx of requested) {
      const i = Math.trunc(idx);
      if (i >= 0 && i < atoms.length && !picked.includes(i)) {
        picked.push(i);
        if (picked.length === 3) break;
      }
    }
  }
  for (let i = 0; i < atoms.length && picked.length < 3; i += 1) {
    if (!picked.includes(i)) picked.push(i);
  }
  if (picked.length < 3) return null;
  return [picked[0], picked[1], picked[2]];
}

/**
 * Builds an orthonormal 2D slice quad passing through 3 chosen atoms (or along the
 * internuclear axis for diatomic molecules) at offset = 0.5, spanning the full
 * projected extent of the volumetric cube.
 */
export function computeThreeAtomPlaneSlice(
  atoms: readonly Atom[],
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az'>,
  requestedAtoms?: readonly number[],
  offset = 0.5,
): ThreeAtomSlicePlane | null {
  if (atoms.length < 2) return null;

  let atomIndices: [number, number] | [number, number, number];
  let center: Vec3;
  let uVec: Vec3;
  let rawN: Vec3;

  if (atoms.length === 2) {
    const picked: number[] = [];
    if (requestedAtoms) {
      for (const idx of requestedAtoms) {
        const i = Math.trunc(idx);
        if (i >= 0 && i < atoms.length && !picked.includes(i)) {
          picked.push(i);
          if (picked.length === 2) break;
        }
      }
    }
    for (let i = 0; i < atoms.length && picked.length < 2; i += 1) {
      if (!picked.includes(i)) picked.push(i);
    }
    atomIndices = [picked[0], picked[1]];
    const a = atoms[atomIndices[0]];
    const b = atoms[atomIndices[1]];
    center = [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
    const ab: Vec3 = [b.x - a.x, b.y - a.y, b.z - a.z];
    const abLen = Math.hypot(ab[0], ab[1], ab[2]);
    uVec = abLen > 1e-6 ? [ab[0] / abLen, ab[1] / abLen, ab[2] / abLen] : [1, 0, 0];
    const helper: Vec3 = Math.abs(uVec[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
    rawN = cross3(uVec, helper);
  } else {
    const three = resolveThreeAtomIndices(atoms, requestedAtoms);
    if (!three) return null;
    atomIndices = three;

    const a = atoms[atomIndices[0]];
    const b = atoms[atomIndices[1]];
    const c = atoms[atomIndices[2]];

    center = [
      (a.x + b.x + c.x) / 3,
      (a.y + b.y + c.y) / 3,
      (a.z + b.z + c.z) / 3,
    ];
    const ab: Vec3 = [b.x - a.x, b.y - a.y, b.z - a.z];
    const ac: Vec3 = [c.x - a.x, c.y - a.y, c.z - a.z];

    const abLen = Math.hypot(ab[0], ab[1], ab[2]);
    uVec = abLen > 1e-6 ? [ab[0] / abLen, ab[1] / abLen, ab[2] / abLen] : [1, 0, 0];

    rawN = cross3(ab, ac);
    if (Math.hypot(rawN[0], rawN[1], rawN[2]) < 1e-5) {
      // Collinear fallback: pick an axis least aligned with uVec
      const helper: Vec3 = Math.abs(uVec[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
      rawN = cross3(uVec, helper);
    }
  }
  const nVec = normalize3(rawN);
  const vVec = normalize3(cross3(nVec, uVec));

  const { nx, ny, nz, origin, ax, ay, az } = cube;
  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  let nMin = Infinity;
  let nMax = -Infinity;

  for (let ix = 0; ix <= 1; ix += 1) {
    const sx = ix * (nx - 1);
    for (let iy = 0; iy <= 1; iy += 1) {
      const sy = iy * (ny - 1);
      for (let iz = 0; iz <= 1; iz += 1) {
        const sz = iz * (nz - 1);
        const rel: Vec3 = [
          origin[0] + sx * ax[0] + sy * ay[0] + sz * az[0] - center[0],
          origin[1] + sx * ax[1] + sy * ay[1] + sz * az[1] - center[1],
          origin[2] + sx * ax[2] + sy * ay[2] + sz * az[2] - center[2],
        ];
        const pu = dot3(rel, uVec);
        const pv = dot3(rel, vVec);
        const pn = dot3(rel, nVec);
        if (pu < uMin) uMin = pu;
        if (pu > uMax) uMax = pu;
        if (pv < vMin) vMin = pv;
        if (pv > vMax) vMax = pv;
        if (pn < nMin) nMin = pn;
        if (pn > nMax) nMax = pn;
      }
    }
  }

  const clampedOffset = Math.max(0, Math.min(1, offset));
  // Guarantee exact pass-through of the 3 atoms at offset = 0.5
  const nShift =
    clampedOffset <= 0.5
      ? nMin * (1 - clampedOffset * 2)
      : nMax * ((clampedOffset - 0.5) * 2);

  const corner = (u: number, v: number): Vec3 => [
    center[0] + u * uVec[0] + v * vVec[0] + nShift * nVec[0],
    center[1] + u * uVec[1] + v * vVec[1] + nShift * nVec[1],
    center[2] + u * uVec[2] + v * vVec[2] + nShift * nVec[2],
  ];

  return {
    p00: corner(uMin, vMin),
    p10: corner(uMax, vMin),
    p11: corner(uMax, vMax),
    p01: corner(uMin, vMax),
    center,
    uVec,
    vVec,
    nVec,
    nShift,
    atomIndices,
  };
}

/**
 * Builds a fast world-coordinate (Å) trilinear sampler for a CubeVolume,
 * supporting both orthogonal and general non-orthogonal volumetric grids.
 */
export function createCubeWorldSampler(
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'origin' | 'ax' | 'ay' | 'az' | 'data'>,
): (wx: number, wy: number, wz: number) => number {
  const { nx, ny, nz, origin, ax, ay, az, data } = cube;
  const ox = origin[0];
  const oy = origin[1];
  const oz = origin[2];

  // Matrix M = [ax ay az] (columns are step vectors)
  const m00 = ax[0], m01 = ay[0], m02 = az[0];
  const m10 = ax[1], m11 = ay[1], m12 = az[1];
  const m20 = ax[2], m21 = ay[2], m22 = az[2];

  const c00 = m11 * m22 - m12 * m21;
  const c01 = -(m10 * m22 - m12 * m20);
  const c02 = m10 * m21 - m11 * m20;
  const det = m00 * c00 + m01 * c01 + m02 * c02;
  if (Math.abs(det) < 1e-18 || nx < 2 || ny < 2 || nz < 2) {
    return () => 0;
  }
  const invDet = 1 / det;
  // M^{-1} = adj(M) / det
  const i00 = c00 * invDet;
  const i01 = -(m01 * m22 - m02 * m21) * invDet;
  const i02 = (m01 * m12 - m02 * m11) * invDet;
  const i10 = c01 * invDet;
  const i11 = (m00 * m22 - m02 * m20) * invDet;
  const i12 = -(m00 * m12 - m02 * m10) * invDet;
  const i20 = c02 * invDet;
  const i21 = -(m00 * m21 - m01 * m20) * invDet;
  const i22 = (m00 * m11 - m01 * m10) * invDet;

  const strideX = ny * nz;
  const maxX = nx - 1;
  const maxY = ny - 1;
  const maxZ = nz - 1;

  const boundaryEps = 1e-6;

  return (wx: number, wy: number, wz: number): number => {
    const dx = wx - ox;
    const dy = wy - oy;
    const dz = wz - oz;
    const fxRaw = i00 * dx + i01 * dy + i02 * dz;
    const fyRaw = i10 * dx + i11 * dy + i12 * dz;
    const fzRaw = i20 * dx + i21 * dy + i22 * dz;
    if (
      !(
        fxRaw >= -boundaryEps &&
        fxRaw <= maxX + boundaryEps &&
        fyRaw >= -boundaryEps &&
        fyRaw <= maxY + boundaryEps &&
        fzRaw >= -boundaryEps &&
        fzRaw <= maxZ + boundaryEps
      )
    ) {
      return 0;
    }

    const fx = Math.max(0, Math.min(maxX, fxRaw));
    const fy = Math.max(0, Math.min(maxY, fyRaw));
    const fz = Math.max(0, Math.min(maxZ, fzRaw));
    const x0 = Math.min(nx - 2, Math.floor(fx));
    const y0 = Math.min(ny - 2, Math.floor(fy));
    const z0 = Math.min(nz - 2, Math.floor(fz));
    const tx = fx - x0;
    const ty = fy - y0;
    const tz = fz - z0;

    const off00 = x0 * strideX + y0 * nz + z0;
    const off10 = (x0 + 1) * strideX + y0 * nz + z0;
    const off01 = x0 * strideX + (y0 + 1) * nz + z0;
    const off11 = (x0 + 1) * strideX + (y0 + 1) * nz + z0;

    const c000 = data[off00] * (1 - tx) + data[off10] * tx;
    const c100 = data[off01] * (1 - tx) + data[off11] * tx;
    const c001 = data[off00 + 1] * (1 - tx) + data[off10 + 1] * tx;
    const c101 = data[off01 + 1] * (1 - tx) + data[off11 + 1] * tx;
    const val = (c000 * (1 - ty) + c100 * ty) * (1 - tz) + (c001 * (1 - ty) + c101 * ty) * tz;
    return Number.isFinite(val) ? val : 0;
  };
}
