import { computeFormula, getElement, inferBonds, measureDihedral } from './elements';
import { computeKabschOverlay, detectPointGroup } from './symmetryAndRmsd';
import type { Atom, Bond, Vec3 } from '../types';

export interface ChiralCenter {
  atomIndex: number;
  element: string;
  label: 'R' | 'S';
}

export interface DoubleBondStereo {
  a: number;
  b: number;
  label: 'E' | 'Z';
}

export interface StereochemistryReport {
  chiralCenters: ChiralCenter[];
  doubleBonds: DoubleBondStereo[];
}

export type IsomerRelation =
  | 'identical'
  | 'conformers'
  | 'enantiomers'
  | 'diastereomers'
  | 'constitutional'
  | 'different';

export interface PairClassification {
  relation: IsomerRelation;
  directRmsd: number | null;
  mirrorRmsd: number | null;
  stereoA: StereochemistryReport;
  stereoB: StereochemistryReport;
}

interface AdjEdge {
  to: number;
  order: number;
}

interface CipNode {
  z: number;
  /** Real atom index, or -1 for CIP duplicate ghost atoms (multiple bonds / ring closures). */
  atomIndex: number;
  children: CipNode[];
}

function buildAdjacency(atoms: Atom[], customBonds?: Bond[] | null): AdjEdge[][] {
  const adj: AdjEdge[][] = Array.from({ length: atoms.length }, () => []);
  const bonds = (customBonds && customBonds.length > 0 ? customBonds : inferBonds(atoms)).filter(
    (b) => !b.partial
  );
  for (const b of bonds) {
    if (b.a < 0 || b.b < 0 || b.a >= atoms.length || b.b >= atoms.length || b.a === b.b) continue;
    const ord = Math.max(1, Math.min(3, Math.round(b.order ?? 1)));
    adj[b.a].push({ to: b.b, order: ord });
    adj[b.b].push({ to: b.a, order: ord });
  }
  return adj;
}

function buildCipTree(
  atoms: Atom[],
  adj: AdjEdge[][],
  current: number,
  parent: number,
  ancestors: Set<number>,
  depth: number,
  maxDepth = 5
): CipNode {
  const z = getElement(atoms[current].element).z;
  const node: CipNode = { z, atomIndex: current, children: [] };
  if (depth >= maxDepth) return node;

  const nextAnc = new Set(ancestors);
  nextAnc.add(current);

  for (const edge of adj[current]) {
    if (edge.to === parent) {
      // CIP Rule 1a: multiple bond back to parent creates (order - 1) ghost atoms of parent's Z
      if (edge.order > 1) {
        const parentZ = getElement(atoms[parent].element).z;
        for (let k = 1; k < edge.order; k += 1) {
          node.children.push({ z: parentZ, atomIndex: -1, children: [] });
        }
      }
      continue;
    }

    const neighborZ = getElement(atoms[edge.to].element).z;
    if (nextAnc.has(edge.to)) {
      // Ring closure: represent as ghost atom(s) with neighbor's atomic number
      for (let k = 0; k < edge.order; k += 1) {
        node.children.push({ z: neighborZ, atomIndex: -1, children: [] });
      }
      continue;
    }

    node.children.push(buildCipTree(atoms, adj, edge.to, current, nextAnc, depth + 1, maxDepth));
    for (let k = 1; k < edge.order; k += 1) {
      node.children.push({ z: neighborZ, atomIndex: -1, children: [] });
    }
  }

  // Sort children in descending CIP priority
  node.children.sort((a, b) => compareCipNodes(b, a));
  return node;
}

/**
 * Compares two CIP digraph nodes using hierarchical sphere comparison (Rule 1a).
 * Returns > 0 if `a` has higher priority than `b`, < 0 if lower, 0 if constitutionally equivalent.
 */
function compareCipNodes(a: CipNode, b: CipNode): number {
  if (a.z !== b.z) return a.z - b.z;

  // Breadth-first sphere comparison: compare sorted immediate child Z lists first
  const maxLen = Math.max(a.children.length, b.children.length);
  for (let i = 0; i < maxLen; i += 1) {
    const za = a.children[i]?.z ?? 0;
    const zb = b.children[i]?.z ?? 0;
    if (za !== zb) return za - zb;
  }

  // Tie at this sphere -> recurse into ordered subtrees
  for (let i = 0; i < maxLen; i += 1) {
    const ca = a.children[i];
    const cb = b.children[i];
    if (!ca && !cb) continue;
    if (!ca) return -1;
    if (!cb) return 1;
    const cmp = compareCipNodes(ca, cb);
    if (cmp !== 0) return cmp;
  }

  return 0;
}

function unitVec(from: Atom, to: Atom): Vec3 | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  return [dx / len, dy / len, dz / len];
}

