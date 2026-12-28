import { computeCentroid, getElement, inferBonds, vecSub } from './elements';
import type { Atom, Bond, Vec3 } from '../types';

export type FragmentCategory = 'organic' | 'rings' | 'ligands' | 'custom';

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
  | 'chex'
  | 'cpn'
  | 'cbu'
  | 'cpr'
  | 'py'
  | 'pym'
  | 'pip'
  | 'fur'
  | 'pyr'
  | 'im'
  | 'th'
  | 'thf'
  | 'mor'
  | 'naph'
  | 'ind'
  | 'quin'
  | 'pph3'
  | 'cp'
  | 'nhc'
  | 'co'
  | 'otf';

export interface FragmentTemplate {
  id: string;
  label: string;
  nameEn?: string;
  nameEs?: string;
  formula?: string;
  category: FragmentCategory;
  /** Local coordinates where atom 0 is the attachment atom at (0,0,0) and the group extends along +X. */
  atoms: Atom[];
  /** Optional hydrogen attached to atom 0 when placed standalone on empty space (whole molecule / ring). */
  anchorHydrogen?: Atom;
  /** Optional explicit bonds (indexing into `atoms`) preserving double/aromatic bond orders. */
  bonds?: Bond[];
}

export interface CustomFragmentTemplate extends FragmentTemplate {
  category: 'custom';
}

const CUSTOM_FRAGMENTS_KEY = 'eigenblick:customFragments:v1';

export function resolveFragmentTemplate(
  fragmentId: string,
  customFragments: CustomFragmentTemplate[] = []
): FragmentTemplate | undefined {
  return (
    FRAGMENT_TEMPLATES.find((f) => f.id === fragmentId) ??
    customFragments.find((f) => f.id === fragmentId)
  );
}

export function loadCustomFragments(): CustomFragmentTemplate[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_FRAGMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: CustomFragmentTemplate[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' && item.id.trim() ? item.id : '';
      const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 24) : '';
      if (!id || !label || !Array.isArray(item.atoms) || item.atoms.length === 0) continue;
      const atoms: Atom[] = [];
      for (const a of item.atoms) {
        if (
          a &&
          typeof a.element === 'string' &&
          Number.isFinite(a.x) &&
          Number.isFinite(a.y) &&
          Number.isFinite(a.z)
        ) {
          atoms.push({ element: a.element, x: Number(a.x), y: Number(a.y), z: Number(a.z) });
        }
      }
      if (atoms.length > 0) {
        out.push({ id, label, category: 'custom', atoms });
      }
    }
    return out.slice(0, 48);
  } catch {
    return [];
  }
}

