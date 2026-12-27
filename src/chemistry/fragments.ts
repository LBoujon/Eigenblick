import { computeCentroid, getElement, inferBonds, vecSub } from './elements';
import type { Atom, Bond, Vec3 } from '../types';

export type FragmentId = 'ch3' | 'ph' | 'oh' | 'nh2' | 'cooh' | 'cf3';

export interface FragmentTemplate {
  id: FragmentId;
  label: string;
  /** Local coordinates where atom 0 is the attachment atom at (0,0,0) and the group extends along +X. */
  atoms: Atom[];
}

export const FRAGMENT_TEMPLATES: FragmentTemplate[] = [
  {
    id: 'ch3',
    label: '-CH₃',
    atoms: [
      { element: 'C', x: 0, y: 0, z: 0 },
      { element: 'H', x: 0.36, y: 1.03, z: 0 },
      { element: 'H', x: 0.36, y: -0.515, z: 0.892 },
      { element: 'H', x: 0.36, y: -0.515, z: -0.892 },
    ],
  },
  {
    id: 'ph',
    label: '-Ph',
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'C', x: 0.70, y: 1.21, z: 0.0 },
      { element: 'C', x: 2.10, y: 1.21, z: 0.0 },
      { element: 'C', x: 2.80, y: 0.0, z: 0.0 },
      { element: 'C', x: 2.10, y: -1.21, z: 0.0 },
      { element: 'C', x: 0.70, y: -1.21, z: 0.0 },
      { element: 'H', x: 0.16, y: 2.15, z: 0.0 },
      { element: 'H', x: 2.64, y: 2.15, z: 0.0 },
      { element: 'H', x: 3.88, y: 0.0, z: 0.0 },
      { element: 'H', x: 2.64, y: -2.15, z: 0.0 },
      { element: 'H', x: 0.16, y: -2.15, z: 0.0 },
    ],
  },
  {
    id: 'oh',
    label: '-OH',
    atoms: [
      { element: 'O', x: 0, y: 0, z: 0 },
      { element: 'H', x: 0.32, y: 0.91, z: 0 },
    ],
  },
  {
    id: 'nh2',
    label: '-NH₂',
    atoms: [
      { element: 'N', x: 0, y: 0, z: 0 },
      { element: 'H', x: 0.36, y: 0.82, z: 0.48 },
      { element: 'H', x: 0.36, y: -0.82, z: 0.48 },
    ],
  },
  {
    id: 'cooh',
    label: '-COOH',
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'O', x: 0.62, y: 1.06, z: 0.0 },
      { element: 'O', x: 0.68, y: -1.16, z: 0.0 },
      { element: 'H', x: 1.63, y: -1.02, z: 0.0 },
    ],
  },
  {
    id: 'cf3',
    label: '-CF₃',
    atoms: [
      { element: 'C', x: 0, y: 0, z: 0 },
      { element: 'F', x: 0.45, y: 1.26, z: 0 },
      { element: 'F', x: 0.45, y: -0.63, z: 1.09 },
      { element: 'F', x: 0.45, y: -0.63, z: -1.09 },
    ],
  },
];

function buildOrthonormalBasis(dir: Vec3): [Vec3, Vec3, Vec3] {
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  const ex: Vec3 = len > 1e-6 ? [dir[0] / len, dir[1] / len, dir[2] / len] : [1, 0, 0];
  const ref: Vec3 = Math.abs(ex[2]) < 0.85 ? [0, 0, 1] : [0, 1, 0];
  const eyRaw: Vec3 = [
    ref[1] * ex[2] - ref[2] * ex[1],
    ref[2] * ex[0] - ref[0] * ex[2],
    ref[0] * ex[1] - ref[1] * ex[0],
  ];
  const eyLen = Math.max(1e-6, Math.hypot(eyRaw[0], eyRaw[1], eyRaw[2]));
  const ey: Vec3 = [eyRaw[0] / eyLen, eyRaw[1] / eyLen, eyRaw[2] / eyLen];
  const ez: Vec3 = [
    ex[1] * ey[2] - ex[2] * ey[1],
    ex[2] * ey[0] - ex[0] * ey[2],
    ex[0] * ey[1] - ex[1] * ey[0],
  ];
  return [ex, ey, ez];
}

