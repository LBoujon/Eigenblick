import { useMemo, useState } from 'react';
import {
  analyzeTheodoreTransitions,
  computeMoFragmentWeights,
  type ExcitationCharacter,
} from '../chemistry/theodore';
import { t } from '../i18n';
import type { Atom, ChemDataset, Lang } from '../types';

interface TheodorePanelProps {
  lang: Lang;
  atoms: Atom[];
  dataset: ChemDataset;
}

function charBadgeClass(ch: ExcitationCharacter): string {
  if (ch === 'CT(A->B)' || ch === 'CT(B->A)') return 'theo-badge theo-ct';
  if (ch === 'LE(A)') return 'theo-badge theo-lea';
  if (ch === 'LE(B)') return 'theo-badge theo-leb';
  return 'theo-badge theo-deloc';
}

export function TheodorePanel({ lang, atoms, dataset }: TheodorePanelProps) {
  const td = dataset.theodoreData;
  const basis = dataset.orbitalBasis;

  const [fragA, setFragA] = useState<number[]>(() => {
    if (td && td.defaultFragmentAAtoms.length > 0) return td.defaultFragmentAAtoms;
    return atoms.slice(0, Math.ceil(atoms.length / 2)).map((_, i) => i);
  });

  const fragASet = useMemo(() => new Set(fragA), [fragA]);

  const analysis = useMemo(() => {
    if (!td || !basis) return [];
    const wA = computeMoFragmentWeights(basis, fragASet);
    return analyzeTheodoreTransitions(wA, td.transitions);
  }, [td, basis, fragASet]);

  if (!td || !basis || analysis.length === 0) return null;

  const toggleAtom = (idx: number) => {
    setFragA((prev) => (prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)));
  };

  return (
    <div className="theo-panel">
      <div className="theo-head">
        <span className="theo-title">{t(lang, 'theodoreTitle')}</span>
        <div className="theo-presets">
          <button
            type="button"
            className="seg-btn"
            onClick={() => setFragA(td.defaultFragmentAAtoms)}
          >
            D | A
          </button>
          <button
            type="button"
            className="seg-btn"
            onClick={() => setFragA(atoms.slice(0, Math.ceil(atoms.length / 2)).map((_, i) => i))}
          >
            50/50
          </button>
        </div>
      </div>

      <div className="theo-table-wrap">
        <table className="theo-table mono-sm">
          <thead>
            <tr>
              <th>{t(lang, 'theodoreState')}</th>
              <th>E (eV)</th>
              <th>Ω (A→B)</th>
              <th>CT</th>
              <th>POS</th>
              <th>PR</th>
              <th>{t(lang, 'theodoreChar')}</th>
            </tr>
          </thead>
          <tbody>
            {analysis.map((row) => (
              <tr key={row.state}>
                <td><strong>S{row.state}</strong></td>
                <td>{row.energyEv.toFixed(2)}</td>
                <td className="theo-bar-cell">
                  <div className="theo-bar" title={`AA=${(row.omega.aa * 100).toFixed(0)}% AB=${(row.omega.ab * 100).toFixed(0)}% BA=${(row.omega.ba * 100).toFixed(0)}% BB=${(row.omega.bb * 100).toFixed(0)}%`}>
                    <span className="theo-seg-aa" style={{ width: `${row.omega.aa * 100}%` }} />
                    <span className="theo-seg-ab" style={{ width: `${row.omega.ab * 100}%` }} />
                    <span className="theo-seg-ba" style={{ width: `${row.omega.ba * 100}%` }} />
                    <span className="theo-seg-bb" style={{ width: `${row.omega.bb * 100}%` }} />
                  </div>
                </td>
                <td>{(row.ctIndex * 100).toFixed(0)}%</td>
                <td>{row.pos.toFixed(2)}</td>
                <td>{row.pr.toFixed(2)}</td>
                <td><span className={charBadgeClass(row.character)}>{row.character.replace('->', '→')}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="theo-legend mono-sm">
        <span><i className="theo-swatch theo-sw-aa" />LE(A)</span>
        <span><i className="theo-swatch theo-sw-ab" />CT(A→B)</span>
        <span><i className="theo-swatch theo-sw-ba" />CT(B→A)</span>
        <span><i className="theo-swatch theo-sw-bb" />LE(B)</span>
      </div>

      <div className="theo-atoms-row" title={t(lang, 'theodoreFragHint')}>
        <span className="theo-frag-label">
          <i className="theo-swatch theo-sw-a" />A ({fragA.length})
        </span>
        <div className="theo-atom-chips">
          {atoms.map((a, idx) => {
            const inA = fragASet.has(idx);
            return (
              <button
                key={idx}
                type="button"
                className={`theo-atom-chip mono-sm ${inA ? 'in-a' : 'in-b'}`}
                onClick={() => toggleAtom(idx)}
              >
                {a.element}{idx + 1}
              </button>
            );
          })}
        </div>
        <span className="theo-frag-label">
          <i className="theo-swatch theo-sw-b" />B ({atoms.length - fragA.length})
        </span>
      </div>
    </div>
  );
}
