import { computeFormula } from '../chemistry/elements';
import { HARTREE_TO_KCAL } from '../chemistry/units';
import type { Atom, ChemDataset, Frame } from '../types';

function rotateAroundX(p: [number, number, number], rad: number): [number, number, number] {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
}

function buildButaneFrame(dihedralDeg: number, baseHa: number): Frame {
  const rCC = 1.53;
  const rCH = 1.09;
  const tet = (109.5 * Math.PI) / 180;
  const sinT = Math.sin(Math.PI - tet);
  const cosT = Math.cos(Math.PI - tet);

  // Place C2-C3 along X axis centered at origin
  const c2: [number, number, number] = [-rCC / 2, 0, 0];
  const c3: [number, number, number] = [rCC / 2, 0, 0];

  // C1 attached to C2 in the +Y half-plane
  const c1: [number, number, number] = [c2[0] - rCC * cosT, rCC * sinT, 0];
  // Hydrogens on C2 (tetrahedral)
  const h2a: [number, number, number] = [c2[0] - rCH * 0.35, -rCH * 0.56, rCH * 0.78];
  const h2b: [number, number, number] = [c2[0] - rCH * 0.35, -rCH * 0.56, -rCH * 0.78];

  // Hydrogens on C1 (methyl staggered wrt C2-C3)
  const h1a: [number, number, number] = [c1[0] - rCH * 0.94, c1[1] + rCH * 0.34, 0];
  const h1b: [number, number, number] = [c1[0] + rCH * 0.44, c1[1] + rCH * 0.28, rCH * 0.85];
  const h1c: [number, number, number] = [c1[0] + rCH * 0.44, c1[1] + rCH * 0.28, -rCH * 0.85];

  // Right-half template (dihedral = 0 deg -> C4 eclipsed with C1 in +Y)
  const rad = (dihedralDeg * Math.PI) / 180;
  const rotRight = (xLocal: number, yLocal: number, zLocal: number): [number, number, number] => {
    const r = rotateAroundX([xLocal, yLocal, zLocal], rad);
    return [c3[0] + r[0], r[1], r[2]];
  };

  const c4 = rotRight(rCC * cosT, rCC * sinT, 0);
  const h3a = rotRight(rCH * 0.35, -rCH * 0.56, rCH * 0.78);
  const h3b = rotRight(rCH * 0.35, -rCH * 0.56, -rCH * 0.78);

  const h4a = rotRight(rCC * cosT + rCH * 0.94, rCC * sinT + rCH * 0.34, 0);
  const h4b = rotRight(rCC * cosT - rCH * 0.44, rCC * sinT + rCH * 0.28, rCH * 0.85);
  const h4c = rotRight(rCC * cosT - rCH * 0.44, rCC * sinT + rCH * 0.28, -rCH * 0.85);

  const atoms: Atom[] = [
    { element: 'C', x: c1[0], y: c1[1], z: c1[2] },
    { element: 'C', x: c2[0], y: c2[1], z: c2[2] },
    { element: 'C', x: c3[0], y: c3[1], z: c3[2] },
    { element: 'C', x: c4[0], y: c4[1], z: c4[2] },
    { element: 'H', x: h1a[0], y: h1a[1], z: h1a[2] },
    { element: 'H', x: h1b[0], y: h1b[1], z: h1b[2] },
    { element: 'H', x: h1c[0], y: h1c[1], z: h1c[2] },
    { element: 'H', x: h2a[0], y: h2a[1], z: h2a[2] },
    { element: 'H', x: h2b[0], y: h2b[1], z: h2b[2] },
    { element: 'H', x: h3a[0], y: h3a[1], z: h3a[2] },
    { element: 'H', x: h3b[0], y: h3b[1], z: h3b[2] },
    { element: 'H', x: h4a[0], y: h4a[1], z: h4a[2] },
    { element: 'H', x: h4b[0], y: h4b[1], z: h4b[2] },
    { element: 'H', x: h4c[0], y: h4c[1], z: h4c[2] },
  ];

  // Authentic butane rotational potential V(phi) in kcal/mol:
  // 0 deg (syn eclipsed) ~ 5.2, 60 deg (gauche) ~ 0.85, 120 deg (eclipsed) ~ 3.4, 180 deg (anti) = 0.0
  const vKcal =
    1.72 * (1 + Math.cos(3 * rad)) +
    0.92 * (1 + Math.cos(rad)) -
    0.04 * (1 - Math.cos(2 * rad));
  const clamped = Math.max(0, vKcal - 0.08);

  return {
    label: `φ = ${dihedralDeg}°`,
    atoms,
    energy: baseHa + clamped / HARTREE_TO_KCAL,
    scanCoordinate: dihedralDeg,
    scanLabel: `${dihedralDeg}°`,
  };
}

export function createButaneScanDemo(): ChemDataset {
  const baseHa = -158.458921;
  const frames: Frame[] = [];
  for (let i = 0; i < 18; i += 1) {
    frames.push(buildButaneFrame(i * 20, baseHa));
  }
  const minEnergy = Math.min(...frames.map((f) => f.energy ?? baseHa));

  return {
    id: 'demo-butane-scan',
    name: 'n-Butane Dihedral Scan',
    source: 'demo',
    description: '18-step relaxed torsional potential energy surface around C2–C3 (0°–340°).',
    frames,
    modes: [],
    excitedStates: [],
    scanAxisLabel: 'Dihedral φ (deg)',
    summary: {
      method: 'B3LYP-D3(BJ) / 6-311+G(d,p)',
      formula: computeFormula(frames[0].atoms),
      charge: 0,
      multiplicity: 1,
      scfEnergy: minEnergy,
      zpe: 0.132418,
      gibbsFreeEnergy: minEnergy + 0.10452,
      homoEv: -8.64,
      lumoEv: 1.42,
      homoLumoGapEv: 10.06,
      dipoleDebye: 0.08,
      dipoleVector: [0.0, 0.08, 0.0],
      imaginaryCount: 0,
    },
  };
}
