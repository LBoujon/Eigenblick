import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Search, ShieldOff, X } from 'lucide-react';
import {
  detectQueryKind,
  fetchMoleculeByQuery,
  fetchPubChemAutocomplete,
  type ImportedMoleculeResult,
} from '../chemistry/moleculeImport';
import { t } from '../i18n';
import type { Lang } from '../types';

export type ImportInsertMode = 'replace' | 'append';

interface ImportMoleculeModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  offlineMode: boolean;
  hasExistingAtoms: boolean;
  onImported: (result: ImportedMoleculeResult, mode: ImportInsertMode) => void;
}

const QUICK_EXAMPLES = [
  { labelEs: 'Cafeína', labelEn: 'Caffeine', query: 'caffeine', offline: false },
  { labelEs: 'Aspirina (50-78-2)', labelEn: 'Aspirin (50-78-2)', query: '50-78-2', offline: false },
  { labelEs: 'Benceno', labelEn: 'Benzene', query: 'benzene', offline: true },
  { labelEs: 'Etanol', labelEn: 'Ethanol', query: 'CCO', offline: true },
  { labelEs: 'Acetona', labelEn: 'Acetone', query: 'CC(=O)C', offline: true },
  { labelEs: 'Acetonitrilo', labelEn: 'Acetonitrile', query: '75-05-8', offline: true },
  { labelEs: 'Piridina', labelEn: 'Pyridine', query: 'pyridine', offline: true },
];

export function ImportMoleculeModal({
  open,
  onClose,
  lang,
  offlineMode,
  hasExistingAtoms,
  onImported,
}: ImportMoleculeModalProps) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<ImportInsertMode>('replace');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [activeSugIdx, setActiveSugIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSuggestions([]);
    setActiveSugIdx(-1);
    if (!hasExistingAtoms) setMode('replace');
    const id = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        if (suggestions.length > 0) {
          setSuggestions([]);
          setActiveSugIdx(-1);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, loading, onClose, hasExistingAtoms, suggestions.length]);

  // Debounced PubChem autocomplete (strictly disabled in offlineMode)
  useEffect(() => {
    if (!open || offlineMode || loading) {
      setSuggestions([]);
      setActiveSugIdx(-1);
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 3 || detectQueryKind(trimmed) !== 'name') {
      setSuggestions([]);
      setActiveSugIdx(-1);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchPubChemAutocomplete(trimmed, ctrl.signal).then((items) => {
        if (ctrl.signal.aborted) return;
        const filtered = items.filter((s) => s.toLowerCase() !== trimmed.toLowerCase());
        setSuggestions(filtered);
        setActiveSugIdx(-1);
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, offlineMode, loading, query]);

  if (!open) return null;

  const runImport = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    setSuggestions([]);
    try {
      const res = await fetchMoleculeByQuery(trimmed, { offlineMode });
      onImported(res, hasExistingAtoms ? mode : 'replace');
      setQuery('');
      onClose();
    } catch (err) {
      if (err instanceof Error && err.message === 'OFFLINE_NOT_FOUND') {
        setError(t(lang, 'importOfflineNotFound'));
      } else {
        setError(t(lang, 'importNotFound'));
      }
    } finally {
      setLoading(false);
    }
  };

  const detectedKind = query.trim() ? detectQueryKind(query) : null;
  const detectedLabel =
    detectedKind === 'cas'
      ? 'CAS'
      : detectedKind === 'inchi'
        ? 'InChI'
        : detectedKind === 'smiles'
          ? 'SMILES'
          : detectedKind === 'name'
            ? lang === 'es'
              ? 'Nombre'
              : 'Name'
            : null;

  const visibleExamples = offlineMode
    ? QUICK_EXAMPLES.filter((e) => e.offline)
    : QUICK_EXAMPLES;

  return (
    <div className="modal-backdrop" onMouseDown={() => { if (!loading) onClose(); }}>
      <div
        className="import-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'importTitle')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="import-modal-head">
          <h3>{t(lang, 'importTitle')}</h3>
          <button
            type="button"
            className="icon-xs"
            onClick={onClose}
            disabled={loading}
            title={t(lang, 'close')}
          >
            <X size={15} />
          </button>
        </div>

        {offlineMode && (
          <div className="import-offline-note">
            <ShieldOff size={14} />
            <span>{t(lang, 'importOfflineNotice')}</span>
          </div>
        )}

        <div className="import-input-wrap">
          <form
            className="import-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (activeSugIdx >= 0 && suggestions[activeSugIdx]) {
                const pick = suggestions[activeSugIdx];
                setQuery(pick);
                void runImport(pick);
              } else {
                void runImport(query);
              }
            }}
          >
            <label className="import-input-box">
              <Search size={15} className="import-search-icon" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if (suggestions.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveSugIdx((i) => (i + 1) % suggestions.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveSugIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
                  }
                }}
                placeholder={t(lang, 'importPlaceholder')}
                disabled={loading}
                autoComplete="off"
                spellCheck={false}
              />
              {detectedLabel && <span className="import-mode-hint mono-sm">{detectedLabel}</span>}
            </label>

            <button
              type="submit"
              className="primary-btn"
              disabled={!query.trim() || loading}
            >
              {loading ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
              <span>{loading ? t(lang, 'importLoading') : t(lang, 'importSubmit')}</span>
            </button>
          </form>

          {suggestions.length > 0 && (
            <div className="import-autocomplete" role="listbox">
              {suggestions.map((sug, idx) => (
                <button
                  key={sug}
                  type="button"
                  role="option"
                  aria-selected={idx === activeSugIdx}
                  className={`import-ac-item ${idx === activeSugIdx ? 'active' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setQuery(sug);
                    void runImport(sug);
                  }}
                >
                  <span>{sug}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {hasExistingAtoms && (
          <div className="import-mode-row">
            <span className="import-examples-label">{t(lang, 'importModeLabel')}</span>
            <div className="seg-group">
              <button
                type="button"
                className={`seg-btn ${mode === 'replace' ? 'active' : ''}`}
                onClick={() => setMode('replace')}
              >
                {t(lang, 'importReplace')}
              </button>
              <button
                type="button"
                className={`seg-btn ${mode === 'append' ? 'active' : ''}`}
                onClick={() => setMode('append')}
              >
                {t(lang, 'importAppend')}
              </button>
            </div>
          </div>
        )}

        {error && <div className="import-error">{error}</div>}

        <div className="import-examples">
          <span className="import-examples-label">{t(lang, 'importExamples')}</span>
          <div className="import-examples-row">
            {visibleExamples.map((ex) => (
              <button
                key={ex.query}
                type="button"
                className="mini-btn"
                disabled={loading}
                onClick={() => {
                  setQuery(ex.query);
                  void runImport(ex.query);
                }}
              >
                {lang === 'es' ? ex.labelEs : ex.labelEn}
              </button>
            ))}
          </div>
        </div>

        <p className="import-footnote">{t(lang, 'importPasteHint')}</p>
      </div>
    </div>
  );
}