function signedTetrahedralVolume(center: Atom, p1: Atom, p2: Atom, p3: Atom, p4: Atom): number | null {
  const u1 = unitVec(center, p1);
  const u2 = unitVec(center, p2);
  const u3 = unitVec(center, p3);
  const u4 = unitVec(center, p4);
  if (!u1 || !u2 || !u3 || !u4) return null;

  const ax = u2[0] - u1[0];
  const ay = u2[1] - u1[1];
  const az = u2[2] - u1[2];

  const bx = u3[0] - u1[0];
  const by = u3[1] - u1[1];
  const bz = u3[2] - u1[2];

  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;

  // Looking from center -> u4 (lowest priority away), 1 -> 2 -> 3 clockwise yields positive dot product => R
  return cx * u4[0] + cy * u4[1] + cz * u4[2];
}

const TETRA_ELEMENTS = new Set(['C', 'Si', 'Ge', 'N', 'P', 'S', 'B']);
const DOUBLE_BOND_ELEMENTS = new Set(['C', 'N', 'Si']);

/**
 * Detects 3D stereocenters (CIP R/S) and double-bond stereochemistry (E/Z) offline from Cartesian coordinates.
 */
export function analyzeStereochemistry(
  atoms: Atom[],
  customBonds?: Bond[] | null
): StereochemistryReport {
  if (atoms.length < 4) return { chiralCenters: [], doubleBonds: [] };
  const adj = buildAdjacency(atoms, customBonds);

  // 1. Tetrahedral stereocenters (R / S)
  const chiralCenters: ChiralCenter[] = [];
  for (let i = 0; i < atoms.length; i += 1) {
    const el = atoms[i].element;
    if (!TETRA_ELEMENTS.has(el)) continue;
    const neighbors = adj[i];
    if (neighbors.length !== 4) continue;
    if (neighbors.some((e) => e.order !== 1)) continue;

    const rootAnc = new Set<number>([i]);
    const branches = neighbors.map((e) => ({
      idx: e.to,
      tree: buildCipTree(atoms, adj, e.to, i, rootAnc, 0, 5),
    }));

    // Sort descending by CIP priority (index 0 = highest priority, index 3 = lowest priority)
    branches.sort((a, b) => compareCipNodes(b.tree, a.tree));

    // Must have 4 strictly distinct substituents
    let allDistinct = true;
    for (let k = 0; k < 3; k += 1) {
      if (compareCipNodes(branches[k].tree, branches[k + 1].tree) === 0) {
        allDistinct = false;
        break;
      }
    }
    if (!allDistinct) continue;

    const vol = signedTetrahedralVolume(
      atoms[i],
      atoms[branches[0].idx],
      atoms[branches[1].idx],
      atoms[branches[2].idx],
      atoms[branches[3].idx]
    );
    // Reject nearly planar centers
    if (vol === null || Math.abs(vol) < 0.12) continue;

    chiralCenters.push({
      atomIndex: i,
      element: el,
      label: vol > 0 ? 'R' : 'S',
    });
  }

  // 2. Alkene / Imine double-bond stereochemistry (E / Z)
  const doubleBonds: DoubleBondStereo[] = [];
  const seenPairs = new Set<string>();
  for (let a = 0; a < atoms.length; a += 1) {
    if (!DOUBLE_BOND_ELEMENTS.has(atoms[a].element)) continue;
    for (const edge of adj[a]) {
      const b = edge.to;
      if (edge.order !== 2 || b <= a) continue;
      if (!DOUBLE_BOND_ELEMENTS.has(atoms[b].element)) continue;
      const key = `${a}-${b}`;
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);

      const pickTopSubstituent = (center: number, other: number): number | null => {
        const subs = adj[center].filter((e) => e.to !== other && e.order === 1);
        if (subs.length === 0 || subs.length > 2) return null;
        if (subs.length === 1) {
          // Only valid for imines (N=C) where lone pair is lowest priority
          return atoms[center].element === 'N' ? subs[0].to : null;
        }
        const anc = new Set<number>([center, other]);
        const t0 = buildCipTree(atoms, adj, subs[0].to, center, anc, 0, 5);
        const t1 = buildCipTree(atoms, adj, subs[1].to, center, anc, 0, 5);
        const cmp = compareCipNodes(t0, t1);
        if (cmp === 0) return null;
        return cmp > 0 ? subs[0].to : subs[1].to;
      };

      const topA = pickTopSubstituent(a, b);
      const topB = pickTopSubstituent(b, a);
      if (topA === null || topB === null) continue;

      const dih = Math.abs(measureDihedral(atoms[topA], atoms[a], atoms[b], atoms[topB]));
      if (dih < 55) {
        doubleBonds.push({ a, b, label: 'Z' });
      } else if (dih > 125) {
        doubleBonds.push({ a, b, label: 'E' });
      }
    }
  }

  return { chiralCenters, doubleBonds };
}

