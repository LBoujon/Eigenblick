import { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, X } from 'lucide-react';
import { t, type TranslationKey } from '../i18n';
import {
  formatShortcutKey,
  normalizeKeyEvent,
  type ShortcutAction,
  type ShortcutMap,
} from '../shortcuts';
import type { Lang } from '../types';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  shortcuts: ShortcutMap;
  onChangeShortcut: (action: ShortcutAction, key: string) => void;
  onResetShortcuts: () => void;
}

interface CustomShortcutItem {
  action: ShortcutAction;
  labelKey: TranslationKey;
}

interface FixedShortcutItem {
  keys: string[];
  labelKey: TranslationKey;
}

const NAV_SHORTCUTS: CustomShortcutItem[] = [
  { action: 'fitView', labelKey: 'scFitView' },
  { action: 'toggleProjection', labelKey: 'scToggleProjection' },
  { action: 'playPause', labelKey: 'scPlayPause' },
  { action: 'toggleLeftPanel', labelKey: 'scToggleLeftPanel' },
  { action: 'toggleRightPanel', labelKey: 'scToggleRightPanel' },
];

const BUILD_CUSTOM_SHORTCUTS: CustomShortcutItem[] = [
  { action: 'orbit', labelKey: 'toolOrbit' },
  { action: 'select', labelKey: 'toolSelect' },
  { action: 'move', labelKey: 'toolMove' },
  { action: 'add', labelKey: 'toolAdd' },
  { action: 'bond', labelKey: 'toolBond' },
  { action: 'delete', labelKey: 'toolDelete' },
  { action: 'pan', labelKey: 'toolPan' },
];

const BUILD_FIXED_SHORTCUTS: FixedShortcutItem[] = [
  { keys: ['Del'], labelKey: 'scDeleteSel' },
];

const WORKSPACE_FIXED_SHORTCUTS: FixedShortcutItem[] = [
  { keys: ['Ctrl', 'K'], labelKey: 'scImportMol' },
  { keys: ['Ctrl', 'V'], labelKey: 'scPasteXyz' },
  { keys: ['Ctrl', 'Z'], labelKey: 'scUndo' },
  { keys: ['Ctrl', 'Y'], labelKey: 'scRedo' },
  { keys: ['?'], labelKey: 'scOpenHelp' },
];

export function ShortcutsModal({
  open,
  onClose,
  lang,
  shortcuts,
  onChangeShortcut,
  onResetShortcuts,
}: ShortcutsModalProps) {
  const [recordingAction, setRecordingAction] = useState<ShortcutAction | null>(null);

  useEffect(() => {
    if (!open) {
      setRecordingAction(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (recordingAction) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setRecordingAction(null);
          return;
        }
        const normalized = normalizeKeyEvent(e);
        if (normalized) {
          onChangeShortcut(recordingAction, normalized);
          setRecordingAction(null);
        }
        return;
      }
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose, recordingAction, onChangeShortcut]);

  if (!open) return null;

  const renderCustomRow = (item: CustomShortcutItem) => {
    const isRecording = recordingAction === item.action;
    const keyText = shortcuts[item.action] ? formatShortcutKey(shortcuts[item.action]) : '—';
    return (
      <div key={item.action} className="shortcut-row">
        <span className="shortcut-desc">{t(lang, item.labelKey)}</span>
        <button
          type="button"
          className={`kbd-key kbd-editable ${isRecording ? 'is-recording' : ''}`}
          onClick={() => setRecordingAction(isRecording ? null : item.action)}
          title={t(lang, 'scClickToRebind')}
        >
          {isRecording ? t(lang, 'scPressKey') : keyText}
        </button>
      </div>
    );
  };

  const renderFixedRow = (item: FixedShortcutItem) => (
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
          <div className="shortcuts-head-actions">
            <button
              type="button"
              className="mini-btn"
              onClick={() => {
                setRecordingAction(null);
                onResetShortcuts();
              }}
              title={t(lang, 'scResetShortcuts')}
            >
              <RotateCcw size={12} />
              <span>{t(lang, 'scResetShortcuts')}</span>
            </button>
            <button type="button" className="icon-xs" onClick={onClose} title={t(lang, 'close')}>
              <X size={15} />
            </button>
          </div>
        </div>

        <p className="shortcuts-subhint">{t(lang, 'scCustomizeHint')}</p>

        <div className="shortcuts-grid">
          <div className="shortcuts-group">
            <h4>{t(lang, 'scGroupWorkspace')}</h4>
            <div className="shortcuts-list">
              {WORKSPACE_FIXED_SHORTCUTS.map(renderFixedRow)}
            </div>
          </div>

          <div className="shortcuts-group">
            <h4>{t(lang, 'scGroupBuild')}</h4>
            <div className="shortcuts-list">
              {BUILD_CUSTOM_SHORTCUTS.map(renderCustomRow)}
              {BUILD_FIXED_SHORTCUTS.map(renderFixedRow)}
            </div>
          </div>

          <div className="shortcuts-group">
            <h4>{t(lang, 'scGroupNav')}</h4>
            <div className="shortcuts-list">
              {NAV_SHORTCUTS.map(renderCustomRow)}
            </div>
          </div>
        </div>

        <p className="import-footnote">{t(lang, 'scRightClickNote')}</p>
      </div>
    </div>
  );
}
