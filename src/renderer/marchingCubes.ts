import type { CubeVolume, ElfColorMode, Vec3 } from '../types';

export interface IsosurfaceMeshData {
  positions: Float32Array;
  normals: Float32Array;
  colors?: Float32Array;
  vertexCount: number;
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
  const c00 = at(x0, y0, z0) * (1 - tx) + at(x0 + 1, y0, z0) * tx;
  const c10 = at(x0, y0 + 1, z0) * (1 - tx) + at(x0 + 1, y0 + 1, z0) * tx;
  const c01 = at(x0, y0, z0 + 1) * (1 - tx) + at(x0 + 1, y0, z0 + 1) * tx;
  const c11 = at(x0, y0 + 1, z0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1, z0 + 1) * tx;
  const c0 = c00 * (1 - ty) + c10 * ty;
  const c1 = c01 * (1 - ty) + c11 * ty;
  return c0 * (1 - tz) + c1 * tz;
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
// Core C(X): violet (#a855f7), Monosynaptic / Lone pair V(X): amber (#f59e0b), Disynaptic / Bond V(X,Y): cyan (#0ea5e9)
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
    if (code === 0) code = 3;
  }
  if (code === 1) return ELF_CORE_LIN;
  if (code === 2) return ELF_LONE_LIN;
  return ELF_BOND_LIN;
}

function gridToWorld(cube: CubeVolume, fx: number, fy: number, fz: number): Vec3 {
  return [
    cube.origin[0] + fx * cube.ax[0] + fy * cube.ay[0] + fz * cube.az[0],
    cube.origin[1] + fx * cube.ax[1] + fy * cube.ay[1] + fz * cube.az[1],
    cube.origin[2] + fx * cube.ax[2] + fy * cube.ay[2] + fz * cube.az[2],
  ];
}

function computeGradient(cube: CubeVolume, ix: number, iy: number, iz: number): Vec3 {
  const gx = sampleGrid(cube, ix + 1, iy, iz) - sampleGrid(cube, ix - 1, iy, iz);
  const gy = sampleGrid(cube, ix, iy + 1, iz) - sampleGrid(cube, ix, iy - 1, iz);
  const gz = sampleGrid(cube, ix, iy, iz + 1) - sampleGrid(cube, ix, iy, iz - 1);
  return [gx, gy, gz];
}

/**
 * Generates smooth watertight triangle meshes for a given scalar isovalue lobe
 * (sign = +1 for positive lobe, -1 for negative lobe) using Kuhn Marching Tetrahedra
 * with central-difference gradient normals and optional ESP or ELF-basin vertex colors.
 */
export function extractIsosurfaceMesh(
  cube: CubeVolume,
  isovalue: number,
  sign: 1 | -1,
  elfColorMode?: ElfColorMode,
): IsosurfaceMeshData {
  const iso = Math.max(1e-5, Math.abs(isovalue));
  const { nx, ny, nz, data, espColorData, espColorRange, elfBasinData } = cube;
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

  // Step through voxel cells; downsample subtly if volume is very large (>68^3)
  const maxDim = Math.max(nx, ny, nz);
  const step = maxDim > 68 ? 2 : 1;

  for (let ix = 0; ix < nx - step; ix += step) {
    for (let iy = 0; iy < ny - step; iy += step) {
      for (let iz = 0; iz < nz - step; iz += step) {
        let minV = Infinity;
        let maxV = -Infinity;
        for (let c = 0; c < 8; c += 1) {
          const [ox, oy, oz] = CORNER_OFFSETS[c];
          const v = val(ix + ox * step, iy + oy * step, iz + oz * step);
          cornerVals[c] = v;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        // Quick reject cell if iso not spanned
        if (maxV < iso || minV >= iso) continue;

        for (let c = 0; c < 8; c += 1) {
          const [ox, oy, oz] = CORNER_OFFSETS[c];
          const gx = ix + ox * step;
          const gy = iy + oy * step;
          const gz = iz + oz * step;
          cornerGrid[c] = [gx, gy, gz];
          cornerPos[c] = gridToWorld(cube, gx, gy, gz);
          cornerGrad[c] = computeGradient(cube, gx, gy, gz);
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

  return {
    positions: new Float32Array(posOut),
    normals: new Float32Array(normOut),
    colors: hasVertexColors ? new Float32Array(colorOut) : undefined,
    vertexCount: posOut.length / 3,
  };
}
