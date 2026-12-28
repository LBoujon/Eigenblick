import { computeCentroid, getElement, inferBonds, measureAngle, measureDistance, normalizeSymbol, vecLen, vecSub } from './elements';
import type { Atom, Bond, BondToolKind, Vec3 } from '../types';

export interface OptimizeResult {
  atoms: Atom[];
  energyInitial: number;
  energyFinal: number;
  iterations: number;
}

export interface ValenceWarning {
  atomIndex: number;
  element: string;
  currentValence: number;
  maxValence: number;
  kind: 'overvalent';
}

function targetBondLength(a: string, b: string, order = 1): number {
  const r1 = getElement(a).covalentRadius;
  const r2 = getElement(b).covalentRadius;
  const base = r1 + r2;
  if (order >= 3) return base * 0.785;
  if (order >= 2) return base * 0.875;
  if (order >= 1.4) return base * 0.918; // aromatic / conjugated 1.5 bond (e.g. benzene ~1.395 Å)
  return base * 0.995;
}

const AROMATIC_CAPABLE_ELEMENTS = new Set(['C', 'N', 'O', 'S', 'Se', 'B']);

/**
 * Returns a unit eigenvector corresponding to the smallest eigenvalue of a symmetric 3x3 matrix
 * using Jacobi rotations (gives the exact least-squares best-fit plane normal).
 */
function smallestEigenvec3x3(
  xx: number, xy: number, xz: number,
  yy: number, yz: number, zz: number
): Vec3 {
  const a = [
    [xx, xy, xz],
    [xy, yy, yz],
    [xz, yz, zz],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let iter = 0; iter < 32; iter += 1) {
    // Pick largest off-diagonal element
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(a[0][1]);
    if (Math.abs(a[0][2]) > maxOff) {
      maxOff = Math.abs(a[0][2]);
      p = 0;
      q = 2;
    }
    if (Math.abs(a[1][2]) > maxOff) {
      maxOff = Math.abs(a[1][2]);
      p = 1;
      q = 2;
    }
    if (maxOff < 1e-12) break;

    const diff = a[q][q] - a[p][p];
    const apq = a[p][q];
    let t: number;
    if (Math.abs(apq) < Math.abs(diff) * 1e-18) {
      t = apq / diff;
    } else {
      const phi = diff / (2 * apq);
      t = 1 / (Math.abs(phi) + Math.sqrt(phi * phi + 1));
      if (phi < 0) t = -t;
    }
    const c = 1 / Math.sqrt(t * t + 1);
    const s = t * c;
    const tau = s / (1 + c);
    a[p][p] -= t * apq;
    a[q][q] += t * apq;
    a[p][q] = 0;
    a[q][p] = 0;

    for (let r = 0; r < 3; r += 1) {
      if (r !== p && r !== q) {
        const arp = a[r][p];
        const arq = a[r][q];
        a[r][p] = arp - s * (arq + tau * arp);
        a[p][r] = a[r][p];
        a[r][q] = arq + s * (arp - tau * arq);
        a[q][r] = a[r][q];
      }
      const vrp = v[r][p];
      const vrq = v[r][q];
      v[r][p] = vrp - s * (vrq + tau * vrp);
      v[r][q] = vrq + s * (vrp - tau * vrq);
    }
  }

  let minIdx = 0;
  if (a[1][1] < a[minIdx][minIdx]) minIdx = 1;
  if (a[2][2] < a[minIdx][minIdx]) minIdx = 2;
  const nx = v[0][minIdx];
  const ny = v[1][minIdx];
  const nz = v[2][minIdx];
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-8) return [0, 0, 1];
  return [nx / len, ny / len, nz / len];
}

interface ConjugatedRingInfo {
  aromaticAtoms: Set<number>;
  aromaticBondKeys: Set<string>;
  inFiveRing: Set<number>;
  inSixRing: Set<number>;
  fusedComponents: number[][];
}

/**
 * Detects aromatic and fused conjugated 5-/6-membered rings purely from molecular topology
 * (independent of initial 3D puckering or manual single-bond closures onto an aromatic core).
 * Saturated rings (cyclohexane, cyclohexene, tetralin's CH2 ring, THF, piperidine, decalin)
 * are strictly excluded because they contain sp³ (degree >= 4) ring carbons.
 */
function findConjugatedPlanarRings(
  atoms: Atom[],
  adj: number[][],
  maxOrderPerAtom: Float64Array
): ConjugatedRingInfo {
  const n = atoms.length;
  const candidateRings: number[][] = [];
  const maxRings = 64;

  // Bounded DFS for simple 5- and 6-membered rings containing only aromatic-capable, non-sp³ atoms
  for (let start = 0; start < n && candidateRings.length < maxRings; start += 1) {
    if (adj[start].length < 2 || adj[start].length >= 4) continue;
    if (!AROMATIC_CAPABLE_ELEMENTS.has(normalizeSymbol(atoms[start].element))) continue;
    const stack: number[][] = [[start]];
    let visitedPops = 0;
    while (stack.length > 0 && candidateRings.length < maxRings && visitedPops < 400) {
      visitedPops += 1;
      const path = stack.pop()!;
      const last = path[path.length - 1];
      for (const nxt of adj[last]) {
        if (nxt === start && (path.length === 5 || path.length === 6)) {
          // Canonicalize orientation (second atom < last atom) to avoid reversed duplicates
          if (path[1] < path[path.length - 1]) {
            candidateRings.push(path);
          }
          continue;
        }
        if (nxt <= start || path.length >= 6) continue;
        if (adj[nxt].length < 2 || adj[nxt].length >= 4) continue;
        if (!AROMATIC_CAPABLE_ELEMENTS.has(normalizeSymbol(atoms[nxt].element))) continue;
        if (path.includes(nxt)) continue;
        stack.push([...path, nxt]);
      }
    }
  }

  const aromaticAtoms = new Set<number>();
  const aromaticBondKeys = new Set<string>();
  const inFiveRing = new Set<number>();
  const inSixRing = new Set<number>();

  // Iteratively accept rings that have explicit unsaturation (>= 2 atoms with bond order >= 1.4)
  // OR are fused (sharing >= 2 atoms) with an already-accepted aromatic/conjugated ring.
  const acceptedFlags = new Array<boolean>(candidateRings.length).fill(false);
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < candidateRings.length; r += 1) {
      if (acceptedFlags[r]) continue;
      const ring = candidateRings[r];
      let unsatCount = 0;
      let sharedWithAromatic = 0;
      for (const idx of ring) {
        if (maxOrderPerAtom[idx] >= 1.4 && maxOrderPerAtom[idx] < 2.8) unsatCount += 1;
        if (aromaticAtoms.has(idx)) sharedWithAromatic += 1;
      }
      if (unsatCount >= 2 || sharedWithAromatic >= 2) {
        acceptedFlags[r] = true;
        changed = true;
        for (let k = 0; k < ring.length; k += 1) {
          const u = ring[k];
          const v = ring[(k + 1) % ring.length];
          aromaticAtoms.add(u);
          aromaticBondKeys.add(u < v ? `${u}:${v}` : `${v}:${u}`);
          if (ring.length === 5) inFiveRing.add(u);
          else inSixRing.add(u);
        }
      }
    }
  }

  // Group accepted rings into fused components (two rings are fused if they share >= 2 atoms;
  // biphenyl shares 0 atoms so each ring stays an independent planar component!).
  const acceptedRings = candidateRings.filter((_, idx) => acceptedFlags[idx]);
  const fusedComponents: number[][] = [];
  if (acceptedRings.length > 0) {
    const parent = acceptedRings.map((_, i) => i);
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    const unite = (x: number, y: number) => {
      const rx = find(x);
      const ry = find(y);
      if (rx !== ry) parent[rx] = ry;
    };
    const ringSets = acceptedRings.map((r) => new Set(r));
    for (let i = 0; i < acceptedRings.length; i += 1) {
      for (let j = i + 1; j < acceptedRings.length; j += 1) {
        let shared = 0;
        for (const aIdx of acceptedRings[i]) {
          if (ringSets[j].has(aIdx)) {
            shared += 1;
            if (shared >= 2) break;
          }
        }
        if (shared >= 2) unite(i, j);
      }
    }
    const compMap = new Map<number, Set<number>>();
    for (let i = 0; i < acceptedRings.length; i += 1) {
      const root = find(i);
      if (!compMap.has(root)) compMap.set(root, new Set());
      const s = compMap.get(root)!;
      for (const aIdx of acceptedRings[i]) s.add(aIdx);
    }
    for (const set of compMap.values()) {
      fusedComponents.push(Array.from(set));
    }
  }

  return { aromaticAtoms, aromaticBondKeys, inFiveRing, inSixRing, fusedComponents };
}

