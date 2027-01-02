import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTheodoreDataFromExcitedStates,
  DEFAULT_FRAGMENT_LABELS,
  formatExcitedStateTag,
  MAX_THEODORE_FRAGMENTS,
  resolveSpinMoIndex,
  type ExcitationCharacter,
  type TheodoreBasisAnalysisResult,
} from '../chemistry/theodore';
import { t } from '../i18n';
import type { Atom, ChemDataset, Lang } from '../types';
import { runTheodoreInWorker } from '../workers/computeClient';

interface TheodorePanelProps {
  lang: Lang;
  atoms: Atom[];
  dataset: ChemDataset;
  onAttachBasisFile?: (file: File) => void;
}

function charBadgeClass(ch: ExcitationCharacter): string {
  if (ch.startsWith('CT(')) return 'theo-badge theo-ct';
  if (ch === 'LE(A)') return 'theo-badge theo-lea';
  if (ch === 'LE(B)') return 'theo-badge theo-leb';
  if (ch.startsWith('LE(')) return 'theo-badge theo-lea';
  return 'theo-badge theo-deloc';
}

function buildDefaultFragmentIds(atomCount: number, defaultFragA?: readonly number[]): number[] {
  if (defaultFragA && defaultFragA.length > 0) {
    const setA = new Set(defaultFragA);
    return Array.from({ length: atomCount }, (_, i) => (setA.has(i) ? 0 : 1));
  }
  const split = Math.ceil(atomCount / 2);
  return Array.from({ length: atomCount }, (_, i) => (i < split ? 0 : 1));
}

