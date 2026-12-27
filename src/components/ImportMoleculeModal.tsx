import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Search, X } from 'lucide-react';
import { fetchMoleculeByQuery, looksLikeSmiles, type ImportedMoleculeResult } from '../chemistry/moleculeImport';
import { t } from '../i18n';
import type { Lang } from '../types';

interface ImportMoleculeModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  onImported: (result: ImportedMoleculeResult) => void;
}

const QUICK_EXAMPLES = [
  { labelEs: 'Cafeína', labelEn: 'Caffeine', query: 'caffeine' },
  { labelEs: 'Aspirina', labelEn: 'Aspirin', query: 'aspirin' },
  { labelEs: 'Benceno', labelEn: 'Benzene', query: 'benzene' },
  { labelEs: 'Etanol', labelEn: 'Ethanol', query: 'CCO' },
  { labelEs: 'Ibuprofeno', labelEn: 'Ibuprofen', query: 'ibuprofen' },
  { labelEs: 'Acetona', labelEn: 'Acetone', query: 'CC(=O)C' },
];

export function ImportMoleculeModal({
  open,
  onClose,
  lang,
  onImported,
}: ImportMoleculeModalProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const id = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, loading, onClose]);

  if (!open) return null;

  const runImport = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMoleculeByQuery(trimmed);
      onImported(res);
      setQuery('');
      onClose();
    } catch {
      setError(t(lang, 'importNotFound'));
    } finally {
      setLoading(false);
    }
  };

  const detectedMode = query.trim()
    ? looksLikeSmiles(query)
      ? 'SMILES'
      : lang === 'es'
        ? 'Nombre'
        : 'Name'
    : null;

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

        <form
          className="import-form"
          onSubmit={(e) => {
            e.preventDefault();
            void runImport(query);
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
              placeholder={t(lang, 'importPlaceholder')}
              disabled={loading}
              autoComplete="off"
              spellCheck={false}
            />
            {detectedMode && <span className="import-mode-hint mono-sm">{detectedMode}</span>}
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

        {error && <div className="import-error">{error}</div>}

        <div className="import-examples">
          <span className="import-examples-label">{t(lang, 'importExamples')}</span>
          <div className="import-examples-row">
            {QUICK_EXAMPLES.map((ex) => (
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
