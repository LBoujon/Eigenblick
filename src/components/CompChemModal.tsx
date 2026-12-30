import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Copy, Download, Terminal, Wand2, X } from 'lucide-react';
import {
  BASIS_SETS,
  METAL_BASIS_SETS,
  METHOD_GROUPS,
  NO_DISP_METHODS,
  ORCA_ONLY_METHODS,
  SOLVENTS,
  buildCompChemInput,
  buildDefaultFragmentStates,
  computeElectronCheck,
  detect3DFragments,
  isMethodSupportedByEngine,
  type Engine,
  type FragmentChargeMult,
  type IrcDirection,
  type JobType,
  type MetalBasis,
  type ScanCoordinateConfig,
  type SolventModel,
  type SpinStates,
} from '../chemistry/compChemBuilder';
import { formatXyz, formatZMatrix } from '../chemistry/geometryEdit';
import { t } from '../i18n';
import type { Atom, Lang, Measurement } from '../types';

type PreviewTab = 'gaussian' | 'orca' | 'xyz' | 'zmatrix';

const CC_PREFS_KEY = 'eigenblick-compchem-prefs-v1';

interface SavedCompChemPrefs {
  engine?: Engine;
  functional?: string;
  basis?: string;
  nprocs?: number;
  memGb?: number;
}

function loadCompChemPrefs(): SavedCompChemPrefs {
  try {
    const raw = localStorage.getItem(CC_PREFS_KEY);
    if (raw) return JSON.parse(raw) as SavedCompChemPrefs;
  } catch { /* ignore */ }
  return {};
}

