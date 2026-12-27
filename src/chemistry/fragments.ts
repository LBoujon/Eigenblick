import { computeCentroid, getElement, inferBonds, vecSub } from './elements';
import type { Atom, Bond, Vec3 } from '../types';

export type FragmentCategory = 'organic' | 'rings' | 'ligands';

export type FragmentId =
  | 'ch3'
  | 'tbu'
  | 'oh'
  | 'nh2'
  | 'cooh'
  | 'cho'
  | 'no2'
  | 'cn'
  | 'cf3'
  | 'ph'
  | 'cy'
  | 'py'
  | 'im'
  | 'th'
  | 'pph3'
  | 'cp'
  | 'nhc'
  | 'co'
  | 'otf';

export interface FragmentTemplate {
  id: FragmentId;
  label: string;
  category: FragmentCategory;
  /** Local coordinates where atom 0 is the attachment atom at (0,0,0) and the group extends along +X. */
  atoms: Atom[];
}

function buildPPh3Atoms(): Atom[] {
  // Phosphorus at origin (0,0,0), three phenyl rings tilted at ~103° pyramidal cone extending along +X
  const atoms: Atom[] = [{ element: 'P', x: 0, y: 0, z: 0 }];
  const phLocal: Atom[] = [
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
  ];
  const rPC = 1.83;
  const cosCone = 0.34; // ~70° off +X => P-C-P ~ 103°
  const sinCone = Math.sqrt(1 - cosCone * cosCone);
  const twist = 0.58; // propeller twist so ortho-H atoms never clash

  for (let k = 0; k < 3; k += 1) {
    const phi = (k * 2 * Math.PI) / 3;
    const ex: Vec3 = [cosCone, sinCone * Math.cos(phi), sinCone * Math.sin(phi)];
    const ref: Vec3 = [0, -Math.sin(phi), Math.cos(phi)];
    const ezRaw: Vec3 = [
      ex[1] * ref[2] - ex[2] * ref[1],
      ex[2] * ref[0] - ex[0] * ref[2],
      ex[0] * ref[1] - ex[1] * ref[0],
    ];
    const ezLen = Math.hypot(ezRaw[0], ezRaw[1], ezRaw[2]) || 1;
    const ez0: Vec3 = [ezRaw[0] / ezLen, ezRaw[1] / ezLen, ezRaw[2] / ezLen];
    const ey: Vec3 = [
      ref[0] * Math.cos(twist) + ez0[0] * Math.sin(twist),
      ref[1] * Math.cos(twist) + ez0[1] * Math.sin(twist),
      ref[2] * Math.cos(twist) + ez0[2] * Math.sin(twist),
    ];
    const ez: Vec3 = [
      -ref[0] * Math.sin(twist) + ez0[0] * Math.cos(twist),
      -ref[1] * Math.sin(twist) + ez0[1] * Math.cos(twist),
      -ref[2] * Math.sin(twist) + ez0[2] * Math.cos(twist),
    ];
    const ox = ex[0] * rPC;
    const oy = ex[1] * rPC;
    const oz = ex[2] * rPC;
    for (const a of phLocal) {
      atoms.push({
        element: a.element,
        x: ox + a.x * ex[0] + a.y * ey[0] + a.z * ez[0],
        y: oy + a.x * ex[1] + a.y * ey[1] + a.z * ez[1],
        z: oz + a.x * ex[2] + a.y * ey[2] + a.z * ez[2],
      });
    }
  }
  return atoms;
}

function buildCpAtoms(): Atom[] {
  // Cyclopentadienyl C5H5 ring lying in YZ plane (normal along +X) shifted so C1 sits near origin
  // for clean attachment to metals or organic centers
  const rC = 1.21;
  const rH = 2.28;
  const atoms: Atom[] = [];
  for (let k = 0; k < 5; k += 1) {
    const a = (k * 2 * Math.PI) / 5;
    atoms.push({
      element: 'C',
      x: 0.45 * (1 - Math.cos(a)) * 0.0 + (k === 0 ? 0 : 0.22),
      y: rC * Math.sin(a),
      z: rC * (Math.cos(a) - 1),
    });
  }
  // Keep ring strictly planar in YZ plane centered at (0, 0, -rC) with C0 at (0,0,0)
  for (let k = 0; k < 5; k += 1) {
    atoms[k].x = 0;
  }
  for (let k = 0; k < 5; k += 1) {
    const a = (k * 2 * Math.PI) / 5;
    atoms.push({
      element: 'H',
      x: 0.12,
      y: rH * Math.sin(a),
      z: rH * Math.cos(a) - rC,
    });
  }
  return atoms;
}

