import { computeCentroid, getElement, inferBonds, vecLen, vecSub } from './elements';
import type { Atom, Bond, BondToolKind, Vec3 } from '../types';

export interface OptimizeResult {
  atoms: Atom[];
  energyInitial: number;
  energyFinal: number;
  iterations: number;
}

function targetBondLength(a: string, b: string, order = 1): number {
  const r1 = getElement(a).covalentRadius;
  const r2 = getElement(b).covalentRadius;
  const base = r1 + r2;
  if (order >= 3) return base * 0.78;
  if (order >= 2) return base * 0.87;
  return base * 0.99;
}

/**
 * Lightweight, pure-TS force-field relaxer (simplified UFF):
 * - Harmonic bond stretching (respects bond order)
 * - Soft non-bonded steric repulsion (prevents atom clashes)
 * - Gentle 1–3 angle-opening repulsion on bonded neighbors
 */
export function optimizeGeometryUff(
  inputAtoms: Atom[],
  inputBonds?: Bond[],
  maxSteps = 90,
  frozenIndices?: ReadonlySet<number>
): OptimizeResult {
  const n = inputAtoms.length;
  if (n <= 1) {
    return { atoms: inputAtoms.map((a) => ({ ...a })), energyInitial: 0, energyFinal: 0, iterations: 0 };
  }

  const atoms: Atom[] = inputAtoms.map((a) => ({ ...a }));
  const hasFrozen = Boolean(frozenIndices && frozenIndices.size > 0);
  const initCentroid = hasFrozen ? null : computeCentroid(atoms);
  const bonds = (inputBonds ?? inferBonds(atoms)).filter((b) => !b.partial);

  // Build adjacency for 1-2 and 1-3 checks
  const isBonded = new Set<string>();
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const b of bonds) {
    if (b.a < 0 || b.b < 0 || b.a >= n || b.b >= n || b.a === b.b) continue;
    const k = b.a < b.b ? `${b.a}:${b.b}` : `${b.b}:${b.a}`;
    if (isBonded.has(k)) continue;
    isBonded.add(k);
    adj[b.a].push(b.b);
    adj[b.b].push(b.a);
  }

  const is13 = new Set<string>();
  for (let c = 0; c < n; c += 1) {
    const nbrs = adj[c];
    for (let i = 0; i < nbrs.length; i += 1) {
      for (let j = i + 1; j < nbrs.length; j += 1) {
        const u = nbrs[i];
        const v = nbrs[j];
        is13.add(u < v ? `${u}:${v}` : `${v}:${u}`);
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
    const kBond = 180.0;
    for (const b of bonds) {
      const a = atoms[b.a];
      const c = atoms[b.b];
      if (!a || !c) continue;
      let dx = c.x - a.x;
      let dy = c.y - a.y;
      let dz = c.z - a.z;
      let rawR = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (rawR < 1e-4) {
        // Deterministic symmetry-breaking nudge if two bonded atoms coincide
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

    // 2. 1-3 angle-opening repulsion & non-bonded steric repulsion
    for (let i = 0; i < n; i += 1) {
      const ai = atoms[i];
      const vi = getElement(ai.element).vdwRadius;
      for (let j = i + 1; j < n; j += 1) {
        const key = `${i}:${j}`;
        if (isBonded.has(key)) continue;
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

        if (is13.has(key)) {
          // Soft VSEPR-like 1-3 separation (~1.62 * avg covalent sum keeps tetrahedral/trigonal angles realistic)
          const target13 = 1.68 * (getElement(ai.element).covalentRadius + getElement(aj.element).covalentRadius) * 0.85;
          if (r < target13) {
            const k13 = 42.0;
            const diff = target13 - r;
            e += 0.5 * k13 * diff * diff;
            const fMag = (k13 * diff) / r;
            forces[i][0] -= fMag * dx;
            forces[i][1] -= fMag * dy;
            forces[i][2] -= fMag * dz;
            forces[j][0] += fMag * dx;
            forces[j][1] += fMag * dy;
            forces[j][2] += fMag * dz;
          }
        } else {
          // Soft steric clash prevention
          const vj = getElement(aj.element).vdwRadius;
          const rMin = (vi + vj) * 0.72;
          if (r < rMin) {
            const kVdw = 18.0;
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
    }
    return e;
  };

  const forces: Vec3[] = Array.from({ length: n }, () => [0, 0, 0]);
  const nextForces: Vec3[] = Array.from({ length: n }, () => [0, 0, 0]);
  const prevX = new Float64Array(n);
  const prevY = new Float64Array(n);
  const prevZ = new Float64Array(n);

  const energyInitial = computeEnergyAndForces(forces);
  let energyFinal = energyInitial;
  let stepSize = 0.004;
  let iterations = 0;

  for (let s = 0; s < maxSteps; s += 1) {
    iterations += 1;
    let maxDisp = 0;
    for (let i = 0; i < n; i += 1) {
      prevX[i] = atoms[i].x;
      prevY[i] = atoms[i].y;
      prevZ[i] = atoms[i].z;
      if (frozenIndices?.has(i)) continue;
      const f = forces[i];
      let dx = f[0] * stepSize;
      let dy = f[1] * stepSize;
      let dz = f[2] * stepSize;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // Clamp per-step displacement to keep optimization rock-solid
      if (d > 0.14) {
        const scale = 0.14 / d;
        dx *= scale;
        dy *= scale;
        dz *= scale;
      }
      if (Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz)) {
        if (d > maxDisp) maxDisp = d;
        atoms[i].x += dx;
        atoms[i].y += dy;
        atoms[i].z += dz;
      }
    }

    const nextE = computeEnergyAndForces(nextForces);
    if (Number.isFinite(nextE) && nextE <= energyFinal) {
      energyFinal = nextE;
      for (let i = 0; i < n; i += 1) {
        forces[i][0] = nextForces[i][0];
        forces[i][1] = nextForces[i][1];
        forces[i][2] = nextForces[i][2];
      }
      stepSize = Math.min(0.012, stepSize * 1.06);
      if (maxDisp < 0.0015 && s > 10) break;
    } else {
      // Backtrack rejected step so energy decreases monotonically
      for (let i = 0; i < n; i += 1) {
        atoms[i].x = prevX[i];
        atoms[i].y = prevY[i];
        atoms[i].z = prevZ[i];
      }
      stepSize *= 0.5;
      if (stepSize < 1e-6) break;
    }
  }

  // Keep overall molecular centroid pinned when no atoms are frozen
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

/**
 * Adds approximate hydrogens to under-coordinated atoms while respecting
 * manually edited bond orders (single/double/triple) and local sp/sp²/sp³ geometry.
 * If `targetIndices` is provided, only those atoms are saturated.
 */
export function addAutoHydrogens(
  inputAtoms: Atom[],
  inputBonds?: Bond[],
  targetIndices?: ReadonlySet<number>
): Atom[] {
  const atoms = inputAtoms.map((a) => ({ ...a }));
  const bonds = (inputBonds ?? inferBonds(atoms)).filter((b) => !b.partial);
  const added: Atom[] = [];

  for (let i = 0; i < atoms.length; i += 1) {
    if (targetIndices && !targetIndices.has(i)) continue;
    const a = atoms[i];
    const target = getValenceTarget(a.element);
    if (!target) continue;
    const nbrBonds = bonds.filter((b) => b.a === i || b.b === i);
    const currentOrder = nbrBonds.reduce((acc, b) => acc + Math.max(1, Math.round(b.order ?? 1)), 0);
    const missing = Math.max(0, target - currentOrder);
    if (missing === 0) continue;

    const rH = getElement(a.element).covalentRadius + getElement('H').covalentRadius;
    const newDirs = computeSubstituentDirs(atoms, bonds, i, nbrBonds, missing);

    for (const dir of newDirs) {
      added.push({
        element: 'H',
        x: a.x + dir[0] * rH,
        y: a.y + dir[1] * rH,
        z: a.z + dir[2] * rH,
      });
    }
  }

  return [...atoms, ...added];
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