interface CompChemModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  atoms: Atom[];
  title: string;
  defaultCharge?: number;
  defaultMult?: number;
  frozenAtoms?: number[];
  measurements?: Measurement[];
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
  frozenAtoms = [],
  measurements = [],
  onNotify,
}: CompChemModalProps) {
  const savedPrefs = useMemo(loadCompChemPrefs, []);
  const [activeTab, setActiveTab] = useState<PreviewTab>(savedPrefs.engine ?? 'gaussian');
  const [jobType, setJobType] = useState<JobType>('opt_freq');
  const [functional, setFunctional] = useState(savedPrefs.functional ?? 'wB97X-D');
  const [basis, setBasis] = useState(savedPrefs.basis ?? 'def2-TZVP');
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
  const [nprocs, setNprocs] = useState(savedPrefs.nprocs ?? 8);
  const [memGb, setMemGb] = useState(savedPrefs.memGb ?? 16);
  const [customText, setCustomText] = useState<string | null>(null);

  // Progressive-disclosure advanced computational options
  const [ircDirection, setIrcDirection] = useState<IrcDirection>('both');
  const [ircMaxPoints, setIrcMaxPoints] = useState(30);
  const [ircStepSize, setIrcStepSize] = useState(10);
  const [scanMeasId, setScanMeasId] = useState<string>('');
  const [scanSteps, setScanSteps] = useState(12);
  const [scanStepSize, setScanStepSize] = useState(0.1);
  const [includeFrozen, setIncludeFrozen] = useState(true);
  const [useMixedBasis, setUseMixedBasis] = useState(false);
  const [metalBasis, setMetalBasis] = useState<MetalBasis>('SDD');
  const [extraKeywords, setExtraKeywords] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const engine: Engine = activeTab === 'orca' ? 'orca' : 'gaussian';

  useEffect(() => {
    try {
      localStorage.setItem(CC_PREFS_KEY, JSON.stringify({ engine, functional, basis, nprocs, memGb }));
    } catch { /* ignore */ }
  }, [engine, functional, basis, nprocs, memGb]);

  const fragIds = useMemo(() => detect3DFragments(atoms), [atoms]);
  const detectedFragCount = useMemo(() => Math.max(1, ...fragIds), [fragIds]);
  const nFrags = Math.max(2, detectedFragCount);
  const fragAtomCounts = useMemo(() => {
    const assignFrag = (idx: number) =>
      detectedFragCount >= 2 ? fragIds[idx] : (idx < Math.ceil(atoms.length / 2) ? 1 : 2);
    return Array.from({ length: nFrags }, (_, fIdx) =>
      atoms.filter((_, idx) => assignFrag(idx) === fIdx + 1).length
    );
  }, [atoms, fragIds, detectedFragCount, nFrags]);

  const [fragmentStates, setFragmentStates] = useState<FragmentChargeMult[]>(() =>
    buildDefaultFragmentStates(atoms, fragIds)
  );

  useEffect(() => {
    setFragmentStates(buildDefaultFragmentStates(atoms, fragIds));
  }, [atoms, fragIds]);

  const updateFragmentState = (idx: number, patch: Partial<FragmentChargeMult>) => {
    setFragmentStates((prev) => {
      const next = prev.map((f, i) => {
        if (i !== idx) return f;
        const nextCharge = patch.charge !== undefined ? patch.charge : f.charge;
        let nextMult = patch.mult !== undefined ? Math.max(1, patch.mult) : f.mult;
        if (patch.charge !== undefined && patch.mult === undefined) {
          const assignFrag = (aIdx: number) =>
            detectedFragCount >= 2 ? fragIds[aIdx] : (aIdx < Math.ceil(atoms.length / 2) ? 1 : 2);
          const fAtoms = atoms.filter((_, aIdx) => assignFrag(aIdx) === i + 1);
          nextMult = computeElectronCheck(fAtoms, nextCharge, 1).suggestedMult;
        }
        return { charge: nextCharge, mult: nextMult };
      });
      if (patch.charge !== undefined) {
        const totalQ = next.reduce((s, f) => s + f.charge, 0);
        setCharge(totalQ);
        setMult(computeElectronCheck(atoms, totalQ, 1).suggestedMult);
      }
      return next;
    });
    setCustomText(null);
  };

  useEffect(() => {
    setCharge(defaultCharge);
    setMult(defaultMult);
    setCustomText(null);
  }, [defaultCharge, defaultMult, open]);

  useEffect(() => {
    if (!open) return;
    if (measurements.length > 0 && !measurements.some((m) => m.id === scanMeasId)) {
      const first = measurements[0];
      setScanMeasId(first.id);
      setScanStepSize(first.kind === 'distance' ? 0.1 : 10);
    }
  }, [open, measurements, scanMeasId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const activeScanCoord: ScanCoordinateConfig | null = useMemo(() => {
    if (jobType !== 'scan' || measurements.length === 0) return null;
    const m = measurements.find((item) => item.id === scanMeasId) ?? measurements[0];
    if (!m) return null;
    return {
      kind: m.kind,
      atoms: m.atoms,
      currentValue: m.value,
      steps: scanSteps,
      stepSize: scanStepSize,
    };
  }, [jobType, measurements, scanMeasId, scanSteps, scanStepSize]);

  const built = useMemo(
    () =>
      buildCompChemInput({
        engine,
        jobType,
        functional,
        basis,
        dispersion: dispersion && !NO_DISP_METHODS.has(functional),
        counterpoise,
        fragmentStates,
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
        ircDirection,
        ircMaxPoints,
        ircStepSize,
        scanCoord: activeScanCoord,
        frozenAtoms,
        includeFrozen: frozenAtoms.length > 0 && includeFrozen,
        useMixedBasis,
        metalBasis,
        extraKeywords,
      }),
    [
      engine,
      jobType,
      functional,
      basis,
      dispersion,
      counterpoise,
      fragmentStates,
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
      ircDirection,
      ircMaxPoints,
      ircStepSize,
      activeScanCoord,
      frozenAtoms,
      includeFrozen,
      useMixedBasis,
      metalBasis,
      extraKeywords,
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

  const formatMeasLabel = (m: Measurement) => {
    const tag = m.atoms.map((i) => `${atoms[i]?.element ?? '?'}${i + 1}`).join('–');
    const val = m.kind === 'distance' ? `${m.value.toFixed(3)} Å` : `${m.value.toFixed(1)}°`;
    return `${t(lang, m.kind)} ${tag} (${val})`;
  };

  const isInputTab = activeTab === 'gaussian' || activeTab === 'orca';
  const unsupported = isInputTab && !isMethodSupportedByEngine(functional, engine);
  const isTddft = jobType === 'tddft' || jobType === 'opt_s1';
  const eCheck = built.electronCheck;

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
                  ? `QUÍMICA COMPUTACIONAL · ${atoms.length} ÁTOMOS · ${eCheck.totalElectrons} e⁻`
                  : `COMPUTATIONAL CHEMISTRY · ${atoms.length} ATOMS · ${eCheck.totalElectrons} e⁻`}
              </div>
              <h2>{t(lang, 'compChemTitle')}</h2>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title={t(lang, 'close')}>
            <X size={17} />
          </button>
        </div>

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

        <div className="compchem-stack-body">
          {isInputTab && (
            <div className="cc-form-area">
              <div className="cc-grid-2">
                <label className="cc-field">
                  <span>{t(lang, 'ccJobType')}</span>
                  <select value={jobType} onChange={(e) => { setJobType(e.target.value as JobType); setCustomText(null); }}>
                    <option value="opt_freq">{lang === 'es' ? 'Optimización + Frecuencias (S₀)' : 'Optimization + Frequencies (S₀)'}</option>
                    <option value="opt">{lang === 'es' ? 'Solo Optimización (S₀)' : 'Optimization only (S₀)'}</option>
                    <option value="ts">{lang === 'es' ? 'Estado de Transición (TS + Freq)' : 'Transition State (TS + Freq)'}</option>
                    <option value="irc">{lang === 'es' ? 'IRC (Coordenada de reacción)' : 'IRC (Reaction path)'}</option>
                    <option value="scan">{lang === 'es' ? 'Scan relajado (desde medición 3D)' : 'Relaxed Scan (from 3D measurement)'}</option>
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
                    <input
                      type="number"
                      min={1}
                      max={11}
                      className={!eCheck.isParityValid ? 'input-warn' : undefined}
                      value={mult}
                      onChange={(e) => { setMult(Math.max(1, Number(e.target.value))); setCustomText(null); }}
                    />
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

                {/* Contextual IRC parameters */}
                {jobType === 'irc' && (
                  <div className="cc-grid-3">
                    <label className="cc-field">
                      <span>{t(lang, 'ccIrcDirection')}</span>
                      <select value={ircDirection} onChange={(e) => { setIrcDirection(e.target.value as IrcDirection); setCustomText(null); }}>
                        <option value="both">{t(lang, 'ccIrcBoth')}</option>
                        <option value="forward">{t(lang, 'ccIrcForward')}</option>
                        <option value="reverse">{t(lang, 'ccIrcReverse')}</option>
                      </select>
                    </label>
                    <label className="cc-field">
                      <span>{t(lang, 'ccIrcPoints')}</span>
                      <input type="number" min={5} max={200} value={ircMaxPoints} onChange={(e) => { setIrcMaxPoints(Math.max(5, Number(e.target.value))); setCustomText(null); }} />
                    </label>
                    <label className="cc-field">
                      <span>StepSize</span>
                      <input type="number" min={1} max={50} value={ircStepSize} onChange={(e) => { setIrcStepSize(Math.max(1, Number(e.target.value))); setCustomText(null); }} />
                    </label>
                  </div>
                )}

                {/* Contextual Relaxed Scan parameters from 3D measurements */}
                {jobType === 'scan' && (
                  measurements.length > 0 ? (
                    <div className="cc-grid-3">
                      <label className="cc-field">
                        <span>{t(lang, 'ccScanCoord')}</span>
                        <select
                          value={scanMeasId || measurements[0]?.id}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setScanMeasId(nextId);
                            const picked = measurements.find((m) => m.id === nextId);
                            if (picked) setScanStepSize(picked.kind === 'distance' ? 0.1 : 10);
                            setCustomText(null);
                          }}
                        >
                          {measurements.map((m) => (
                            <option key={m.id} value={m.id}>{formatMeasLabel(m)}</option>
                          ))}
                        </select>
                      </label>
                      <label className="cc-field">
                        <span>{t(lang, 'ccScanSteps')}</span>
                        <input type="number" min={1} max={100} value={scanSteps} onChange={(e) => { setScanSteps(Math.max(1, Number(e.target.value))); setCustomText(null); }} />
                      </label>
                      <label className="cc-field">
                        <span>
                          {t(lang, 'ccScanStepSize')} ({activeScanCoord?.kind === 'distance' ? 'Å' : '°'})
                        </span>
                        <input
                          type="number"
                          step={activeScanCoord?.kind === 'distance' ? 0.05 : 5}
                          value={scanStepSize}
                          onChange={(e) => { setScanStepSize(Number(e.target.value)); setCustomText(null); }}
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="cc-inline-hint">{t(lang, 'ccScanNoMeas')}</div>
                  )
                )}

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
                  <span>
                    Counterpoise BSSE{detectedFragCount >= 2 ? ` (${detectedFragCount} ${lang === 'es' ? 'frag.' : 'frags'})` : ''}
                  </span>
                </label>

                {/* Shown only if frozen atoms exist in the 3D scene */}
                {frozenAtoms.length > 0 && (
                  <label className="pop-check">
                    <input
                      type="checkbox"
                      checked={includeFrozen}
                      onChange={(e) => { setIncludeFrozen(e.target.checked); setCustomText(null); }}
                    />
                    <span>{t(lang, 'ccIncludeFrozen')} ({frozenAtoms.length})</span>
                  </label>
                )}

                {/* Shown only when transition/heavy metals are detected */}
                {eCheck.hasMetals && (
                  <label className="pop-check">
                    <input
                      type="checkbox"
                      checked={useMixedBasis}
                      onChange={(e) => { setUseMixedBasis(e.target.checked); setCustomText(null); }}
                    />
                    <span>{t(lang, 'ccMixedBasis')} ({eCheck.metalElements.join(', ')})</span>
                  </label>
                )}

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

                <button
                  type="button"
                  className="cc-adv-toggle"
                  onClick={() => setShowAdvanced((v) => !v)}
                >
                  {showAdvanced ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <span>{t(lang, 'ccAdvanced')}</span>
                </button>
              </div>

              {/* Metal basis picker shown right away only when GenECP is checked */}
              {eCheck.hasMetals && useMixedBasis && (
                <div className="cc-grid-2">
                  <label className="cc-field">
                    <span>{t(lang, 'ccMetalBasisLabel')} ({eCheck.metalElements.join(', ')})</span>
                    <select value={metalBasis} onChange={(e) => { setMetalBasis(e.target.value as MetalBasis); setCustomText(null); }}>
                      {METAL_BASIS_SETS.map((mb) => <option key={mb} value={mb}>{mb}</option>)}
                    </select>
                  </label>
                </div>
              )}

              {/* Per-fragment charge & multiplicity editor when Counterpoise is checked */}
              {counterpoise && (
                <div className="cc-advanced-box">
                  <div className="settings-card-title" style={{ marginBottom: 6 }}>
                    {lang === 'es'
                      ? `Carga y multiplicidad por fragmento (Counterpoise BSSE · ${nFrags} fragmentos)`
                      : `Per-fragment charge & multiplicity (Counterpoise BSSE · ${nFrags} fragments)`}
                  </div>
                  <div className="cc-grid-2">
                    {fragmentStates.slice(0, nFrags).map((fState, idx) => (
                      <div key={idx} className="cc-grid-2">
                        <label className="cc-field">
                          <span>
                            {lang === 'es'
                              ? `Frag. ${idx + 1} (${fragAtomCounts[idx]} át.) Carga`
                              : `Frag. ${idx + 1} (${fragAtomCounts[idx]} at.) Charge`}
                          </span>
                          <input
                            type="number"
                            value={fState.charge}
                            onChange={(e) => updateFragmentState(idx, { charge: Number(e.target.value) || 0 })}
                          />
                        </label>
                        <label className="cc-field">
                          <span>{t(lang, 'ccMult')}</span>
                          <input
                            type="number"
                            min={1}
                            max={11}
                            value={fState.mult}
                            onChange={(e) => updateFragmentState(idx, { mult: Math.max(1, Number(e.target.value) || 1) })}
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Collapsed Advanced block for extra keywords */}
              {showAdvanced && (
                <div className="cc-advanced-box">
                  <label className="cc-field">
                    <span>{t(lang, 'ccExtraKeywords')}</span>
                    <input
                      type="text"
                      value={extraKeywords}
                      placeholder={engine === 'gaussian' ? 'SCF=XQC Int=UltraFine MaxDisk=50GB' : 'SlowConv VeryTightOpt DEFGRID3'}
                      onChange={(e) => { setExtraKeywords(e.target.value); setCustomText(null); }}
                    />
                  </label>
                </div>
              )}

              {/* Warnings + 1-click spin parity fixer */}
              {built.warnings.length > 0 && (
                <div className="cc-warnings">
                  {built.warnings.map((w, idx) => (
                    <div key={idx} className="cc-warn-item">
                      <AlertTriangle size={14} />
                      <span>{w}</span>
                      {!eCheck.isParityValid && idx === 0 && (
                        <button
                          type="button"
                          className="cc-fix-btn"
                          onClick={() => { setMult(eCheck.suggestedMult); setCustomText(null); }}
                        >
                          <Wand2 size={12} />
                          <span>{t(lang, 'ccFixMult')} ({eCheck.suggestedMult})</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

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
