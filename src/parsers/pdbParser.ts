import { computeFormula, normalizeSymbol } from '../chemistry/elements';
import type { Atom, ChemDataset, Frame } from '../types';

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
      const x = parseFloat(line.slice(30, 38));
      const y = parseFloat(line.slice(38, 46));
      const z = parseFloat(line.slice(46, 54));
      if (![x, y, z].every(Number.isFinite)) continue;
      current.push({
        element: inferElementFromPdbLine(line),
        x,
        y,
        z,
      });
    }
  }
  flush();

  if (frames.length === 0) {
    throw new Error('No ATOM/HETATM coordinates found in .pdb file.');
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
