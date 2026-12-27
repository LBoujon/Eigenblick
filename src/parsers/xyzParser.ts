import { computeFormula, getElement, normalizeSymbol } from '../chemistry/elements';
import type { Atom, ChemDataset, Frame } from '../types';

function extractEnergyFromComment(comment: string): number | undefined {
  // Matches patterns like "Energy = -154.123456", "E = -76.4321", or bare Hartree value
  const named = comment.match(/(?:energy|scf|e)\s*[:=]\s*(-?\d+\.\d+(?:[eE][+-]?\d+)?)/i);
  if (named) return Number(named[1]);
  const bare = comment.match(/(^|\s)(-?\d+\.\d{4,})(?=\s|$)/);
  if (bare) return Number(bare[2]);
  return undefined;
}

export function parseXyz(text: string, fileName = 'structure.xyz'): ChemDataset {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const frames: Frame[] = [];
  let cursor = 0;

  while (cursor < lines.length) {
    // Skip blank lines between frames
    while (cursor < lines.length && !lines[cursor].trim()) cursor += 1;
    if (cursor >= lines.length) break;

    const countLine = lines[cursor].trim();
    const atomCount = Number(countLine);
    if (!Number.isInteger(atomCount) || atomCount <= 0) {
      throw new Error(`Invalid atom count "${countLine}" at line ${cursor + 1}`);
    }
    const comment = (lines[cursor + 1] ?? '').trim();
    cursor += 2;

    const atoms: Atom[] = [];
    for (let i = 0; i < atomCount; i += 1) {
      if (cursor >= lines.length) {
        throw new Error(`Truncated XYZ frame: expected ${atomCount} atoms, got ${i}`);
      }
      const parts = lines[cursor].trim().split(/\s+/);
      cursor += 1;
      if (parts.length < 4) {
        throw new Error(`Malformed XYZ atom line at line ${cursor}`);
      }
      const maybeZ = Number(parts[0]);
      const element = Number.isInteger(maybeZ) && maybeZ > 0
        ? getElement(maybeZ).symbol
        : normalizeSymbol(parts[0]);
      const x = Number(parts[1]);
      const y = Number(parts[2]);
      const z = Number(parts[3]);
      if (![x, y, z].every(Number.isFinite)) {
        throw new Error(`Invalid coordinates at line ${cursor}`);
      }
      atoms.push({ element, x, y, z });
    }

    const energy = extractEnergyFromComment(comment);
    frames.push({
      label: comment ? comment.slice(0, 48) : `Frame ${frames.length + 1}`,
      atoms,
      energy,
    });
  }

  if (frames.length === 0) {
    throw new Error('No valid XYZ frames found in file.');
  }

  const last = frames[frames.length - 1];
  const formula = computeFormula(last.atoms);
  return {
    id: `xyz-${Date.now()}`,
    name: fileName,
    source: 'xyz',
    frames,
    modes: [],
    excitedStates: [],
    summary: {
      formula,
      scfEnergy: last.energy,
    },
  };
}