/**
 * Pure-TS UFF-inspired force-field relaxer with FIRE inertial minimization:
 * - Harmonic bond stretching (respects single, aromatic 1.5, double, triple orders)
 * - Hybridization- & ring-aware cosine angle bending (sp 180°, sp² 120°/108°, sp³ 109.5°/107°/104.5°/96°)
 * - Out-of-plane planarity restoration for sp² trigonal centers (alkenes, carbonyls, aromatics)
 * - Analytical 2-fold torsional planarity for double & aromatic bonds (keeps alkenes & fused rings flat)
 * - Least-squares best-fit plane flattening for fused aromatic/conjugated components (e.g. naphthalene)
 * - Soft non-bonded steric repulsion to resolve clashes
 */
export function optimizeGeometryUff(
  inputAtoms: Atom[],
  inputBonds?: Bond[],
  maxSteps = 420,
  frozenIndices?: ReadonlySet<number>
): OptimizeResult {
  const n = inputAtoms.length;
  if (n <= 1) {
    return { atoms: inputAtoms.map((a) => ({ ...a })), energyInitial: 0, energyFinal: 0, iterations: 0 };
  }

  const atoms: Atom[] = inputAtoms.map((a) => ({ ...a }));
  const hasFrozen = Boolean(frozenIndices && frozenIndices.size > 0);
  const initCentroid = hasFrozen ? null : computeCentroid(atoms);
  const rawBonds = (inputBonds ?? inferBonds(atoms)).filter((b) => !b.partial);

  // Build adjacency and bond-order metadata per atom
  const isBonded = new Set<string>();
  const adj: number[][] = Array.from({ length: n }, () => []);
  const bondOrderMap = new Map<string, number>();
  const bonds: Bond[] = [];
  const maxOrderPerAtom = new Float64Array(n);
  const sumOrderPerAtom = new Float64Array(n);

  for (const b of rawBonds) {
    if (b.a < 0 || b.b < 0 || b.a >= n || b.b >= n || b.a === b.b) continue;
    const k = b.a < b.b ? `${b.a}:${b.b}` : `${b.b}:${b.a}`;
    if (isBonded.has(k)) continue;
    isBonded.add(k);
    const ord = Math.max(1, b.order ?? 1);
    bondOrderMap.set(k, ord);
    bonds.push({ a: b.a, b: b.b, order: ord, partial: false });
    adj[b.a].push(b.b);
    adj[b.b].push(b.a);
    if (ord > maxOrderPerAtom[b.a]) maxOrderPerAtom[b.a] = ord;
    if (ord > maxOrderPerAtom[b.b]) maxOrderPerAtom[b.b] = ord;
    sumOrderPerAtom[b.a] += ord;
    sumOrderPerAtom[b.b] += ord;
  }

  // Detect aromatic & fused conjugated rings topologically (even when manually built non-planar)
  const conjInfo = findConjugatedPlanarRings(atoms, adj, maxOrderPerAtom);
  const { aromaticAtoms, aromaticBondKeys, inFiveRing, inSixRing, fusedComponents } = conjInfo;

  // Promote effective target bond order inside detected aromatic/fused rings to 1.5
  const effectiveBonds = bonds.map((b) => {
    const k = b.a < b.b ? `${b.a}:${b.b}` : `${b.b}:${b.a}`;
    if (aromaticBondKeys.has(k)) {
      return { ...b, order: 1.5 };
    }
    return b;
  });

  const is13 = new Set<string>();
  const angleTriplets: Array<{ u: number; c: number; v: number; cos0: number; linear: boolean }> = [];
  const sp2Centers: Array<{ c: number; a: number; b: number; d: number }> = [];

  for (let c = 0; c < n; c += 1) {
    const nbrs = adj[c];
    if (nbrs.length < 2) continue;
    const el = normalizeSymbol(atoms[c].element);
    const maxOrd = maxOrderPerAtom[c];
    const sumOrd = sumOrderPerAtom[c];
    const isAromatic = aromaticAtoms.has(c);

    let linear = false;
    let cos0 = -1 / 3; // sp3 tetrahedral 109.47°
    let isSp2 = false;

    if (maxOrd >= 2.8 || (nbrs.length === 2 && sumOrd >= 3.8 && (el === 'C' || el === 'N'))) {
      linear = true;
      cos0 = -1.0; // sp 180°
    } else if (
      isAromatic ||
      (maxOrd >= 1.4 && maxOrd < 2.8) ||
      (el === 'B' && nbrs.length === 3)
    ) {
      cos0 = -0.5; // sp2 120°
      if (nbrs.length === 3) isSp2 = true;
    } else if (el === 'O' && nbrs.length === 2) {
      cos0 = Math.cos((104.5 * Math.PI) / 180);
    } else if ((el === 'S' || el === 'Se') && nbrs.length === 2) {
      cos0 = Math.cos((96.0 * Math.PI) / 180);
    } else if ((el === 'N' || el === 'P') && nbrs.length === 3) {
      cos0 = Math.cos((107.0 * Math.PI) / 180);
    }

    if (isSp2 && nbrs.length === 3) {
      sp2Centers.push({ c, a: nbrs[0], b: nbrs[1], d: nbrs[2] });
    }

    for (let i = 0; i < nbrs.length; i += 1) {
      for (let j = i + 1; j < nbrs.length; j += 1) {
        const u = nbrs[i];
        const v = nbrs[j];
        is13.add(u < v ? `${u}:${v}` : `${v}:${u}`);
        // Use exact 108° interior angle for 5-membered aromatic rings (e.g. furan/pyrrole/indole)
        let pairCos0 = cos0;
        if (
          isAromatic &&
          inFiveRing.has(c) &&
          !inSixRing.has(c) &&
          inFiveRing.has(u) &&
          inFiveRing.has(v)
        ) {
          pairCos0 = Math.cos((108.0 * Math.PI) / 180);
        }
        angleTriplets.push({ u, c, v, cos0: pairCos0, linear });
      }
    }
  }

  // Build 2-fold planar torsion quartets for double & aromatic bonds (minimum at 0° and 180°)
  const planarTorsions: Array<{ a: number; b: number; c: number; d: number; k: number }> = [];
  for (const b of effectiveBonds) {
    const kKey = b.a < b.b ? `${b.a}:${b.b}` : `${b.b}:${b.a}`;
    const ord = b.order ?? 1;
    const isPlanarBond = aromaticBondKeys.has(kKey) || (ord >= 1.4 && ord < 2.8);
    if (!isPlanarBond) continue;
    const leftNbrs = adj[b.a].filter((x) => x !== b.b);
    const rightNbrs = adj[b.b].filter((x) => x !== b.a);
    if (leftNbrs.length === 0 || rightNbrs.length === 0) continue;
    const totalPairs = leftNbrs.length * rightNbrs.length;
    const baseK = aromaticBondKeys.has(kKey) ? 28.0 : 32.0;
    const perPairK = baseK / totalPairs;
    for (const u of leftNbrs) {
      for (const v of rightNbrs) {
        if (u === v) continue;
        planarTorsions.push({ a: u, b: b.a, c: b.b, d: v, k: perPairK });
      }
    }
  }

  const computeEnergyAndForces = (forces: Vec3[]): number => {
    let e = 0;
    for (let i = 0; i < n; i += 1) {
      forces[i][0] = 0;
      forces[i][1] = 0;
      forces[i][2] = 0;
    }

    // 1. Harmonic bond stretching
    const kBond = 185.0;
    for (const b of effectiveBonds) {
      const a = atoms[b.a];
      const c = atoms[b.b];
      if (!a || !c) continue;
      let dx = c.x - a.x;
      let dy = c.y - a.y;
      let dz = c.z - a.z;
      let rawR = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (rawR < 1e-4) {
        dx = 0.05;
        dy = 0.02 * ((b.b - b.a) % 3);
        dz = 0.01;
        rawR = Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      const r = Math.max(0.05, rawR);
      const r0 = targetBondLength(a.element, c.element, b.order ?? 1);
      const diff = r - r0;
      e += 0.5 * kBond * diff * diff;
      const fMag = (kBond * diff) / r;
      const fx = fMag * dx;
      const fy = fMag * dy;
      const fz = fMag * dz;
      forces[b.a][0] += fx;
      forces[b.a][1] += fy;
      forces[b.a][2] += fz;
      forces[b.b][0] -= fx;
      forces[b.b][1] -= fy;
      forces[b.b][2] -= fz;
    }

    // 2. Hybridization-aware harmonic cosine angle bending
    const kAngle = 56.0;
    const kLinear = 42.0;
    for (const tri of angleTriplets) {
      const pu = atoms[tri.u];
      const pc = atoms[tri.c];
      const pv = atoms[tri.v];
      const r1x = pu.x - pc.x;
      const r1y = pu.y - pc.y;
      const r1z = pu.z - pc.z;
      const r2x = pv.x - pc.x;
      const r2y = pv.y - pc.y;
      const r2z = pv.z - pc.z;
      const d1 = Math.sqrt(r1x * r1x + r1y * r1y + r1z * r1z);
      const d2 = Math.sqrt(r2x * r2x + r2y * r2y + r2z * r2z);
      if (d1 < 0.08 || d2 < 0.08) continue;

      const u1x = r1x / d1, u1y = r1y / d1, u1z = r1z / d1;
      const u2x = r2x / d2, u2y = r2y / d2, u2z = r2z / d2;
      const cosT = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y + u1z * u2z));

      let dEdCos: number;
      if (tri.linear) {
        // E = kLinear * (1 + cosT) -> minimum at cosT = -1 (180°)
        e += kLinear * (1 + cosT);
        dEdCos = kLinear;
      } else {
        const dc = cosT - tri.cos0;
        e += 0.5 * kAngle * dc * dc;
        dEdCos = kAngle * dc;
      }

      const fux = -dEdCos * ((u2x - cosT * u1x) / d1);
      const fuy = -dEdCos * ((u2y - cosT * u1y) / d1);
      const fuz = -dEdCos * ((u2z - cosT * u1z) / d1);
      const fvx = -dEdCos * ((u1x - cosT * u2x) / d2);
      const fvy = -dEdCos * ((u1y - cosT * u2y) / d2);
      const fvz = -dEdCos * ((u1z - cosT * u2z) / d2);

      forces[tri.u][0] += fux;
      forces[tri.u][1] += fuy;
      forces[tri.u][2] += fuz;
      forces[tri.v][0] += fvx;
      forces[tri.v][1] += fvy;
      forces[tri.v][2] += fvz;
      forces[tri.c][0] -= fux + fvx;
      forces[tri.c][1] -= fuy + fvy;
      forces[tri.c][2] -= fuz + fvz;
    }

    // 3. Out-of-plane planarity restoration for sp² trigonal centers
    const kOop = 55.0;
    for (const sp2 of sp2Centers) {
      const pc = atoms[sp2.c];
      const pa = atoms[sp2.a];
      const pb = atoms[sp2.b];
      const pd = atoms[sp2.d];
      const e1x = pb.x - pa.x, e1y = pb.y - pa.y, e1z = pb.z - pa.z;
      const e2x = pd.x - pa.x, e2y = pd.y - pa.y, e2z = pd.z - pa.z;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nLen < 1e-4) continue;
      const ux = nx / nLen, uy = ny / nLen, uz = nz / nLen;
      const h = (pc.x - pa.x) * ux + (pc.y - pa.y) * uy + (pc.z - pa.z) * uz;
      e += 0.5 * kOop * h * h;
      const fMag = -kOop * h;
      const fcx = fMag * ux, fcy = fMag * uy, fcz = fMag * uz;
      forces[sp2.c][0] += fcx;
      forces[sp2.c][1] += fcy;
      forces[sp2.c][2] += fcz;
      const shareX = fcx / 3, shareY = fcy / 3, shareZ = fcz / 3;
      forces[sp2.a][0] -= shareX;
      forces[sp2.a][1] -= shareY;
      forces[sp2.a][2] -= shareZ;
      forces[sp2.b][0] -= shareX;
      forces[sp2.b][1] -= shareY;
      forces[sp2.b][2] -= shareZ;
      forces[sp2.d][0] -= shareX;
      forces[sp2.d][1] -= shareY;
      forces[sp2.d][2] -= shareZ;
    }

    // 4. Analytical 2-fold planar torsion E = k * (1 - cos²φ) = k * sin²φ for double & aromatic bonds
    for (const tor of planarTorsions) {
      const pa = atoms[tor.a];
      const pb = atoms[tor.b];
      const pc = atoms[tor.c];
      const pd = atoms[tor.d];
      const b1x = pb.x - pa.x, b1y = pb.y - pa.y, b1z = pb.z - pa.z;
      const b2x = pc.x - pb.x, b2y = pc.y - pb.y, b2z = pc.z - pb.z;
      const b3x = pd.x - pc.x, b3y = pd.y - pc.y, b3z = pd.z - pc.z;
      const r2Sq = b2x * b2x + b2y * b2y + b2z * b2z;
      if (r2Sq < 1e-6) continue;
      const r2 = Math.sqrt(r2Sq);
      const u2x = b2x / r2, u2y = b2y / r2, u2z = b2z / r2;

      const n1x = b1y * b2z - b1z * b2y;
      const n1y = b1z * b2x - b1x * b2z;
      const n1z = b1x * b2y - b1y * b2x;
      const n2x = b2y * b3z - b2z * b3y;
      const n2y = b2z * b3x - b2x * b3z;
      const n2z = b2x * b3y - b2y * b3x;

      const n1Sq = n1x * n1x + n1y * n1y + n1z * n1z;
      const n2Sq = n2x * n2x + n2y * n2y + n2z * n2z;
      if (n1Sq < 1e-6 || n2Sq < 1e-6) continue;

      const invN = 1 / Math.sqrt(n1Sq * n2Sq);
      const cosP = Math.max(-1, Math.min(1, (n1x * n2x + n1y * n2y + n1z * n2z) * invN));
      const c12x = n1y * n2z - n1z * n2y;
      const c12y = n1z * n2x - n1x * n2z;
      const c12z = n1x * n2y - n1y * n2x;
      const sinP = (c12x * u2x + c12y * u2y + c12z * u2z) * invN;

      e += tor.k * (1 - cosP * cosP);
      // Tiny symmetry-breaker prevents sticking at an exact 90° unstable saddle
      const effCos = Math.abs(cosP) < 0.025 ? (cosP >= 0 ? 0.025 : -0.025) : cosP;
      const dEdPhi = 2 * tor.k * sinP * effCos;

      const gScaleA = -r2 / n1Sq;
      const gScaleD = r2 / n2Sq;
      const gAx = gScaleA * n1x, gAy = gScaleA * n1y, gAz = gScaleA * n1z;
      const gDx = gScaleD * n2x, gDy = gScaleD * n2y, gDz = gScaleD * n2z;

      const b1b2 = (b1x * b2x + b1y * b2y + b1z * b2z) / r2Sq;
      const b3b2 = (b3x * b2x + b3y * b2y + b3z * b2z) / r2Sq;
      const m1 = -b1b2 - 1;
      const m3 = -b3b2 - 1;

      const gBx = m1 * gAx + b3b2 * gDx;
      const gBy = m1 * gAy + b3b2 * gDy;
      const gBz = m1 * gAz + b3b2 * gDz;
      const gCx = b1b2 * gAx + m3 * gDx;
      const gCy = b1b2 * gAy + m3 * gDy;
      const gCz = b1b2 * gAz + m3 * gDz;

      forces[tor.a][0] -= dEdPhi * gAx;
      forces[tor.a][1] -= dEdPhi * gAy;
      forces[tor.a][2] -= dEdPhi * gAz;
      forces[tor.b][0] -= dEdPhi * gBx;
      forces[tor.b][1] -= dEdPhi * gBy;
      forces[tor.b][2] -= dEdPhi * gBz;
      forces[tor.c][0] -= dEdPhi * gCx;
      forces[tor.c][1] -= dEdPhi * gCy;
      forces[tor.c][2] -= dEdPhi * gCz;
      forces[tor.d][0] -= dEdPhi * gDx;
      forces[tor.d][1] -= dEdPhi * gDy;
      forces[tor.d][2] -= dEdPhi * gDz;
    }

    // 5. Global best-fit plane flattening for each fused aromatic/conjugated component
    //    (flattens even 90°-twisted manually built naphthalene/anthracene/indole to exact planarity)
    const kPlane = 60.0;
    for (const comp of fusedComponents) {
      const m = comp.length;
      if (m < 4) continue;
      const fitSet =
        hasFrozen && comp.filter((idx) => frozenIndices!.has(idx)).length >= 3
          ? comp.filter((idx) => frozenIndices!.has(idx))
          : comp;
      const fm = fitSet.length;
      let cx = 0, cy = 0, cz = 0;
      for (const idx of fitSet) {
        cx += atoms[idx].x;
        cy += atoms[idx].y;
        cz += atoms[idx].z;
      }
      cx /= fm;
      cy /= fm;
      cz /= fm;

      let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
      for (const idx of fitSet) {
        const rx = atoms[idx].x - cx;
        const ry = atoms[idx].y - cy;
        const rz = atoms[idx].z - cz;
        xx += rx * rx;
        xy += rx * ry;
        xz += rx * rz;
        yy += ry * ry;
        yz += ry * rz;
        zz += rz * rz;
      }
      const [nx, ny, nz] = smallestEigenvec3x3(xx, xy, xz, yy, yz, zz);
      // Exact Rayleigh-Ritz / envelope-theorem gradient: F_i = -kPlane * ((p_i - c) · n) * n
      for (const idx of comp) {
        const d = (atoms[idx].x - cx) * nx + (atoms[idx].y - cy) * ny + (atoms[idx].z - cz) * nz;
        e += 0.5 * kPlane * d * d;
        const fMag = -kPlane * d;
        forces[idx][0] += fMag * nx;
        forces[idx][1] += fMag * ny;
        forces[idx][2] += fMag * nz;
      }
    }

    // 6. Non-bonded steric clash prevention (1-4+ pairs)
    for (let i = 0; i < n; i += 1) {
      const ai = atoms[i];
      const vi = getElement(ai.element).vdwRadius;
      for (let j = i + 1; j < n; j += 1) {
        const key = `${i}:${j}`;
        if (isBonded.has(key) || is13.has(key)) continue;
        const aj = atoms[j];
        let dx = aj.x - ai.x;
        let dy = aj.y - ai.y;
        let dz = aj.z - ai.z;
        let rawR = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (rawR < 1e-4) {
          dx = 0.04 * ((j - i) % 2 === 0 ? 1 : -1);
          dy = 0.03;
          dz = 0.02;
          rawR = Math.sqrt(dx * dx + dy * dy + dz * dz);
        }
        const r = Math.max(0.12, rawR);
        const vj = getElement(aj.element).vdwRadius;
        const rMin = (vi + vj) * 0.72;
        if (r < rMin) {
          const kVdw = 22.0;
          const diff = rMin - r;
          e += 0.5 * kVdw * diff * diff;
          const fMag = (kVdw * diff) / r;
          forces[i][0] -= fMag * dx;
          forces[i][1] -= fMag * dy;
          forces[i][2] -= fMag * dz;
          forces[j][0] += fMag * dx;
          forces[j][1] += fMag * dy;
          forces[j][2] += fMag * dz;
        }
      }
    }
    return e;
  };

  // FIRE (Fast Inertial Relaxation Engine) — Bitzek et al., PRL 97, 170201 (2006)
  // Rapidly converges both stiff bond stretches and soft ring-puckering / torsion modes.
  const forces: Vec3[] = Array.from({ length: n }, () => [0, 0, 0]);
  const vel: Vec3[] = Array.from({ length: n }, () => [0, 0, 0]);
  const bestX = new Float64Array(n);
  const bestY = new Float64Array(n);
  const bestZ = new Float64Array(n);

  const energyInitial = computeEnergyAndForces(forces);
  let bestEnergy = energyInitial;
  for (let i = 0; i < n; i += 1) {
    bestX[i] = atoms[i].x;
    bestY[i] = atoms[i].y;
    bestZ[i] = atoms[i].z;
  }

  let dt = 0.022;
  const dtMax = 0.065;
  const dtMin = 1e-4;
  const alphaStart = 0.1;
  let alpha = alphaStart;
  const fInc = 1.1;
  const fDec = 0.5;
  const fAlpha = 0.99;
  const nMin = 5;
  let stepsSincePos = 0;
  let iterations = 0;
  let currentE = energyInitial;
  const maxDispCap = 0.15;

  for (let s = 0; s < maxSteps; s += 1) {
    iterations += 1;

    // Velocity-Verlet half-kick + FIRE velocity mixing
    let pDot = 0;
    let fNormSq = 0;
    let vNormSq = 0;
    let maxForce = 0;

    for (let i = 0; i < n; i += 1) {
      if (frozenIndices?.has(i)) {
        vel[i][0] = 0;
        vel[i][1] = 0;
        vel[i][2] = 0;
        continue;
      }
      const fx = forces[i][0];
      const fy = forces[i][1];
      const fz = forces[i][2];
      const fMag = Math.hypot(fx, fy, fz);
      if (fMag > maxForce) maxForce = fMag;
      vel[i][0] += 0.5 * dt * fx;
      vel[i][1] += 0.5 * dt * fy;
      vel[i][2] += 0.5 * dt * fz;
      pDot += vel[i][0] * fx + vel[i][1] * fy + vel[i][2] * fz;
      fNormSq += fx * fx + fy * fy + fz * fz;
      vNormSq += vel[i][0] * vel[i][0] + vel[i][1] * vel[i][1] + vel[i][2] * vel[i][2];
    }

    if (pDot > 0) {
      const fNorm = Math.sqrt(fNormSq);
      const vNorm = Math.sqrt(vNormSq);
      if (fNorm > 1e-12) {
        const mix = alpha * (vNorm / fNorm);
        const keep = 1 - alpha;
        for (let i = 0; i < n; i += 1) {
          if (frozenIndices?.has(i)) continue;
          vel[i][0] = keep * vel[i][0] + mix * forces[i][0];
          vel[i][1] = keep * vel[i][1] + mix * forces[i][1];
          vel[i][2] = keep * vel[i][2] + mix * forces[i][2];
        }
      }
      stepsSincePos += 1;
      if (stepsSincePos > nMin) {
        dt = Math.min(dtMax, dt * fInc);
        alpha *= fAlpha;
      }
    } else {
      stepsSincePos = 0;
      dt = Math.max(dtMin, dt * fDec);
      alpha = alphaStart;
      for (let i = 0; i < n; i += 1) {
        vel[i][0] = 0;
        vel[i][1] = 0;
        vel[i][2] = 0;
      }
    }

    // Drift step with per-atom displacement cap
    let maxDisp = 0;
    for (let i = 0; i < n; i += 1) {
      if (frozenIndices?.has(i)) continue;
      let dx = vel[i][0] * dt;
      let dy = vel[i][1] * dt;
      let dz = vel[i][2] * dt;
      const d = Math.hypot(dx, dy, dz);
      if (d > maxDispCap) {
        const scale = maxDispCap / d;
        dx *= scale;
        dy *= scale;
        dz *= scale;
        vel[i][0] *= scale;
        vel[i][1] *= scale;
        vel[i][2] *= scale;
      }
      if (Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz)) {
        if (d > maxDisp) maxDisp = d;
        atoms[i].x += dx;
        atoms[i].y += dy;
        atoms[i].z += dz;
      }
    }

    const nextE = computeEnergyAndForces(forces);

    // Guard against numerical blow-up on extreme clashes
    if (!Number.isFinite(nextE) || nextE > Math.max(bestEnergy * 3.0, bestEnergy + 200)) {
      for (let i = 0; i < n; i += 1) {
        atoms[i].x = bestX[i];
        atoms[i].y = bestY[i];
        atoms[i].z = bestZ[i];
        vel[i][0] = 0;
        vel[i][1] = 0;
        vel[i][2] = 0;
      }
      currentE = computeEnergyAndForces(forces);
      dt *= 0.5;
      alpha = alphaStart;
      stepsSincePos = 0;
      if (dt < dtMin) break;
      continue;
    }

    // Complete Velocity-Verlet second half-kick
    for (let i = 0; i < n; i += 1) {
      if (frozenIndices?.has(i)) continue;
      vel[i][0] += 0.5 * dt * forces[i][0];
      vel[i][1] += 0.5 * dt * forces[i][1];
      vel[i][2] += 0.5 * dt * forces[i][2];
    }

    currentE = nextE;
    if (nextE <= bestEnergy) {
      bestEnergy = nextE;
      for (let i = 0; i < n; i += 1) {
        bestX[i] = atoms[i].x;
        bestY[i] = atoms[i].y;
        bestZ[i] = atoms[i].z;
      }
    }

    if (s > 18 && maxForce < 0.25 && maxDisp < 0.001) {
      break;
    }
  }

  // Restore strictly best lowest-energy geometry encountered
  for (let i = 0; i < n; i += 1) {
    atoms[i].x = bestX[i];
    atoms[i].y = bestY[i];
    atoms[i].z = bestZ[i];
  }
  const energyFinal = Number.isFinite(bestEnergy) ? bestEnergy : currentE;

  if (initCentroid) {
    const finalCentroid = computeCentroid(atoms);
    const shiftX = initCentroid[0] - finalCentroid[0];
    const shiftY = initCentroid[1] - finalCentroid[1];
    const shiftZ = initCentroid[2] - finalCentroid[2];
    if (Number.isFinite(shiftX) && Number.isFinite(shiftY) && Number.isFinite(shiftZ)) {
      for (let i = 0; i < n; i += 1) {
        atoms[i].x += shiftX;
        atoms[i].y += shiftY;
        atoms[i].z += shiftZ;
      }
    }
  }

  return { atoms, energyInitial, energyFinal, iterations };
}

