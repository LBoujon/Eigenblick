import { getElement } from './elements';
import type { Atom, Vec3 } from '../types';

export interface SymmetryResult {
  pointGroup: string;
  isChiral: boolean;
  elements: string[];
  toleranceAng: number;
}

export interface KabschOverlayResult {
  alignedAtoms: Atom[];
  rmsd: number;
  maxDeviation: number;
  matchedCount: number;
  perAtomDeviations: number[];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm3(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function unit3(a: Vec3): Vec3 | null {
  const n = norm3(a);
  if (n < 1e-8) return null;
  return [a[0] / n, a[1] / n, a[2] / n];
}

/**
 * Jacobi eigendecomposition of a real symmetric 3x3 matrix.
 * Returns eigenvalues and corresponding orthonormal column eigenvectors.
 */
function jacobiSym3(m: number[][]): { values: number[]; vectors: Vec3[] } {
  const a = [
    [m[0][0], m[0][1], m[0][2]],
    [m[1][0], m[1][1], m[1][2]],
    [m[2][0], m[2][1], m[2][2]],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let iter = 0; iter < 60; iter += 1) {
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(a[0][1]);
    if (Math.abs(a[0][2]) > maxOff) {
      p = 0;
      q = 2;
      maxOff = Math.abs(a[0][2]);
    }
    if (Math.abs(a[1][2]) > maxOff) {
      p = 1;
      q = 2;
      maxOff = Math.abs(a[1][2]);
    }
    if (maxOff < 1e-13) break;

    const app = a[p][p];
    const aqq = a[q][q];
    const apq = a[p][q];
    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    for (let k = 0; k < 3; k += 1) {
      if (k !== p && k !== q) {
        const akp = a[k][p];
        const akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[p][k] = a[k][p];
        a[k][q] = s * akp + c * akq;
        a[q][k] = a[k][q];
      }
    }
    a[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    a[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    a[p][q] = 0;
    a[q][p] = 0;

    for (let k = 0; k < 3; k += 1) {
      const vkp = v[k][p];
      const vkq = v[k][q];
      v[k][p] = c * vkp - s * vkq;
      v[k][q] = s * vkp + c * vkq;
    }
  }

  return {
    values: [a[0][0], a[1][1], a[2][2]],
    vectors: [
      [v[0][0], v[1][0], v[2][0]],
      [v[0][1], v[1][1], v[2][1]],
      [v[0][2], v[1][2], v[2][2]],
    ],
  };
}

function mat3Mul(A: number[][], B: number[][]): number[][] {
  const out = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      out[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
    }
  }
  return out;
}

function mat3Transpose(A: number[][]): number[][] {
  return [
    [A[0][0], A[1][0], A[2][0]],
    [A[0][1], A[1][1], A[2][1]],
    [A[0][2], A[1][2], A[2][2]],
  ];
}

function mat3Det(A: number[][]): number {
  return (
    A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) -
    A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) +
    A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0])
  );
}

/**
 * Computes the optimal rigid-body superposition (Kabsch algorithm, det(R) = +1)
 * aligning `mobileAtoms` onto `targetAtoms`.
 *
 * When `heavyOnly` is true, computes the alignment transform using non-H atoms
 * (if at least 3 matched heavy atoms exist) and applies it to the full mobile structure.
 */