/**
 * Attaches a 3D fragment to `anchorAtomIdx` (extending outward from centroid),
 * or places it centered at the origin if `anchorAtomIdx === null` / empty molecule.
 */
export function attachFragment(
  atoms: Atom[],
  fragmentId: FragmentId,
  anchorAtomIdx: number | null
): Atom[] {
  const tpl = FRAGMENT_TEMPLATES.find((f) => f.id === fragmentId);
  if (!tpl) return atoms;

  if (anchorAtomIdx === null || !atoms[anchorAtomIdx]) {
    const offset = atoms.length === 0 ? 0 : 2.8;
    return [
      ...atoms,
      ...tpl.atoms.map((a) => ({ element: a.element, x: a.x + offset, y: a.y, z: a.z })),
    ];
  }

  const anchor = atoms[anchorAtomIdx];
  const c = computeCentroid(atoms);
  let dx = anchor.x - c[0];
  let dy = anchor.y - c[1];
  let dz = anchor.z - c[2];
  if (Math.hypot(dx, dy, dz) < 0.08) {
    dx = 1; dy = 0.2; dz = 0;
  }
  const [ex, ey, ez] = buildOrthonormalBasis([dx, dy, dz]);
  const bondLen = getElement(anchor.element).covalentRadius + getElement(tpl.atoms[0].element).covalentRadius;
  const origin: Vec3 = [
    anchor.x + ex[0] * bondLen,
    anchor.y + ex[1] * bondLen,
    anchor.z + ex[2] * bondLen,
  ];

  const placed: Atom[] = tpl.atoms.map((a) => ({
    element: a.element,
    x: origin[0] + a.x * ex[0] + a.y * ey[0] + a.z * ez[0],
    y: origin[1] + a.x * ex[1] + a.y * ey[1] + a.z * ez[1],
    z: origin[2] + a.x * ex[2] + a.y * ey[2] + a.z * ez[2],
  }));

  return [...atoms, ...placed];
}

/**
 * Places a 3D fragment with its attachment atom (index 0) at `pos`.
 */
export function placeFragmentAtPosition(
  atoms: Atom[],
  fragmentId: FragmentId,
  pos: Vec3
): Atom[] {
  const tpl = FRAGMENT_TEMPLATES.find((f) => f.id === fragmentId);
  if (!tpl) return atoms;
  return [
    ...atoms,
    ...tpl.atoms.map((a) => ({
      element: a.element,
      x: pos[0] + a.x,
      y: pos[1] + a.y,
      z: pos[2] + a.z,
    })),
  ];
}

const FRAG_VALENCE_TARGET: Record<string, number> = {
  C: 4, Si: 4, N: 3, P: 3, B: 3, O: 2, S: 2, F: 1, Cl: 1, Br: 1, I: 1,
};

function transformFragment(tplAtoms: Atom[], origin: Vec3, dir: Vec3): Atom[] {
  const [ex, ey, ez] = buildOrthonormalBasis(dir);
  return tplAtoms.map((a) => ({
    element: a.element,
    x: origin[0] + a.x * ex[0] + a.y * ey[0] + a.z * ez[0],
    y: origin[1] + a.x * ex[1] + a.y * ey[1] + a.z * ez[1],
    z: origin[2] + a.x * ex[2] + a.y * ey[2] + a.z * ez[2],
  }));
}

function findSingleBondNeighbor(bonds: Bond[], idx: number): number | null {
  const hits = bonds.filter((b) => !b.partial && (b.a === idx || b.b === idx));
  if (hits.length !== 1) return null;
  return hits[0].a === idx ? hits[0].b : hits[0].a;
}

function findTerminalHydrogen(atoms: Atom[], bonds: Bond[], atomIdx: number): number | null {
  for (const b of bonds) {
    if (b.partial || (b.a !== atomIdx && b.b !== atomIdx)) continue;
    const other = b.a === atomIdx ? b.b : b.a;
    if (atoms[other]?.element !== 'H') continue;
    const deg = bonds.reduce((acc, bd) => (!bd.partial && (bd.a === other || bd.b === other) ? acc + 1 : acc), 0);
    if (deg === 1) return other;
  }
  return null;
}