function normalizeVec(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  if (l < 1e-6) return [0, 1, 0];
  return [v[0] / l, v[1] / l, v[2] / l];
}

function crossVec(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

const VALENCE_TARGET: Record<string, number> = {
  C: 4,
  Si: 4,
  N: 3,
  P: 3,
  B: 3,
  O: 2,
  S: 2,
  F: 1,
  Cl: 1,
  Br: 1,
  I: 1,
};

function getValenceTarget(element: string): number {
  return VALENCE_TARGET[element] ?? 0;
}

function buildPerpBasis(u: Vec3, preferredRef?: Vec3): [Vec3, Vec3] {
  const ref: Vec3 =
    preferredRef && Math.hypot(
      preferredRef[1] * u[2] - preferredRef[2] * u[1],
      preferredRef[2] * u[0] - preferredRef[0] * u[2],
      preferredRef[0] * u[1] - preferredRef[1] * u[0]
    ) > 1e-4
      ? preferredRef
      : Math.abs(u[2]) < 0.85
        ? [0, 0, 1]
        : [0, 1, 0];
  const e1 = normalizeVec(crossVec(u, ref));
  const e2 = normalizeVec(crossVec(u, e1));
  return [e1, e2];
}

function preferredStaggerRef(atoms: Atom[], bonds: Bond[], atomIdx: number, neighborIdx: number, bondDir: Vec3): Vec3 | undefined {
  // Choose a reference perpendicular to bondDir from a neighbor of `neighborIdx` so -CH3 sits staggered
  for (const b of bonds) {
    if (b.a !== neighborIdx && b.b !== neighborIdx) continue;
    const otherIdx = b.a === neighborIdx ? b.b : b.a;
    if (otherIdx === atomIdx) continue;
    const other = atoms[otherIdx];
    const parent = atoms[neighborIdx];
    const v = vecSub([other.x, other.y, other.z], [parent.x, parent.y, parent.z]);
    // Project v onto plane perpendicular to bondDir
    const dot = v[0] * bondDir[0] + v[1] * bondDir[1] + v[2] * bondDir[2];
    const proj: Vec3 = [v[0] - dot * bondDir[0], v[1] - dot * bondDir[1], v[2] - dot * bondDir[2]];
    if (Math.hypot(proj[0], proj[1], proj[2]) > 0.1) {
      return normalizeVec(proj);
    }
  }
  return undefined;
}

/**
 * Computes chemically sensible unit vectors for `missing` new substituents around an atom,
 * respecting existing neighbor directions, bond order (sp/sp²/sp³), and staggered orientation.
 */
function computeSubstituentDirs(
  atoms: Atom[],
  bonds: Bond[],
  atomIdx: number,
  nbrBonds: Bond[],
  missing: number
): Vec3[] {
  const a = atoms[atomIdx];
  const nbrDirs: Vec3[] = nbrBonds.map((b) => {
    const other = atoms[b.a === atomIdx ? b.b : b.a];
    return normalizeVec(vecSub([other.x, other.y, other.z], [a.x, a.y, a.z]));
  });
  const maxBondOrder = nbrBonds.reduce((m, b) => Math.max(m, Math.round(b.order ?? 1)), 1);
  const newDirs: Vec3[] = [];

  if (nbrDirs.length === 0) {
    if (missing === 4) {
      // Exact tetrahedral CH4
      return [
        normalizeVec([1, 1, 1]),
        normalizeVec([-1, -1, 1]),
        normalizeVec([-1, 1, -1]),
        normalizeVec([1, -1, -1]),
      ];
    }
    if (missing === 3) {
      // Trigonal pyramidal NH3 / PH3 (~107°)
      const cosTilt = -0.292; // cos(107°) ≈ -0.292
      const sinTilt = Math.sqrt(1 - cosTilt * cosTilt);
      for (let k = 0; k < 3; k += 1) {
        const phi = (k * 2 * Math.PI) / 3;
        newDirs.push(normalizeVec([sinTilt * Math.cos(phi), cosTilt, sinTilt * Math.sin(phi)]));
      }
      return newDirs;
    }
    if (missing === 2) {
      // Bent H2O / H2S (~104.5°)
      const half = (104.5 * Math.PI) / 360;
      return [
        normalizeVec([Math.sin(half), -Math.cos(half), 0]),
        normalizeVec([-Math.sin(half), -Math.cos(half), 0]),
      ];
    }
    return [[1, 0, 0]];
  }

  if (nbrDirs.length === 1) {
    const u = nbrDirs[0];
    const otherIdx = nbrBonds[0].a === atomIdx ? nbrBonds[0].b : nbrBonds[0].a;
    const stagRef = preferredStaggerRef(atoms, bonds, atomIdx, otherIdx, u);

    if (missing === 1 && maxBondOrder >= 3) {
      // Linear sp (e.g. terminal alkyne -C≡C-H)
      return [[-u[0], -u[1], -u[2]]];
    }
    if (missing === 2 && maxBondOrder >= 2) {
      // Terminal alkene (=CH2) in a clean 120° plane
      const [e1] = buildPerpBasis(u, stagRef);
      const sin60 = Math.sqrt(3) / 2;
      return [
        normalizeVec([-0.5 * u[0] + sin60 * e1[0], -0.5 * u[1] + sin60 * e1[1], -0.5 * u[2] + sin60 * e1[2]]),
        normalizeVec([-0.5 * u[0] - sin60 * e1[0], -0.5 * u[1] - sin60 * e1[1], -0.5 * u[2] - sin60 * e1[2]]),
      ];
    }
    if (missing === 1 && maxBondOrder === 2) {
      // Trigonal planar sp² single missing substituent (e.g. =NH or =C(H)-)
      const [e1] = buildPerpBasis(u, stagRef);
      const sin60 = Math.sqrt(3) / 2;
      return [normalizeVec([-0.5 * u[0] + sin60 * e1[0], -0.5 * u[1] + sin60 * e1[1], -0.5 * u[2] + sin60 * e1[2]])];
    }
    // Tetrahedral cone around -u (cos(109.47°) = -1/3, sin(109.47°) = 2√2/3)
    const [e1, e2] = buildPerpBasis(u, stagRef);
    const cosTet = -1 / 3;
    const sinTet = (2 * Math.sqrt(2)) / 3;
    // Offset by 60° from stagRef when available so new -CH3 is staggered relative to parent
    const phase0 = stagRef ? Math.PI / 2 : 0;
    const count = Math.min(3, missing);
    for (let k = 0; k < count; k += 1) {
      const phi = phase0 + (k * 2 * Math.PI) / 3;
      const radialX = Math.cos(phi) * e1[0] + Math.sin(phi) * e2[0];
      const radialY = Math.cos(phi) * e1[1] + Math.sin(phi) * e2[1];
      const radialZ = Math.cos(phi) * e1[2] + Math.sin(phi) * e2[2];
      newDirs.push(
        normalizeVec([
          cosTet * u[0] + sinTet * radialX,
          cosTet * u[1] + sinTet * radialY,
          cosTet * u[2] + sinTet * radialZ,
        ])
      );
    }
    return newDirs;
  }

  if (nbrDirs.length === 2) {
    const sum: Vec3 = [nbrDirs[0][0] + nbrDirs[1][0], nbrDirs[0][1] + nbrDirs[1][1], nbrDirs[0][2] + nbrDirs[1][2]];
    const sumLen = Math.hypot(sum[0], sum[1], sum[2]);
    const opp: Vec3 = sumLen > 1e-4 ? normalizeVec([-sum[0], -sum[1], -sum[2]]) : buildPerpBasis(nbrDirs[0])[0];
    const normal = normalizeVec(crossVec(nbrDirs[0], nbrDirs[1]));

    if (missing === 1) {
      if (maxBondOrder >= 2 || a.element === 'C' || a.element === 'B') {
        return [opp];
      }
      // Pyramidal (e.g. N/P with 2 single bonds)
      return [normalizeVec([opp[0] * 0.85 + normal[0] * 0.52, opp[1] * 0.85 + normal[1] * 0.52, opp[2] * 0.85 + normal[2] * 0.52])];
    }
    if (missing === 2) {
      // Exact tetrahedral methylene (-CH2- / -SiH2-): ±54.735° out of the neighbor plane
      const cosHalf = Math.sqrt(1 / 3);
      const sinHalf = Math.sqrt(2 / 3);
      return [
        normalizeVec([opp[0] * cosHalf + normal[0] * sinHalf, opp[1] * cosHalf + normal[1] * sinHalf, opp[2] * cosHalf + normal[2] * sinHalf]),
        normalizeVec([opp[0] * cosHalf - normal[0] * sinHalf, opp[1] * cosHalf - normal[1] * sinHalf, opp[2] * cosHalf - normal[2] * sinHalf]),
      ];
    }
  }

  if (nbrDirs.length === 3 && missing === 1) {
    // Tetrahedral 4th vertex directly opposite to the sum of the 3 neighbor vectors
    const sum: Vec3 = [
      nbrDirs[0][0] + nbrDirs[1][0] + nbrDirs[2][0],
      nbrDirs[0][1] + nbrDirs[1][1] + nbrDirs[2][1],
      nbrDirs[0][2] + nbrDirs[1][2] + nbrDirs[2][2],
    ];
    return [normalizeVec([-sum[0], -sum[1], -sum[2]])];
  }

  // General greedy repulsion fallback for higher coordination numbers
  const candidateDirs: Vec3[] = [
    [1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1],
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  ].map((v) => normalizeVec(v as Vec3));

  for (let m = 0; m < missing; m += 1) {
    let bestDir: Vec3 = [0, 1, 0];
    let bestScore = -Infinity;
    for (const cd of candidateDirs) {
      let sumDot = 0;
      for (const nd of nbrDirs) {
        sumDot += cd[0] * nd[0] + cd[1] * nd[1] + cd[2] * nd[2];
      }
      const score = -sumDot;
      if (score > bestScore) {
        bestScore = score;
        bestDir = cd;
      }
    }
    nbrDirs.push(bestDir);
    newDirs.push(bestDir);
  }
  return newDirs;
}

function isGeometricallyUnsaturated(
  atoms: Atom[],
  atomIdx: number,
  nbrBonds: Bond[]
): boolean {
  const a = atoms[atomIdx];
  const el = normalizeSymbol(a.element);
  const nbrIndices = nbrBonds.map((b) => (b.a === atomIdx ? b.b : b.a));

  // 1. Trigonal planar sp² center (e.g. alkene C, aromatic C, carbonyl C, amide N):
  //    3 neighbors whose inter-bond angles sum to ~360° (>= 352°) already have an unsaturated π-bond.
  if (nbrIndices.length === 3 && (el === 'C' || el === 'N' || el === 'B')) {
    const a0 = atoms[nbrIndices[0]];
    const a1 = atoms[nbrIndices[1]];
    const a2 = atoms[nbrIndices[2]];
    const angleSum =
      measureAngle(a0, a, a1) + measureAngle(a1, a, a2) + measureAngle(a2, a, a0);
    if (angleSum >= 352) return true;
  }

  // 2. Linear sp center (e.g. internal alkyne -C≡C-, allene =C=, nitrile -C≡N, CO2):
  //    2 neighbors at ~180° (>= 165°) already satisfy valence via π-bonds.
  if (nbrIndices.length === 2 && (el === 'C' || el === 'N')) {
    const angle = measureAngle(atoms[nbrIndices[0]], a, atoms[nbrIndices[1]]);
    if (angle >= 165) return true;
  }

  // 3. Terminal doubly-bonded heteroatom (carbonyl C=O, imine C=N, sulfoxide S=O, phosphine oxide P=O)
  if (nbrIndices.length === 1 && (el === 'O' || el === 'S')) {
    const other = atoms[nbrIndices[0]];
    const oEl = normalizeSymbol(other.element);
    if (oEl !== 'H') {
      const covSum = getElement(el).covalentRadius + getElement(oEl).covalentRadius;
      const dist = measureDistance(a, other);
      if (dist <= covSum * 0.925) return true;
    }
  }

  return false;
}

/**
 * Adds hydrogens to under-coordinated atoms while strictly preserving manual
 * double/triple/aromatic bonds and protecting geometrically planar sp² / linear sp centers.
 * Returns both the updated atoms and preserved customBonds (with new X–H bonds appended).
 */
export function addAutoHydrogensWithBonds(
  inputAtoms: Atom[],
  customBonds?: Bond[] | null,
  targetIndices?: ReadonlySet<number>
): { atoms: Atom[]; customBonds: Bond[] | null; addedCount: number } {
  const atoms = inputAtoms.map((a) => ({ ...a }));
  const baseBonds = (customBonds ?? inferBonds(atoms)).map((b) => ({ ...b }));
  const solidBonds = baseBonds.filter((b) => !b.partial);
  const added: Atom[] = [];
  const addedBonds: Bond[] = [];

  for (let i = 0; i < atoms.length; i += 1) {
    if (targetIndices && !targetIndices.has(i)) continue;
    const a = atoms[i];
    const el = normalizeSymbol(a.element);
    const target = getValenceTarget(el);
    if (!target) continue;
    const nbrBonds = solidBonds.filter((b) => b.a === i || b.b === i);
    // Keep fractional aromatic orders (1.5 + 1.5 + 1 = 4) without rounding inflation/deflation
    const currentOrder = nbrBonds.reduce((acc, b) => acc + Math.max(1, b.order ?? 1), 0);
    let missing = Math.max(0, Math.floor(target - currentOrder + 1e-6));
    if (missing === 0) continue;

    // Whole-molecule Auto-H: do not saturate already-planar sp² / linear sp / carbonyl centers
    if (!targetIndices && isGeometricallyUnsaturated(atoms, i, nbrBonds)) {
      continue;
    }

    const rH = getElement(el).covalentRadius + getElement('H').covalentRadius;
    const newDirs = computeSubstituentDirs(atoms, solidBonds, i, nbrBonds, missing);

    for (const dir of newDirs) {
      const newIdx = atoms.length + added.length;
      added.push({
        element: 'H',
        x: a.x + dir[0] * rH,
        y: a.y + dir[1] * rH,
        z: a.z + dir[2] * rH,
      });
      addedBonds.push({ a: i, b: newIdx, order: 1, partial: false });
    }
  }

  return {
    atoms: [...atoms, ...added],
    customBonds: customBonds ? [...baseBonds, ...addedBonds] : null,
    addedCount: added.length,
  };
}

/**
 * Adds approximate hydrogens to under-coordinated atoms while respecting
 * manually edited bond orders (single/double/triple/aromatic) and local sp/sp²/sp³ geometry.
 * If `targetIndices` is provided, only those atoms are saturated.
 */
export function addAutoHydrogens(
  inputAtoms: Atom[],
  inputBonds?: Bond[],
  targetIndices?: ReadonlySet<number>
): Atom[] {
  return addAutoHydrogensWithBonds(inputAtoms, inputBonds ?? null, targetIndices).atoms;
}

/**
 * Removes selected atom indices while remapping and preserving any existing customBonds
 * (so deleting an atom never discards manual double/triple/partial bonds elsewhere).
 */
export function removeAtomsKeepingBonds(
  inputAtoms: Atom[],
  customBonds: Bond[] | null,
  toRemove: ReadonlySet<number>
): { atoms: Atom[]; customBonds: Bond[] | null } {
  if (toRemove.size === 0) {
    return {
      atoms: inputAtoms.map((a) => ({ ...a })),
      customBonds: customBonds ? customBonds.map((b) => ({ ...b })) : null,
    };
  }
  const res = removeAtomIndices(
    inputAtoms.map((a) => ({ ...a })),
    customBonds ? customBonds.map((b) => ({ ...b })) : [],
    toRemove
  );
  return {
    atoms: res.atoms,
    customBonds: customBonds ? res.bonds : null,
  };
}

const MAX_STANDARD_VALENCE: Record<string, number> = {
  H: 1,
  B: 4,
  C: 4,
  N: 4,
  O: 2,
  F: 1,
  Si: 4,
  P: 5,
  S: 6,
  Se: 6,
  Cl: 1,
  Br: 1,
  I: 1,
};

const HYPERVALENT_HALOGENS = new Set(['Cl', 'Br', 'I']);

/**
 * Inspects covalent bond-order sums (ignoring partial TS bonds and transition metals)
 * and returns non-blocking warnings for any main-group atom exceeding its standard valence.
 */
export function analyzeValenceWarnings(
  atoms: Atom[],
  inputBonds?: Bond[] | null
): ValenceWarning[] {
  if (atoms.length === 0) return [];
  const bonds = (inputBonds ?? inferBonds(atoms)).filter((b) => !b.partial);
  const warnings: ValenceWarning[] = [];

  for (let i = 0; i < atoms.length; i += 1) {
    const el = normalizeSymbol(atoms[i].element);
    let maxVal = MAX_STANDARD_VALENCE[el];
    if (maxVal === undefined) continue;

    const nbrBonds = bonds.filter((b) => b.a === i || b.b === i);
    if (nbrBonds.length === 0) continue;

    // Allow hypervalent oxo/fluoro-halogens (ClO4-, IO3-, IF7, BrF5, etc.)
    if (HYPERVALENT_HALOGENS.has(el)) {
      const hasOxoOrFluoro = nbrBonds.some((b) => {
        const other = normalizeSymbol(atoms[b.a === i ? b.b : b.a]?.element ?? '');
        return other === 'O' || other === 'F';
      });
      if (hasOxoOrFluoro) maxVal = 7;
    }

    const orderSum = nbrBonds.reduce((acc, b) => acc + Math.max(1, b.order ?? 1), 0);
    if (orderSum > maxVal + 0.05) {
      warnings.push({
        atomIndex: i,
        element: el,
        currentValence: Number(orderSum.toFixed(1)),
        maxValence: maxVal,
        kind: 'overvalent',
      });
    }
  }

  return warnings;
}

function removeAtomIndices(
  atoms: Atom[],
  bonds: Bond[],
  toRemove: ReadonlySet<number>
): { atoms: Atom[]; bonds: Bond[] } {
  if (toRemove.size === 0) return { atoms, bonds };
  const indexMap = new Map<number, number>();
  const nextAtoms: Atom[] = [];
  atoms.forEach((a, idx) => {
    if (!toRemove.has(idx)) {
      indexMap.set(idx, nextAtoms.length);
      nextAtoms.push(a);
    }
  });
  const nextBonds: Bond[] = [];
  for (const b of bonds) {
    const na = indexMap.get(b.a);
    const nb = indexMap.get(b.b);
    if (na === undefined || nb === undefined || na === nb) continue;
    nextBonds.push({
      ...b,
      a: Math.min(na, nb),
      b: Math.max(na, nb),
    });
  }
  return { atoms: nextAtoms, bonds: nextBonds };
}

function findTerminalHydrogens(atoms: Atom[], bonds: Bond[], atomIdx: number): number[] {
  const result: number[] = [];
  for (const b of bonds) {
    if (b.partial) continue;
    if (b.a !== atomIdx && b.b !== atomIdx) continue;
    const other = b.a === atomIdx ? b.b : b.a;
    if (atoms[other]?.element !== 'H') continue;
    const degree = bonds.reduce((acc, bd) => (!bd.partial && (bd.a === other || bd.b === other) ? acc + 1 : acc), 0);
    if (degree === 1) result.push(other);
  }
  return result;
}

/**
 * Places a new atom in empty space. When `autoH` is true, automatically saturates
 * the new atom with hydrogens in its ideal VSEPR geometry (e.g. C -> CH₄).
 */
export function placeAtomWithValence(
  inputAtoms: Atom[],
  customBonds: Bond[] | null,
  element: string,
  pos: Vec3,
  autoH: boolean
): { atoms: Atom[]; customBonds: Bond[] | null } {
  const atoms = inputAtoms.map((a) => ({ ...a }));
  const newIdx = atoms.length;
  atoms.push({ element, x: pos[0], y: pos[1], z: pos[2] });
  if (!autoH) {
    return { atoms, customBonds: customBonds ? customBonds.map((b) => ({ ...b })) : null };
  }
  const baseBonds = customBonds ? customBonds.map((b) => ({ ...b })) : inferBonds(atoms);
  const saturated = addAutoHydrogens(atoms, baseBonds, new Set([newIdx]));
  if (customBonds) {
    const nextBonds = baseBonds.slice();
    for (let h = atoms.length; h < saturated.length; h += 1) {
      nextBonds.push({ a: newIdx, b: h, order: 1, partial: false });
    }
    return { atoms: saturated, customBonds: nextBonds };
  }
  return { atoms: saturated, customBonds: null };
}

/**
 * Click-on-atom builder action:
 * - If clicking an `H` with a heavy element (and `autoH`), replaces that H by the new element
 *   at the proper covalent distance and saturates it (e.g. clicking an H of CH₄ with C -> CH₃-CH₃).
 * - If clicking a heavy atom that is already saturated (and has a terminal H) with `autoH`,
 *   replaces one of its terminal H atoms so valency is preserved (e.g. clicking C of CH₄ with C -> CH₃-CH₃).
 * - Otherwise bonds the new atom in an open tetrahedral/VSEPR direction and saturates it.
 */
export function attachAtomWithValence(
  inputAtoms: Atom[],
  customBonds: Bond[] | null,
  targetIdx: number,
  element: string,
  autoH: boolean,
  preferredDir?: Vec3
): { atoms: Atom[]; customBonds: Bond[] | null } {
  const target = inputAtoms[targetIdx];
  if (!target) {
    return { atoms: inputAtoms.map((a) => ({ ...a })), customBonds: customBonds ? customBonds.map((b) => ({ ...b })) : null };
  }

  const atoms = inputAtoms.map((a) => ({ ...a }));
  const baseBonds = (customBonds ?? inferBonds(atoms)).map((b) => ({ ...b }));
  const solidBonds = baseBonds.filter((b) => !b.partial);

  // Case 1: Clicked on a terminal H with a heavy element -> replace H in place & saturate
  if (autoH && target.element === 'H' && element !== 'H') {
    const hBonds = solidBonds.filter((b) => b.a === targetIdx || b.b === targetIdx);
    if (hBonds.length === 1) {
      const parentIdx = hBonds[0].a === targetIdx ? hBonds[0].b : hBonds[0].a;
      const parent = atoms[parentIdx];
      const dir =
        preferredDir && vecLen(preferredDir) > 1e-4
          ? normalizeVec(preferredDir)
          : normalizeVec(vecSub([target.x, target.y, target.z], [parent.x, parent.y, parent.z]));
      const bondLen = getElement(parent.element).covalentRadius + getElement(element).covalentRadius;
      atoms[targetIdx] = {
        element,
        x: parent.x + dir[0] * bondLen,
        y: parent.y + dir[1] * bondLen,
        z: parent.z + dir[2] * bondLen,
      };
      const saturated = addAutoHydrogens(atoms, baseBonds, new Set([targetIdx]));
      if (customBonds) {
        const nextBonds = baseBonds.slice();
        for (let h = atoms.length; h < saturated.length; h += 1) {
          nextBonds.push({ a: Math.min(targetIdx, h), b: Math.max(targetIdx, h), order: 1, partial: false });
        }
        return { atoms: saturated, customBonds: nextBonds };
      }
      return { atoms: saturated, customBonds: null };
    }
  }

  // Case 2: Clicked on a saturated heavy atom that has a terminal H -> substitute that H
  const targetValence = getValenceTarget(target.element);
  const nbrBonds = solidBonds.filter((b) => b.a === targetIdx || b.b === targetIdx);
  const currentOrder = nbrBonds.reduce((acc, b) => acc + Math.max(1, Math.round(b.order ?? 1)), 0);

  if (autoH && element !== 'H' && targetValence > 0 && currentOrder >= targetValence) {
    const termHs = findTerminalHydrogens(atoms, solidBonds, targetIdx);
    if (termHs.length > 0) {
      let hIdx = termHs[0];
      if (preferredDir && vecLen(preferredDir) > 1e-4) {
        const pd = normalizeVec(preferredDir);
        let bestDot = -Infinity;
        for (const cand of termHs) {
          const ca = atoms[cand];
          const cv = normalizeVec(vecSub([ca.x, ca.y, ca.z], [target.x, target.y, target.z]));
          const d = cv[0] * pd[0] + cv[1] * pd[1] + cv[2] * pd[2];
          if (d > bestDot) {
            bestDot = d;
            hIdx = cand;
          }
        }
      }
      const hAtom = atoms[hIdx];
      const dir =
        preferredDir && vecLen(preferredDir) > 1e-4
          ? normalizeVec(preferredDir)
          : normalizeVec(vecSub([hAtom.x, hAtom.y, hAtom.z], [target.x, target.y, target.z]));
      const bondLen = getElement(target.element).covalentRadius + getElement(element).covalentRadius;
      atoms[hIdx] = {
        element,
        x: target.x + dir[0] * bondLen,
        y: target.y + dir[1] * bondLen,
        z: target.z + dir[2] * bondLen,
      };
      const saturated = addAutoHydrogens(atoms, baseBonds, new Set([hIdx]));
      if (customBonds) {
        const nextBonds = baseBonds.slice();
        for (let h = atoms.length; h < saturated.length; h += 1) {
          nextBonds.push({ a: Math.min(hIdx, h), b: Math.max(hIdx, h), order: 1, partial: false });
        }
        return { atoms: saturated, customBonds: nextBonds };
      }
      return { atoms: saturated, customBonds: null };
    }
  }

  // Case 3: Attach new atom in an open local direction (or explicit dragged direction)
  const dir =
    preferredDir && vecLen(preferredDir) > 1e-4
      ? normalizeVec(preferredDir)
      : computeSubstituentDirs(atoms, solidBonds, targetIdx, nbrBonds, 1)[0];
  const bondLen = getElement(target.element).covalentRadius + getElement(element).covalentRadius;
  const newIdx = atoms.length;
  atoms.push({
    element,
    x: target.x + dir[0] * bondLen,
    y: target.y + dir[1] * bondLen,
    z: target.z + dir[2] * bondLen,
  });
  const bondsWithNew = [...baseBonds, { a: Math.min(targetIdx, newIdx), b: Math.max(targetIdx, newIdx), order: 1, partial: false }];
  if (!autoH) {
    return { atoms, customBonds: customBonds ? bondsWithNew : null };
  }
  const saturated = addAutoHydrogens(atoms, bondsWithNew, new Set([newIdx]));
  if (customBonds) {
    const nextBonds = bondsWithNew.slice();
    for (let h = atoms.length; h < saturated.length; h += 1) {
      nextBonds.push({ a: Math.min(newIdx, h), b: Math.max(newIdx, h), order: 1, partial: false });
    }
    return { atoms: saturated, customBonds: nextBonds };
  }
  return { atoms: saturated, customBonds: null };
}

/**
 * Applies a bond edit (single/double/triple/partial/remove) between `idxA` and `idxB`.
 * When `autoH` is true, automatically trims excess terminal hydrogens on over-valent
 * endpoints (e.g. two CH₄ linked -> CH₃-CH₃; CH₃-CH₃ -> CH₂=CH₂ -> HC≡CH).
 */
export function applyBondWithValence(
  inputAtoms: Atom[],
  customBonds: Bond[] | null,
  idxA: number,
  idxB: number,
  kind: BondToolKind,
  autoH: boolean
): { atoms: Atom[]; customBonds: Bond[] } {
  const a = Math.min(idxA, idxB);
  const b = Math.max(idxA, idxB);
  let atoms = inputAtoms.map((at) => ({ ...at }));
  let bonds = (customBonds ?? inferBonds(atoms)).map((bd) => ({ ...bd }));
  const existingIdx = bonds.findIndex((bd) => (bd.a === a && bd.b === b) || (bd.a === b && bd.b === a));

  if (kind === 'remove') {
    if (existingIdx >= 0) bonds.splice(existingIdx, 1);
    return { atoms, customBonds: bonds };
  }

  const newBond: Bond =
    kind === 'partial'
      ? { a, b, order: 0.5, partial: true }
      : {
          a,
          b,
          order: kind === 'triple' ? 3 : kind === 'double' ? 2 : 1,
          partial: false,
        };
  if (existingIdx >= 0) bonds[existingIdx] = newBond;
  else bonds.push(newBond);

  if (autoH && kind !== 'partial') {
    const toRemove = new Set<number>();
    for (const endpoint of [a, b]) {
      const targetVal = getValenceTarget(atoms[endpoint]?.element ?? '');
      if (!targetVal) continue;
      const solid = bonds.filter((bd) => !bd.partial && (bd.a === endpoint || bd.b === endpoint));
      const orderSum = solid.reduce((acc, bd) => acc + Math.max(1, Math.round(bd.order ?? 1)), 0);
      const excess = orderSum - targetVal;
      if (excess <= 0) continue;
      const termHs = findTerminalHydrogens(atoms, bonds, endpoint).filter((h) => !toRemove.has(h) && h !== a && h !== b);
      for (let k = 0; k < Math.min(excess, termHs.length); k += 1) {
        toRemove.add(termHs[k]);
      }
    }
    if (toRemove.size > 0) {
      const cleaned = removeAtomIndices(atoms, bonds, toRemove);
      atoms = cleaned.atoms;
      bonds = cleaned.bonds;
    }
  }

  return { atoms, customBonds: bonds };
}
