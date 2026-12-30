import { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, X } from 'lucide-react';
import { t, type TranslationKey } from '../i18n';
import {
  formatShortcutKey,
  normalizeKeyEvent,
  SHORTCUT_CATALOG,
  type ShortcutAction,
  type ShortcutCatalogEntry,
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

interface FixedShortcutItem {
  keys: string[];
  labelKey: TranslationKey;
}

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

interface QuickTipItem {
  badgeEs: string;
  badgeEn: string;
  descEs: string;
  descEn: string;
}

const PRO_WORKFLOW_TIPS: QuickTipItem[] = [
  {
    badgeEs: 'Arrastrar izq. / der.',
    badgeEn: 'Left / Right drag',
    descEs: 'Orbitar escena 3D / Desplazar cámara (Pan)',
    descEn: 'Orbit 3D scene / Pan camera',
  },
  {
    badgeEs: 'Rueda ratón',
    badgeEn: 'Scroll wheel',
    descEs: 'Zoom continuo hacia el centro de la molécula',
    descEn: 'Smooth zoom toward the molecule center',
  },
  {
    badgeEs: 'Clic en medida',
    badgeEn: 'Click value',
    descEs: 'Editar distancia (Å), ángulo o diedro (°) exacto',
    descEn: 'Edit exact bond length (Å), angle or dihedral (°)',
  },
  {
    badgeEs: 'Arrastrar archivo',
    badgeEn: 'Drop file',
    descEs: 'Analizar .log, .out, .fchk, .cube, .molden, .xyz, .cif',
    descEn: 'Analyze .log, .out, .fchk, .cube, .molden, .xyz, .cif',
  },
  {
    badgeEs: 'Doble clic pestaña',
    badgeEn: 'Double-click tab',
    descEs: 'Renombrar sesión · Clic medio o × cierra',
    descEn: 'Rename session · Middle-click or × closes',
  },
  {
    badgeEs: 'Alt+G · Alt+L',
    badgeEn: 'Alt+G · Alt+L',
    descEs: 'Constructor G16/ORCA · Alternar visor 3D / Log',
    descEn: 'G16/ORCA input builder · Toggle 3D / Log view',
  },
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
        if (e.key === 'Backspace' || e.key === 'Delete') {
          onChangeShortcut(recordingAction, '');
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

  const navItems = SHORTCUT_CATALOG.filter((c) => c.category === 'nav');
  const buildItems = SHORTCUT_CATALOG.filter((c) => c.category === 'build');
  const actionItems = SHORTCUT_CATALOG.filter((c) => c.category === 'actions');

  const renderCustomRow = (item: ShortcutCatalogEntry) => {
    const isRecording = recordingAction === item.action;
    const bound = shortcuts[item.action] ?? '';
    return (
      <div key={item.action} className="shortcut-row">
        <span className="shortcut-desc">{t(lang, item.labelKey)}</span>
        <div className="shortcut-key-controls">
          <button
            type="button"
            className={`kbd-key kbd-editable ${isRecording ? 'is-recording' : ''} ${!bound && !isRecording ? 'is-empty' : ''}`}
            onClick={() => setRecordingAction(isRecording ? null : item.action)}
            title={t(lang, 'scClickToRebind')}
          >
            {isRecording
              ? t(lang, 'scPressKey')
              : bound
                ? formatShortcutKey(bound)
                : t(lang, 'scUnassigned')}
          </button>
          {bound && !isRecording && (
            <button
              type="button"
              className="shortcut-clear-btn"
              title={t(lang, 'scClearShortcut')}
              onClick={() => onChangeShortcut(item.action, '')}
            >
              <X size={11} />
            </button>
          )}
        </div>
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
            <Keyboard size={17} className="accent-icon" />
            <div>
              <div className="cc-eyebrow">
                {lang === 'es' ? 'MANUAL RÁPIDO · EIGENBLICK' : 'QUICK REFERENCE · EIGENBLICK'}
              </div>
              <h3>{lang === 'es' ? 'Atajos de teclado y trucos' : 'Keyboard shortcuts & tips'}</h3>
            </div>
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

        <p className="shortcuts-subhint">{t(lang, 'scSettingsHint')}</p>

        <div className="shortcuts-grid">
          <div className="shortcuts-group">
            <h4>{t(lang, 'scGroupBuild')}</h4>
            <div className="shortcuts-list">
              {buildItems.map(renderCustomRow)}
              {BUILD_FIXED_SHORTCUTS.map(renderFixedRow)}
            </div>
          </div>

          <div className="shortcuts-group">
            <h4>{t(lang, 'scGroupNav')}</h4>
            <div className="shortcuts-list">
              {navItems.map(renderCustomRow)}
            </div>
          </div>

          <div className="shortcuts-group">
            <h4>{t(lang, 'scGroupWorkspace')}</h4>
            <div className="shortcuts-list">
              {WORKSPACE_FIXED_SHORTCUTS.map(renderFixedRow)}
              {actionItems.map(renderCustomRow)}
            </div>
          </div>

          <div className="shortcuts-group">
            <h4>{lang === 'es' ? 'Ratón, análisis y flujo pro' : 'Mouse, analysis & pro tips'}</h4>
            <div className="shortcuts-list">
              {PRO_WORKFLOW_TIPS.map((tip) => (
                <div key={tip.badgeEn} className="shortcut-row shortcut-tip-row">
                  <kbd className="kbd-key">{lang === 'es' ? tip.badgeEs : tip.badgeEn}</kbd>
                  <span className="shortcut-desc">{lang === 'es' ? tip.descEs : tip.descEn}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="shortcuts-footer">
          <p className="import-footnote">{t(lang, 'scRightClickNote')}</p>
          <button type="button" className="primary-btn" onClick={onClose}>
            {lang === 'es' ? 'Entendido' : 'Got it'}
          </button>
        </div>
      </div>
    </div>
  );
}