function connectivitySignature(atoms: Atom[], customBonds?: Bond[] | null): string {
  const bonds = (customBonds && customBonds.length > 0 ? customBonds : inferBonds(atoms)).filter(
    (b) => !b.partial
  );
  const degrees = new Array<number>(atoms.length).fill(0);
  const edgeTokens: string[] = [];
  for (const b of bonds) {
    degrees[b.a] += 1;
    degrees[b.b] += 1;
    const e1 = atoms[b.a].element;
    const e2 = atoms[b.b].element;
    const ord = Math.round(b.order ?? 1);
    edgeTokens.push(e1 <= e2 ? `${e1}-${e2}:${ord}` : `${e2}-${e1}:${ord}`);
  }
  const degTokens = atoms.map((a, idx) => `${a.element}:${degrees[idx]}`).sort();
  edgeTokens.sort();
  return `${degTokens.join(',')}|${edgeTokens.join(',')}`;
}

/**
 * Classifies the structural & stereochemical relationship between two 3D molecules
 * (Identical, Conformers, Enantiomers, Diastereomers, Constitutional isomers, or Different).
 */
export function classifyMolecularPair(
  atomsA: Atom[],
  atomsB: Atom[],
  heavyOnly = false,
  bondsA?: Bond[] | null,
  bondsB?: Bond[] | null
): PairClassification {
  const stereoA = analyzeStereochemistry(atomsA, bondsA);
  const stereoB = analyzeStereochemistry(atomsB, bondsB);

  const direct = computeKabschOverlay(atomsA, atomsB, heavyOnly);
  const mirroredB = atomsB.map((a) => ({ ...a, x: -a.x }));
  const mirror = computeKabschOverlay(atomsA, mirroredB, heavyOnly);

  const directRmsd = direct ? direct.rmsd : null;
  const mirrorRmsd = mirror ? mirror.rmsd : null;

  if (atomsA.length !== atomsB.length || computeFormula(atomsA) !== computeFormula(atomsB)) {
    return { relation: 'different', directRmsd, mirrorRmsd, stereoA, stereoB };
  }

  // Same molecular formula -> check constitutional connectivity
  if (connectivitySignature(atomsA, bondsA) !== connectivitySignature(atomsB, bondsB)) {
    return { relation: 'constitutional', directRmsd, mirrorRmsd, stereoA, stereoB };
  }

  // Identical 3D geometry (superimposable within 0.15 Å)
  if (directRmsd !== null && directRmsd <= 0.15) {
    return { relation: 'identical', directRmsd, mirrorRmsd, stereoA, stereoB };
  }

  // Compare CIP stereocenters (when atom ordering matches or stereocenter sets match)
  const hasStereo =
    stereoA.chiralCenters.length > 0 ||
    stereoB.chiralCenters.length > 0 ||
    stereoA.doubleBonds.length > 0 ||
    stereoB.doubleBonds.length > 0;

  if (
    stereoA.chiralCenters.length > 0 &&
    stereoA.chiralCenters.length === stereoB.chiralCenters.length
  ) {
    let same = 0;
    let inverted = 0;
    for (let k = 0; k < stereoA.chiralCenters.length; k += 1) {
      if (stereoA.chiralCenters[k].label === stereoB.chiralCenters[k].label) same += 1;
      else inverted += 1;
    }
    const ezSame =
      stereoA.doubleBonds.length === stereoB.doubleBonds.length &&
      stereoA.doubleBonds.every((d, i) => d.label === stereoB.doubleBonds[i]?.label);

    if (inverted === stereoA.chiralCenters.length && ezSame) {
      return { relation: 'enantiomers', directRmsd, mirrorRmsd, stereoA, stereoB };
    }
    if (inverted > 0 || !ezSame) {
      return { relation: 'diastereomers', directRmsd, mirrorRmsd, stereoA, stereoB };
    }
  } else if (
    stereoA.doubleBonds.length > 0 &&
    stereoA.doubleBonds.length === stereoB.doubleBonds.length
  ) {
    const ezDiff = stereoA.doubleBonds.some((d, i) => d.label !== stereoB.doubleBonds[i]?.label);
    if (ezDiff) {
      return { relation: 'diastereomers', directRmsd, mirrorRmsd, stereoA, stereoB };
    }
  }

  // Geometric mirror-image check (handles axial/helical chirality & chiral complexes without C4 centers)
  if (mirrorRmsd !== null && directRmsd !== null && mirrorRmsd <= 0.25 && mirrorRmsd < directRmsd * 0.4) {
    const pg = detectPointGroup(atomsA);
    if (pg.isChiral || hasStereo) {
      return { relation: 'enantiomers', directRmsd, mirrorRmsd, stereoA, stereoB };
    }
  }

  return { relation: 'conformers', directRmsd, mirrorRmsd, stereoA, stereoB };
}

export function formatStereoSummary(report: StereochemistryReport): string {
  const parts: string[] = [];
  for (const c of report.chiralCenters) {
    parts.push(`${c.element}${c.atomIndex + 1}(${c.label})`);
  }
  for (const db of report.doubleBonds) {
    parts.push(`${db.a + 1}=${db.b + 1}(${db.label})`);
  }
  return parts.join(', ');
}