export function TheodorePanel({ lang, atoms, dataset, onAttachBasisFile }: TheodorePanelProps) {
  const basis = dataset.orbitalBasis;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reqIdRef = useRef(0);

  const td = useMemo(() => {
    if (dataset.theodoreData) return dataset.theodoreData;
    if (basis && dataset.excitedStates.some((es) => es.transitions && es.transitions.length > 0)) {
      return buildTheodoreDataFromExcitedStates(dataset.excitedStates, basis, atoms);
    }
    return undefined;
  }, [dataset.theodoreData, dataset.excitedStates, basis, atoms]);

  const hasParsedTransitions = useMemo(
    () => dataset.excitedStates.some((es) => es.transitions && es.transitions.length > 0),
    [dataset.excitedStates],
  );

  const stateTagByNum = useMemo(() => {
    const map = new Map<number, string>();
    for (const es of dataset.excitedStates) {
      if (!map.has(es.state)) map.set(es.state, formatExcitedStateTag(es));
    }
    return map;
  }, [dataset.excitedStates]);

  const stateEntries = useMemo(() => {
    const withTransitions = dataset.excitedStates.filter((es) => {
      if (!es.transitions || es.transitions.length === 0) return false;
      if (!dataset.theodoreData && basis && basis.mos.length > 0) {
        return es.transitions.some((p) => {
          const h = resolveSpinMoIndex(p.holeMoIdx, p.spin, basis.mos);
          const part = resolveSpinMoIndex(p.particleMoIdx, p.spin, basis.mos);
          return h >= 0 && h < basis.mos.length && part >= 0 && part < basis.mos.length;
        });
      }
      return true;
    });
    const source = withTransitions.length > 0 ? withTransitions : dataset.excitedStates;
    return source.map((es) => ({
      state: es.state,
      energyEv: es.energyEv,
      tag: formatExcitedStateTag(es),
    }));
  }, [dataset.excitedStates, dataset.theodoreData, basis]);

  const [fragmentCount, setFragmentCount] = useState<number>(2);
  const [activeFrag, setActiveFrag] = useState<number>(0);
  const [selectedRowIdx, setSelectedRowIdx] = useState<number | null>(null);
  const [fragmentIds, setFragmentIds] = useState<number[]>(() =>
    buildDefaultFragmentIds(atoms.length, td?.defaultFragmentAAtoms),
  );
  const [result, setResult] = useState<TheodoreBasisAnalysisResult | null>(null);
  const [computing, setComputing] = useState(false);
  const [workerError, setWorkerError] = useState<string | null>(null);

  const defaultFragA = td?.defaultFragmentAAtoms;
  const prevDatasetIdRef = useRef(dataset.id);
  const prevAtomCountRef = useRef(atoms.length);

  // Preserve user fragment partition across frame switches (same dataset & atom count);
  // only reset when switching datasets or when atom count changes.
  useEffect(() => {
    const datasetChanged = prevDatasetIdRef.current !== dataset.id;
    const atomCountChanged = prevAtomCountRef.current !== atoms.length;
    if (datasetChanged || atomCountChanged) {
      prevDatasetIdRef.current = dataset.id;
      prevAtomCountRef.current = atoms.length;
      setFragmentCount(2);
      setActiveFrag(0);
      setSelectedRowIdx(null);
      setFragmentIds(buildDefaultFragmentIds(atoms.length, defaultFragA));
    }
  }, [dataset.id, atoms.length, defaultFragA]);

  const normalizedFragIds = useMemo(() => {
    const out = new Array<number>(atoms.length);
    for (let i = 0; i < atoms.length; i += 1) {
      const raw = fragmentIds[i] ?? 0;
      out[i] = Math.max(0, Math.min(fragmentCount - 1, raw));
    }
    return out;
  }, [fragmentIds, atoms.length, fragmentCount]);

  const fragmentLabels = useMemo(
    () => DEFAULT_FRAGMENT_LABELS.slice(0, fragmentCount),
    [fragmentCount],
  );

  const workerCacheKey = useMemo(() => {
    if (!basis) return '';
    // Include lightweight geometry coordinate signature so 3D edits invalidate cached S^{1/2}
    let geomHash = 2166136261;
    for (let i = 0; i < atoms.length; i += 1) {
      const a = atoms[i];
      const qx = Math.round(a.x * 1e4);
      const qy = Math.round(a.y * 1e4);
      const qz = Math.round(a.z * 1e4);
      geomHash = Math.imul(geomHash ^ qx, 16777619);
      geomHash = Math.imul(geomHash ^ qy, 16777619);
      geomHash = Math.imul(geomHash ^ qz, 16777619);
    }
    return `${dataset.id}:${basis.shells.length}:${basis.mos.length}:${atoms.length}:${geomHash >>> 0}`;
  }, [dataset.id, basis, atoms]);

  useEffect(() => {
    if (!td || !basis) {
      setResult(null);
      setWorkerError(null);
      setComputing(false);
      return;
    }
    const reqId = ++reqIdRef.current;
    setComputing(true);
    setWorkerError(null);
    let cancelled = false;
    runTheodoreInWorker(
      workerCacheKey,
      basis,
      atoms,
      normalizedFragIds,
      td.transitions,
      [...fragmentLabels],
    )
      .then((res) => {
        if (cancelled || reqId !== reqIdRef.current) return;
        setResult(res);
        setWorkerError(null);
        setComputing(false);
      })
      .catch((err) => {
        if (cancelled || reqId !== reqIdRef.current) return;
        // Clear stale results and surface error when worker fails
        setResult(null);
        setWorkerError(
          err instanceof Error && err.message
            ? err.message
            : lang === 'es'
              ? 'Error al calcular análisis TheoDORE en el worker.'
              : 'Failed to compute TheoDORE analysis in worker.',
        );
        setComputing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [td, basis, atoms, workerCacheKey, normalizedFragIds, fragmentLabels, lang]);

  const fragCounts = useMemo(() => {
    const counts = new Array<number>(fragmentCount).fill(0);
    for (const fid of normalizedFragIds) counts[fid] += 1;
    return counts;
  }, [normalizedFragIds, fragmentCount]);

  // If this is a real Gaussian/ORCA TD-DFT log with parsed MO transitions but no .fchk/.molden yet,
  // offer a one-click button to attach the companion basis file for real Löwdin TheoDORE analysis.
  if (!basis && hasParsedTransitions && onAttachBasisFile) {
    return (
      <div className="theo-panel">
        <div className="theo-head">
          <span className="theo-title">{t(lang, 'theodoreTitle')}</span>
        </div>
        <div className="theo-attach-prompt">
          <p className="theo-attach-desc">{t(lang, 'theodoreAttachHint')}</p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".fchk,.fch,.molden,.molden.input,.mld"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onAttachBasisFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="seg-btn active"
            onClick={() => fileInputRef.current?.click()}
          >
            {t(lang, 'theodoreAttachBtn')}
          </button>
        </div>
      </div>
    );
  }

  if (!td || !basis) return null;

  const analysis = result?.analysis ?? [];
  const weightMethod = result?.method ?? 'c2';
  const coherent1Tdm = result?.coherent1Tdm ?? false;
  const isMultiFrag = fragmentCount > 2;

  const handleAtomClick = (idx: number) => {
    setFragmentIds((prev) => {
      const next = prev.length === atoms.length ? prev.slice() : buildDefaultFragmentIds(atoms.length, td.defaultFragmentAAtoms);
      const cur = Math.max(0, Math.min(fragmentCount - 1, next[idx] ?? 0));
      if (!isMultiFrag) {
        next[idx] = cur === 0 ? 1 : 0;
      } else {
        next[idx] = cur === activeFrag ? (cur + 1) % fragmentCount : activeFrag;
      }
      return next;
    });
  };

  const handleAddFragment = () => {
    if (fragmentCount >= MAX_THEODORE_FRAGMENTS || atoms.length <= fragmentCount) return;
    const nextCount = fragmentCount + 1;
    setFragmentCount(nextCount);
    setActiveFrag(nextCount - 1);
  };

  const handleRemoveFragment = () => {
    if (fragmentCount <= 2) return;
    const nextCount = fragmentCount - 1;
    setFragmentCount(nextCount);
    setActiveFrag((prev) => Math.min(prev, nextCount - 1));
    setFragmentIds((prev) => prev.map((fid) => Math.min(fid, nextCount - 1)));
  };

  const resetTwoFragDA = () => {
    setFragmentCount(2);
    setActiveFrag(0);
    setFragmentIds(buildDefaultFragmentIds(atoms.length, td.defaultFragmentAAtoms));
  };

  const resetTwoFragHalf = () => {
    setFragmentCount(2);
    setActiveFrag(0);
    setFragmentIds(buildDefaultFragmentIds(atoms.length));
  };

  const focusedRowIdx =
    selectedRowIdx !== null && selectedRowIdx >= 0 && selectedRowIdx < analysis.length
      ? selectedRowIdx
      : 0;
  const focusedRow = analysis[focusedRowIdx] ?? null;

  const methodTooltipParts = [
    coherent1Tdm
      ? weightMethod === 'lowdin'
        ? 'Exact 1TDM · Löwdin S½ C'
        : 'Exact 1TDM · C²'
      : weightMethod === 'lowdin'
        ? `|c|² · Löwdin S½ C — ${t(lang, 'theodoreIncoherentHint')}`
        : `|c|² · C² — ${t(lang, 'theodoreIncoherentHint')}`,
  ];
  if (result && weightMethod === 'c2') {
    methodTooltipParts.push(
      result.fallbackReason === 'ao-limit'
        ? t(lang, 'theodoreFallbackAoLimit')
        : t(lang, 'theodoreFallbackC2'),
    );
  }
  const formatStateAt = (rowIdx: number, row: { state: number; energyEv: number }) => {
    const atIdx = stateEntries[rowIdx];
    if (atIdx && atIdx.state === row.state && Math.abs(atIdx.energyEv - row.energyEv) < 1e-3) {
      return atIdx.tag;
    }
    const byStateEnergy = stateEntries.find(
      (e) => e.state === row.state && Math.abs(e.energyEv - row.energyEv) < 1e-3,
    );
    if (byStateEnergy) return byStateEnergy.tag;
    return stateTagByNum.get(row.state) ?? `S${row.state}`;
  };
  const formatDeltaQ = (dq: readonly number[]) =>
    dq
      .map((val, idx) => `${fragmentLabels[idx] ?? `F${idx + 1}`} ${val >= 0 ? '+' : '−'}${Math.abs(val).toFixed(2)}`)
      .join(' · ');

  return (
    <div className="theo-panel">
      <div className="theo-head">
        <span className="theo-title">
          {t(lang, 'theodoreTitle')}
          <span
            className="theo-method-pill mono-sm"
            title={methodTooltipParts.join(' · ')}
          >
            {coherent1Tdm ? '1TDM · ' : '|c|² · '}{weightMethod === 'lowdin' ? 'Löwdin S½' : 'C²'}
          </span>
          {computing && (
            <span className="theo-computing mono-sm">{t(lang, 'theodoreComputing')}</span>
          )}
        </span>
        <div className="theo-presets">
          <button type="button" className="seg-btn" onClick={resetTwoFragDA}>
            D | A
          </button>
          <button type="button" className="seg-btn" onClick={resetTwoFragHalf}>
            50/50
          </button>
          <button
            type="button"
            className="seg-btn"
            disabled={fragmentCount <= 2}
            title={t(lang, 'theodoreRemoveFrag')}
            onClick={handleRemoveFragment}
          >
            −F
          </button>
          <button
            type="button"
            className="seg-btn"
            disabled={fragmentCount >= MAX_THEODORE_FRAGMENTS || atoms.length <= fragmentCount}
            title={t(lang, 'theodoreAddFrag')}
            onClick={handleAddFragment}
          >
            +F ({fragmentCount})
          </button>
        </div>
      </div>

      {workerError && (
        <div className="theo-error mono-sm text-danger" role="alert">
          {workerError}
        </div>
      )}

      {!workerError && result?.warnings && result.warnings.length > 0 && (
        <div className="theo-warn mono-sm" role="status" title={result.warnings.join('\n')}>
          {result.warnings[0]}
        </div>
      )}

      {analysis.length > 0 && (
        <div className="theo-table-wrap">
          <table className="theo-table mono-sm">
            <thead>
              <tr>
                <th>{t(lang, 'theodoreState')}</th>
                <th>E (eV)</th>
                <th>{isMultiFrag ? t(lang, 'theodoreOmegaMatrix') : 'Ω (A→B)'}</th>
                <th>CT</th>
                <th>POS</th>
                <th>PR</th>
                <th title={t(lang, 'theodoreCoherenceHint')}>COH</th>
                <th>{t(lang, 'theodoreChar')}</th>
              </tr>
            </thead>
            <tbody>
              {analysis.map((row, rowIdx) => {
                const rowTag = formatStateAt(rowIdx, row);
                const isSelected = isMultiFrag && focusedRowIdx === rowIdx;
                return (
                  <tr
                    key={`${rowTag}-${rowIdx}`}
                    className={
                      [isMultiFrag ? 'theo-row-clickable' : '', isSelected ? 'theo-row-selected' : '']
                        .filter(Boolean)
                        .join(' ') || undefined
                    }
                    onClick={isMultiFrag ? () => setSelectedRowIdx(rowIdx) : undefined}
                  >
                    <td><strong>{rowTag}</strong></td>
                    <td>{row.energyEv.toFixed(2)}</td>
                    <td className="theo-bar-cell">
                      {!isMultiFrag ? (
                        <div
                          className="theo-bar"
                          title={`AA=${(row.omega.aa * 100).toFixed(0)}% AB=${(row.omega.ab * 100).toFixed(0)}% BA=${(row.omega.ba * 100).toFixed(0)}% BB=${(row.omega.bb * 100).toFixed(0)}%`}
                        >
                          <span className="theo-seg-aa" style={{ width: `${row.omega.aa * 100}%` }} />
                          <span className="theo-seg-ab" style={{ width: `${row.omega.ab * 100}%` }} />
                          <span className="theo-seg-ba" style={{ width: `${row.omega.ba * 100}%` }} />
                          <span className="theo-seg-bb" style={{ width: `${row.omega.bb * 100}%` }} />
                        </div>
                      ) : (
                        <div
                          className="theo-mini-hm"
                          style={{ gridTemplateColumns: `repeat(${row.omegaMatrix.length}, 1fr)` }}
                          title={t(lang, 'theodoreHoleElecHint')}
                        >
                          {row.omegaMatrix.map((rVals, x) =>
                            rVals.map((val, y) => {
                              const pct = Math.min(100, Math.round(val * 100));
                              return (
                                <span
                                  key={`${x}-${y}`}
                                  className="theo-mini-hm-cell"
                                  style={{
                                    background: `color-mix(in srgb, var(--accent) ${Math.max(6, pct)}%, transparent)`,
                                  }}
                                />
                              );
                            }),
                          )}
                        </div>
                      )}
                    </td>
                    <td title={`${t(lang, 'theodoreDeltaQHint')}: ${formatDeltaQ(row.deltaQ)}`}>
                      {(row.ctIndex * 100).toFixed(0)}%
                    </td>
                    <td title={`POS_h=${row.posH.toFixed(2)} · POS_e=${row.posE.toFixed(2)}`}>
                      {row.pos.toFixed(2)}
                    </td>
                    <td title={`PR_h=${row.prH.toFixed(2)} · PR_e=${row.prE.toFixed(2)}`}>
                      {row.pr.toFixed(2)}
                    </td>
                    <td title={t(lang, 'theodoreCoherenceHint')}>{row.coh.toFixed(2)}</td>
                    <td><span className={charBadgeClass(row.character)}>{row.character.replace('->', '→')}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {isMultiFrag && focusedRow && focusedRow.omegaMatrix.length > 2 && (
        <div className="theo-hm-box mono-sm">
          <div className="theo-hm-head">
            <span>
              <strong>{formatStateAt(focusedRowIdx, focusedRow)}</strong> · {t(lang, 'theodoreOmegaMatrix')} (%)
            </span>
            <span className="theo-hm-sub" title={t(lang, 'theodoreDeltaQHint')}>
              Δq: {formatDeltaQ(focusedRow.deltaQ)}
            </span>
          </div>
          <div
            className="theo-hm-grid"
            style={{
              gridTemplateColumns: `1.5rem repeat(${focusedRow.omegaMatrix.length}, minmax(2.2rem, 1fr))`,
            }}
          >
            <span className="theo-hm-corner">h\e</span>
            {fragmentLabels.map((lbl, idx) => (
              <span key={`col-${lbl}`} className="theo-hm-hdr">
                <i className={`theo-swatch theo-sw-f${idx}`} />
                {lbl}
              </span>
            ))}
            {focusedRow.omegaMatrix.map((rowVals, x) => (
              <FragmentRow
                key={`row-${fragmentLabels[x]}`}
                label={fragmentLabels[x] ?? `F${x + 1}`}
                fragIdx={x}
                values={rowVals}
              />
            ))}
          </div>
        </div>
      )}

      {!isMultiFrag && (
        <div className="theo-legend mono-sm">
          <span><i className="theo-swatch theo-sw-aa" />LE(A)</span>
          <span><i className="theo-swatch theo-sw-ab" />CT(A→B)</span>
          <span><i className="theo-swatch theo-sw-ba" />CT(B→A)</span>
          <span><i className="theo-swatch theo-sw-bb" />LE(B)</span>
        </div>
      )}

      {isMultiFrag && (
        <div className="theo-frag-bar mono-sm" title={t(lang, 'theodoreMultiFragHint')}>
          {fragmentLabels.map((lbl, fid) => (
            <button
              key={lbl}
              type="button"
              className={`theo-frag-pill ${activeFrag === fid ? 'active' : ''}`}
              onClick={() => setActiveFrag(fid)}
            >
              <i className={`theo-swatch theo-sw-f${fid}`} />
              <span>{lbl} ({fragCounts[fid] ?? 0})</span>
            </button>
          ))}
        </div>
      )}

      <div
        className="theo-atoms-row"
        title={isMultiFrag ? t(lang, 'theodoreMultiFragHint') : t(lang, 'theodoreFragHint')}
      >
        {!isMultiFrag && (
          <span className="theo-frag-label">
            <i className="theo-swatch theo-sw-a" />A ({fragCounts[0] ?? 0})
          </span>
        )}
        <div className="theo-atom-chips">
          {atoms.map((a, idx) => {
            const fid = normalizedFragIds[idx] ?? 0;
            const fragTag = fragmentLabels[fid] ?? `F${fid + 1}`;
            return (
              <button
                key={idx}
                type="button"
                className={`theo-atom-chip mono-sm theo-frag-${fid}`}
                onClick={() => handleAtomClick(idx)}
                title={`${a.element}${idx + 1} → ${fragTag}`}
              >
                {a.element}{idx + 1}
                {isMultiFrag ? `·${fragTag}` : ''}
              </button>
            );
          })}
        </div>
        {!isMultiFrag && (
          <span className="theo-frag-label">
            <i className="theo-swatch theo-sw-b" />B ({fragCounts[1] ?? 0})
          </span>
        )}
      </div>
    </div>
  );
}

function FragmentRow({
  label,
  fragIdx,
  values,
}: {
  label: string;
  fragIdx: number;
  values: readonly number[];
}) {
  return (
    <>
      <span className="theo-hm-hdr">
        <i className={`theo-swatch theo-sw-f${fragIdx}`} />
        {label}
      </span>
      {values.map((val, y) => {
        const pct = Math.round(val * 100);
        const mix = Math.min(82, Math.max(4, Math.round(val * 92)));
        return (
          <span
            key={y}
            className={`theo-hm-cell ${fragIdx === y ? 'diag' : ''}`}
            style={{
              background: `color-mix(in srgb, var(--accent) ${mix}%, transparent)`,
            }}
          >
            {pct}
          </span>
        );
      })}
    </>
  );
}
