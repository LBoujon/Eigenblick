import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Copy, Download, Terminal, X } from 'lucide-react';
import {
  BASIS_SETS,
  METHOD_GROUPS,
  NO_DISP_METHODS,
  ORCA_ONLY_METHODS,
  SOLVENTS,
  buildCompChemInput,
  isMethodSupportedByEngine,
  type Engine,
  type JobType,
  type SolventModel,
  type SpinStates,
} from '../chemistry/compChemBuilder';
import { formatXyz, formatZMatrix } from '../chemistry/geometryEdit';
import { t } from '../i18n';
import type { Atom, Lang } from '../types';

type PreviewTab = 'gaussian' | 'orca' | 'xyz' | 'zmatrix';

interface CompChemModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  atoms: Atom[];
  title: string;
  defaultCharge?: number;
  defaultMult?: number;
  onNotify: (msg: string) => void;
}

export function CompChemModal({
  open,
  onClose,
  lang,
  atoms,
  title,
  defaultCharge = 0,
  defaultMult = 1,
  onNotify,
}: CompChemModalProps) {
  const [activeTab, setActiveTab] = useState<PreviewTab>('gaussian');
  const [jobType, setJobType] = useState<JobType>('opt_freq');
  const [functional, setFunctional] = useState('wB97X-D');
  const [basis, setBasis] = useState('def2-TZVP');
  const [dispersion, setDispersion] = useState(true);
  const [counterpoise, setCounterpoise] = useState(false);
  const [solventModel, setSolventModel] = useState<SolventModel>('none');
  const [solventIdx, setSolventIdx] = useState(0);
  const [nstates, setNstates] = useState(10);
  const [root, setRoot] = useState(1);
  const [spinStates, setSpinStates] = useState<SpinStates>('singlets');
  const [useTda, setUseTda] = useState(false);
  const [wantNto, setWantNto] = useState(false);
  const [wantSoc, setWantSoc] = useState(false);
  const [charge, setCharge] = useState(defaultCharge);
  const [mult, setMult] = useState(defaultMult);
  const [nprocs, setNprocs] = useState(8);
  const [memGb, setMemGb] = useState(16);
  const [customText, setCustomText] = useState<string | null>(null);

  const engine: Engine = activeTab === 'orca' ? 'orca' : 'gaussian';

  useEffect(() => {
    setCharge(defaultCharge);
    setMult(defaultMult);
    setCustomText(null);
  }, [defaultCharge, defaultMult, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const built = useMemo(
    () =>
      buildCompChemInput({
        engine,
        jobType,
        functional,
        basis,
        dispersion: dispersion && !NO_DISP_METHODS.has(functional),
        counterpoise,
        solventModel,
        solventIdx,
        nstates,
        root,
        spinStates,
        useTda,
        wantNto,
        wantSoc,
        charge,
        mult,
        nprocs,
        memGb,
        title: title || 'Eigenblick',
        atoms,
      }),
    [
      engine,
      jobType,
      functional,
      basis,
      dispersion,
      counterpoise,
      solventModel,
      solventIdx,
      nstates,
      root,
      spinStates,
      useTda,
      wantNto,
      wantSoc,
      charge,
      mult,
      nprocs,
      memGb,
      title,
      atoms,
    ]
  );

  const generatedText = useMemo(() => {
    if (activeTab === 'xyz') return formatXyz(atoms, title || 'Eigenblick');
    if (activeTab === 'zmatrix') return formatZMatrix(atoms, title || 'Eigenblick Z-Matrix');
    return built.input;
  }, [activeTab, atoms, title, built.input]);

  if (!open) return null;

  const textValue = customText ?? generatedText;
  const ext =
    activeTab === 'gaussian' ? 'com'
      : activeTab === 'orca' ? 'inp'
        : activeTab === 'xyz' ? 'xyz'
          : 'zmat';
  const safeBase = (title || 'eigenblick').replace(/[^a-z0-9-_]+/gi, '_');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textValue);
      onNotify(t(lang, 'inputCopied'));
    } catch {
      onNotify(t(lang, 'inputCopied'));
    }
  };

  const handleDownload = () => {
    const blob = new Blob([textValue], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeBase}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  const isInputTab = activeTab === 'gaussian' || activeTab === 'orca';
  const unsupported = isInputTab && !isMethodSupportedByEngine(functional, engine);
  const isTddft = jobType === 'tddft' || jobType === 'opt_s1';

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="compchem-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'compChemTitle')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="settings-header">
          <div className="modal-title-row">
            <Terminal size={17} className="accent-icon" />
            <div>
              <div className="cc-eyebrow">
                {lang === 'es'
                  ? `QUÍMICA COMPUTACIONAL · ${atoms.length} ÁTOMOS`
                  : `COMPUTATIONAL CHEMISTRY · ${atoms.length} ATOMS`}
              </div>
              <h2>{t(lang, 'compChemTitle')}</h2>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title={t(lang, 'close')}>
            <X size={17} />
          </button>
        </div>

        {/* Radicraft-style full-width mode tabs */}
        <div className="settings-tabs">
          <button
            type="button"
            className={`settings-tab ${activeTab === 'gaussian' ? 'active' : ''}`}
            onClick={() => { setActiveTab('gaussian'); setCustomText(null); }}
          >
            Gaussian 16 (.com)
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'orca' ? 'active' : ''}`}
            onClick={() => { setActiveTab('orca'); setCustomText(null); }}
          >
            ORCA 5/6 (.inp)
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'xyz' ? 'active' : ''}`}
            onClick={() => { setActiveTab('xyz'); setCustomText(null); }}
          >
            XYZ (.xyz)
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'zmatrix' ? 'active' : ''}`}
            onClick={() => { setActiveTab('zmatrix'); setCustomText(null); }}
          >
            Z-Matrix (.zmat)
          </button>
        </div>

        {/* Vertical stacked body (exact Radicraft layout: controls on top, full-width preview at bottom) */}
        <div className="compchem-stack-body">
          {isInputTab && (
            <div className="cc-form-area">
              <div className="cc-grid-2">
                <label className="cc-field">
                  <span>{t(lang, 'ccJobType')}</span>
                  <select value={jobType} onChange={(e) => { setJobType(e.target.value as JobType); setCustomText(null); }}>
                    <option value="opt_freq">{lang === 'es' ? 'Optimización + Frecuencias (S₀)' : 'Optimization + Frequencies (S₀)'}</option>
                    <option value="opt">{lang === 'es' ? 'Solo Optimización (S₀)' : 'Optimization only (S₀)'}</option>
                    <option value="sp">{lang === 'es' ? 'Single Point (Energía)' : 'Single Point (Energy)'}</option>
                    <option value="tddft">{lang === 'es' ? 'TD-DFT (Absorción / UV-Vis)' : 'TD-DFT (Absorption / UV-Vis)'}</option>
                    <option value="opt_s1">{lang === 'es' ? 'Optimización S₁ (Emisión)' : 'Excited-state Opt (S₁)'}</option>
                    <option value="nmr">{lang === 'es' ? 'RMN (GIAO)' : 'NMR (GIAO)'}</option>
                    <option value="nbo">NBO</option>
                  </select>
                </label>

                <label className="cc-field">
                  <span>{t(lang, 'method')}</span>
                  <select value={functional} onChange={(e) => { setFunctional(e.target.value); setCustomText(null); }}>
                    {METHOD_GROUPS.map((g) => (
                      <optgroup key={g.labelEn} label={lang === 'es' ? g.labelEs : g.labelEn}>
                        {g.methods.map((m) => (
                          <option key={m} value={m}>
                            {m}{ORCA_ONLY_METHODS.has(m) ? ' (ORCA)' : ''}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>

                <label className="cc-field">
                  <span>{t(lang, 'ccBasis')}</span>
                  <select value={basis} onChange={(e) => { setBasis(e.target.value); setCustomText(null); }}>
                    {BASIS_SETS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </label>

                <label className="cc-field">
                  <span>{t(lang, 'ccSolvent')}</span>
                  <select value={solventModel} onChange={(e) => { setSolventModel(e.target.value as SolventModel); setCustomText(null); }}>
                    <option value="none">{lang === 'es' ? 'Fase gas (vacío)' : 'Gas phase (vacuum)'}</option>
                    <option value="smd">SMD</option>
                    <option value="pcm">{engine === 'orca' ? 'CPCM' : 'PCM (IEFPCM)'}</option>
                  </select>
                </label>

                {solventModel !== 'none' && (
                  <label className="cc-field">
                    <span>{t(lang, 'ccSolventName')}</span>
                    <select value={solventIdx} onChange={(e) => { setSolventIdx(Number(e.target.value)); setCustomText(null); }}>
                      {SOLVENTS.map((s, idx) => (
                        <option key={s.gaussian} value={idx}>{lang === 'es' ? s.labelEs : s.labelEn}</option>
                      ))}
                    </select>
                  </label>
                )}

                <div className="cc-grid-4">
                  <label className="cc-field">
                    <span>{t(lang, 'ccCharge')}</span>
                    <input type="number" value={charge} onChange={(e) => { setCharge(Number(e.target.value)); setCustomText(null); }} />
                  </label>
                  <label className="cc-field">
                    <span>{t(lang, 'ccMult')}</span>
                    <input type="number" min={1} max={11} value={mult} onChange={(e) => { setMult(Math.max(1, Number(e.target.value))); setCustomText(null); }} />
                  </label>
                  <label className="cc-field">
                    <span>CPU</span>
                    <input type="number" min={1} max={128} value={nprocs} onChange={(e) => { setNprocs(Math.max(1, Number(e.target.value))); setCustomText(null); }} />
                  </label>
                  <label className="cc-field">
                    <span>RAM (GB)</span>
                    <input type="number" min={1} max={512} value={memGb} onChange={(e) => { setMemGb(Math.max(1, Number(e.target.value))); setCustomText(null); }} />
                  </label>
                </div>

                {isTddft && (
                  <div className="cc-grid-4">
                    <label className="cc-field">
                      <span>NStates</span>
                      <input type="number" min={1} max={100} value={nstates} onChange={(e) => { setNstates(Math.max(1, Number(e.target.value))); setCustomText(null); }} />
                    </label>
                    <label className="cc-field">
                      <span>Spin</span>
                      <select value={spinStates} onChange={(e) => { setSpinStates(e.target.value as SpinStates); setCustomText(null); }}>
                        <option value="singlets">Singlets</option>
                        <option value="triplets">Triplets</option>
                        <option value="50-50">50-50</option>
                      </select>
                    </label>
                    {jobType === 'opt_s1' && (
                      <label className="cc-field">
                        <span>Root</span>
                        <input type="number" min={1} max={20} value={root} onChange={(e) => { setRoot(Math.max(1, Number(e.target.value))); setCustomText(null); }} />
                      </label>
                    )}
                  </div>
                )}
              </div>

              <div className="cc-checks">
                <label className="pop-check">
                  <input
                    type="checkbox"
                    checked={dispersion && !NO_DISP_METHODS.has(functional)}
                    disabled={NO_DISP_METHODS.has(functional)}
                    onChange={(e) => { setDispersion(e.target.checked); setCustomText(null); }}
                  />
                  <span>D3(BJ)</span>
                </label>
                <label className="pop-check">
                  <input type="checkbox" checked={counterpoise} onChange={(e) => { setCounterpoise(e.target.checked); setCustomText(null); }} />
                  <span>Counterpoise BSSE</span>
                </label>
                {isTddft && (
                  <>
                    <label className="pop-check">
                      <input type="checkbox" checked={useTda} onChange={(e) => { setUseTda(e.target.checked); setCustomText(null); }} />
                      <span>TDA</span>
                    </label>
                    <label className="pop-check">
                      <input type="checkbox" checked={wantNto} onChange={(e) => { setWantNto(e.target.checked); setCustomText(null); }} />
                      <span>NTOs</span>
                    </label>
                    {engine === 'orca' && (
                      <label className="pop-check">
                        <input type="checkbox" checked={wantSoc} onChange={(e) => { setWantSoc(e.target.checked); setCustomText(null); }} />
                        <span>SOC</span>
                      </label>
                    )}
                  </>
                )}
              </div>

              {built.warnings.length > 0 && (
                <div className="cc-warnings">
                  {built.warnings.map((w, idx) => (
                    <div key={idx} className="cc-warn-item">
                      <AlertTriangle size={14} />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Full-width XYZ / Z-Matrix / Input preview at bottom (exact Radicraft layout) */}
          <div className="cc-bottom-preview">
            <div className="cc-preview-head">
              <span className="settings-card-title">
                {activeTab === 'xyz'
                  ? 'XYZ'
                  : activeTab === 'zmatrix'
                    ? 'Z-Matrix'
                    : `${engine === 'gaussian' ? 'Gaussian 16' : 'ORCA 5/6'} (.${ext})`}
              </span>
              {customText !== null && (
                <button type="button" className="link-btn" onClick={() => setCustomText(null)}>
                  {t(lang, 'resetColors')}
                </button>
              )}
            </div>
            <textarea
              className="cc-textarea"
              value={textValue}
              onChange={(e) => setCustomText(e.target.value)}
              spellCheck={false}
            />
          </div>
        </div>

        <div className="settings-footer">
          <button type="button" className="mini-btn" onClick={handleCopy} disabled={unsupported}>
            <Copy size={13} />
            <span>{t(lang, 'copyInput')}</span>
          </button>
          <div className="cc-footer-right">
            <button type="button" className="mini-btn" onClick={onClose}>
              {t(lang, 'close')}
            </button>
            <button type="button" className="primary-btn" onClick={handleDownload} disabled={unsupported || atoms.length === 0}>
              <Download size={13} />
              <span>{t(lang, 'downloadInput')} (.{ext})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
