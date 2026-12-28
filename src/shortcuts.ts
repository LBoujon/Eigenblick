import type { TranslationKey } from './i18n';

export type ShortcutAction =
  | 'orbit'
  | 'select'
  | 'move'
  | 'add'
  | 'bond'
  | 'delete'
  | 'pan'
  | 'fitView'
  | 'toggleProjection'
  | 'playPause'
  | 'toggleLeftPanel'
  | 'toggleBottomPanel'
  | 'toggleRightPanel'
  | 'toggleView'
  | 'toggleLabels'
  | 'openCompChem'
  | 'autoH'
  | 'optimizeUff';

export type ShortcutCategory = 'nav' | 'build' | 'actions';

export interface ShortcutCatalogEntry {
  action: ShortcutAction;
  category: ShortcutCategory;
  labelKey: TranslationKey;
  defaultKey: string;
}

export type ShortcutMap = Record<ShortcutAction, string>;

export const SHORTCUT_CATALOG: ShortcutCatalogEntry[] = [
  // 3D Builder
  { action: 'orbit', category: 'build', labelKey: 'toolOrbit', defaultKey: '1' },
  { action: 'pan', category: 'build', labelKey: 'toolPan', defaultKey: '2' },
  { action: 'select', category: 'build', labelKey: 'toolSelect', defaultKey: '3' },
  { action: 'move', category: 'build', labelKey: 'toolMove', defaultKey: '4' },
  { action: 'add', category: 'build', labelKey: 'toolAdd', defaultKey: '5' },
  { action: 'bond', category: 'build', labelKey: 'toolBond', defaultKey: '6' },
  { action: 'delete', category: 'build', labelKey: 'toolDelete', defaultKey: '7' },
  // Navigation & View
  { action: 'fitView', category: 'nav', labelKey: 'scFitView', defaultKey: 'f' },
  { action: 'toggleProjection', category: 'nav', labelKey: 'scToggleProjection', defaultKey: 'o' },
  { action: 'playPause', category: 'nav', labelKey: 'scPlayPause', defaultKey: ' ' },
  { action: 'toggleLabels', category: 'nav', labelKey: 'scToggleLabels', defaultKey: 'l' },
  { action: 'toggleLeftPanel', category: 'nav', labelKey: 'scToggleLeftPanel', defaultKey: 'q' },
  { action: 'toggleBottomPanel', category: 'nav', labelKey: 'scToggleBottomPanel', defaultKey: 'w' },
  { action: 'toggleRightPanel', category: 'nav', labelKey: 'scToggleRightPanel', defaultKey: 'e' },
  // Workflow Actions (user-bindable or ready with non-conflicting combos)
  { action: 'toggleView', category: 'actions', labelKey: 'scToggleView', defaultKey: 'alt+l' },
  { action: 'openCompChem', category: 'actions', labelKey: 'compChemTitle', defaultKey: 'alt+g' },
  { action: 'autoH', category: 'actions', labelKey: 'autoH', defaultKey: 'shift+h' },
  { action: 'optimizeUff', category: 'actions', labelKey: 'optimizeUff', defaultKey: 'shift+u' },
];

export const DEFAULT_SHORTCUTS: ShortcutMap = SHORTCUT_CATALOG.reduce((acc, item) => {
  acc[item.action] = item.defaultKey;
  return acc;
}, {} as ShortcutMap);

const ALL_ACTIONS = SHORTCUT_CATALOG.map((c) => c.action);
const MODIFIER_ONLY_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock']);
const BLOCKED_BASE_KEYS = new Set(['Escape', 'Tab', 'Enter', 'Backspace', 'Delete']);

/** Normalizes a stored or user-entered shortcut string (single key or combo like "shift+h", "ctrl+b", " "). */
export function normalizeShortcutKey(raw: string): string | null {
  if (raw === '') return '';
  if (raw === ' ' || raw === 'Space' || raw === 'Spacebar') return ' ';

  const parts = raw
    .split('+')
    .map((p) => p.trim())
    .filter((p, _idx, arr) => p.length > 0 || (arr.length === 1 && p === ''));

  if (parts.length === 0) return null;

  let ctrl = false;
  let alt = false;
  let shift = false;
  let base = '';

  for (const part of parts) {
    const low = part.toLowerCase();
    if (low === 'ctrl' || low === 'control' || low === 'cmd' || low === 'meta') ctrl = true;
    else if (low === 'alt' || low === 'option') alt = true;
    else if (low === 'shift') shift = true;
    else if (low === 'space' || low === 'spacebar') base = ' ';
    else base = part;
  }

  if (!base) return null;
  if (base !== ' ') {
    if (base.length !== 1) return null;
    if (base === '?' && !ctrl && !alt) return null;
    base = base.toLowerCase();
  }

  const mods: string[] = [];
  if (ctrl) mods.push('ctrl');
  if (alt) mods.push('alt');
  if (shift) mods.push('shift');

  return mods.length > 0 ? `${mods.join('+')}+${base === ' ' ? 'space' : base}` : base;
}

