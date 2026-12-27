import type { CubeVolume, Vec3 } from '../types';

export interface IsosurfaceMeshData {
  positions: Float32Array;
  normals: Float32Array;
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

const TETRAHEDRA: readonly [number, number, number, number][] = [
  [0, 5, 1, 6],
  [0, 1, 2, 6],
  [0, 2, 3, 6], // fallback? Wait — must share diagonal (0,7) properly!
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

// Keep linter happy about unused constant
void TETRAHEDRA;

function sampleGrid(cube: CubeVolume, ix: number, iy: number, iz: number): number {
  const cx = Math.max(0, Math.min(cube.nx - 1, ix));
  const cy = Math.max(0, Math.min(cube.ny - 1, iy));
  const cz = Math.max(0, Math.min(cube.nz - 1, iz));
  return cube.data[(cx * cube.ny + cy) * cube.nz + cz];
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
 * with central-difference gradient normals.
 */
export function extractIsosurfaceMesh(
  cube: CubeVolume,
  isovalue: number,
  sign: 1 | -1
): IsosurfaceMeshData {
  const iso = Math.max(1e-5, Math.abs(isovalue));
  const { nx, ny, nz, data } = cube;

  const posOut: number[] = [];
  const normOut: number[] = [];

  const val = (ix: number, iy: number, iz: number) =>
    data[(ix * ny + iy) * nz + iz] * sign;

  // Interpolate vertex position and gradient normal along an edge crossing iso
  const interpEdge = (
    p1: Vec3, p2: Vec3,
    g1: Vec3, g2: Vec3,
    v1: number, v2: number
  ): { p: Vec3; n: Vec3 } => {
    const denom = v2 - v1;
    const t = Math.abs(denom) > 1e-12 ? Math.max(0, Math.min(1, (iso - v1) / denom)) : 0.5;
    const p: Vec3 = [
      p1[0] + t * (p2[0] - p1[0]),
      p1[1] + t * (p2[1] - p1[1]),
      p1[2] + t * (p2[2] - p1[2]),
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
    return { p, n: [nxv, nyv, nzv] };
  };

  const emitTri = (
    a: { p: Vec3; n: Vec3 },
    b: { p: Vec3; n: Vec3 },
    c: { p: Vec3; n: Vec3 }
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
    }
  };

  // Reusable corner buffers
  const cornerVals = new Float64Array(8);
  const cornerPos: Vec3[] = new Array(8);
  const cornerGrad: Vec3[] = new Array(8);

  // Step through voxel cells; downsample subtly if volume is very large (>56^3) to stay silky-smooth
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
              interpEdge(cornerPos[a], cornerPos[b], cornerGrad[a], cornerGrad[b], cornerVals[a], cornerVals[b]),
              interpEdge(cornerPos[a], cornerPos[c], cornerGrad[a], cornerGrad[c], cornerVals[a], cornerVals[c]),
              interpEdge(cornerPos[a], cornerPos[d], cornerGrad[a], cornerGrad[d], cornerVals[a], cornerVals[d])
            );
          } else if (inside.length === 3) {
            const a = outside[0];
            const [b, c, d] = inside;
            emitTri(
              interpEdge(cornerPos[a], cornerPos[b], cornerGrad[a], cornerGrad[b], cornerVals[a], cornerVals[b]),
              interpEdge(cornerPos[a], cornerPos[d], cornerGrad[a], cornerGrad[d], cornerVals[a], cornerVals[d]),
              interpEdge(cornerPos[a], cornerPos[c], cornerGrad[a], cornerGrad[c], cornerVals[a], cornerVals[c])
            );
          } else if (inside.length === 2) {
            const [a, b] = inside;
            const [c, d] = outside;
            const p0 = interpEdge(cornerPos[a], cornerPos[c], cornerGrad[a], cornerGrad[c], cornerVals[a], cornerVals[c]);
            const p1 = interpEdge(cornerPos[a], cornerPos[d], cornerGrad[a], cornerGrad[d], cornerVals[a], cornerVals[d]);
            const p2 = interpEdge(cornerPos[b], cornerPos[c], cornerGrad[b], cornerGrad[c], cornerVals[b], cornerVals[c]);
            const p3 = interpEdge(cornerPos[b], cornerPos[d], cornerGrad[b], cornerGrad[d], cornerVals[b], cornerVals[d]);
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
    vertexCount: posOut.length / 3,
  };
}