export function computeKabschOverlay(
  targetAtoms: Atom[],
  mobileAtoms: Atom[],
  heavyOnly = false
): KabschOverlayResult | null {
  if (targetAtoms.length === 0 || mobileAtoms.length === 0) return null;

  // Build paired indices: prefer exact 1-to-1 ordering when same length (typical for conformers/TS),
  // otherwise match sequential atoms of identical element up to min length.
  let pairs: Array<[number, number]> = [];
  if (targetAtoms.length === mobileAtoms.length) {
    for (let i = 0; i < targetAtoms.length; i += 1) {
      if (heavyOnly && targetAtoms[i].element === 'H' && mobileAtoms[i].element === 'H') continue;
      pairs.push([i, i]);
    }
    if (pairs.length < 3) {
      pairs = targetAtoms.map((_, i) => [i, i] as [number, number]);
    }
  } else {
    const usedMobile = new Set<number>();
    for (let i = 0; i < targetAtoms.length; i += 1) {
      if (heavyOnly && targetAtoms[i].element === 'H') continue;
      for (let j = 0; j < mobileAtoms.length; j += 1) {
        if (usedMobile.has(j)) continue;
        if (mobileAtoms[j].element === targetAtoms[i].element) {
          pairs.push([i, j]);
          usedMobile.add(j);
          break;
        }
      }
    }
    if (pairs.length === 0) {
      const n = Math.min(targetAtoms.length, mobileAtoms.length);
      for (let i = 0; i < n; i += 1) pairs.push([i, i]);
    }
  }

  const m = pairs.length;
  if (m === 0) return null;

  // Centroids of matched sets (P = mobile, Q = target)
  let pcx = 0, pcy = 0, pcz = 0;
  let qcx = 0, qcy = 0, qcz = 0;
  for (const [ti, mi] of pairs) {
    pcx += mobileAtoms[mi].x;
    pcy += mobileAtoms[mi].y;
    pcz += mobileAtoms[mi].z;
    qcx += targetAtoms[ti].x;
    qcy += targetAtoms[ti].y;
    qcz += targetAtoms[ti].z;
  }
  pcx /= m; pcy /= m; pcz /= m;
  qcx /= m; qcy /= m; qcz /= m;

  // Cross-covariance matrix H = P_centered^T * Q_centered
  const H = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const [ti, mi] of pairs) {
    const px = mobileAtoms[mi].x - pcx;
    const py = mobileAtoms[mi].y - pcy;
    const pz = mobileAtoms[mi].z - pcz;
    const qx = targetAtoms[ti].x - qcx;
    const qy = targetAtoms[ti].y - qcy;
    const qz = targetAtoms[ti].z - qcz;

    H[0][0] += px * qx; H[0][1] += px * qy; H[0][2] += px * qz;
    H[1][0] += py * qx; H[1][1] += py * qy; H[1][2] += py * qz;
    H[2][0] += pz * qx; H[2][1] += pz * qy; H[2][2] += pz * qz;
  }

  // SVD of H = U * Sigma * V^T via eigendecomposition of H^T * H = V * Sigma^2 * V^T
  const Ht = mat3Transpose(H);
  const HtH = mat3Mul(Ht, H);
  const { values, vectors } = jacobiSym3(HtH);

  // Sort eigenvalues descending
  const order = [0, 1, 2].sort((a, b) => values[b] - values[a]);
  const sVals = order.map((idx) => Math.sqrt(Math.max(0, values[idx])));
  const Vcols: Vec3[] = order.map((idx) => vectors[idx]);
  // Ensure V is right-handed
  const vCross = cross3(Vcols[0], Vcols[1]);
  if (dot3(vCross, Vcols[2]) < 0) {
    Vcols[2] = [-Vcols[2][0], -Vcols[2][1], -Vcols[2][2]];
  }

  // Compute U columns: u_k = (H * v_k) / sigma_k
  const Ucols: Vec3[] = [];
  for (let k = 0; k < 2; k += 1) {
    if (sVals[k] > 1e-7) {
      const v = Vcols[k];
      const hv: Vec3 = [
        H[0][0] * v[0] + H[0][1] * v[1] + H[0][2] * v[2],
        H[1][0] * v[0] + H[1][1] * v[1] + H[1][2] * v[2],
        H[2][0] * v[0] + H[2][1] * v[1] + H[2][2] * v[2],
      ];
      Ucols.push(unit3(hv) ?? (k === 0 ? [1, 0, 0] : [0, 1, 0]));
    } else {
      const fallback: Vec3 = k === 0 ? [1, 0, 0] : Math.abs(Ucols[0][2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
      const ortho = k === 0 ? fallback : cross3(Ucols[0], fallback);
      Ucols.push(unit3(ortho) ?? [0, 1, 0]);
    }
  }
  // Ensure Ucols[1] is orthogonal to Ucols[0]
  const d01 = dot3(Ucols[0], Ucols[1]);
  const u1Ortho = unit3([
    Ucols[1][0] - d01 * Ucols[0][0],
    Ucols[1][1] - d01 * Ucols[0][1],
    Ucols[1][2] - d01 * Ucols[0][2],
  ]);
  if (u1Ortho) Ucols[1] = u1Ortho;

  // Third column via cross product, then check sign against H * v_2 for proper rotation
  let u2 = cross3(Ucols[0], Ucols[1]);
  const u2Unit = unit3(u2) ?? [0, 0, 1];
  u2 = u2Unit;
  if (sVals[2] > 1e-7) {
    const v2 = Vcols[2];
    const hv2: Vec3 = [
      H[0][0] * v2[0] + H[0][1] * v2[1] + H[0][2] * v2[2],
      H[1][0] * v2[0] + H[1][1] * v2[1] + H[1][2] * v2[2],
      H[2][0] * v2[0] + H[2][1] * v2[1] + H[2][2] * v2[2],
    ];
    // Kabsch proper rotation keeps det(R) = +1, so keep u2 = u0 x u1 (right-handed U and V => det(V * U^T) = +1)
    if (dot3(hv2, u2) < 0 && mat3Det(H) > 0) {
      u2 = [-u2[0], -u2[1], -u2[2]];
    }
  }
  Ucols.push(u2);

  // Build R = V * U^T so that q_i ≈ R * p_i
  const Vmat = [
    [Vcols[0][0], Vcols[1][0], Vcols[2][0]],
    [Vcols[0][1], Vcols[1][1], Vcols[2][1]],
    [Vcols[0][2], Vcols[1][2], Vcols[2][2]],
  ];
  const Utmat = [
    [Ucols[0][0], Ucols[0][1], Ucols[0][2]],
    [Ucols[1][0], Ucols[1][1], Ucols[1][2]],
    [Ucols[2][0], Ucols[2][1], Ucols[2][2]],
  ];
  let R = mat3Mul(Vmat, Utmat);
  if (mat3Det(R) < 0) {
    // Flip last column of V to guarantee proper rotation (no mirror inversion!)
    const Vfix = [
      [Vcols[0][0], Vcols[1][0], -Vcols[2][0]],
      [Vcols[0][1], Vcols[1][1], -Vcols[2][1]],
      [Vcols[0][2], Vcols[1][2], -Vcols[2][2]],
    ];
    R = mat3Mul(Vfix, Utmat);
  }

  // Transform all mobile atoms
  const alignedAtoms: Atom[] = mobileAtoms.map((a) => {
    const px = a.x - pcx;
    const py = a.y - pcy;
    const pz = a.z - pcz;
    return {
      ...a,
      x: R[0][0] * px + R[0][1] * py + R[0][2] * pz + qcx,
      y: R[1][0] * px + R[1][1] * py + R[1][2] * pz + qcy,
      z: R[2][0] * px + R[2][1] * py + R[2][2] * pz + qcz,
    };
  });

  let sumSq = 0;
  let maxDeviation = 0;
  const perAtomDeviations: number[] = [];
  for (const [ti, mi] of pairs) {
    const tAtom = targetAtoms[ti];
    const mAtom = alignedAtoms[mi];
    const d = Math.hypot(tAtom.x - mAtom.x, tAtom.y - mAtom.y, tAtom.z - mAtom.z);
    perAtomDeviations.push(d);
    sumSq += d * d;
    if (d > maxDeviation) maxDeviation = d;
  }

  return {
    alignedAtoms,
    rmsd: Math.sqrt(sumSq / m),
    maxDeviation,
    matchedCount: m,
    perAtomDeviations,
  };
}

// ── Molecular Point-Group Symmetry Detection ────────────────────────────

interface CenteredAtom {
  element: string;
  p: Vec3;
}

function applyRot(p: Vec3, axis: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const d = dot3(axis, p);
  const cr = cross3(axis, p);
  return [
    p[0] * c + cr[0] * s + axis[0] * d * (1 - c),
    p[1] * c + cr[1] * s + axis[1] * d * (1 - c),
    p[2] * c + cr[2] * s + axis[2] * d * (1 - c),
  ];
}

function applyReflect(p: Vec3, normal: Vec3): Vec3 {
  const d = dot3(p, normal);
  return [p[0] - 2 * d * normal[0], p[1] - 2 * d * normal[1], p[2] - 2 * d * normal[2]];
}

function isSymmetryOp(atoms: CenteredAtom[], transform: (p: Vec3) => Vec3, tol: number): boolean {
  const tolSq = tol * tol;
  for (let i = 0; i < atoms.length; i += 1) {
    const tp = transform(atoms[i].p);
    const el = atoms[i].element;
    let matched = false;
    for (let j = 0; j < atoms.length; j += 1) {
      if (atoms[j].element !== el) continue;
      const dx = tp[0] - atoms[j].p[0];
      const dy = tp[1] - atoms[j].p[1];
      const dz = tp[2] - atoms[j].p[2];
      if (dx * dx + dy * dy + dz * dz <= tolSq) {
        matched = true;
        break;
      }
    }
    if (!matched) return false;
  }
  return true;
}

function deduplicateDirs(dirs: Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (const d of dirs) {
    const u = unit3(d);
    if (!u) continue;
    const exists = out.some((e) => Math.abs(dot3(e, u)) > 0.992);
    if (!exists) out.push(u);
  }
  return out;
}

/**
 * Detects the molecular point group (Schönflies notation) from 3D coordinates
 * using mass-weighted inertia principal axes and direct symmetry operation tests.
 */
export function detectPointGroup(atoms: Atom[], tol = 0.14): SymmetryResult {
  if (atoms.length === 0) {
    return { pointGroup: '—', isChiral: false, elements: [], toleranceAng: tol };
  }
  if (atoms.length === 1) {
    return { pointGroup: 'Kh', isChiral: false, elements: ['E', 'i', '∞C∞', '∞σ'], toleranceAng: tol };
  }

  // Mass-weighted center of mass
  let totalM = 0;
  let cx = 0, cy = 0, cz = 0;
  for (const a of atoms) {
    const m = Math.max(1, getElement(a.element).mass);
    totalM += m;
    cx += m * a.x;
    cy += m * a.y;
    cz += m * a.z;
  }
  cx /= totalM; cy /= totalM; cz /= totalM;

  const centered: CenteredAtom[] = atoms.map((a) => ({
    element: a.element,
    p: [a.x - cx, a.y - cy, a.z - cz],
  }));

  // Inertia tensor
  let ixx = 0, iyy = 0, izz = 0, ixy = 0, ixz = 0, iyz = 0;
  for (let i = 0; i < atoms.length; i += 1) {
    const m = Math.max(1, getElement(atoms[i].element).mass);
    const [x, y, z] = centered[i].p;
    ixx += m * (y * y + z * z);
    iyy += m * (x * x + z * z);
    izz += m * (x * x + y * y);
    ixy -= m * x * y;
    ixz -= m * x * z;
    iyz -= m * y * z;
  }

  const { values, vectors } = jacobiSym3([
    [ixx, ixy, ixz],
    [ixy, iyy, iyz],
    [ixz, iyz, izz],
  ]);
  const order = [0, 1, 2].sort((a, b) => values[a] - values[b]);
  const I = order.map((idx) => values[idx]);
  const axes = order.map((idx) => vectors[idx]);

  const hasInversion = isSymmetryOp(centered, (p) => [-p[0], -p[1], -p[2]], tol);

  // 1. Linear molecule: smallest inertia eigenvalue ~ 0
  if (I[0] < Math.max(1e-3, I[2] * 1e-3)) {
    return hasInversion
      ? { pointGroup: 'D∞h', isChiral: false, elements: ['E', 'C∞', 'i', 'σh', '∞σv'], toleranceAng: tol }
      : { pointGroup: 'C∞v', isChiral: false, elements: ['E', 'C∞', '∞σv'], toleranceAng: tol };
  }

  // Generate candidate rotation axes & mirror normals from principal axes + atom geometry
  const candDirs: Vec3[] = [...axes];
  const sameElGroups = new Map<string, CenteredAtom[]>();
  for (const ca of centered) {
    const list = sameElGroups.get(ca.element) ?? [];
    list.push(ca);
    sameElGroups.set(ca.element, list);
  }

  // Add atom position vectors, midpoints, difference vectors, and triangle normals (capped for large molecules)
  for (const list of sameElGroups.values()) {
    const sample = list.slice(0, 14);
    for (let i = 0; i < sample.length; i += 1) {
      candDirs.push(sample[i].p);
      for (let j = i + 1; j < sample.length; j += 1) {
        const a = sample[i].p;
        const b = sample[j].p;
        candDirs.push([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
        candDirs.push([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
        candDirs.push(cross3(a, b));
      }
    }
    if (sample.length >= 3 && sample.length <= 12) {
      for (let i = 0; i < sample.length; i += 1) {
        for (let j = i + 1; j < sample.length; j += 1) {
          for (let k = j + 1; k < sample.length; k += 1) {
            const a = sample[i].p;
            const b = sample[j].p;
            const c = sample[k].p;
            candDirs.push([a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]);
          }
        }
      }
    }
  }

  const dirs = deduplicateDirs(candDirs);

  // Test all candidate axes for highest proper rotation order Cn (n = 8 down to 2)
  const properAxes: Array<{ axis: Vec3; order: number }> = [];
  for (const axis of dirs) {
    for (let n = 8; n >= 2; n -= 1) {
      const ang = (2 * Math.PI) / n;
      if (isSymmetryOp(centered, (p) => applyRot(p, axis, ang), tol)) {
        properAxes.push({ axis, order: n });
        break;
      }
    }
  }

  // Test mirror planes
  const mirrorNormals: Vec3[] = [];
  for (const normal of dirs) {
    if (isSymmetryOp(centered, (p) => applyReflect(p, normal), tol)) {
      mirrorNormals.push(normal);
    }
  }

  const hasImproper = hasInversion || mirrorNormals.length > 0;

  // 2. Spherical top (Td, Oh, Ih, T, O, I): I0 ≈ I1 ≈ I2 and multiple high-order axes
  const isSpherical = Math.abs(I[2] - I[0]) <= Math.max(0.25, I[2] * 0.04);
  const c5Axes = properAxes.filter((x) => x.order === 5);
  const c4Axes = properAxes.filter((x) => x.order === 4);
  const c3Axes = properAxes.filter((x) => x.order === 3);

  if (isSpherical && c5Axes.length >= 2) {
    return hasInversion
      ? { pointGroup: 'Ih', isChiral: false, elements: ['E', 'C5', 'C3', 'C2', 'i', 'σ'], toleranceAng: tol }
      : { pointGroup: 'I', isChiral: true, elements: ['E', 'C5', 'C3', 'C2'], toleranceAng: tol };
  }
  if (isSpherical && c4Axes.length >= 2) {
    return hasInversion
      ? { pointGroup: 'Oh', isChiral: false, elements: ['E', 'C4', 'C3', 'C2', 'i', 'σh', 'σd'], toleranceAng: tol }
      : { pointGroup: 'O', isChiral: true, elements: ['E', 'C4', 'C3', 'C2'], toleranceAng: tol };
  }
  if (isSpherical && c3Axes.length >= 2) {
    if (hasInversion) {
      return { pointGroup: 'Th', isChiral: false, elements: ['E', 'C3', 'C2', 'i', 'σh'], toleranceAng: tol };
    }
    if (mirrorNormals.length > 0) {
      return { pointGroup: 'Td', isChiral: false, elements: ['E', 'C3', 'C2', 'S4', 'σd'], toleranceAng: tol };
    }
    return { pointGroup: 'T', isChiral: true, elements: ['E', 'C3', 'C2'], toleranceAng: tol };
  }

  // 3. No proper rotation axes -> Cs, Ci, or C1
  if (properAxes.length === 0) {
    if (mirrorNormals.length > 0) {
      return { pointGroup: 'Cs', isChiral: false, elements: ['E', 'σ'], toleranceAng: tol };
    }
    if (hasInversion) {
      return { pointGroup: 'Ci', isChiral: false, elements: ['E', 'i'], toleranceAng: tol };
    }
    return { pointGroup: 'C1', isChiral: true, elements: ['E'], toleranceAng: tol };
  }

  // 4. Select principal axis (highest n; tie-break by most perpendicular C2 axes or unique inertia axis)
  properAxes.sort((a, b) => b.order - a.order);
  const maxOrder = properAxes[0].order;
  const topAxes = properAxes.filter((x) => x.order === maxOrder);
  let principal = topAxes[0];
  if (topAxes.length > 1) {
    // Prefer axis with horizontal mirror plane or unique inertia axis
    const withSigmaH = topAxes.find((cand) =>
      mirrorNormals.some((n) => Math.abs(dot3(n, cand.axis)) > 0.96)
    );
    if (withSigmaH) principal = withSigmaH;
  }

  const n = principal.order;
  const pAxis = principal.axis;

  // Count perpendicular C2 axes
  const perpC2 = properAxes.filter(
    (x) => x.order >= 2 && Math.abs(dot3(x.axis, pAxis)) < 0.08
  );
  const hasPerpC2 = perpC2.length >= (n === 2 ? 2 : 1);

  // Horizontal mirror plane (normal parallel to principal axis)
  const hasSigmaH = mirrorNormals.some((m) => Math.abs(dot3(m, pAxis)) > 0.96);
  // Vertical/dihedral mirror plane (normal perpendicular to principal axis)
  const hasSigmaV = mirrorNormals.some((m) => Math.abs(dot3(m, pAxis)) < 0.08);

  // Improper S_{2n} along principal axis
  const hasS2n = isSymmetryOp(
    centered,
    (p) => applyReflect(applyRot(p, pAxis, Math.PI / n), pAxis),
    tol
  );

  if (hasPerpC2) {
    if (hasSigmaH) {
      return {
        pointGroup: `D${n}h`,
        isChiral: false,
        elements: ['E', `C${n}`, `${n}C2`, 'σh', ...(hasInversion ? ['i'] : [])],
        toleranceAng: tol,
      };
    }
    if (hasSigmaV) {
      return {
        pointGroup: `D${n}d`,
        isChiral: false,
        elements: ['E', `C${n}`, `${n}C2`, `S${2 * n}`, `${n}σd`],
        toleranceAng: tol,
      };
    }
    return {
      pointGroup: `D${n}`,
      isChiral: true,
      elements: ['E', `C${n}`, `${n}C2`],
      toleranceAng: tol,
    };
  }

  if (hasSigmaH) {
    return {
      pointGroup: `C${n}h`,
      isChiral: false,
      elements: ['E', `C${n}`, 'σh', ...(hasInversion ? ['i'] : [])],
      toleranceAng: tol,
    };
  }
  if (hasSigmaV) {
    return {
      pointGroup: `C${n}v`,
      isChiral: false,
      elements: ['E', `C${n}`, `${n}σv`],
      toleranceAng: tol,
    };
  }
  if (hasS2n) {
    return {
      pointGroup: `S${2 * n}`,
      isChiral: false,
      elements: ['E', `C${n}`, `S${2 * n}`],
      toleranceAng: tol,
    };
  }

  return {
    pointGroup: `C${n}`,
    isChiral: !hasImproper,
    elements: ['E', `C${n}`],
    toleranceAng: tol,
  };
}