/** Converts a DOM KeyboardEvent into a canonical shortcut combo string, or null if ignorable. */
export function normalizeKeyEvent(e: KeyboardEvent): string | null {
  if (MODIFIER_ONLY_KEYS.has(e.key) || BLOCKED_BASE_KEYS.has(e.key)) return null;

  const isAltGraph = typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
  const ctrl = e.ctrlKey || e.metaKey;
  const alt = e.altKey;
  const shift = e.shiftKey;

  let base: string | null = null;
  if (e.key === ' ' || e.code === 'Space') {
    base = ' ';
  } else if (e.key.length === 1) {
    base = e.key.toLowerCase();
  } else {
    return null;
  }

  // Disallow bare '?' because it opens the quick shortcuts help modal
  if (base === '?' && !ctrl && !alt) return null;

  const isAlphaNumOrSpace = base === ' ' || /^[a-z0-9]$/i.test(base);
  // On Spanish/ISO layouts, AltGr produces symbols like '[' and ']' with synthetic ctrl+alt flags
  const treatAsPlainSymbol = isAltGraph && !isAlphaNumOrSpace;
  const includeCtrl = treatAsPlainSymbol ? false : ctrl;
  const includeAlt = treatAsPlainSymbol ? false : alt;
  // For punctuation keys that inherently require Shift on many layouts (like '[' or ']'), only include shift for letters/digits/Space
  const includeShift = shift && isAlphaNumOrSpace;

  const mods: string[] = [];
  if (includeCtrl) mods.push('ctrl');
  if (includeAlt) mods.push('alt');
  if (includeShift) mods.push('shift');

  if (mods.length > 0) {
    return `${mods.join('+')}+${base === ' ' ? 'space' : base}`;
  }
  return base;
}

/** Human-readable display label for a canonical shortcut string. */
export function formatShortcutKey(key: string): string {
  if (!key) return '';
  if (key === ' ') return 'Space';
  if (!key.includes('+')) {
    return key.length === 1 && /^[a-z]$/i.test(key) ? key.toUpperCase() : key;
  }
  return key
    .split('+')
    .map((part) => {
      if (part === 'ctrl') return 'Ctrl';
      if (part === 'alt') return 'Alt';
      if (part === 'shift') return 'Shift';
      if (part === 'space') return 'Space';
      return part.length === 1 ? part.toUpperCase() : part;
    })
    .join(' + ');
}

export function sanitizeShortcutMap(raw: unknown): ShortcutMap {
  const result: ShortcutMap = { ...DEFAULT_SHORTCUTS };
  if (!raw || typeof raw !== 'object') return result;
  const src = raw as Record<string, unknown>;
  const used = new Set<string>();

  for (const action of ALL_ACTIONS) {
    if (typeof src[action] !== 'string') continue;
    const rawVal = src[action] as string;
    if (rawVal === '') {
      result[action] = '';
      continue;
    }
    const candidate = normalizeShortcutKey(rawVal);
    if (candidate !== null && candidate !== '' && !used.has(candidate)) {
      result[action] = candidate;
      used.add(candidate);
    }
  }

  for (const action of ALL_ACTIONS) {
    if (typeof src[action] === 'string') continue;
    const def = DEFAULT_SHORTCUTS[action];
    result[action] = def && !used.has(def) ? def : '';
    if (result[action]) used.add(result[action]);
  }
  // Migrate exact untouched legacy 1..6 + 7-pan default layout to contiguous 1..7 inside 3D Builder
  if (
    result.orbit === '1' &&
    result.pan === '7' &&
    result.select === '2' &&
    result.move === '3' &&
    result.add === '4' &&
    result.bond === '5' &&
    result.delete === '6'
  ) {
    result.pan = '2';
    result.select = '3';
    result.move = '4';
    result.add = '5';
    result.bond = '6';
    result.delete = '7';
  }
  // Migrate legacy layout-dependent '[' / ']' sidebar toggles to universal 'q' / 'e' if unused
  if (result.toggleLeftPanel === '[' && !Object.entries(result).some(([k, v]) => k !== 'toggleLeftPanel' && v === 'q')) {
    result.toggleLeftPanel = 'q';
  }
  if (result.toggleRightPanel === ']' && !Object.entries(result).some(([k, v]) => k !== 'toggleRightPanel' && v === 'e')) {
    result.toggleRightPanel = 'e';
  }
  return result;
}

export function rebindShortcut(
  current: ShortcutMap,
  action: ShortcutAction,
  rawKey: string
): ShortcutMap {
  if (rawKey === '') {
    return { ...current, [action]: '' };
  }
  const key = normalizeShortcutKey(rawKey);
  if (key === null) return current;
  const next: ShortcutMap = { ...current };
  const prevKey = current[action];
  for (const other of ALL_ACTIONS) {
    if (other !== action && next[other] === key) {
      next[other] = prevKey;
    }
  }
  next[action] = key;
  return next;
}

export function matchShortcutAction(map: ShortcutMap, normalizedKey: string): ShortcutAction | null {
  if (!normalizedKey) return null;
  for (const action of ALL_ACTIONS) {
    if (map[action] === normalizedKey) return action;
  }
  return null;
}
