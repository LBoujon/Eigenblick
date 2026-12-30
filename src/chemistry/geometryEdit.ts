import { inferBonds, measureAngle, measureDihedral, measureDistance, vecCross, vecLen, vecSub } from './elements';
import type { Atom, Bond, Vec3 } from '../types';

/**
 * Finds all atom indices connected to `startIdx` without traversing across `blockedIdx`.
 * If the bond is inside a ring (so `blockedIdx` is still reachable), moves only `startIdx`.
 */
function findMobileFragment(nAtoms: number, bonds: Bond[], startIdx: number, blockedIdx: number): Set<number> {
  const adj: number[][] = Array.from({ length: nAtoms }, () => []);
  for (const b of bonds) {
    if (b.partial) continue;
    if ((b.a === startIdx && b.b === blockedIdx) || (b.a === blockedIdx && b.b === startIdx)) continue;
    adj[b.a].push(b.b);
    adj[b.b].push(b.a);
  }

  const visited = new Set<number>([startIdx]);
  const queue = [startIdx];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const nxt of adj[cur]) {
      if (nxt === blockedIdx) {
        // Cycle detected: move only the single clicked end atom to avoid distorting the whole ring
        return new Set([startIdx]);
      }
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }
  return visited;
}

function rotatePointAroundAxis(p: Vec3, origin: Vec3, axisUnit: Vec3, rad: number): Vec3 {
  const x = p[0] - origin[0];
  const y = p[1] - origin[1];
  const z = p[2] - origin[2];
  const [ux, uy, uz] = axisUnit;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dot = ux * x + uy * y + uz * z;
  const cx = uy * z - uz * y;
  const cy = uz * x - ux * z;
  const cz = ux * y - uy * x;
  return [
    origin[0] + x * c + cx * s + ux * dot * (1 - c),
    origin[1] + y * c + cy * s + uy * dot * (1 - c),
    origin[2] + z * c + cz * s + uz * dot * (1 - c),
  ];
}

/**
 * Sets the exact interatomic distance (Å) between `idxA` and `idxB` by translating
 * the fragment attached to `idxB` along the A→B axis.
 */
export function setBondDistance(
  inputAtoms: Atom[],
  inputBonds: Bond[] | null,
  idxA: number,
  idxB: number,
  targetAngstrom: number
): Atom[] {
  if (!Number.isFinite(targetAngstrom) || targetAngstrom <= 0.1) return inputAtoms;
  const a = inputAtoms[idxA];
  const b = inputAtoms[idxB];
  if (!a || !b) return inputAtoms;

  const cur = measureDistance(a, b);
  const delta = targetAngstrom - cur;
  if (Math.abs(delta) < 1e-6) return inputAtoms;

  const dir = vecSub([b.x, b.y, b.z], [a.x, a.y, a.z]);
  const len = vecLen(dir);
  const ux = len > 1e-6 ? dir[0] / len : 1;
  const uy = len > 1e-6 ? dir[1] / len : 0;
  const uz = len > 1e-6 ? dir[2] / len : 0;

  const bonds = inputBonds ?? inferBonds(inputAtoms);
  const mobile = findMobileFragment(inputAtoms.length, bonds, idxB, idxA);

  return inputAtoms.map((atom, idx) =>
    mobile.has(idx)
      ? { ...atom, x: atom.x + ux * delta, y: atom.y + uy * delta, z: atom.z + uz * delta }
      : { ...atom }
  );
}

/**
 * Sets the exact bond angle A–B–C (degrees) by rotating the fragment attached to `idxC`
 * around the normal axis to plane (A, B, C) passing through `B`.
 */