export function saveCustomFragments(list: CustomFragmentTemplate[]): void {
  try {
    window.localStorage.setItem(CUSTOM_FRAGMENTS_KEY, JSON.stringify(list.slice(0, 48)));
  } catch {
    // ignore storage quota errors
  }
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

// ── Whole-Ring 3D Geometry Builders ────────────────────────────────────────

interface BuiltRing {
  atoms: Atom[];
  anchorHydrogen?: Atom;
  bonds: Bond[];
}

function r4(n: number): number {
  return Number(n.toFixed(4));
}

function chLength(el: string): number {
  if (el === 'N') return 1.01;
  if (el === 'O') return 0.97;
  if (el === 'S') return 1.34;
  return 1.09;
}

/**
 * Builds a planar regular N-membered ring with atom 0 at (0,0,0) and ring center along +X.
 * Ring atoms occupy indices 0..n-1.
 */
function buildPlanarRing(
  elements: string[],
  radius: number,
  doublePairs: [number, number][],
  hIndices: number[],
  attachIdx = 0
): BuiltRing {
  const n = elements.length;
  const ringPts: Vec3[] = [];
  // Center at (radius, 0, 0), vertex 0 at (0, 0, 0)
  for (let i = 0; i < n; i += 1) {
    const theta = Math.PI + (2 * Math.PI * i) / n;
    ringPts.push([radius + radius * Math.cos(theta), radius * Math.sin(theta), 0]);
  }

  const atoms: Atom[] = ringPts.map((p, i) => ({
    element: elements[i],
    x: r4(p[0]),
    y: r4(p[1]),
    z: r4(p[2]),
  }));

  const doubleSet = new Set<string>(
    doublePairs.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`)
  );
  const bonds: Bond[] = [];
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const key = `${Math.min(i, j)}-${Math.max(i, j)}`;
    bonds.push({
      a: i,
      b: j,
      order: doubleSet.has(key) ? 2 : 1,
      partial: false,
    });
  }

  let anchorHydrogen: Atom | undefined;
  for (const idx of hIndices) {
    const p = ringPts[idx];
    // Outward radial unit vector from ring center (radius, 0, 0)
    const dx = p[0] - radius;
    const dy = p[1];
    const len = Math.hypot(dx, dy) || 1;
    const bl = chLength(elements[idx]);
    const hAtom: Atom = {
      element: 'H',
      x: r4(p[0] + (dx / len) * bl),
      y: r4(p[1] + (dy / len) * bl),
      z: 0,
    };
    if (idx === attachIdx) {
      anchorHydrogen = hAtom;
    } else {
      bonds.push({ a: idx, b: atoms.length, order: 1, partial: false });
      atoms.push(hAtom);
    }
  }

  return { atoms, anchorHydrogen, bonds };
}

/**
 * Builds a saturated 3D chair 6-membered ring (cyclohexane, piperidine, morpholine)
 * with atom 0 at (0,0,0) and ring center along +X. Equatorial H on atom 0 is stored as anchorHydrogen.
 */
function buildChairRing(
  elements: string[],
  hPerAtom: number[],
  radius = 1.44,
  zPucker = 0.255
): BuiltRing {
  const pts: Vec3[] = [];
  for (let i = 0; i < 6; i += 1) {
    const theta = Math.PI + (i * Math.PI) / 3;
    const z = i % 2 === 0 ? -zPucker : zPucker;
    pts.push([radius + radius * Math.cos(theta), radius * Math.sin(theta), z]);
  }
  // Shift vertically so atom 0 sits at exact origin (0,0,0)
  const z0 = pts[0][2];
  const shiftedPts: Vec3[] = pts.map((p) => [p[0], p[1], p[2] - z0]);
  const centerZ = -z0;

  const atoms: Atom[] = shiftedPts.map((p, i) => ({
    element: elements[i],
    x: r4(p[0]),
    y: r4(p[1]),
    z: r4(p[2]),
  }));
  const bonds: Bond[] = [];
  for (let i = 0; i < 6; i += 1) {
    bonds.push({ a: i, b: (i + 1) % 6, order: 1, partial: false });
  }

  let anchorHydrogen: Atom | undefined;
  for (let i = 0; i < 6; i += 1) {
    const count = hPerAtom[i] ?? 0;
    if (count <= 0) continue;
    const p = shiftedPts[i];
    const bl = chLength(elements[i]);
    const dx = p[0] - radius;
    const dy = p[1];
    const rLen = Math.hypot(dx, dy) || 1;
    const sign = i % 2 === 0 ? -1 : 1; // matches local chair flap direction

    // Equatorial vector (outward and slightly opposite to axial flap)
    const eqRaw: Vec3 = [(dx / rLen) * 0.943, (dy / rLen) * 0.943, -sign * 0.333];
    const eqLen = Math.hypot(eqRaw[0], eqRaw[1], eqRaw[2]) || 1;
    const eqH: Atom = {
      element: 'H',
      x: r4(p[0] + (eqRaw[0] / eqLen) * bl),
      y: r4(p[1] + (eqRaw[1] / eqLen) * bl),
      z: r4(p[2] + (eqRaw[2] / eqLen) * bl),
    };

    // Axial vector (nearly perpendicular to ring plane along sign)
    const axH: Atom = {
      element: 'H',
      x: r4(p[0]),
      y: r4(p[1]),
      z: r4(p[2] + sign * bl + (centerZ - centerZ)),
    };

    if (i === 0) {
      // Keep equatorial H as removable attachment H for clean substituent attachment
      anchorHydrogen = eqH;
      if (count >= 2) {
        bonds.push({ a: 0, b: atoms.length, order: 1, partial: false });
        atoms.push(axH);
      }
    } else {
      bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
      atoms.push(eqH);
      if (count >= 2) {
        bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
        atoms.push(axH);
      }
    }
  }

  return { atoms, anchorHydrogen, bonds };
}

/** Builds a 3D puckered cyclopentane (envelope) with atom 0 at (0,0,0). */
function buildCyclopentane(): BuiltRing {
  const r = 1.31;
  const zOffsets = [0, 0, 0.38, 0, 0];
  const pts: Vec3[] = [];
  for (let i = 0; i < 5; i += 1) {
    const theta = Math.PI + (2 * Math.PI * i) / 5;
    pts.push([r + r * Math.cos(theta), r * Math.sin(theta), zOffsets[i]]);
  }
  const atoms: Atom[] = pts.map((p) => ({ element: 'C', x: r4(p[0]), y: r4(p[1]), z: r4(p[2]) }));
  const bonds: Bond[] = [];
  for (let i = 0; i < 5; i += 1) bonds.push({ a: i, b: (i + 1) % 5, order: 1, partial: false });

  let anchorHydrogen: Atom | undefined;
  const bl = 1.09;
  for (let i = 0; i < 5; i += 1) {
    const p = pts[i];
    const dx = p[0] - r;
    const dy = p[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const h1: Atom = { element: 'H', x: r4(p[0] + ux * bl * 0.58), y: r4(p[1] + uy * bl * 0.58), z: r4(p[2] + bl * 0.815) };
    const h2: Atom = { element: 'H', x: r4(p[0] + ux * bl * 0.58), y: r4(p[1] + uy * bl * 0.58), z: r4(p[2] - bl * 0.815) };
    if (i === 0) {
      anchorHydrogen = h1;
      bonds.push({ a: 0, b: atoms.length, order: 1, partial: false });
      atoms.push(h2);
    } else {
      bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
      atoms.push(h1);
      bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
      atoms.push(h2);
    }
  }
  return { atoms, anchorHydrogen, bonds };
}

/** Builds a 3D saturated ring (cyclopropane/cyclobutane) with proper CH2 geometry. */
function buildSmallCycloalkane(sides: 3 | 4, sideLen: number, puckerZ = 0): BuiltRing {
  const r = sideLen / (2 * Math.sin(Math.PI / sides));
  const pts: Vec3[] = [];
  for (let i = 0; i < sides; i += 1) {
    const theta = Math.PI + (2 * Math.PI * i) / sides;
    const z = sides === 4 ? (i % 2 === 0 ? -puckerZ : puckerZ) : 0;
    pts.push([r + r * Math.cos(theta), r * Math.sin(theta), z]);
  }
  const z0 = pts[0][2];
  const shiftedPts: Vec3[] = pts.map((p) => [p[0], p[1], p[2] - z0]);
  const atoms: Atom[] = shiftedPts.map((p) => ({ element: 'C', x: r4(p[0]), y: r4(p[1]), z: r4(p[2]) }));
  const bonds: Bond[] = [];
  for (let i = 0; i < sides; i += 1) bonds.push({ a: i, b: (i + 1) % sides, order: 1, partial: false });

  let anchorHydrogen: Atom | undefined;
  const bl = 1.09;
  for (let i = 0; i < sides; i += 1) {
    const p = shiftedPts[i];
    const dx = p[0] - r;
    const dy = p[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const h1: Atom = { element: 'H', x: r4(p[0] + ux * bl * 0.56), y: r4(p[1] + uy * bl * 0.56), z: r4(p[2] + bl * 0.828) };
    const h2: Atom = { element: 'H', x: r4(p[0] + ux * bl * 0.56), y: r4(p[1] + uy * bl * 0.56), z: r4(p[2] - bl * 0.828) };
    if (i === 0) {
      anchorHydrogen = h1;
      bonds.push({ a: 0, b: atoms.length, order: 1, partial: false });
      atoms.push(h2);
    } else {
      bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
      atoms.push(h1);
      bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
      atoms.push(h2);
    }
  }
  return { atoms, anchorHydrogen, bonds };
}

/** Builds a 3D half-chair cyclohexene ring with C2=C3 double bond opposite the attachment atom C0 (or C3=C4). */
function buildCyclohexene(): BuiltRing {
  const r = 1.41;
  // Vertices 0..5 around ring, with C2=C3 slightly shorter & strictly coplanar
  const pts: Vec3[] = [
    [0.0, 0.0, -0.18],
    [0.72, 1.24, 0.18],
    [2.13, 1.24, 0.0],
    [2.82, 0.04, 0.0],
    [2.13, -1.21, 0.0],
    [0.72, -1.23, 0.0],
  ];
  // Double bond between C3 and C4 (indices 3, 4) kept planar
  const z0 = pts[0][2];
  const sp: Vec3[] = pts.map((p) => [p[0], p[1], p[2] - z0]);
  const atoms: Atom[] = sp.map((p) => ({ element: 'C', x: r4(p[0]), y: r4(p[1]), z: r4(p[2]) }));
  const bonds: Bond[] = [
    { a: 0, b: 1, order: 1, partial: false },
    { a: 1, b: 2, order: 1, partial: false },
    { a: 2, b: 3, order: 2, partial: false },
    { a: 3, b: 4, order: 1, partial: false },
    { a: 4, b: 5, order: 1, partial: false },
    { a: 5, b: 0, order: 1, partial: false },
  ];
  const hCounts = [2, 2, 1, 1, 2, 2];
  let anchorHydrogen: Atom | undefined;
  const cx = r;
  for (let i = 0; i < 6; i += 1) {
    const p = sp[i];
    const dx = p[0] - cx;
    const dy = p[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const bl = 1.09;
    if (hCounts[i] === 1) {
      bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
      atoms.push({ element: 'H', x: r4(p[0] + ux * bl), y: r4(p[1] + uy * bl), z: r4(p[2]) });
    } else {
      const h1: Atom = { element: 'H', x: r4(p[0] + ux * bl * 0.62), y: r4(p[1] + uy * bl * 0.62), z: r4(p[2] + bl * 0.785) };
      const h2: Atom = { element: 'H', x: r4(p[0] + ux * bl * 0.62), y: r4(p[1] + uy * bl * 0.62), z: r4(p[2] - bl * 0.785) };
      if (i === 0) {
        anchorHydrogen = h1;
        bonds.push({ a: 0, b: atoms.length, order: 1, partial: false });
        atoms.push(h2);
      } else {
        bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
        atoms.push(h1);
        bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
        atoms.push(h2);
      }
    }
  }
  return { atoms, anchorHydrogen, bonds };
}

/** Builds a saturated 5-ring heterocycle (THF) with atom 0 at C2(0,0,0). */
function buildThf(): BuiltRing {
  const r = 1.24;
  const elements = ['C', 'O', 'C', 'C', 'C'];
  const zOffsets = [0, 0.22, 0, -0.18, 0.14];
  const pts: Vec3[] = [];
  for (let i = 0; i < 5; i += 1) {
    const theta = Math.PI + (2 * Math.PI * i) / 5;
    pts.push([r + r * Math.cos(theta), r * Math.sin(theta), zOffsets[i]]);
  }
  const atoms: Atom[] = pts.map((p, i) => ({ element: elements[i], x: r4(p[0]), y: r4(p[1]), z: r4(p[2]) }));
  const bonds: Bond[] = [];
  for (let i = 0; i < 5; i += 1) bonds.push({ a: i, b: (i + 1) % 5, order: 1, partial: false });

  let anchorHydrogen: Atom | undefined;
  const bl = 1.09;
  for (let i = 0; i < 5; i += 1) {
    if (elements[i] === 'O') continue;
    const p = pts[i];
    const dx = p[0] - r;
    const dy = p[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const h1: Atom = { element: 'H', x: r4(p[0] + ux * bl * 0.58), y: r4(p[1] + uy * bl * 0.58), z: r4(p[2] + bl * 0.815) };
    const h2: Atom = { element: 'H', x: r4(p[0] + ux * bl * 0.58), y: r4(p[1] + uy * bl * 0.58), z: r4(p[2] - bl * 0.815) };
    if (i === 0) {
      anchorHydrogen = h1;
      bonds.push({ a: 0, b: atoms.length, order: 1, partial: false });
      atoms.push(h2);
    } else {
      bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
      atoms.push(h1);
      bonds.push({ a: i, b: atoms.length, order: 1, partial: false });
      atoms.push(h2);
    }
  }
  return { atoms, anchorHydrogen, bonds };
}

/** Builds planar fused 6,6-bicyclic aromatic ring (Naphthalene, Quinoline) with atom 0 at β-C2(0,0,0). */
function buildBicyclic66(nAtIdx?: number): BuiltRing {
  const s = 1.40;
  const h = s * Math.sqrt(3) * 0.5;
  // Two fused hexagons sharing bond (3, 4)
  const rawPts: Vec3[] = [
    [0.0, 0.0, 0],           // 0: C2 (attach, left-bottom)
    [0.0, s, 0],             // 1: C3 (left-top)
    [h, 1.5 * s, 0],         // 2: C4
    [2 * h, s, 0],           // 3: C4a (bridge top)
    [2 * h, 0.0, 0],         // 4: C8a (bridge bottom)
    [h, -0.5 * s, 0],        // 5: C1
    [3 * h, 1.5 * s, 0],     // 6: C5
    [4 * h, s, 0],           // 7: C6
    [4 * h, 0.0, 0],         // 8: C7
    [3 * h, -0.5 * s, 0],    // 9: C8
  ];
  const c1: Vec3 = [h, 0.5 * s, 0];
  const c2: Vec3 = [3 * h, 0.5 * s, 0];

  const elements = rawPts.map((_, i) => (i === nAtIdx ? 'N' : 'C'));
  const atoms: Atom[] = rawPts.map((p, i) => ({
    element: elements[i],
    x: r4(p[0]),
    y: r4(p[1]),
    z: 0,
  }));

  const bonds: Bond[] = [
    { a: 0, b: 1, order: 1, partial: false },
    { a: 1, b: 2, order: 2, partial: false },
    { a: 2, b: 3, order: 1, partial: false },
    { a: 3, b: 4, order: 2, partial: false },
    { a: 4, b: 5, order: 1, partial: false },
    { a: 5, b: 0, order: 2, partial: false },
    { a: 3, b: 6, order: 1, partial: false },
    { a: 6, b: 7, order: 2, partial: false },
    { a: 7, b: 8, order: 1, partial: false },
    { a: 8, b: 9, order: 2, partial: false },
    { a: 9, b: 4, order: 1, partial: false },
  ];

  let anchorHydrogen: Atom | undefined;
  const hNodes: { idx: number; ctr: Vec3 }[] = [
    { idx: 0, ctr: c1 },
    { idx: 1, ctr: c1 },
    { idx: 2, ctr: c1 },
    { idx: 5, ctr: c1 },
    { idx: 6, ctr: c2 },
    { idx: 7, ctr: c2 },
    { idx: 8, ctr: c2 },
    { idx: 9, ctr: c2 },
  ];

  for (const { idx, ctr } of hNodes) {
    if (elements[idx] === 'N') continue;
    const p = rawPts[idx];
    const dx = p[0] - ctr[0];
    const dy = p[1] - ctr[1];
    const len = Math.hypot(dx, dy) || 1;
    const bl = 1.09;
    const hAtom: Atom = { element: 'H', x: r4(p[0] + (dx / len) * bl), y: r4(p[1] + (dy / len) * bl), z: 0 };
    if (idx === 0) {
      anchorHydrogen = hAtom;
    } else {
      bonds.push({ a: idx, b: atoms.length, order: 1, partial: false });
      atoms.push(hAtom);
    }
  }

  return { atoms, anchorHydrogen, bonds };
}

/** Builds planar Indole (C8H7N) with N1 at (0,0,0) facing outward along -X. */
function buildIndole(): BuiltRing {
  const s = 1.39;
  const h = s * Math.sqrt(3) * 0.5;
  // Benzene ring on the right sharing vertical edge (2, 3) with pyrrole 5-ring on the left
  const bx = 1.35;
  const bPts: Vec3[] = [
    [bx, s, 0],            // 0: C3a (bridge top)
    [bx, 0, 0],            // 1: C7a (bridge bottom)
    [bx + h, -0.5 * s, 0], // 2: C7
    [bx + 2 * h, 0, 0],    // 3: C6
    [bx + 2 * h, s, 0],    // 4: C5
    [bx + h, 1.5 * s, 0],  // 5: C4
  ];
  // Pyrrole apexes attached to (0, 1): N1 at bottom-left, C2 at far left, C3 at top-left
  const pPts: Vec3[] = [
    [bx - 1.30, -0.42, 0],      // 6: N1 (attach atom when placed first)
    [bx - 2.11, 0.70, 0],       // 7: C2
    [bx - 1.30, s + 0.42, 0],   // 8: C3
  ];

  // Reorder so N1 is index 0 shifted to (0, 0, 0)
  const allPts: Vec3[] = [pPts[0], pPts[1], pPts[2], bPts[0], bPts[1], bPts[2], bPts[3], bPts[4], bPts[5]];
  const elements = ['N', 'C', 'C', 'C', 'C', 'C', 'C', 'C', 'C'];
  const ox = allPts[0][0];
  const oy = allPts[0][1];
  const pts: Vec3[] = allPts.map((p) => [p[0] - ox, p[1] - oy, 0]);

  const atoms: Atom[] = pts.map((p, i) => ({ element: elements[i], x: r4(p[0]), y: r4(p[1]), z: 0 }));
  const bonds: Bond[] = [
    // Pyrrole ring: N1(0)-C2(1)=C3(2)-C3a(3)=C7a(4)-N1(0)
    { a: 0, b: 1, order: 1, partial: false },
    { a: 1, b: 2, order: 2, partial: false },
    { a: 2, b: 3, order: 1, partial: false },
    { a: 3, b: 4, order: 2, partial: false },
    { a: 4, b: 0, order: 1, partial: false },
    // Benzene fused ring: C7a(4)-C7(5)=C6(6)-C5(7)=C4(8)-C3a(3)
    { a: 4, b: 5, order: 1, partial: false },
    { a: 5, b: 6, order: 2, partial: false },
    { a: 6, b: 7, order: 1, partial: false },
    { a: 7, b: 8, order: 2, partial: false },
    { a: 8, b: 3, order: 1, partial: false },
  ];

  const cP: Vec3 = [
    (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0] + pts[4][0]) / 5,
    (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1] + pts[4][1]) / 5,
    0,
  ];
  const cB: Vec3 = [
    (pts[3][0] + pts[4][0] + pts[5][0] + pts[6][0] + pts[7][0] + pts[8][0]) / 6,
    (pts[3][1] + pts[4][1] + pts[5][1] + pts[6][1] + pts[7][1] + pts[8][1]) / 6,
    0,
  ];

  let anchorHydrogen: Atom | undefined;
  const hNodes: { idx: number; ctr: Vec3 }[] = [
    { idx: 0, ctr: cP },
    { idx: 1, ctr: cP },
    { idx: 2, ctr: cP },
    { idx: 5, ctr: cB },
    { idx: 6, ctr: cB },
    { idx: 7, ctr: cB },
    { idx: 8, ctr: cB },
  ];
  for (const { idx, ctr } of hNodes) {
    const p = pts[idx];
    const dx = p[0] - ctr[0];
    const dy = p[1] - ctr[1];
    const len = Math.hypot(dx, dy) || 1;
    const bl = chLength(elements[idx]);
    const hAtom: Atom = { element: 'H', x: r4(p[0] + (dx / len) * bl), y: r4(p[1] + (dy / len) * bl), z: 0 };
    if (idx === 0) {
      anchorHydrogen = hAtom;
    } else {
      bonds.push({ a: idx, b: atoms.length, order: 1, partial: false });
      atoms.push(hAtom);
    }
  }
  return { atoms, anchorHydrogen, bonds };
}

const BUILT_BENZENE = buildPlanarRing(['C', 'C', 'C', 'C', 'C', 'C'], 1.40, [[0, 1], [2, 3], [4, 5]], [0, 1, 2, 3, 4, 5]);
const BUILT_CYCLOHEXANE = buildChairRing(['C', 'C', 'C', 'C', 'C', 'C'], [2, 2, 2, 2, 2, 2]);
const BUILT_CYCLOHEXENE = buildCyclohexene();
const BUILT_CYCLOPENTANE = buildCyclopentane();
const BUILT_CYCLOBUTANE = buildSmallCycloalkane(4, 1.54, 0.16);
const BUILT_CYCLOPROPANE = buildSmallCycloalkane(3, 1.51, 0);
const BUILT_PYRIDINE = buildPlanarRing(['C', 'C', 'C', 'N', 'C', 'C'], 1.38, [[0, 1], [2, 3], [4, 5]], [0, 1, 2, 4, 5]);
const BUILT_PYRIMIDINE = buildPlanarRing(['C', 'C', 'N', 'C', 'N', 'C'], 1.36, [[0, 1], [2, 3], [4, 5]], [0, 1, 3, 5]);
const BUILT_PIPERIDINE = buildChairRing(['C', 'C', 'C', 'N', 'C', 'C'], [2, 2, 2, 1, 2, 2]);
const BUILT_FURAN = buildPlanarRing(['C', 'C', 'O', 'C', 'C'], 1.18, [[0, 1], [3, 4]], [0, 1, 3, 4]);
const BUILT_PYRROLE = buildPlanarRing(['N', 'C', 'C', 'C', 'C'], 1.20, [[1, 2], [3, 4]], [0, 1, 2, 3, 4]);
const BUILT_IMIDAZOLE = buildPlanarRing(['N', 'C', 'N', 'C', 'C'], 1.19, [[1, 2], [3, 4]], [0, 1, 3, 4]);
const BUILT_THIOPHENE = buildPlanarRing(['C', 'S', 'C', 'C', 'C'], 1.28, [[2, 3], [4, 0]], [0, 2, 3, 4]);
const BUILT_THF = buildThf();
const BUILT_MORPHOLINE = buildChairRing(['C', 'C', 'O', 'C', 'C', 'N'], [2, 2, 0, 2, 2, 1]);
const BUILT_NAPHTHALENE = buildBicyclic66();
const BUILT_INDOLE = buildIndole();
const BUILT_QUINOLINE = buildBicyclic66(5);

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

  // ── Whole Rings, Heterocycles & Bicyclics (18 building blocks) ───────
  {
    id: 'ph',
    label: 'Ph',
    nameEn: 'Benzene',
    nameEs: 'Benceno',
    formula: 'C₆H₆',
    category: 'rings',
    ...BUILT_BENZENE,
  },
  {
    id: 'cy',
    label: 'Cy',
    nameEn: 'Cyclohexane',
    nameEs: 'Ciclohexano',
    formula: 'C₆H₁₂',
    category: 'rings',
    ...BUILT_CYCLOHEXANE,
  },
  {
    id: 'chex',
    label: 'cHx=',
    nameEn: 'Cyclohexene',
    nameEs: 'Ciclohexeno',
    formula: 'C₆H₁₀',
    category: 'rings',
    ...BUILT_CYCLOHEXENE,
  },
  {
    id: 'cpn',
    label: 'cPn',
    nameEn: 'Cyclopentane',
    nameEs: 'Ciclopentano',
    formula: 'C₅H₁₀',
    category: 'rings',
    ...BUILT_CYCLOPENTANE,
  },
  {
    id: 'cbu',
    label: 'cBu',
    nameEn: 'Cyclobutane',
    nameEs: 'Ciclobutano',
    formula: 'C₄H₈',
    category: 'rings',
    ...BUILT_CYCLOBUTANE,
  },
  {
    id: 'cpr',
    label: 'cPr',
    nameEn: 'Cyclopropane',
    nameEs: 'Ciclopropano',
    formula: 'C₃H₆',
    category: 'rings',
    ...BUILT_CYCLOPROPANE,
  },
  {
    id: 'py',
    label: 'Py',
    nameEn: 'Pyridine',
    nameEs: 'Piridina',
    formula: 'C₅H₅N',
    category: 'rings',
    ...BUILT_PYRIDINE,
  },
  {
    id: 'pym',
    label: 'Pym',
    nameEn: 'Pyrimidine',
    nameEs: 'Pirimidina',
    formula: 'C₄H₄N₂',
    category: 'rings',
    ...BUILT_PYRIMIDINE,
  },
  {
    id: 'pip',
    label: 'Pip',
    nameEn: 'Piperidine',
    nameEs: 'Piperidina',
    formula: 'C₅H₁₁N',
    category: 'rings',
    ...BUILT_PIPERIDINE,
  },
  {
    id: 'fur',
    label: 'Fur',
    nameEn: 'Furan',
    nameEs: 'Furano',
    formula: 'C₄H₄O',
    category: 'rings',
    ...BUILT_FURAN,
  },
  {
    id: 'pyr',
    label: 'Pyrr',
    nameEn: 'Pyrrole',
    nameEs: 'Pirrol',
    formula: 'C₄H₅N',
    category: 'rings',
    ...BUILT_PYRROLE,
  },
  {
    id: 'im',
    label: 'Im',
    nameEn: 'Imidazole',
    nameEs: 'Imidazol',
    formula: 'C₃H₄N₂',
    category: 'rings',
    ...BUILT_IMIDAZOLE,
  },
  {
    id: 'th',
    label: 'Th',
    nameEn: 'Thiophene',
    nameEs: 'Tiofeno',
    formula: 'C₄H₄S',
    category: 'rings',
    ...BUILT_THIOPHENE,
  },
  {
    id: 'thf',
    label: 'THF',
    nameEn: 'Tetrahydrofuran',
    nameEs: 'Tetrahidrofurano',
    formula: 'C₄H₈O',
    category: 'rings',
    ...BUILT_THF,
  },
  {
    id: 'mor',
    label: 'Mor',
    nameEn: 'Morpholine',
    nameEs: 'Morfolina',
    formula: 'C₄H₉NO',
    category: 'rings',
    ...BUILT_MORPHOLINE,
  },
  {
    id: 'naph',
    label: 'Naph',
    nameEn: 'Naphthalene',
    nameEs: 'Naftaleno',
    formula: 'C₁₀H₈',
    category: 'rings',
    ...BUILT_NAPHTHALENE,
  },
  {
    id: 'ind',
    label: 'Ind',
    nameEn: 'Indole',
    nameEs: 'Indol',
    formula: 'C₈H₇N',
    category: 'rings',
    ...BUILT_INDOLE,
  },
  {
    id: 'quin',
    label: 'Quin',
    nameEn: 'Quinoline',
    nameEs: 'Quinolina',
    formula: 'C₉H₇N',
    category: 'rings',
    ...BUILT_QUINOLINE,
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
 * Creates a reusable 3D custom fragment aligned to the canonical local frame:
 * anchor atom at (0, 0, 0) and bulk centroid extending along +X.
 * If `selectedIndices` is non-empty, extracts those atoms with `selectedIndices[0]` as anchor.
 */
export function createCustomFragmentFromAtoms(
  atoms: Atom[],
  selectedIndices: number[],
  label: string,
  id?: string
): CustomFragmentTemplate | null {
  const validIndices =
    selectedIndices.length > 0
      ? Array.from(new Set(selectedIndices.filter((i) => i >= 0 && i < atoms.length)))
      : atoms.map((_, i) => i);
  if (validIndices.length === 0) return null;

  // Choose anchor: first selected atom, or first heavy atom when saving entire molecule
  let anchorPosInSubset = 0;
  if (selectedIndices.length === 0) {
    const heavyIdx = validIndices.findIndex((i) => atoms[i].element !== 'H');
    if (heavyIdx >= 0) anchorPosInSubset = heavyIdx;
  }

  const ordered = [
    validIndices[anchorPosInSubset],
    ...validIndices.filter((_, idx) => idx !== anchorPosInSubset),
  ];
  const subset = ordered.map((idx) => atoms[idx]);
  const anchor = subset[0];

  // Translate anchor to origin
  const shifted = subset.map((a) => ({
    element: a.element,
    x: a.x - anchor.x,
    y: a.y - anchor.y,
    z: a.z - anchor.z,
  }));

  // Orient centroid of non-anchor atoms along +X for natural outward attachment
  let cx = 0;
  let cy = 0;
  let cz = 0;
  if (shifted.length > 1) {
    for (let i = 1; i < shifted.length; i += 1) {
      cx += shifted[i].x;
      cy += shifted[i].y;
      cz += shifted[i].z;
    }
    cx /= shifted.length - 1;
    cy /= shifted.length - 1;
    cz /= shifted.length - 1;
  }

  const dirLen = Math.hypot(cx, cy, cz);
  const [ex, ey, ez] = buildOrthonormalBasis(dirLen > 1e-4 ? [cx, cy, cz] : [1, 0, 0]);
  const aligned: Atom[] = shifted.map((a) => ({
    element: a.element,
    x: Number((a.x * ex[0] + a.y * ex[1] + a.z * ex[2]).toFixed(4)),
    y: Number((a.x * ey[0] + a.y * ey[1] + a.z * ey[2]).toFixed(4)),
    z: Number((a.x * ez[0] + a.y * ez[1] + a.z * ez[2]).toFixed(4)),
  }));

  const cleanLabel = label.trim().slice(0, 24) || 'Scaffold';
  return {
    id: id ?? `custom:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: cleanLabel,
    category: 'custom',
    atoms: aligned,
  };
}

/**
 * Attaches a 3D fragment to `anchorAtomIdx` (extending outward from centroid),
 * or places it centered at the origin if `anchorAtomIdx === null` / empty molecule.
 */
export function attachFragment(
  atoms: Atom[],
  fragmentId: string,
  anchorAtomIdx: number | null,
  customFragments: CustomFragmentTemplate[] = []
): Atom[] {
  const tpl = resolveFragmentTemplate(fragmentId, customFragments);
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
 * When the template has `anchorHydrogen`, it is included so whole rings are placed as complete neutral molecules.
 */
export function placeFragmentAtPosition(
  atoms: Atom[],
  fragmentId: string,
  pos: Vec3,
  customFragments: CustomFragmentTemplate[] = []
): Atom[] {
  const tpl = resolveFragmentTemplate(fragmentId, customFragments);
  if (!tpl) return atoms;
  const full = tpl.anchorHydrogen ? [...tpl.atoms, tpl.anchorHydrogen] : tpl.atoms;
  return [
    ...atoms,
    ...full.map((a) => ({
      element: a.element,
      x: pos[0] + a.x,
      y: pos[1] + a.y,
      z: pos[2] + a.z,
    })),
  ];
}

/**
 * Places a 3D fragment (including `anchorHydrogen` for complete rings) and preserves explicit double/aromatic bond orders.
 */
export function placeFragmentAtPositionWithBonds(
  inputAtoms: Atom[],
  customBonds: Bond[] | null,
  fragmentId: string,
  pos: Vec3,
  customFragments: CustomFragmentTemplate[] = []
): { atoms: Atom[]; customBonds: Bond[] | null } {
  const tpl = resolveFragmentTemplate(fragmentId, customFragments);
  if (!tpl) {
    return {
      atoms: inputAtoms.map((a) => ({ ...a })),
      customBonds: customBonds ? customBonds.map((b) => ({ ...b })) : null,
    };
  }
  const baseLen = inputAtoms.length;
  const nextAtoms = placeFragmentAtPosition(inputAtoms, fragmentId, pos, customFragments);

  if (!customBonds && !tpl.bonds) {
    return { atoms: nextAtoms, customBonds: null };
  }

  const existingBonds = customBonds
    ? customBonds.map((b) => ({ ...b }))
    : baseLen > 0
      ? inferBonds(inputAtoms)
      : [];

  const templateBonds = tpl.bonds
    ? tpl.bonds.map((b) => ({
        ...b,
        a: baseLen + b.a,
        b: baseLen + b.b,
      }))
    : inferBonds(tpl.atoms).map((b) => ({
        ...b,
        a: baseLen + b.a,
        b: baseLen + b.b,
      }));

  if (tpl.anchorHydrogen) {
    templateBonds.push({
      a: baseLen,
      b: baseLen + tpl.atoms.length,
      order: 1,
      partial: false,
    });
  }

  return {
    atoms: nextAtoms,
    customBonds: [...existingBonds, ...templateBonds],
  };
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
  fragmentId: string,
  targetIdx: number,
  autoH: boolean,
  customFragments: CustomFragmentTemplate[] = []
): { atoms: Atom[]; customBonds: Bond[] | null } {
  const tpl = resolveFragmentTemplate(fragmentId, customFragments);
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
    if (customBonds || tpl.bonds) {
      const baseBonds = customBonds ? customBonds.map((b) => ({ ...b })) : inferBonds(inputAtoms);
      // Remove any old bond touching replaceHIdx (Wait: keep parent->replaceHIdx bond!)
      const localBonds = tpl.bonds ?? inferBonds(placed);
      const fragBonds = localBonds.map((b) => ({
        ...b,
        a: b.a === 0 ? replaceHIdx! : atoms.length + b.a - 1,
        b: b.b === 0 ? replaceHIdx! : atoms.length + b.b - 1,
      }));
      return { atoms: nextAtoms, customBonds: [...baseBonds, ...fragBonds] };
    }
    return { atoms: nextAtoms, customBonds: null };
  }

  const nextAtoms = attachFragment(atoms, fragmentId, targetIdx, customFragments);
  if (customBonds || tpl.bonds) {
    const baseLen = atoms.length;
    const baseBonds = customBonds ? customBonds.map((b) => ({ ...b })) : inferBonds(inputAtoms);
    const placed = nextAtoms.slice(baseLen);
    const localBonds = tpl.bonds ?? inferBonds(placed);
    const fragBonds = localBonds.map((b) => ({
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
    return { atoms: nextAtoms, customBonds: [...baseBonds, linkBond, ...fragBonds] };
  }
  return { atoms: nextAtoms, customBonds: null };
}
