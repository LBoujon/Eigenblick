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

export function formatXyz(atoms: Atom[], title = 'Eigenblick geometry'): string {
  const lines = [String(atoms.length), title];
  for (const a of atoms) {
    lines.push(
      `${a.element.padEnd(3)} ${a.x.toFixed(6).padStart(12)} ${a.y.toFixed(6).padStart(12)} ${a.z.toFixed(6).padStart(12)}`
    );
  }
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
