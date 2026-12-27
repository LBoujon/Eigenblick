import { computeFormula, normalizeSymbol } from '../chemistry/elements';
import type { Atom, ChemDataset } from '../types';

function stripUncertainty(tok: string): number {
  const cleaned = tok.replace(/\([^)]*\)/g, '');
  return Number(cleaned);
}

function cleanElementSymbol(raw: string): string {
  const stripped = raw.replace(/[^A-Za-z]/g, '');
  if (!stripped) return 'C';
  return normalizeSymbol(stripped.slice(0, stripped.length >= 2 && /[a-z]/.test(stripped[1]) ? 2 : 1));
}

function parseCellParam(lines: string[], tag: string): number | undefined {
  const re = new RegExp(`^\\s*${tag}\\s+(\\S+)`, 'i');
  for (const l of lines) {
    const m = l.match(re);
    if (m) {
      const v = stripUncertainty(m[1]);
      if (Number.isFinite(v)) return v;
    }
  }
  return undefined;
}

function fracToCart(
  fx: number,
  fy: number,
  fz: number,
  a: number,
  b: number,
  c: number,
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
): [number, number, number] {
  const alpha = (alphaDeg * Math.PI) / 180;
  const beta = (betaDeg * Math.PI) / 180;
  const gamma = (gammaDeg * Math.PI) / 180;
  const cosA = Math.cos(alpha);
  const cosB = Math.cos(beta);
  const cosG = Math.cos(gamma);
  const sinG = Math.sin(gamma) || 1e-12;
  const volFactor = Math.sqrt(Math.max(0, 1 - cosA * cosA - cosB * cosB - cosG * cosG + 2 * cosA * cosB * cosG));

  const x = a * fx + b * cosG * fy + c * cosB * fz;
  const y = b * sinG * fy + c * ((cosA - cosB * cosG) / sinG) * fz;
  const z = c * (volFactor / sinG) * fz;
  return [x, y, z];
}

function tokenizeCifRow(line: string): string[] {
  const out: string[] = [];
  const re = /'[^']*'|"[^"]*"|\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    out.push(m[0].replace(/^['"]|['"]$/g, ''));
  }
  return out;
}

export function parseCif(text: string, fileName = 'structure.cif'): ChemDataset {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  const a = parseCellParam(lines, '_cell_length_a');
  const b = parseCellParam(lines, '_cell_length_b');
  const c = parseCellParam(lines, '_cell_length_c');
  const alpha = parseCellParam(lines, '_cell_angle_alpha') ?? 90;
  const beta = parseCellParam(lines, '_cell_angle_beta') ?? 90;
  const gamma = parseCellParam(lines, '_cell_angle_gamma') ?? 90;
  const hasCell = a !== undefined && b !== undefined && c !== undefined;

  const atoms: Atom[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].trim().toLowerCase() !== 'loop_') continue;
    const headers: string[] = [];
    let j = i + 1;
    while (j < lines.length && lines[j].trim().startsWith('_')) {
      headers.push(lines[j].trim().split(/\s+/)[0].toLowerCase());
      j += 1;
    }
    if (!headers.some((h) => h.startsWith('_atom_site_'))) continue;

    const symIdx = headers.indexOf('_atom_site_type_symbol');
    const lblIdx = headers.indexOf('_atom_site_label');
    const fxIdx = headers.indexOf('_atom_site_fract_x');
    const fyIdx = headers.indexOf('_atom_site_fract_y');
    const fzIdx = headers.indexOf('_atom_site_fract_z');
    const cxIdx = headers.indexOf('_atom_site_cartn_x');
    const cyIdx = headers.indexOf('_atom_site_cartn_y');
    const czIdx = headers.indexOf('_atom_site_cartn_z');

    const useCart = cxIdx >= 0 && cyIdx >= 0 && czIdx >= 0;
    const useFract = !useCart && fxIdx >= 0 && fyIdx >= 0 && fzIdx >= 0 && hasCell;
    if (!useCart && !useFract) continue;

    while (j < lines.length) {
      const raw = lines[j].trim();
      if (!raw || raw.startsWith('#') || raw.startsWith('_') || raw.toLowerCase() === 'loop_' || raw.startsWith('data_')) {
        break;
      }
      const toks = tokenizeCifRow(raw);
      if (toks.length >= headers.length) {
        const elRaw = symIdx >= 0 ? toks[symIdx] : lblIdx >= 0 ? toks[lblIdx] : 'C';
        const element = cleanElementSymbol(elRaw);
        if (useCart) {
          const x = stripUncertainty(toks[cxIdx]);
          const y = stripUncertainty(toks[cyIdx]);
          const z = stripUncertainty(toks[czIdx]);
          if ([x, y, z].every(Number.isFinite)) atoms.push({ element, x, y, z });
        } else if (useFract && a !== undefined && b !== undefined && c !== undefined) {
          const fx = stripUncertainty(toks[fxIdx]);
          const fy = stripUncertainty(toks[fyIdx]);
          const fz = stripUncertainty(toks[fzIdx]);
          if ([fx, fy, fz].every(Number.isFinite)) {
            const [x, y, z] = fracToCart(fx, fy, fz, a, b, c, alpha, beta, gamma);
            atoms.push({ element, x, y, z });
          }
        }
      }
      j += 1;
    }
    if (atoms.length > 0) break;
  }

  if (atoms.length === 0) {
    throw new Error('No _atom_site_ coordinates found in .cif file.');
  }

  const cellDesc = hasCell
    ? `CIF ${a.toFixed(2)}×${b.toFixed(2)}×${c.toFixed(2)} Å`
    : 'CIF';

  return {
    id: `cif-${Date.now()}`,
    name: fileName,
    source: 'cif',
    frames: [{ label: cellDesc, atoms }],
    modes: [],
    excitedStates: [],
    summary: {
      formula: computeFormula(atoms),
      method: cellDesc,
    },
  };
}
