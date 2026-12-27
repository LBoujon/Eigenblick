import { useMemo, useState } from 'react';
import { Activity, CheckCircle2, Copy, FileSpreadsheet, FileText, Layers, Search, Sparkles, XCircle } from 'lucide-react';
import { formatFormula } from '../chemistry/elements';
import { convertEnergy, energyUnitLabel, formatEnergy, formatHartree } from '../chemistry/units';
import { downloadCsv, sanitizeFilename } from '../export/dataExport';
import { t } from '../i18n';
import type { ChemDataset, EnergyUnit, Lang } from '../types';

type AnalysisSection = 'overview' | 'coords' | 'convergence' | 'freqs' | 'tddft' | 'raw';

interface LogAnalysisViewProps {
  lang: Lang;
  dataset: ChemDataset;
  frameIndex: number;
  energyUnit: EnergyUnit;
  onJumpToFrame: (idx: number) => void;
  onJumpToMode: (idx: number) => void;
  onNotify: (msg: string) => void;
}

export function LogAnalysisView({
  lang,
  dataset,
  frameIndex,
  energyUnit,
  onJumpToFrame,
  onJumpToMode,
  onNotify,
}: LogAnalysisViewProps) {
  const [section, setSection] = useState<AnalysisSection>('overview');
  const [rawQuery, setRawQuery] = useState('');

  const { summary, frames, modes, excitedStates, convergence, rawText } = dataset;
  const currentAtoms = frames[Math.min(frameIndex, Math.max(0, frames.length - 1))]?.atoms ?? [];
  const energies = frames.map((f) => f.energy).filter((e): e is number => e !== undefined);
  const minEnergy = energies.length > 0 ? Math.min(...energies) : 0;
  const hasCharges = currentAtoms.some((a) => a.charge !== undefined);
  const convSteps = convergence ?? [];

  const filteredLines = useMemo(() => {
    if (!rawText) return [];
    const lines = rawText.split(/\r?\n/);
    const q = rawQuery.trim().toLowerCase();
    if (!q) return lines.slice(0, 600).map((text, idx) => ({ line: idx + 1, text }));
    const out: { line: number; text: string }[] = [];
    for (let i = 0; i < lines.length && out.length < 300; i += 1) {
      if (lines[i].toLowerCase().includes(q)) {
        out.push({ line: i + 1, text: lines[i] });
      }
    }
    return out;
  }, [rawText, rawQuery]);

  const handleCopyXyz = async () => {
    const header = `${currentAtoms.length}\n${dataset.name} — Frame ${frameIndex + 1}`;
    const body = currentAtoms
      .map((a) => `${a.element.padEnd(3)} ${a.x.toFixed(6).padStart(12)} ${a.y.toFixed(6).padStart(12)} ${a.z.toFixed(6).padStart(12)}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(`${header}\n${body}\n`);
      onNotify(t(lang, 'copiedXyz'));
    } catch {
      onNotify(t(lang, 'copiedXyz'));
    }
  };

  const baseName = sanitizeFilename(dataset.name, 'eigenblick');

  const exportEnergiesCsv = () => {
    downloadCsv(
      `${baseName}_energies.csv`,
      ['Frame', 'Label', 'SCF_Ha', `Delta_E_${energyUnit}`],
      frames.map((f, idx) => {
        const rel = f.energy !== undefined ? convertEnergy(f.energy - minEnergy, energyUnit) : '';
        return [
          idx + 1,
          f.label ?? `Step ${idx + 1}`,
          f.energy !== undefined ? f.energy.toFixed(8) : '',
          typeof rel === 'number' ? rel.toFixed(6) : '',
        ];
      })
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportMullikenCsv = () => {
    downloadCsv(
      `${baseName}_mulliken.csv`,
      ['Index', 'Element', 'Mulliken_Charge_e'],
      currentAtoms.map((a, idx) => [idx + 1, a.element, a.charge !== undefined ? a.charge.toFixed(5) : ''])
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportCoordsCsv = () => {
    const headers = hasCharges
      ? ['Index', 'Element', 'X_Angstrom', 'Y_Angstrom', 'Z_Angstrom', 'Mulliken_Charge_e']
      : ['Index', 'Element', 'X_Angstrom', 'Y_Angstrom', 'Z_Angstrom'];
    downloadCsv(
      `${baseName}_coordinates.csv`,
      headers,
      currentAtoms.map((a, idx) =>
        hasCharges
          ? [idx + 1, a.element, a.x.toFixed(6), a.y.toFixed(6), a.z.toFixed(6), a.charge !== undefined ? a.charge.toFixed(5) : '']
          : [idx + 1, a.element, a.x.toFixed(6), a.y.toFixed(6), a.z.toFixed(6)]
      )
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportConvergenceCsv = () => {
    downloadCsv(
      `${baseName}_convergence.csv`,
      ['Step', 'Max_Force', 'Max_Force_OK', 'RMS_Force', 'RMS_Force_OK', 'Max_Disp', 'Max_Disp_OK', 'RMS_Disp', 'RMS_Disp_OK', 'Delta_E_Ha'],
      convSteps.map((c) => [
        c.step,
        c.maxForce ?? '',
        c.maxForceConverged ?? '',
        c.rmsForce ?? '',
        c.rmsForceConverged ?? '',
        c.maxDisp ?? '',
        c.maxDispConverged ?? '',
        c.rmsDisp ?? '',
        c.rmsDispConverged ?? '',
        c.energyChange ?? '',
      ])
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportModesCsv = () => {
    downloadCsv(
      `${baseName}_frequencies.csv`,
      ['Mode', 'Frequency_cm-1', 'Imaginary', 'IR_Intensity_km_mol'],
      modes.map((m) => [m.index, m.frequency.toFixed(2), m.frequency < 0, m.irIntensity.toFixed(4)])
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  const exportTddftCsv = () => {
    downloadCsv(
      `${baseName}_tddft.csv`,
      ['State', 'Energy_eV', 'Wavelength_nm', 'Oscillator_Strength', 'Label'],
      excitedStates.map((st) => [
        `S${st.state}`,
        st.energyEv.toFixed(4),
        st.wavelengthNm.toFixed(2),
        st.oscillatorStrength.toFixed(5),
        st.label ?? '',
      ])
    );
    onNotify(t(lang, 'exportedCsvToast'));
  };

  return (
    <div className="log-view">
      {/* Sub-navigation inside Log Analysis */}
      <div className="log-subnav">
        <div className="log-subnav-title">
          <strong>{dataset.name}</strong>
          <span className="source-badge">{dataset.source.toUpperCase()}</span>
          {summary.termination && summary.termination !== 'unknown' && (
            <span
              className={`source-badge ${summary.termination === 'normal' ? 'text-ok' : 'text-danger'}`}
              title={summary.terminationMessage}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              {summary.termination === 'normal' ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
              {summary.termination === 'normal' ? t(lang, 'terminationNormal') : t(lang, 'terminationError')}
            </span>
          )}
        </div>
        <div className="log-pills">
          <button type="button" className={`log-pill ${section === 'overview' ? 'active' : ''}`} onClick={() => setSection('overview')}>
            <Sparkles size={13} />
            <span>{t(lang, 'summary')}</span>
          </button>
          <button type="button" className={`log-pill ${section === 'coords' ? 'active' : ''}`} onClick={() => setSection('coords')}>
            <Layers size={13} />
            <span>{t(lang, 'coordsTitle')}</span>
          </button>
          {convSteps.length > 0 && (
            <button type="button" className={`log-pill ${section === 'convergence' ? 'active' : ''}`} onClick={() => setSection('convergence')}>
              <CheckCircle2 size={13} />
              <span>{t(lang, 'convergenceTitle')} ({convSteps.length})</span>
            </button>
          )}
          {modes.length > 0 && (
            <button type="button" className={`log-pill ${section === 'freqs' ? 'active' : ''}`} onClick={() => setSection('freqs')}>
              <Activity size={13} />
              <span>{t(lang, 'modes')} ({modes.length})</span>
            </button>
          )}
          {excitedStates.length > 0 && (
            <button type="button" className={`log-pill ${section === 'tddft' ? 'active' : ''}`} onClick={() => setSection('tddft')}>
              <span>TD-DFT ({excitedStates.length})</span>
            </button>
          )}
          <button type="button" className={`log-pill ${section === 'raw' ? 'active' : ''}`} onClick={() => setSection('raw')}>
            <FileText size={13} />
            <span>{t(lang, 'rawLogTitle')}</span>
          </button>
        </div>
      </div>

      <div className="log-content">
        {section === 'overview' && (
          <div className="log-grid">
            <div className="log-kpi-grid">
              <div className="log-kpi">
                <span>{t(lang, 'formula')}</span>
                <strong>{summary.formula ? formatFormula(summary.formula, summary.charge) : '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'method')}</span>
                <strong className="mono-sm">{summary.method ?? '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'scfEnergy')}</span>
                <strong className="mono-sm">{formatHartree(summary.scfEnergy)}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'gibbs')}</span>
                <strong className="mono-sm">{formatHartree(summary.gibbsFreeEnergy)}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'zpe')}</span>
                <strong className="mono-sm">{formatHartree(summary.zpe)}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'homoLumo')}</span>
                <strong>{summary.homoLumoGapEv !== undefined ? `${summary.homoLumoGapEv.toFixed(2)} eV` : '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'dipoleMoment')}</span>
                <strong>{summary.dipoleDebye !== undefined ? `${summary.dipoleDebye.toFixed(2)} D` : '—'}</strong>
              </div>
              <div className="log-kpi">
                <span>{t(lang, 'imagFreqs')}</span>
                <strong className={(summary.imaginaryCount ?? 0) > 0 ? 'text-danger' : 'text-ok'}>
                  {summary.imaginaryCount ?? 0}
                </strong>
              </div>
            </div>

            {frames.length > 1 && (
              <div className="log-card">
                <div className="log-card-head">
                  <h3>{t(lang, 'energiesTable')}</h3>
                  <div className="log-head-actions">
                    <span className="mono-sm muted-meta">{frames.length}</span>
                    <button type="button" className="mini-btn" onClick={exportEnergiesCsv}>
                      <FileSpreadsheet size={12} />
                      <span>{t(lang, 'exportCsv')}</span>
                    </button>
                  </div>
                </div>
                <table className="log-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>{t(lang, 'step')}</th>
                      <th>SCF (Ha)</th>
                      <th>ΔE ({energyUnitLabel(energyUnit)})</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {frames.map((f, idx) => {
                      const rel = f.energy !== undefined ? convertEnergy(f.energy - minEnergy, energyUnit) : undefined;
                      return (
                        <tr key={idx} className={idx === frameIndex ? 'row-selected' : ''}>
                          <td className="mono-sm">{idx + 1}</td>
                          <td>{f.label ?? `${t(lang, 'step')} ${idx + 1}`}</td>
                          <td className="mono-sm">{formatHartree(f.energy)}</td>
                          <td className="mono-sm">{rel !== undefined ? `+${formatEnergy(rel, energyUnit)}` : '—'}</td>
                          <td className="ta-right">
                            <button type="button" className="mini-btn" onClick={() => onJumpToFrame(idx)}>
                              {t(lang, 'openIn3D')}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {hasCharges && (
              <div className="log-card">
                <div className="log-card-head">
                  <h3>{t(lang, 'mullikenTitle')}</h3>
                  <button type="button" className="mini-btn" onClick={exportMullikenCsv}>
                    <FileSpreadsheet size={12} />
                    <span>{t(lang, 'exportCsv')}</span>
                  </button>
                </div>
                <table className="log-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Atom</th>
                      <th>q (e)</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {currentAtoms.map((a, idx) => {
                      const q = a.charge ?? 0;
                      const pct = Math.min(100, Math.abs(q) * 100);
                      return (
                        <tr key={idx}>
                          <td className="mono-sm">{idx + 1}</td>
                          <td><strong>{a.element}</strong></td>
                          <td className={`mono-sm ${q < 0 ? 'text-danger' : 'text-ok'}`}>
                            {q >= 0 ? '+' : ''}{q.toFixed(3)}
                          </td>
                          <td style={{ width: '42%' }}>
                            <div className="charge-bar-track">
                              <div
                                className={`charge-bar-fill ${q < 0 ? 'neg' : 'pos'}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {section === 'coords' && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'coordsTitle')}</h3>
              <div className="log-head-actions">
                <button type="button" className="mini-btn" onClick={handleCopyXyz}>
                  <Copy size={12} />
                  <span>{t(lang, 'copyXyz')}</span>
                </button>
                <button type="button" className="mini-btn" onClick={exportCoordsCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportCsv')}</span>
                </button>
              </div>
            </div>
            <table className="log-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>El.</th>
                  <th>X (Å)</th>
                  <th>Y (Å)</th>
                  <th>Z (Å)</th>
                  {hasCharges && <th>q (Mulliken)</th>}
                </tr>
              </thead>
              <tbody>
                {currentAtoms.map((a, idx) => (
                  <tr key={idx}>
                    <td className="mono-sm">{idx + 1}</td>
                    <td><strong>{a.element}</strong></td>
                    <td className="mono-sm">{a.x.toFixed(6)}</td>
                    <td className="mono-sm">{a.y.toFixed(6)}</td>
                    <td className="mono-sm">{a.z.toFixed(6)}</td>
                    {hasCharges && (
                      <td className="mono-sm">
                        {a.charge !== undefined ? `${a.charge >= 0 ? '+' : ''}${a.charge.toFixed(3)}` : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {section === 'convergence' && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'convergenceTitle')}</h3>
              <div className="log-head-actions">
                <span className="mono-sm muted-meta">{convSteps.length}</span>
                <button type="button" className="mini-btn" onClick={exportConvergenceCsv}>
                  <FileSpreadsheet size={12} />
                  <span>{t(lang, 'exportCsv')}</span>
                </button>
              </div>
            </div>
            <table className="log-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t(lang, 'convMaxForce')}</th>
                  <th>{t(lang, 'convRmsForce')}</th>
                  <th>{t(lang, 'convMaxDisp')}</th>
                  <th>{t(lang, 'convRmsDisp')}</th>
                  {convSteps.some((c) => c.energyChange !== undefined) && <th>{t(lang, 'convDeltaE')}</th>}
                </tr>
              </thead>
              <tbody>
                {convSteps.map((c) => {
                  const fmtCell = (val?: number, ok?: boolean, thr?: number) => {
                    if (val === undefined) return '—';
                    return (
                      <span
                        className={ok === undefined ? '' : ok ? 'text-ok' : 'text-danger'}
                        title={thr !== undefined ? `thr: ${thr}` : undefined}
                      >
                        {val.toExponential(2)}
                        {ok !== undefined ? ` ${ok ? '✓' : '×'}` : ''}
                      </span>
                    );
                  };
                  return (
                    <tr key={c.step}>
                      <td className="mono-sm">{c.step}</td>
                      <td className="mono-sm">{fmtCell(c.maxForce, c.maxForceConverged, c.maxForceThresh)}</td>
                      <td className="mono-sm">{fmtCell(c.rmsForce, c.rmsForceConverged, c.rmsForceThresh)}</td>
                      <td className="mono-sm">{fmtCell(c.maxDisp, c.maxDispConverged, c.maxDispThresh)}</td>
                      <td className="mono-sm">{fmtCell(c.rmsDisp, c.rmsDispConverged, c.rmsDispThresh)}</td>
                      {convSteps.some((s) => s.energyChange !== undefined) && (
                        <td className="mono-sm">{fmtCell(c.energyChange, c.energyChangeConverged)}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {section === 'freqs' && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'modes')}</h3>
              <button type="button" className="mini-btn" onClick={exportModesCsv}>
                <FileSpreadsheet size={12} />
                <span>{t(lang, 'exportCsv')}</span>
              </button>
            </div>
            <table className="log-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>ν (cm⁻¹)</th>
                  <th>IR (km/mol)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {modes.map((m, idx) => {
                  const isImag = m.frequency < 0;
                  return (
                    <tr key={m.index} className={isImag ? 'row-imag' : ''}>
                      <td className="mono-sm">{m.index}</td>
                      <td className={`mono-sm ${isImag ? 'text-danger' : ''}`}>
                        {m.frequency.toFixed(2)}
                        {isImag && <em className="imag-tag">{t(lang, 'imaginary')}</em>}
                      </td>
                      <td className="mono-sm">{m.irIntensity.toFixed(2)}</td>
                      <td className="ta-right">
                        <button type="button" className="mini-btn" onClick={() => onJumpToMode(idx)}>
                          {t(lang, 'openIn3D')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {section === 'tddft' && (
          <div className="log-card">
            <div className="log-card-head">
              <h3>{t(lang, 'excitedStatesTitle')}</h3>
              <button type="button" className="mini-btn" onClick={exportTddftCsv}>
                <FileSpreadsheet size={12} />
                <span>{t(lang, 'exportCsv')}</span>
              </button>
            </div>
            <table className="log-table">
              <thead>
                <tr>
                  <th>State</th>
                  <th>E (eV)</th>
                  <th>λ (nm)</th>
                  <th>f (osc.)</th>
                  <th>Label</th>
                </tr>
              </thead>
              <tbody>
                {excitedStates.map((st) => (
                  <tr key={st.state}>
                    <td className="mono-sm">S{st.state}</td>
                    <td className="mono-sm">{st.energyEv.toFixed(3)}</td>
                    <td className="mono-sm">{st.wavelengthNm.toFixed(1)}</td>
                    <td className="mono-sm">{st.oscillatorStrength.toFixed(4)}</td>
                    <td>{st.label ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {section === 'raw' && (
          <div className="log-card raw-card">
            <div className="log-card-head">
              <h3>{t(lang, 'rawLogTitle')}</h3>
              {rawText && (
                <label className="raw-search">
                  <Search size={13} />
                  <input
                    type="text"
                    value={rawQuery}
                    onChange={(e) => setRawQuery(e.target.value)}
                    placeholder={t(lang, 'searchLog')}
                  />
                </label>
              )}
            </div>
            {!rawText ? (
              <p className="hint-text">{t(lang, 'noRawLog')}</p>
            ) : (
              <pre className="raw-pre">
                {filteredLines.map((l) => (
                  <div key={l.line} className="raw-line">
                    <span className="raw-ln">{l.line}</span>
                    <span>{l.text || ' '}</span>
                  </div>
                ))}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
