import { computeFormula, normalizeSymbol } from '../chemistry/elements';
import type { Atom, Bond, ChemDataset, Frame } from '../types';

function mapMolBondOrder(rawOrder: number): { order: number; partial?: boolean } {
  if (rawOrder === 2) return { order: 2 };
  if (rawOrder === 3) return { order: 3 };
  if (rawOrder === 4) return { order: 1.5 }; // aromatic
  if (rawOrder >= 5 && rawOrder <= 7) return { order: 1, partial: true };
  return { order: 1 };
}

function parseV2000Block(lines: string[], countsLineIdx: number): { atoms: Atom[]; bonds: Bond[] } {
  const counts = lines[countsLineIdx] ?? '';
  const nAtoms = parseInt(counts.slice(0, 3).trim(), 10);
  const nBonds = parseInt(counts.slice(3, 6).trim(), 10);
  if (!Number.isFinite(nAtoms) || nAtoms <= 0) return { atoms: [], bonds: [] };
  const atoms: Atom[] = [];
  for (let i = 0; i < nAtoms; i += 1) {
    const line = lines[countsLineIdx + 1 + i];
    if (!line) break;
    // Standard V2000 fixed-width: x(0..10), y(10..20), z(20..30), symbol(31..34)
    let x = parseFloat(line.slice(0, 10));
    let y = parseFloat(line.slice(10, 20));
    let z = parseFloat(line.slice(20, 30));
    let el = line.slice(31, 34).trim();
    if (![x, y, z].every(Number.isFinite) || !el) {
      const toks = line.trim().split(/\s+/);
      if (toks.length >= 4) {
        x = Number(toks[0]);
        y = Number(toks[1]);
        z = Number(toks[2]);
        el = toks[3];
      }
    }
    if ([x, y, z].every(Number.isFinite) && el) {
      atoms.push({ element: normalizeSymbol(el), x, y, z });
    }
  }
  const bonds: Bond[] = [];
  if (Number.isFinite(nBonds) && nBonds > 0) {
    const startIdx = countsLineIdx + 1 + nAtoms;
    for (let i = 0; i < nBonds; i += 1) {
      const line = lines[startIdx + i];
      if (!line) break;
      let a1 = parseInt(line.slice(0, 3).trim(), 10) - 1;
      let a2 = parseInt(line.slice(3, 6).trim(), 10) - 1;
      let rawOrd = parseInt(line.slice(6, 9).trim(), 10);
      if (!Number.isFinite(a1) || !Number.isFinite(a2) || !Number.isFinite(rawOrd)) {
        const toks = line.trim().split(/\s+/);
        if (toks.length >= 3) {
          a1 = parseInt(toks[0], 10) - 1;
          a2 = parseInt(toks[1], 10) - 1;
          rawOrd = parseInt(toks[2], 10);
        }
      }
      if (a1 >= 0 && a2 >= 0 && a1 < atoms.length && a2 < atoms.length && a1 !== a2) {
        bonds.push({ a: a1, b: a2, ...mapMolBondOrder(rawOrd) });
      }
    }
  }
  return { atoms, bonds };
}

function parseV3000Block(lines: string[]): { atoms: Atom[]; bonds: Bond[] } {
  const atoms: Atom[] = [];
  const bonds: Bond[] = [];
  const idToIdx = new Map<number, number>();
  let mode: 'none' | 'atom' | 'bond' = 'none';
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (/BEGIN\s+ATOM/i.test(trimmed)) {
      mode = 'atom';
      continue;
    }
    if (/END\s+ATOM/i.test(trimmed)) {
      mode = 'none';
      continue;
    }
    if (/BEGIN\s+BOND/i.test(trimmed)) {
      mode = 'bond';
      continue;
    }
    if (/END\s+BOND/i.test(trimmed)) {
      mode = 'none';
      continue;
    }
    if (mode === 'atom') {
      const body = trimmed.replace(/^M\s+V30\s+/i, '');
      const toks = body.split(/\s+/);
      // idx symbol x y z aamap [CHG=...]
      if (toks.length >= 5) {
        const atomId = parseInt(toks[0], 10);
        const el = toks[1];
        const x = Number(toks[2]);
        const y = Number(toks[3]);
        const z = Number(toks[4]);
        if ([x, y, z].every(Number.isFinite) && /^[A-Za-z]{1,2}$/.test(el)) {
          if (Number.isFinite(atomId)) idToIdx.set(atomId, atoms.length);
          atoms.push({ element: normalizeSymbol(el), x, y, z });
        }
      }
    } else if (mode === 'bond') {
      const body = trimmed.replace(/^M\s+V30\s+/i, '');
      const toks = body.split(/\s+/);
      // idx type atom1 atom2 [...]
      if (toks.length >= 4) {
        const rawOrd = parseInt(toks[1], 10);
        const id1 = parseInt(toks[2], 10);
        const id2 = parseInt(toks[3], 10);
        const a1 = idToIdx.get(id1);
        const a2 = idToIdx.get(id2);
        if (a1 !== undefined && a2 !== undefined && a1 !== a2 && Number.isFinite(rawOrd)) {
          bonds.push({ a: a1, b: a2, ...mapMolBondOrder(rawOrd) });
        }
      }
    }
  }
  return { atoms, bonds };
}

function extractSdfEnergy(block: string): number | undefined {
  const m = block.match(/>\s*<[^>]*energy[^>]*>\s*\n\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/i);
  if (!m) return undefined;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : undefined;
}

export function parseMolOrSdf(
  text: string,
  fileName = 'structure.mol',
  kind: 'mol' | 'sdf' = fileName.toLowerCase().endsWith('.sdf') ? 'sdf' : 'mol',
): ChemDataset {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawRecords = kind === 'sdf' ? normalized.split(/^\$\$\$\$\s*$/m) : [normalized];
  const frames: Frame[] = [];

  for (let r = 0; r < rawRecords.length; r += 1) {
    const record = rawRecords[r];
    if (!record.trim()) continue;
    const lines = record.split('\n');
    const title = lines[0]?.trim() || `Record ${r + 1}`;
    const countsIdx = lines.findIndex((l, i) => i >= 3 && /V2000|V3000/i.test(l));
    if (countsIdx < 0) continue;
    const isV3000 = /V3000/i.test(lines[countsIdx]);
    const { atoms, bonds } = isV3000 ? parseV3000Block(lines) : parseV2000Block(lines, countsIdx);
    if (atoms.length === 0) continue;
    frames.push({
      label: title,
      atoms,
      ...(bonds.length > 0 ? { bonds } : {}),
      energy: extractSdfEnergy(record),
    });
  }

  if (frames.length === 0) {
    throw new Error(`No valid atom blocks found in .${kind} file.`);
  }

  const lastFrame = frames[frames.length - 1];
  return {
    id: `${kind}-${Date.now()}`,
    name: fileName,
    source: kind,
    frames,
    modes: [],
    excitedStates: [],
    summary: {
      formula: computeFormula(lastFrame.atoms),
      scfEnergy: lastFrame.energy,
      method: kind === 'sdf' ? `SDF (${frames.length} record${frames.length > 1 ? 's' : ''})` : 'MDL Molfile',
    },
  };
}