/**
 * Attaches a 3D fragment at `targetIdx` respecting valence when `autoH` is true:
 * - Clicking a terminal H replaces that H with the fragment along the parent→H bond.
 * - Clicking a saturated heavy atom replaces one of its terminal H atoms.
 * - Otherwise bonds the fragment extending outward from the centroid.
 */
export function attachFragmentWithValence(
  inputAtoms: Atom[],
  customBonds: Bond[] | null,
  fragmentId: FragmentId,
  targetIdx: number,
  autoH: boolean
): { atoms: Atom[]; customBonds: Bond[] | null } {
  const tpl = FRAGMENT_TEMPLATES.find((f) => f.id === fragmentId);
  const target = inputAtoms[targetIdx];
  if (!tpl || !target) {
    return { atoms: inputAtoms.map((a) => ({ ...a })), customBonds: customBonds ? customBonds.map((b) => ({ ...b })) : null };
  }

  const atoms = inputAtoms.map((a) => ({ ...a }));
  const bonds = (customBonds ?? inferBonds(atoms)).filter((b) => !b.partial);

  // Determine if we are replacing a terminal H atom (either clicked directly or on a saturated heavy atom)
  let replaceHIdx: number | null = null;
  let parentIdx: number = targetIdx;

  if (autoH && target.element === 'H') {
    const p = findSingleBondNeighbor(bonds, targetIdx);
    if (p !== null) {
      replaceHIdx = targetIdx;
      parentIdx = p;
    }
  } else if (autoH) {
    const targetVal = FRAG_VALENCE_TARGET[target.element] ?? 0;
    const orderSum = bonds
      .filter((b) => b.a === targetIdx || b.b === targetIdx)
      .reduce((acc, b) => acc + Math.max(1, Math.round(b.order ?? 1)), 0);
    if (targetVal > 0 && orderSum >= targetVal) {
      const hIdx = findTerminalHydrogen(atoms, bonds, targetIdx);
      if (hIdx !== null) {
        replaceHIdx = hIdx;
        parentIdx = targetIdx;
      }
    }
  }

  if (replaceHIdx !== null) {
    const parent = atoms[parentIdx];
    const hAtom = atoms[replaceHIdx];
    const dir = vecSub([hAtom.x, hAtom.y, hAtom.z], [parent.x, parent.y, parent.z]);
    const dirLen = Math.max(1e-6, Math.hypot(dir[0], dir[1], dir[2]));
    const unit: Vec3 = [dir[0] / dirLen, dir[1] / dirLen, dir[2] / dirLen];
    const bondLen = getElement(parent.element).covalentRadius + getElement(tpl.atoms[0].element).covalentRadius;
    const origin: Vec3 = [
      parent.x + unit[0] * bondLen,
      parent.y + unit[1] * bondLen,
      parent.z + unit[2] * bondLen,
    ];
    const placed = transformFragment(tpl.atoms, origin, unit);
    // Replace the H atom in place with tpl.atoms[0], append the rest
    atoms[replaceHIdx] = placed[0];
    const rest = placed.slice(1);
    const nextAtoms = [...atoms, ...rest];
    if (customBonds) {
      const fragBonds = inferBonds(placed).map((b) => ({
        ...b,
        a: b.a === 0 ? replaceHIdx! : atoms.length + b.a - 1,
        b: b.b === 0 ? replaceHIdx! : atoms.length + b.b - 1,
      }));
      return { atoms: nextAtoms, customBonds: [...customBonds.map((b) => ({ ...b })), ...fragBonds] };
    }
    return { atoms: nextAtoms, customBonds: null };
  }

  // Fallback: attach extending outward from centroid (preserving existing behavior)
  const nextAtoms = attachFragment(atoms, fragmentId, targetIdx);
  if (customBonds) {
    const baseLen = atoms.length;
    const placed = nextAtoms.slice(baseLen);
    const fragBonds = inferBonds(placed).map((b) => ({
      ...b,
      a: baseLen + b.a,
      b: baseLen + b.b,
    }));
    const linkBond: Bond = {
      a: Math.min(targetIdx, baseLen),
      b: Math.max(targetIdx, baseLen),
      order: 1,
      partial: false,
    };
    return { atoms: nextAtoms, customBonds: [...customBonds.map((b) => ({ ...b })), linkBond, ...fragBonds] };
  }
  return { atoms: nextAtoms, customBonds: null };
}
