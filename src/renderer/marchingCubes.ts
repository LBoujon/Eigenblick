import type { CubeVolume, ElfColorMode, Vec3 } from '../types';

export interface IsosurfaceMeshData {
  positions: Float32Array;
  normals: Float32Array;
  colors?: Float32Array;
  vertexCount: number;
  /** Optional updated symmetric ESP range half-span (a.u.) when V_QM is evaluated directly on mesh vertices. */
  espSpan?: number;
  /** Optional exact surface ESP minimum (V_s,min, a.u.) evaluated directly on mesh vertices. */
  espMin?: number;
  /** Optional exact surface ESP maximum (V_s,max, a.u.) evaluated directly on mesh vertices. */
  espMax?: number;
}

// Six consistent tetrahedra partitioning a unit cube with vertices:
// 0:(0,0,0), 1:(1,0,0), 2:(0,1,0), 3:(1,1,0),
// 4:(0,0,1), 5:(1,0,1), 6:(0,1,1), 7:(1,1,1)
const CORNER_OFFSETS: readonly [number, number, number][] = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];

// Standard Kuhn decomposition sharing diagonal (0,0,0)-(1,1,1) (indices 0 and 7):
const KUHN_TETS: readonly [number, number, number, number][] = [
  [0, 1, 3, 7],
  [0, 1, 5, 7],
  [0, 2, 3, 7],
  [0, 2, 6, 7],
  [0, 4, 5, 7],
  [0, 4, 6, 7],
];

function sampleGrid(cube: CubeVolume, ix: number, iy: number, iz: number): number {
  const cx = Math.max(0, Math.min(cube.nx - 1, ix));
  const cy = Math.max(0, Math.min(cube.ny - 1, iy));
  const cz = Math.max(0, Math.min(cube.nz - 1, iz));
  return cube.data[(cx * cube.ny + cy) * cube.nz + cz];
}

function sampleFieldTrilinear(
  field: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  fx: number,
  fy: number,
  fz: number,
): number {
  const x0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
  const z0 = Math.max(0, Math.min(nz - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - x0));
  const ty = Math.max(0, Math.min(1, fy - y0));
  const tz = Math.max(0, Math.min(1, fz - z0));

  const at = (ix: number, iy: number, iz: number) => field[(ix * ny + iy) * nz + iz];
  const v000 = at(x0, y0, z0);
  const v100 = at(x0 + 1, y0, z0);
  const v010 = at(x0, y0 + 1, z0);
  const v110 = at(x0 + 1, y0 + 1, z0);
  const v001 = at(x0, y0, z0 + 1);
  const v101 = at(x0 + 1, y0, z0 + 1);
  const v011 = at(x0, y0 + 1, z0 + 1);
  const v111 = at(x0 + 1, y0 + 1, z0 + 1);

  if (
    !Number.isFinite(v000) || !Number.isFinite(v100) || !Number.isFinite(v010) || !Number.isFinite(v110) ||
    !Number.isFinite(v001) || !Number.isFinite(v101) || !Number.isFinite(v011) || !Number.isFinite(v111)
  ) {
    const vals = [v000, v100, v010, v110, v001, v101, v011, v111];
    const ws = [
      (1 - tx) * (1 - ty) * (1 - tz),
      tx * (1 - ty) * (1 - tz),
      (1 - tx) * ty * (1 - tz),
      tx * ty * (1 - tz),
      (1 - tx) * (1 - ty) * tz,
      tx * (1 - ty) * tz,
      (1 - tx) * ty * tz,
      tx * ty * tz,
    ];
    let wSum = 0;
    let acc = 0;
    for (let i = 0; i < 8; i += 1) {
      if (Number.isFinite(vals[i])) {
        acc += ws[i] * vals[i];
        wSum += ws[i];
      }
    }
    return wSum > 0 ? acc / wSum : 0;
  }

  const c00 = v000 * (1 - tx) + v100 * tx;
  const c10 = v010 * (1 - tx) + v110 * tx;
  const c01 = v001 * (1 - tx) + v101 * tx;
  const c11 = v011 * (1 - tx) + v111 * tx;
  const c0 = c00 * (1 - ty) + c10 * ty;
  const c1 = c01 * (1 - ty) + c11 * ty;
  return c0 * (1 - tz) + c1 * tz;
}