export const FRAGMENT_TEMPLATES: FragmentTemplate[] = [
  // ── Organic functional groups ────────────────────────────────────────
  {
    id: 'ch3',
    label: '-CH₃',
    category: 'organic',
    atoms: [
      { element: 'C', x: 0, y: 0, z: 0 },
      { element: 'H', x: 0.36, y: 1.03, z: 0 },
      { element: 'H', x: 0.36, y: -0.515, z: 0.892 },
      { element: 'H', x: 0.36, y: -0.515, z: -0.892 },
    ],
  },
  {
    id: 'tbu',
    label: '-tBu',
    category: 'organic',
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      // 3 methyl carbons at tetrahedral cone along +X
      { element: 'C', x: 0.51, y: 1.44, z: 0.0 },
      { element: 'C', x: 0.51, y: -0.72, z: 1.25 },
      { element: 'C', x: 0.51, y: -0.72, z: -1.25 },
      // H on C1
      { element: 'H', x: 1.60, y: 1.44, z: 0.0 },
      { element: 'H', x: 0.15, y: 1.98, z: 0.89 },
      { element: 'H', x: 0.15, y: 1.98, z: -0.89 },
      // H on C2
      { element: 'H', x: 1.60, y: -0.72, z: 1.25 },
      { element: 'H', x: 0.15, y: -1.75, z: 1.25 },
      { element: 'H', x: 0.15, y: -0.21, z: 2.14 },
      // H on C3
      { element: 'H', x: 1.60, y: -0.72, z: -1.25 },
      { element: 'H', x: 0.15, y: -1.75, z: -1.25 },
      { element: 'H', x: 0.15, y: -0.21, z: -2.14 },
    ],
  },
  {
    id: 'oh',
    label: '-OH',
    category: 'organic',
    atoms: [
      { element: 'O', x: 0, y: 0, z: 0 },
      { element: 'H', x: 0.32, y: 0.91, z: 0 },
    ],
  },
  {
    id: 'nh2',
    label: '-NH₂',
    category: 'organic',
    atoms: [
      { element: 'N', x: 0, y: 0, z: 0 },
      { element: 'H', x: 0.36, y: 0.82, z: 0.48 },
      { element: 'H', x: 0.36, y: -0.82, z: 0.48 },
    ],
  },
  {
    id: 'cooh',
    label: '-COOH',
    category: 'organic',
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'O', x: 0.62, y: 1.06, z: 0.0 },
      { element: 'O', x: 0.68, y: -1.16, z: 0.0 },
      { element: 'H', x: 1.63, y: -1.02, z: 0.0 },
    ],
  },
  {
    id: 'cho',
    label: '-CHO',
    category: 'organic',
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'O', x: 0.61, y: 1.05, z: 0.0 },
      { element: 'H', x: 0.55, y: -0.95, z: 0.0 },
    ],
  },
  {
    id: 'no2',
    label: '-NO₂',
    category: 'organic',
    atoms: [
      { element: 'N', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'O', x: 0.59, y: 1.08, z: 0.0 },
      { element: 'O', x: 0.59, y: -1.08, z: 0.0 },
    ],
  },
  {
    id: 'cn',
    label: '-CN',
    category: 'organic',
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'N', x: 1.16, y: 0.0, z: 0.0 },
    ],
  },
  {
    id: 'cf3',
    label: '-CF₃',
    category: 'organic',
    atoms: [
      { element: 'C', x: 0, y: 0, z: 0 },
      { element: 'F', x: 0.45, y: 1.26, z: 0 },
      { element: 'F', x: 0.45, y: -0.63, z: 1.09 },
      { element: 'F', x: 0.45, y: -0.63, z: -1.09 },
    ],
  },

  // ── Rings & Heterocycles ─────────────────────────────────────────────
  {
    id: 'ph',
    label: '-Ph',
    category: 'rings',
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
    id: 'cy',
    label: '-Cy',
    category: 'rings',
    atoms: [
      // Chair cyclohexyl attached equatorially at C0(0,0,0)
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'C', x: 0.72, y: 1.26, z: 0.51 },
      { element: 'C', x: 2.16, y: 1.26, z: 0.0 },
      { element: 'C', x: 2.88, y: 0.0, z: 0.51 },
      { element: 'C', x: 2.16, y: -1.26, z: 0.0 },
      { element: 'C', x: 0.72, y: -1.26, z: 0.51 },
      { element: 'H', x: 0.0, y: 0.0, z: -1.09 },
      { element: 'H', x: 0.72, y: 1.26, z: 1.60 },
      { element: 'H', x: 0.21, y: 2.15, z: 0.14 },
      { element: 'H', x: 2.16, y: 1.26, z: -1.09 },
      { element: 'H', x: 2.67, y: 2.15, z: 0.37 },
      { element: 'H', x: 2.88, y: 0.0, z: 1.60 },
      { element: 'H', x: 3.92, y: 0.0, z: 0.18 },
      { element: 'H', x: 2.16, y: -1.26, z: -1.09 },
      { element: 'H', x: 2.67, y: -2.15, z: 0.37 },
      { element: 'H', x: 0.72, y: -1.26, z: 1.60 },
      { element: 'H', x: 0.21, y: -2.15, z: 0.14 },
    ],
  },
  {
    id: 'py',
    label: '-Py',
    category: 'rings',
    atoms: [
      // 4-Pyridyl (N at para position)
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'C', x: 0.70, y: 1.21, z: 0.0 },
      { element: 'C', x: 2.09, y: 1.18, z: 0.0 },
      { element: 'N', x: 2.74, y: 0.0, z: 0.0 },
      { element: 'C', x: 2.09, y: -1.18, z: 0.0 },
      { element: 'C', x: 0.70, y: -1.21, z: 0.0 },
      { element: 'H', x: 0.16, y: 2.15, z: 0.0 },
      { element: 'H', x: 2.65, y: 2.11, z: 0.0 },
      { element: 'H', x: 2.65, y: -2.11, z: 0.0 },
      { element: 'H', x: 0.16, y: -2.15, z: 0.0 },
    ],
  },
  {
    id: 'im',
    label: '-Im',
    category: 'rings',
    atoms: [
      // 1-Imidazolyl attached via N1
      { element: 'N', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'C', x: 0.82, y: 1.09, z: 0.0 },
      { element: 'N', x: 2.11, y: 0.72, z: 0.0 },
      { element: 'C', x: 2.12, y: -0.65, z: 0.0 },
      { element: 'C', x: 0.84, y: -1.10, z: 0.0 },
      { element: 'H', x: 0.45, y: 2.10, z: 0.0 },
      { element: 'H', x: 3.04, y: -1.22, z: 0.0 },
      { element: 'H', x: 0.48, y: -2.12, z: 0.0 },
    ],
  },
  {
    id: 'th',
    label: '-Th',
    category: 'rings',
    atoms: [
      // 2-Thienyl
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'S', x: 0.96, y: 1.42, z: 0.0 },
      { element: 'C', x: 2.48, y: 0.62, z: 0.0 },
      { element: 'C', x: 2.26, y: -0.74, z: 0.0 },
      { element: 'C', x: 0.89, y: -1.08, z: 0.0 },
      { element: 'H', x: 3.44, y: 1.12, z: 0.0 },
      { element: 'H', x: 3.05, y: -1.48, z: 0.0 },
      { element: 'H', x: 0.50, y: -2.09, z: 0.0 },
    ],
  },

  // ── Organometallic & Coordination Ligands ────────────────────────────
  {
    id: 'pph3',
    label: 'PPh₃',
    category: 'ligands',
    atoms: buildPPh3Atoms(),
  },
  {
    id: 'cp',
    label: 'Cp',
    category: 'ligands',
    atoms: buildCpAtoms(),
  },
  {
    id: 'nhc',
    label: 'NHC',
    category: 'ligands',
    atoms: [
      // N,N'-dimethyl-imidazol-2-ylidene carbene (carbenic C at origin)
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'N', x: 0.84, y: 1.07, z: 0.0 },
      { element: 'C', x: 2.15, y: 0.68, z: 0.0 },
      { element: 'C', x: 2.15, y: -0.68, z: 0.0 },
      { element: 'N', x: 0.84, y: -1.07, z: 0.0 },
      { element: 'H', x: 3.01, y: 1.33, z: 0.0 },
      { element: 'H', x: 3.01, y: -1.33, z: 0.0 },
      // N-methyl groups
      { element: 'C', x: 0.38, y: 2.45, z: 0.0 },
      { element: 'H', x: -0.71, y: 2.47, z: 0.0 },
      { element: 'H', x: 0.75, y: 2.98, z: 0.89 },
      { element: 'H', x: 0.75, y: 2.98, z: -0.89 },
      { element: 'C', x: 0.38, y: -2.45, z: 0.0 },
      { element: 'H', x: -0.71, y: -2.47, z: 0.0 },
      { element: 'H', x: 0.75, y: -2.98, z: 0.89 },
      { element: 'H', x: 0.75, y: -2.98, z: -0.89 },
    ],
  },
  {
    id: 'co',
    label: '-CO',
    category: 'ligands',
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'O', x: 1.14, y: 0.0, z: 0.0 },
    ],
  },
  {
    id: 'otf',
    label: '-OTf',
    category: 'ligands',
    atoms: [
      { element: 'O', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'S', x: 1.28, y: 0.86, z: 0.0 },
      { element: 'O', x: 1.16, y: 1.72, z: 1.18 },
      { element: 'O', x: 1.16, y: 1.72, z: -1.18 },
      { element: 'C', x: 2.75, y: -0.22, z: 0.0 },
      { element: 'F', x: 3.87, y: 0.51, z: 0.0 },
      { element: 'F', x: 2.75, y: -0.99, z: 1.09 },
      { element: 'F', x: 2.75, y: -0.99, z: -1.09 },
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
      .reduce((acc, b) => acc + Math.max(1, b.order ?? 1), 0);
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