export function setBondAngle(
  inputAtoms: Atom[],
  inputBonds: Bond[] | null,
  idxA: number,
  idxB: number,
  idxC: number,
  targetDeg: number
): Atom[] {
  if (!Number.isFinite(targetDeg) || targetDeg <= 1 || targetDeg >= 179.9) return inputAtoms;
  const a = inputAtoms[idxA];
  const b = inputAtoms[idxB];
  const c = inputAtoms[idxC];
  if (!a || !b || !c) return inputAtoms;

  const cur = measureAngle(a, b, c);
  const deltaRad = ((targetDeg - cur) * Math.PI) / 180;
  if (Math.abs(deltaRad) < 1e-6) return inputAtoms;

  const v1 = vecSub([a.x, a.y, a.z], [b.x, b.y, b.z]);
  const v2 = vecSub([c.x, c.y, c.z], [b.x, b.y, b.z]);
  let axis = vecCross(v1, v2);
  let al = vecLen(axis);
  if (al < 1e-6) {
    // Collinear fallback
    axis = vecCross(v1, Math.abs(v1[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]);
    al = vecLen(axis);
  }
  const axisUnit: Vec3 = [axis[0] / al, axis[1] / al, axis[2] / al];
  const origin: Vec3 = [b.x, b.y, b.z];

  const bonds = inputBonds ?? inferBonds(inputAtoms);
  const mobile = findMobileFragment(inputAtoms.length, bonds, idxC, idxB);

  const rotateBy = (rad: number) =>
    inputAtoms.map((atom, idx) => {
      if (!mobile.has(idx)) return { ...atom };
      const [nx, ny, nz] = rotatePointAroundAxis([atom.x, atom.y, atom.z], origin, axisUnit, rad);
      return { ...atom, x: nx, y: ny, z: nz };
    });

  // Verify rotation sign yields the exact target angle
  const candPos = rotateBy(deltaRad);
  const errPos = Math.abs(measureAngle(candPos[idxA], candPos[idxB], candPos[idxC]) - targetDeg);
  const candNeg = rotateBy(-deltaRad);
  const errNeg = Math.abs(measureAngle(candNeg[idxA], candNeg[idxB], candNeg[idxC]) - targetDeg);
  return errPos <= errNeg ? candPos : candNeg;
}

/**
 * Sets the exact dihedral / torsion angle A–B–C–D (degrees) by rotating the fragment
 * attached to `idxD` around the B→C bond axis.
 */
export function setDihedralAngle(
  inputAtoms: Atom[],
  inputBonds: Bond[] | null,
  idxA: number,
  idxB: number,
  idxC: number,
  idxD: number,
  targetDeg: number
): Atom[] {
  if (!Number.isFinite(targetDeg)) return inputAtoms;
  const a = inputAtoms[idxA];
  const b = inputAtoms[idxB];
  const c = inputAtoms[idxC];
  const d = inputAtoms[idxD];
  if (!a || !b || !c || !d) return inputAtoms;

  const cur = measureDihedral(a, b, c, d);
  let deltaDeg = targetDeg - cur;
  while (deltaDeg > 180) deltaDeg -= 360;
  while (deltaDeg < -180) deltaDeg += 360;
  const deltaRad = (deltaDeg * Math.PI) / 180;
  if (Math.abs(deltaRad) < 1e-6) return inputAtoms;

  const axis = vecSub([c.x, c.y, c.z], [b.x, b.y, b.z]);
  const al = vecLen(axis);
  if (al < 1e-6) return inputAtoms;
  const axisUnit: Vec3 = [axis[0] / al, axis[1] / al, axis[2] / al];
  const origin: Vec3 = [c.x, c.y, c.z];

  const bonds = inputBonds ?? inferBonds(inputAtoms);
  const mobile = findMobileFragment(inputAtoms.length, bonds, idxD, idxC);

  const rotateBy = (rad: number) =>
    inputAtoms.map((atom, idx) => {
      if (!mobile.has(idx)) return { ...atom };
      const [nx, ny, nz] = rotatePointAroundAxis([atom.x, atom.y, atom.z], origin, axisUnit, rad);
      return { ...atom, x: nx, y: ny, z: nz };
    });

  const normErr = (ang: number) => {
    let diff = ang - targetDeg;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    return Math.abs(diff);
  };

  const candPos = rotateBy(deltaRad);
  const candNeg = rotateBy(-deltaRad);
  return normErr(measureDihedral(candPos[idxA], candPos[idxB], candPos[idxC], candPos[idxD])) <=
    normErr(measureDihedral(candNeg[idxA], candNeg[idxB], candNeg[idxC], candNeg[idxD]))
    ? candPos
    : candNeg;
}

/**
 * Rotates the molecular fragment attached to `idxB` (not crossing back through `idxA`)
 * around the A→B bond axis by `deltaDeg` degrees. Ideal for interactive fragment orientation.
 */
export function rotateFragmentAroundBond(
  inputAtoms: Atom[],
  inputBonds: Bond[] | null,
  idxA: number,
  idxB: number,
  deltaDeg: number
): Atom[] {
  if (!Number.isFinite(deltaDeg) || Math.abs(deltaDeg) < 1e-6) return inputAtoms;
  const a = inputAtoms[idxA];
  const b = inputAtoms[idxB];
  if (!a || !b) return inputAtoms;

  const axis = vecSub([b.x, b.y, b.z], [a.x, a.y, a.z]);
  const al = vecLen(axis);
  if (al < 1e-6) return inputAtoms;
  const axisUnit: Vec3 = [axis[0] / al, axis[1] / al, axis[2] / al];
  const origin: Vec3 = [b.x, b.y, b.z];
  const rad = (deltaDeg * Math.PI) / 180;

  const bonds = inputBonds ?? inferBonds(inputAtoms);
  const mobile = findMobileFragment(inputAtoms.length, bonds, idxB, idxA);

  return inputAtoms.map((atom, idx) => {
    if (!mobile.has(idx)) return { ...atom };
    const [nx, ny, nz] = rotatePointAroundAxis([atom.x, atom.y, atom.z], origin, axisUnit, rad);
    return { ...atom, x: nx, y: ny, z: nz };
  });
}

export function formatXyz(atoms: Atom[], title = 'Eigenblick geometry'): string {
  const lines = [String(atoms.length), title];
  for (const a of atoms) {
    lines.push(
      `${a.element.padEnd(3)} ${a.x.toFixed(6).padStart(12)} ${a.y.toFixed(6).padStart(12)} ${a.z.toFixed(6).padStart(12)}`
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Formats 3D atoms and explicit bonds (with formal charges) as an MDL V2000 .mol file. */
export function formatMolV2000(atoms: Atom[], bonds: Bond[], title = 'Eigenblick'): string {
  const cleanTitle = (title || 'Eigenblick').replace(/[\r\n]+/g, ' ').slice(0, 80);
  const nAtoms = Math.min(999, atoms.length);
  const validBonds = bonds.filter((b) => b.a < nAtoms && b.b < nAtoms && b.a !== b.b).slice(0, 999);
  const lines: string[] = [
    cleanTitle,
    '  Eigenblick          3D',
    '',
    `${String(nAtoms).padStart(3)}${String(validBonds.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`,
  ];
  const charges: Array<{ idx: number; chg: number }> = [];
  for (let i = 0; i < nAtoms; i += 1) {
    const a = atoms[i];
    const x = a.x.toFixed(4).padStart(10);
    const y = a.y.toFixed(4).padStart(10);
    const z = a.z.toFixed(4).padStart(10);
    const el = a.element.slice(0, 3).padEnd(3);
    lines.push(`${x}${y}${z} ${el} 0  0  0  0  0  0  0  0  0  0  0  0`);
    const chg = typeof a.charge === 'number' && Number.isInteger(a.charge) && a.charge !== 0 ? a.charge : 0;
    if (chg !== 0) charges.push({ idx: i + 1, chg });
  }
  for (const b of validBonds) {
    const order = b.order === 2 ? 2 : b.order === 3 ? 3 : b.order === 1.5 ? 4 : 1;
    lines.push(`${String(b.a + 1).padStart(3)}${String(b.b + 1).padStart(3)}${String(order).padStart(3)}  0  0  0  0`);
  }
  for (let i = 0; i < charges.length; i += 8) {
    const chunk = charges.slice(i, i + 8);
    const pairs = chunk.map((c) => ` ${String(c.idx).padStart(3)} ${String(c.chg).padStart(3)}`).join('');
    lines.push(`M  CHG${String(chunk.length).padStart(3)}${pairs}`);
  }
  lines.push('M  END');
  return `${lines.join('\n')}\n`;
}

/**
 * Generates an internal-coordinate Z-Matrix (distance, angle, dihedral) from 3D Cartesian atoms.
 */
export function formatZMatrix(atoms: Atom[], title = 'Eigenblick Z-Matrix'): string {
  if (atoms.length === 0) return `# ${title}\n(empty)\n`;
  const lines: string[] = [`# ${title}`];
  for (let i = 0; i < atoms.length; i += 1) {
    const el = atoms[i].element.padEnd(3);
    if (i === 0) {
      lines.push(el.trim());
    } else if (i === 1) {
      const r = measureDistance(atoms[1], atoms[0]);
      lines.push(`${el}   1  ${r.toFixed(5).padStart(9)}`);
    } else if (i === 2) {
      const r = measureDistance(atoms[2], atoms[1]);
      const ang = measureAngle(atoms[2], atoms[1], atoms[0]);
      lines.push(`${el}   2  ${r.toFixed(5).padStart(9)}   1  ${ang.toFixed(3).padStart(8)}`);
    } else {
      // Pick closest previous atom as bonded reference, then two earlier distinct atoms
      let ref1 = i - 1;
      let bestD = Infinity;
      for (let k = 0; k < i; k += 1) {
        const d = measureDistance(atoms[i], atoms[k]);
        if (d < bestD) {
          bestD = d;
          ref1 = k;
        }
      }
      let ref2 = ref1 === 0 ? 1 : 0;
      let bestD2 = Infinity;
      for (let k = 0; k < i; k += 1) {
        if (k === ref1) continue;
        const d = measureDistance(atoms[ref1], atoms[k]);
        if (d < bestD2) {
          bestD2 = d;
          ref2 = k;
        }
      }
      let ref3 = 0;
      for (let k = 0; k < i; k += 1) {
        if (k !== ref1 && k !== ref2) {
          ref3 = k;
          break;
        }
      }
      const r = measureDistance(atoms[i], atoms[ref1]);
      const ang = measureAngle(atoms[i], atoms[ref1], atoms[ref2]);
      const dih = measureDihedral(atoms[i], atoms[ref1], atoms[ref2], atoms[ref3]);
      lines.push(
        `${el}  ${String(ref1 + 1).padStart(3)}  ${r.toFixed(5).padStart(9)}  ${String(ref2 + 1).padStart(3)}  ${ang.toFixed(3).padStart(8)}  ${String(ref3 + 1).padStart(3)}  ${dih.toFixed(3).padStart(9)}`
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * TS Fixer: Displaces Cartesian geometry along a vibrational normal mode vector,
 * normalized so the largest atomic displacement equals `Math.abs(scaleAng)` Å.
 */
export function displaceAlongMode(
  atoms: Atom[],
  displacements: Vec3[],
  scaleAng = 0.25,
): Atom[] {
  if (atoms.length === 0 || displacements.length === 0 || !Number.isFinite(scaleAng)) {
    return atoms;
  }
  let maxDisp = 0;
  for (let i = 0; i < Math.min(atoms.length, displacements.length); i += 1) {
    const d = displacements[i];
    const m = Math.hypot(d[0], d[1], d[2]);
    if (m > maxDisp) maxDisp = m;
  }
  if (maxDisp < 1e-8) return atoms;
  const factor = scaleAng / maxDisp;
  return atoms.map((a, i) => {
    const d = displacements[i];
    if (!d) return { ...a };
    return {
      ...a,
      x: a.x + d[0] * factor,
      y: a.y + d[1] * factor,
      z: a.z + d[2] * factor,
    };
  });
}

/**
 * Inverts molecular stereochemistry (mirror reflection across YZ plane through centroid).
 */
export function invertEnantiomer(atoms: Atom[]): Atom[] {
  if (atoms.length === 0) return atoms;
  let cx = 0;
  for (const a of atoms) cx += a.x;
  cx /= atoms.length;
  return atoms.map((a) => ({
    ...a,
    x: 2 * cx - a.x,
  }));
}

/**
 * Diagonalizes a symmetric 3x3 matrix via Jacobi rotations.
 * Returns eigenvalues and orthonormal column eigenvectors.
 */
function jacobiSymmetric3x3(m: number[][]): { values: number[]; vectors: number[][] } {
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
  for (let iter = 0; iter < 50; iter += 1) {
    // Largest off-diagonal element
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(a[0][1]);
    if (Math.abs(a[0][2]) > maxOff) { p = 0; q = 2; maxOff = Math.abs(a[0][2]); }
    if (Math.abs(a[1][2]) > maxOff) { p = 1; q = 2; maxOff = Math.abs(a[1][2]); }
    if (maxOff < 1e-12) break;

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

/**
 * Translates the molecule to its center of mass and aligns its principal axes of inertia
 * with X (smallest moment = longest molecular axis), Y (medium), and Z (largest, normal to plane),
 * preserving chirality via right-handed basis enforcement (det = +1).
 */
export function alignPrincipalAxes(atoms: Atom[], massLookup?: (el: string) => number): Atom[] {
  if (atoms.length < 2) return atoms;
  const masses = atoms.map((a) => (massLookup ? massLookup(a.element) : 12));
  let totalM = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < atoms.length; i += 1) {
    const m = masses[i] > 0 ? masses[i] : 1;
    totalM += m;
    cx += m * atoms[i].x;
    cy += m * atoms[i].y;
    cz += m * atoms[i].z;
  }
  cx /= totalM;
  cy /= totalM;
  cz /= totalM;

  let ixx = 0, iyy = 0, izz = 0, ixy = 0, ixz = 0, iyz = 0;
  for (let i = 0; i < atoms.length; i += 1) {
    const m = masses[i] > 0 ? masses[i] : 1;
    const x = atoms[i].x - cx;
    const y = atoms[i].y - cy;
    const z = atoms[i].z - cz;
    ixx += m * (y * y + z * z);
    iyy += m * (x * x + z * z);
    izz += m * (x * x + y * y);
    ixy -= m * x * y;
    ixz -= m * x * z;
    iyz -= m * y * z;
  }

  const { values, vectors } = jacobiSymmetric3x3([
    [ixx, ixy, ixz],
    [ixy, iyy, iyz],
    [ixz, iyz, izz],
  ]);

  const order = [0, 1, 2].sort((a, b) => values[a] - values[b]);
  const e1 = vectors[order[0]] as Vec3;
  const e2 = vectors[order[1]] as Vec3;
  let e3 = vectors[order[2]] as Vec3;

  // Guarantee right-handed proper rotation (preserve stereochemistry)
  const cross = vecCross(e1, e2);
  const det = cross[0] * e3[0] + cross[1] * e3[1] + cross[2] * e3[2];
  if (det < 0) {
    e3 = [-e3[0], -e3[1], -e3[2]];
  }

  return atoms.map((a) => {
    const x = a.x - cx;
    const y = a.y - cy;
    const z = a.z - cz;
    return {
      ...a,
      x: x * e1[0] + y * e1[1] + z * e1[2],
      y: x * e2[0] + y * e2[1] + z * e2[2],
      z: x * e3[0] + y * e3[1] + z * e3[2],
    };
  });
}

