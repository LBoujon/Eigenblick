import { computeFormula, normalizeSymbol } from '../chemistry/elements';
import type { Atom, ChemDataset, Frame } from '../types';

function parseV2000Block(lines: string[], countsLineIdx: number): Atom[] {
  const counts = lines[countsLineIdx] ?? '';
  const nAtoms = parseInt(counts.slice(0, 3).trim(), 10);
  if (!Number.isFinite(nAtoms) || nAtoms <= 0) return [];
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
  return atoms;
}

function parseV3000Block(lines: string[]): Atom[] {
  const atoms: Atom[] = [];
  let inAtoms = false;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (/BEGIN\s+ATOM/i.test(trimmed)) {
      inAtoms = true;
      continue;
    }
    if (/END\s+ATOM/i.test(trimmed)) {
      inAtoms = false;
      break;
    }
    if (!inAtoms) continue;
    const body = trimmed.replace(/^M\s+V30\s+/i, '');
    const toks = body.split(/\s+/);
    // idx symbol x y z aamap [CHG=...]
    if (toks.length >= 5) {
      const el = toks[1];
      const x = Number(toks[2]);
      const y = Number(toks[3]);
      const z = Number(toks[4]);
      if ([x, y, z].every(Number.isFinite) && /^[A-Za-z]{1,2}$/.test(el)) {
        atoms.push({ element: normalizeSymbol(el), x, y, z });
      }
    }
  }
  return atoms;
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
    const atoms = isV3000 ? parseV3000Block(lines) : parseV2000Block(lines, countsIdx);
    if (atoms.length === 0) continue;
    frames.push({
      label: title,
      atoms,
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
