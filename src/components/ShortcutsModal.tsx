import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { t, type TranslationKey } from '../i18n';
import type { Lang } from '../types';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
}

interface ShortcutItem {
  keys: string[];
  labelKey: TranslationKey;
}

const NAV_SHORTCUTS: ShortcutItem[] = [
  { keys: ['F'], labelKey: 'scFitView' },
  { keys: ['Space'], labelKey: 'scPlayPause' },
  { keys: ['1'], labelKey: 'toolOrbit' },
  { keys: ['7'], labelKey: 'toolPan' },
];

const BUILD_SHORTCUTS: ShortcutItem[] = [
  { keys: ['2'], labelKey: 'toolSelect' },
  { keys: ['3'], labelKey: 'toolMove' },
  { keys: ['4'], labelKey: 'toolAdd' },
  { keys: ['5'], labelKey: 'toolBond' },
  { keys: ['6'], labelKey: 'toolDelete' },
  { keys: ['Del'], labelKey: 'scDeleteSel' },
];

const WORKSPACE_SHORTCUTS: ShortcutItem[] = [
  { keys: ['Ctrl', 'K'], labelKey: 'scImportMol' },
  { keys: ['Ctrl', 'V'], labelKey: 'scPasteXyz' },
  { keys: ['Ctrl', 'Z'], labelKey: 'scUndo' },
  { keys: ['Ctrl', 'Y'], labelKey: 'scRedo' },
  { keys: ['?'], labelKey: 'scOpenHelp' },
];

export function ShortcutsModal({ open, onClose, lang }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const renderGroup = (titleKey: TranslationKey, items: ShortcutItem[]) => (
    <div className="shortcuts-group">
      <h4>{t(lang, titleKey)}</h4>
      <div className="shortcuts-list">
        {items.map((item) => (
          <div key={item.labelKey} className="shortcut-row">
            <span className="shortcut-desc">{t(lang, item.labelKey)}</span>
            <span className="shortcut-keys">
              {item.keys.map((k, idx) => (
                <span key={`${k}-${idx}`} className="shortcut-key-wrap">
                  {idx > 0 && <span className="shortcut-plus">+</span>}
                  <kbd className="kbd-key">{k}</kbd>
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="shortcuts-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'shortcutsTitle')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="import-modal-head">
          <div className="shortcuts-title-wrap">
            <Keyboard size={16} />
            <h3>{t(lang, 'shortcutsTitle')}</h3>
          </div>
          <button type="button" className="icon-xs" onClick={onClose} title={t(lang, 'close')}>
            <X size={15} />
          </button>
        </div>

        <div className="shortcuts-grid">
          {renderGroup('scGroupWorkspace', WORKSPACE_SHORTCUTS)}
          {renderGroup('scGroupBuild', BUILD_SHORTCUTS)}
          {renderGroup('scGroupNav', NAV_SHORTCUTS)}
        </div>

        <p className="import-footnote">{t(lang, 'scRightClickNote')}</p>
      </div>
    </div>
  );
}