/**
 * Returns true if any grid cell straddling `isovalue` has an uncomputed (non-finite / NaN)
 * corner in `cube.espColorData`. Used as a safety check for adaptive volumetric ESP bands.
 */
export function espGridHasUncomputedCorner(
  cube: Pick<CubeVolume, 'nx' | 'ny' | 'nz' | 'data' | 'espColorData'>,
  isovalue: number,
): boolean {
  const { nx, ny, nz, data, espColorData } = cube;
  if (!espColorData || espColorData.length !== data.length) return true;
  const iso = Math.max(1e-5, Math.abs(isovalue));
  const strideX = ny * nz;
  const strideY = nz;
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
        const s0 = data[i000] >= iso;
        if (
          (data[i100] >= iso) !== s0 ||
          (data[i010] >= iso) !== s0 ||
          (data[i110] >= iso) !== s0 ||
          (data[i001] >= iso) !== s0 ||
          (data[i101] >= iso) !== s0 ||
          (data[i011] >= iso) !== s0 ||
          (data[i111] >= iso) !== s0
        ) {
          if (
            !Number.isFinite(espColorData[i000]) ||
            !Number.isFinite(espColorData[i100]) ||
            !Number.isFinite(espColorData[i010]) ||
            !Number.isFinite(espColorData[i110]) ||
            !Number.isFinite(espColorData[i001]) ||
            !Number.isFinite(espColorData[i101]) ||
            !Number.isFinite(espColorData[i011]) ||
            !Number.isFinite(espColorData[i111])
          ) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Maps electrostatic potential value v in [vMin, vMax] to linear RGB:
 * Negative (electron-rich) -> Red (#dc2626), Neutral (0) -> White (#f8fafc), Positive -> Blue (#2563eb).
 */
function espValueToLinearRgb(v: number, span: number): [number, number, number] {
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
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}

// Chimera-style synaptic ELF basin palette (precomputed linear RGB):
// Core C(X): violet (#a855f7), Monosynaptic / Lone pair V(X): amber (#f59e0b),
// Disynaptic / Bond V(X,Y): cyan (#0ea5e9), Unassigned (0): neutral slate (#94a3b8)
const ELF_NONE_LIN: [number, number, number] = [srgbToLinear(148 / 255), srgbToLinear(163 / 255), srgbToLinear(184 / 255)];
const ELF_CORE_LIN: [number, number, number] = [srgbToLinear(168 / 255), srgbToLinear(85 / 255), srgbToLinear(247 / 255)];
const ELF_LONE_LIN: [number, number, number] = [srgbToLinear(245 / 255), srgbToLinear(158 / 255), srgbToLinear(11 / 255)];
const ELF_BOND_LIN: [number, number, number] = [srgbToLinear(14 / 255), srgbToLinear(165 / 255), srgbToLinear(233 / 255)];

function sampleElfBasinLinearRgb(
  basinData: Uint8Array,
  nx: number,
  ny: number,
  nz: number,
  fx: number,
  fy: number,
  fz: number,
): [number, number, number] {
  const ix = Math.max(0, Math.min(nx - 1, Math.round(fx)));
  const iy = Math.max(0, Math.min(ny - 1, Math.round(fy)));
  const iz = Math.max(0, Math.min(nz - 1, Math.round(fz)));
  let code = basinData[(ix * ny + iy) * nz + iz];
  if (code === 0) {
    // Search all 8 corners of the enclosing cell and pick the nearest non-zero basin code
    const x0 = Math.max(0, Math.min(nx - 1, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(ny - 1, Math.floor(fy)));
    const z0 = Math.max(0, Math.min(nz - 1, Math.floor(fz)));
    const x1 = Math.min(nx - 1, x0 + 1);
    const y1 = Math.min(ny - 1, y0 + 1);
    const z1 = Math.min(nz - 1, z0 + 1);
    let bestD2 = Infinity;
    for (let cx = x0; cx <= x1; cx += 1) {
      const ddx = fx - cx;
      for (let cy = y0; cy <= y1; cy += 1) {
        const ddy = fy - cy;
        for (let cz = z0; cz <= z1; cz += 1) {
          const c = basinData[(cx * ny + cy) * nz + cz];
          if (c === 0) continue;
          const ddz = fz - cz;
          const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
          if (d2 < bestD2) {
            bestD2 = d2;
            code = c;
          }
        }
      }
    }
  }
  if (code === 1) return ELF_CORE_LIN;
  if (code === 2) return ELF_LONE_LIN;
  if (code === 3) return ELF_BOND_LIN;
  return ELF_NONE_LIN;
}

function gridToWorld(cube: CubeVolume, fx: number, fy: number, fz: number): Vec3 {
  return [
    cube.origin[0] + fx * cube.ax[0] + fy * cube.ay[0] + fz * cube.az[0],
    cube.origin[1] + fx * cube.ax[1] + fy * cube.ay[1] + fz * cube.az[1],
    cube.origin[2] + fx * cube.ax[2] + fy * cube.ay[2] + fz * cube.az[2],
  ];
}

function computeInvTransposeJacobian(
  cube: CubeVolume,
): { c0: Vec3; c1: Vec3; c2: Vec3; invDet: number } | null {
  const [ax0, ax1, ax2] = cube.ax;
  const [ay0, ay1, ay2] = cube.ay;
  const [az0, az1, az2] = cube.az;
  const c0: Vec3 = [
    ay1 * az2 - ay2 * az1,
    ay2 * az0 - ay0 * az2,
    ay0 * az1 - ay1 * az0,
  ];
  const c1: Vec3 = [
    az1 * ax2 - az2 * ax1,
    az2 * ax0 - az0 * ax2,
    az0 * ax1 - az1 * ax0,
  ];
  const c2: Vec3 = [
    ax1 * ay2 - ax2 * ay1,
    ax2 * ay0 - ax0 * ay2,
    ax0 * ay1 - ax1 * ay0,
  ];
  const det = ax0 * c0[0] + ax1 * c0[1] + ax2 * c0[2];
  if (!Number.isFinite(det) || Math.abs(det) <= 1e-18) return null;
  return { c0, c1, c2, invDet: 1 / det };
}

function computeGradient(
  cube: CubeVolume,
  ix: number,
  iy: number,
  iz: number,
  invJT: { c0: Vec3; c1: Vec3; c2: Vec3; invDet: number } | null,
): Vec3 {
  const gx =
    cube.nx < 2
      ? 0
      : ix === 0
        ? sampleGrid(cube, 1, iy, iz) - sampleGrid(cube, 0, iy, iz)
        : ix === cube.nx - 1
          ? sampleGrid(cube, cube.nx - 1, iy, iz) - sampleGrid(cube, cube.nx - 2, iy, iz)
          : 0.5 * (sampleGrid(cube, ix + 1, iy, iz) - sampleGrid(cube, ix - 1, iy, iz));
  const gy =
    cube.ny < 2
      ? 0
      : iy === 0
        ? sampleGrid(cube, ix, 1, iz) - sampleGrid(cube, ix, 0, iz)
        : iy === cube.ny - 1
          ? sampleGrid(cube, ix, cube.ny - 1, iz) - sampleGrid(cube, ix, cube.ny - 2, iz)
          : 0.5 * (sampleGrid(cube, ix, iy + 1, iz) - sampleGrid(cube, ix, iy - 1, iz));
  const gz =
    cube.nz < 2
      ? 0
      : iz === 0
        ? sampleGrid(cube, ix, iy, 1) - sampleGrid(cube, ix, iy, 0)
        : iz === cube.nz - 1
          ? sampleGrid(cube, ix, iy, cube.nz - 1) - sampleGrid(cube, ix, iy, cube.nz - 2)
          : 0.5 * (sampleGrid(cube, ix, iy, iz + 1) - sampleGrid(cube, ix, iy, iz - 1));
  if (!invJT) return [gx, gy, gz];
  const { c0, c1, c2, invDet } = invJT;
  return [
    (gx * c0[0] + gy * c1[0] + gz * c2[0]) * invDet,
    (gx * c0[1] + gy * c1[1] + gz * c2[1]) * invDet,
    (gx * c0[2] + gy * c1[2] + gz * c2[2]) * invDet,
  ];
}

function buildSampleIndices(n: number, step: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i += step) out.push(i);
  if (n > 0 && out[out.length - 1] !== n - 1) out.push(n - 1);
  return out;
}

/**
 * Generates smooth watertight triangle meshes for a given scalar isovalue lobe
 * (sign = +1 for positive lobe, -1 for negative lobe) using Kuhn Marching Tetrahedra
 * with exact world-space Jacobian gradient normals and optional ESP or ELF-basin vertex colors.
 */
export function extractIsosurfaceMesh(
  cube: CubeVolume,
  isovalue: number,
  sign: 1 | -1,
  elfColorMode?: ElfColorMode,
): IsosurfaceMeshData {
  const iso = Math.max(1e-5, Math.abs(isovalue));
  const { nx, ny, nz, data, espColorData, espColorRange, elfBasinData } = cube;
  const invJT = computeInvTransposeJacobian(cube);
  const hasEspColors = Boolean(espColorData && espColorData.length === data.length && espColorRange);
  const hasElfBasinColors = Boolean(
    !hasEspColors &&
    cube.kind === 'elf' &&
    (elfColorMode ?? 'basins') === 'basins' &&
    elfBasinData &&
    elfBasinData.length === data.length,
  );
  const hasVertexColors = hasEspColors || hasElfBasinColors;
  const espSpan = espColorRange ? Math.max(Math.abs(espColorRange[0]), Math.abs(espColorRange[1]), 1e-4) : 0.05;

  const posOut: number[] = [];
  const normOut: number[] = [];
  const colorOut: number[] = [];

  const val = (ix: number, iy: number, iz: number) =>
    data[(ix * ny + iy) * nz + iz] * sign;

  // Interpolate vertex position, fractional grid coordinate, and gradient normal along an edge crossing iso
  const interpEdge = (
    p1: Vec3, p2: Vec3,
    g1: Vec3, g2: Vec3,
    c1: Vec3, c2: Vec3,
    v1: number, v2: number
  ): { p: Vec3; n: Vec3; grid: Vec3 } => {
    const denom = v2 - v1;
    const t = Math.abs(denom) > 1e-12 ? Math.max(0, Math.min(1, (iso - v1) / denom)) : 0.5;
    const p: Vec3 = [
      p1[0] + t * (p2[0] - p1[0]),
      p1[1] + t * (p2[1] - p1[1]),
      p1[2] + t * (p2[2] - p1[2]),
    ];
    const grid: Vec3 = [
      c1[0] + t * (c2[0] - c1[0]),
      c1[1] + t * (c2[1] - c1[1]),
      c1[2] + t * (c2[2] - c1[2]),
    ];
    // Outward normal points down the signed scalar gradient (-grad * sign)
    let nxv = -(g1[0] + t * (g2[0] - g1[0])) * sign;
    let nyv = -(g1[1] + t * (g2[1] - g1[1])) * sign;
    let nzv = -(g1[2] + t * (g2[2] - g1[2])) * sign;
    const len = Math.sqrt(nxv * nxv + nyv * nyv + nzv * nzv);
    if (len > 1e-8) {
      nxv /= len; nyv /= len; nzv /= len;
    } else {
      nxv = 0; nyv = 1; nzv = 0;
    }
    return { p, n: [nxv, nyv, nzv], grid };
  };

  const emitTri = (
    a: { p: Vec3; n: Vec3; grid: Vec3 },
    b: { p: Vec3; n: Vec3; grid: Vec3 },
    c: { p: Vec3; n: Vec3; grid: Vec3 }
  ) => {
    // Orient triangle winding to agree with average gradient normal
    const e1x = b.p[0] - a.p[0], e1y = b.p[1] - a.p[1], e1z = b.p[2] - a.p[2];
    const e2x = c.p[0] - a.p[0], e2y = c.p[1] - a.p[1], e2z = c.p[2] - a.p[2];
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    const anx = a.n[0] + b.n[0] + c.n[0];
    const any = a.n[1] + b.n[1] + c.n[1];
    const anz = a.n[2] + b.n[2] + c.n[2];
    const flip = fx * anx + fy * any + fz * anz < 0;

    const verts = flip ? [a, c, b] : [a, b, c];
    for (const v of verts) {
      posOut.push(v.p[0], v.p[1], v.p[2]);
      normOut.push(v.n[0], v.n[1], v.n[2]);
      if (hasEspColors && espColorData) {
        const espVal = sampleFieldTrilinear(espColorData, nx, ny, nz, v.grid[0], v.grid[1], v.grid[2]);
        const [r, g, bl] = espValueToLinearRgb(espVal, espSpan);
        colorOut.push(r, g, bl);
      } else if (hasElfBasinColors && elfBasinData) {
        const [r, g, bl] = sampleElfBasinLinearRgb(elfBasinData, nx, ny, nz, v.grid[0], v.grid[1], v.grid[2]);
        colorOut.push(r, g, bl);
      }
    }
  };

  // Reusable corner buffers
  const cornerVals = new Float64Array(8);
  const cornerPos: Vec3[] = new Array(8);
  const cornerGrad: Vec3[] = new Array(8);
  const cornerGrid: Vec3[] = new Array(8);

  // Preserve full voxel resolution up to 136^3 (covers 64^3, 96^3, and 128^3 ELF grids);
  // downsample only very large external .cube files while keeping boundary planes intact.
  const maxDim = Math.max(nx, ny, nz);
  const step = maxDim > 136 ? 2 : 1;
  const xs = buildSampleIndices(nx, step);
  const ys = buildSampleIndices(ny, step);
  const zs = buildSampleIndices(nz, step);

  for (let ixi = 0; ixi < xs.length - 1; ixi += 1) {
    const ix0 = xs[ixi];
    const ix1 = xs[ixi + 1];
    for (let iyi = 0; iyi < ys.length - 1; iyi += 1) {
      const iy0 = ys[iyi];
      const iy1 = ys[iyi + 1];
      for (let izi = 0; izi < zs.length - 1; izi += 1) {
        const iz0 = zs[izi];
        const iz1 = zs[izi + 1];
        let minV = Infinity;
        let maxV = -Infinity;
        let hasNonFinite = false;
        for (let c = 0; c < 8; c += 1) {
          const [ox, oy, oz] = CORNER_OFFSETS[c];
          const v = val(ox ? ix1 : ix0, oy ? iy1 : iy0, oz ? iz1 : iz0);
          if (!Number.isFinite(v)) {
            hasNonFinite = true;
            break;
          }
          cornerVals[c] = v;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        // Quick reject cell if NaN/Inf present or iso not spanned
        if (hasNonFinite || maxV < iso || minV >= iso) continue;

        for (let c = 0; c < 8; c += 1) {
          const [ox, oy, oz] = CORNER_OFFSETS[c];
          const gx = ox ? ix1 : ix0;
          const gy = oy ? iy1 : iy0;
          const gz = oz ? iz1 : iz0;
          cornerGrid[c] = [gx, gy, gz];
          cornerPos[c] = gridToWorld(cube, gx, gy, gz);
          cornerGrad[c] = computeGradient(cube, gx, gy, gz, invJT);
        }

        for (let ti = 0; ti < 6; ti += 1) {
          const tet = KUHN_TETS[ti];
          const inside: number[] = [];
          const outside: number[] = [];
          for (let k = 0; k < 4; k += 1) {
            const ci = tet[k];
            if (cornerVals[ci] >= iso) inside.push(ci);
            else outside.push(ci);
          }

          if (inside.length === 1) {
            const a = inside[0];
            const [b, c, d] = outside;
            emitTri(
              interpEdge(cornerPos[a], cornerPos[b], cornerGrad[a], cornerGrad[b], cornerGrid[a], cornerGrid[b], cornerVals[a], cornerVals[b]),
              interpEdge(cornerPos[a], cornerPos[c], cornerGrad[a], cornerGrad[c], cornerGrid[a], cornerGrid[c], cornerVals[a], cornerVals[c]),
              interpEdge(cornerPos[a], cornerPos[d], cornerGrad[a], cornerGrad[d], cornerGrid[a], cornerGrid[d], cornerVals[a], cornerVals[d])
            );
          } else if (inside.length === 3) {
            const a = outside[0];
            const [b, c, d] = inside;
            emitTri(
              interpEdge(cornerPos[a], cornerPos[b], cornerGrad[a], cornerGrad[b], cornerGrid[a], cornerGrid[b], cornerVals[a], cornerVals[b]),
              interpEdge(cornerPos[a], cornerPos[d], cornerGrad[a], cornerGrad[d], cornerGrid[a], cornerGrid[d], cornerVals[a], cornerVals[d]),
              interpEdge(cornerPos[a], cornerPos[c], cornerGrad[a], cornerGrad[c], cornerGrid[a], cornerGrid[c], cornerVals[a], cornerVals[c])
            );
          } else if (inside.length === 2) {
            const [a, b] = inside;
            const [c, d] = outside;
            const p0 = interpEdge(cornerPos[a], cornerPos[c], cornerGrad[a], cornerGrad[c], cornerGrid[a], cornerGrid[c], cornerVals[a], cornerVals[c]);
            const p1 = interpEdge(cornerPos[a], cornerPos[d], cornerGrad[a], cornerGrad[d], cornerGrid[a], cornerGrid[d], cornerVals[a], cornerVals[d]);
            const p2 = interpEdge(cornerPos[b], cornerPos[c], cornerGrad[b], cornerGrad[c], cornerGrid[b], cornerGrid[c], cornerVals[b], cornerVals[c]);
            const p3 = interpEdge(cornerPos[b], cornerPos[d], cornerGrad[b], cornerGrad[d], cornerGrid[b], cornerGrid[d], cornerVals[b], cornerVals[d]);
            emitTri(p0, p1, p2);
            emitTri(p1, p3, p2);
          }
        }
      }
    }
  }

  const positions = new Float32Array(posOut);
  const normals = new Float32Array(normOut);
  const colors = hasVertexColors ? new Float32Array(colorOut) : undefined;
  const vertexCount = posOut.length / 3;

  // Apply gentle volume-preserving Taubin smoothing to remove Kuhn Marching Tetrahedra
  // diagonal staircase artifacts.
  // Ordering contract vs. ESP:
  // - Volumetric ESP (`cube.espColorData`) is sampled pre-smoothing at the exact isosurface
  //   edge intersections (`v.grid`), so colors remain pinned to the unsmoothed ρ = iso surface
  //   (and stay synchronized if sliver triangles are re-oriented during smoothing).
  // - Direct exact mesh-vertex QM ESP (`evaluateExactQmEspOnMeshVertices`) is evaluated
  //   downstream on the returned post-smoothing `positions`.
  if (vertexCount >= 9 && vertexCount <= 360000) {
    smoothIsosurfaceMesh(positions, normals, vertexCount, 2, colors);
  }

  return {
    positions,
    normals,
    colors,
    vertexCount,
  };
}

/**
 * Volume-preserving Taubin smoothing (lambda = 0.5, mu = -0.53) on welded vertices
 * of a Marching Tetrahedra triangle soup. Removes diagonal faceting while preserving
 * overall isosurface volume and keeping vertex colors untouched.
 */
function smoothIsosurfaceMesh(
  positions: Float32Array,
  normals: Float32Array,
  vertexCount: number,
  iterations: number,
  colors?: Float32Array,
): void {
  const triCount = Math.floor(vertexCount / 3);
  if (triCount < 3) return;

  // Weld coincident vertices via quantized spatial hash (0.0001 A tolerance)
  const keyMap = new Map<string, number>();
  const vertToUnique = new Int32Array(vertexCount);
  const uPos: number[] = [];
  const uOrigNorm: number[] = [];

  for (let i = 0; i < vertexCount; i += 1) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let uid = keyMap.get(key);
    if (uid === undefined) {
      uid = uPos.length / 3;
      keyMap.set(key, uid);
      uPos.push(x, y, z);
      uOrigNorm.push(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
    } else {
      uOrigNorm[uid * 3] += normals[i * 3];
      uOrigNorm[uid * 3 + 1] += normals[i * 3 + 1];
      uOrigNorm[uid * 3 + 2] += normals[i * 3 + 2];
    }
    vertToUnique[i] = uid;
  }

  const uCount = uPos.length / 3;
  if (uCount < 4) return;

  // Build unique 1-ring neighbor lists
  const adjSets: Array<Set<number>> = Array.from({ length: uCount }, () => new Set<number>());
  for (let t = 0; t < triCount; t += 1) {
    const a = vertToUnique[t * 3];
    const b = vertToUnique[t * 3 + 1];
    const c = vertToUnique[t * 3 + 2];
    if (a !== b) { adjSets[a].add(b); adjSets[b].add(a); }
    if (b !== c) { adjSets[b].add(c); adjSets[c].add(b); }
    if (c !== a) { adjSets[c].add(a); adjSets[a].add(c); }
  }
  const adj: Int32Array[] = adjSets.map((s) => Int32Array.from(s));

  const cur = new Float32Array(uPos);
  const next = new Float32Array(uPos.length);

  const laplacianStep = (weight: number) => {
    for (let u = 0; u < uCount; u += 1) {
      const nbrs = adj[u];
      const deg = nbrs.length;
      const b = u * 3;
      if (deg === 0 || deg > 64) {
        next[b] = cur[b];
        next[b + 1] = cur[b + 1];
        next[b + 2] = cur[b + 2];
        continue;
      }
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (let k = 0; k < deg; k += 1) {
        const nb = nbrs[k] * 3;
        ax += cur[nb];
        ay += cur[nb + 1];
        az += cur[nb + 2];
      }
      const inv = 1 / deg;
      next[b] = cur[b] + weight * (ax * inv - cur[b]);
      next[b + 1] = cur[b + 1] + weight * (ay * inv - cur[b + 1]);
      next[b + 2] = cur[b + 2] + weight * (az * inv - cur[b + 2]);
    }
    cur.set(next);
  };

  for (let it = 0; it < iterations; it += 1) {
    laplacianStep(0.5);
    laplacianStep(-0.53);
  }

  // Recompute smooth area-weighted vertex normals aligned with original outward gradient
  const uNorm = new Float32Array(uCount * 3);
  for (let t = 0; t < triCount; t += 1) {
    const a = vertToUnique[t * 3];
    const b = vertToUnique[t * 3 + 1];
    const c = vertToUnique[t * 3 + 2];
    if (a === b || b === c || c === a) continue;
    const ax = cur[a * 3], ay = cur[a * 3 + 1], az = cur[a * 3 + 2];
    const e1x = cur[b * 3] - ax, e1y = cur[b * 3 + 1] - ay, e1z = cur[b * 3 + 2] - az;
    const e2x = cur[c * 3] - ax, e2y = cur[c * 3 + 1] - ay, e2z = cur[c * 3 + 2] - az;
    // Cross product magnitude equals 2x triangle area
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    uNorm[a * 3] += fx; uNorm[a * 3 + 1] += fy; uNorm[a * 3 + 2] += fz;
    uNorm[b * 3] += fx; uNorm[b * 3 + 1] += fy; uNorm[b * 3 + 2] += fz;
    uNorm[c * 3] += fx; uNorm[c * 3 + 1] += fy; uNorm[c * 3 + 2] += fz;
  }

  for (let u = 0; u < uCount; u += 1) {
    const b = u * 3;
    let nx = uNorm[b];
    let ny = uNorm[b + 1];
    let nz = uNorm[b + 2];
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len > 1e-8) {
      nx /= len; ny /= len; nz /= len;
      const dot = nx * uOrigNorm[b] + ny * uOrigNorm[b + 1] + nz * uOrigNorm[b + 2];
      if (dot < 0) { nx = -nx; ny = -ny; nz = -nz; }
      uNorm[b] = nx; uNorm[b + 1] = ny; uNorm[b + 2] = nz;
    } else {
      const olen = Math.sqrt(
        uOrigNorm[b] * uOrigNorm[b] +
        uOrigNorm[b + 1] * uOrigNorm[b + 1] +
        uOrigNorm[b + 2] * uOrigNorm[b + 2],
      );
      if (olen > 1e-8) {
        uNorm[b] = uOrigNorm[b] / olen;
        uNorm[b + 1] = uOrigNorm[b + 1] / olen;
        uNorm[b + 2] = uOrigNorm[b + 2] / olen;
      } else {
        uNorm[b] = 0; uNorm[b + 1] = 1; uNorm[b + 2] = 0;
      }
    }
  }

  // Scatter smoothed positions and normals back to triangle soup
  for (let i = 0; i < vertexCount; i += 1) {
    const uid = vertToUnique[i];
    positions[i * 3] = cur[uid * 3];
    positions[i * 3 + 1] = cur[uid * 3 + 1];
    positions[i * 3 + 2] = cur[uid * 3 + 2];
    normals[i * 3] = uNorm[uid * 3];
    normals[i * 3 + 1] = uNorm[uid * 3 + 1];
    normals[i * 3 + 2] = uNorm[uid * 3 + 2];
  }

  // Re-orient any sliver triangle flipped by Taubin smoothing (keeping vertex colors synced)
  for (let t = 0; t < triCount; t += 1) {
    const i0 = t * 9;
    const i1 = i0 + 3;
    const i2 = i0 + 6;
    const e1x = positions[i1] - positions[i0];
    const e1y = positions[i1 + 1] - positions[i0 + 1];
    const e1z = positions[i1 + 2] - positions[i0 + 2];
    const e2x = positions[i2] - positions[i0];
    const e2y = positions[i2 + 1] - positions[i0 + 1];
    const e2z = positions[i2 + 2] - positions[i0 + 2];
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    const anx = normals[i0] + normals[i1] + normals[i2];
    const any = normals[i0 + 1] + normals[i1 + 1] + normals[i2 + 1];
    const anz = normals[i0 + 2] + normals[i1 + 2] + normals[i2 + 2];
    if (fx * anx + fy * any + fz * anz < 0) {
      for (let k = 0; k < 3; k += 1) {
        const tp = positions[i1 + k];
        positions[i1 + k] = positions[i2 + k];
        positions[i2 + k] = tp;
        const tn = normals[i1 + k];
        normals[i1 + k] = normals[i2 + k];
        normals[i2 + k] = tn;
        if (colors) {
          const tc = colors[i1 + k];
          colors[i1 + k] = colors[i2 + k];
          colors[i2 + k] = tc;
        }
      }
    }
  }
}
