import { computeFormula, normalizeSymbol } from '../chemistry/elements';
import type { Atom, Bond, ChemDataset, Frame } from '../types';

function inferElementFromPdbLine(line: string): string {
  const elCol = line.slice(76, 78).trim();
  if (elCol && /^[A-Za-z]{1,2}$/.test(elCol)) return normalizeSymbol(elCol);
  const atomName = line.slice(12, 16).trim().replace(/\d+/g, '');
  if (!atomName) return 'C';
  if (atomName.length >= 2 && /^(CL|BR|NA|MG|FE|ZN|CU|CA|SI|SE|MN|CO|NI|LI|AL)$/i.test(atomName.slice(0, 2))) {
    return normalizeSymbol(atomName.slice(0, 2));
  }
  return normalizeSymbol(atomName[0]);
}

export function parsePdb(text: string, fileName = 'structure.pdb'): ChemDataset {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const frames: Frame[] = [];
  let current: Atom[] = [];
  const serialToIdx = new Map<number, number>();
  const conectPairs: Array<[number, number]> = [];
  let modelLabel: string | undefined;

  const flush = () => {
    if (current.length > 0) {
      frames.push({
        label: modelLabel ?? `Model ${frames.length + 1}`,
        atoms: current,
      });
      current = [];
      modelLabel = undefined;
    }
  };

  for (const line of lines) {
    if (line.startsWith('MODEL')) {
      flush();
      const num = line.slice(5).trim();
      modelLabel = num ? `Model ${num}` : undefined;
      continue;
    }
    if (line.startsWith('ENDMDL')) {
      flush();
      continue;
    }
    if (line.startsWith('ATOM  ') || line.startsWith('HETATM')) {
      const serial = parseInt(line.slice(6, 11).trim(), 10);
      const x = parseFloat(line.slice(30, 38));
      const y = parseFloat(line.slice(38, 46));
      const z = parseFloat(line.slice(46, 54));
      if (![x, y, z].every(Number.isFinite)) continue;
      if (Number.isFinite(serial) && frames.length === 0) {
        serialToIdx.set(serial, current.length);
      }
      current.push({
        element: inferElementFromPdbLine(line),
        x,
        y,
        z,
      });
      continue;
    }
    if (line.startsWith('CONECT')) {
      const fields: number[] = [];
      for (let col = 6; col < Math.min(line.length, 31); col += 5) {
        const raw = line.slice(col, col + 5).trim();
        if (!raw) continue;
        const n = parseInt(raw, 10);
        if (Number.isFinite(n)) fields.push(n);
      }
      if (fields.length >= 2) {
        const src = fields[0];
        for (let k = 1; k < fields.length; k += 1) {
          conectPairs.push([src, fields[k]]);
        }
      }
    }
  }
  flush();

  if (frames.length === 0) {
    throw new Error('No ATOM/HETATM coordinates found in .pdb file.');
  }

  // Deduplicate CONECT records and attach explicit bonds when indices resolve cleanly
  if (conectPairs.length > 0 && serialToIdx.size > 0) {
    const seen = new Set<string>();
    const bonds: Bond[] = [];
    for (const [s1, s2] of conectPairs) {
      const a = serialToIdx.get(s1);
      const b = serialToIdx.get(s2);
      if (a === undefined || b === undefined || a === b) continue;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = `${lo}-${hi}`;
      if (seen.has(key)) continue;
      seen.add(key);
      bonds.push({ a: lo, b: hi, order: 1 });
    }
    if (bonds.length > 0) {
      for (const f of frames) {
        if (f.atoms.length >= Math.max(...bonds.map((b) => Math.max(b.a, b.b))) + 1) {
          f.bonds = bonds;
        }
      }
    }
  }

  const last = frames[frames.length - 1];
  return {
    id: `pdb-${Date.now()}`,
    name: fileName,
    source: 'pdb',
    frames,
    modes: [],
    excitedStates: [],
    summary: {
      formula: computeFormula(last.atoms),
      method: `PDB (${frames.length} model${frames.length > 1 ? 's' : ''})`,
    },
  };
}
