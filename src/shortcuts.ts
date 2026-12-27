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
  | 'toggleRightPanel';

export type ShortcutMap = Record<ShortcutAction, string>;

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  orbit: '1',
  select: '2',
  move: '3',
  add: '4',
  bond: '5',
  delete: '6',
  pan: '7',
  fitView: 'f',
  toggleProjection: 'o',
  playPause: ' ',
  toggleLeftPanel: '[',
  toggleRightPanel: ']',
};

const ALL_ACTIONS = Object.keys(DEFAULT_SHORTCUTS) as ShortcutAction[];

export function normalizeShortcutKey(raw: string): string | null {
  if (raw === ' ' || raw === 'Space' || raw === 'Spacebar') return ' ';
  const trimmed = raw.trim();
  if (trimmed.length !== 1) return null;
  if (trimmed === '?') return null;
  return trimmed.toLowerCase();
}

export function normalizeKeyEvent(e: KeyboardEvent): string | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === ' ' || e.code === 'Space') return ' ';
  return normalizeShortcutKey(e.key);
}

export function formatShortcutKey(key: string): string {
  if (key === ' ') return 'Space';
  if (key.length === 1 && /^[a-z]$/i.test(key)) return key.toUpperCase();
  return key;
}

export function sanitizeShortcutMap(raw: unknown): ShortcutMap {
  const result: ShortcutMap = { ...DEFAULT_SHORTCUTS };
  if (!raw || typeof raw !== 'object') return result;
  const src = raw as Record<string, unknown>;
  const used = new Set<string>();

  for (const action of ALL_ACTIONS) {
    const candidate = typeof src[action] === 'string' ? normalizeShortcutKey(src[action] as string) : null;
    if (candidate && !used.has(candidate)) {
      result[action] = candidate;
      used.add(candidate);
    }
  }
  // Ensure no collisions with untouched defaults
  for (const action of ALL_ACTIONS) {
    const candidate = typeof src[action] === 'string' ? normalizeShortcutKey(src[action] as string) : null;
    if (!candidate) {
      if (used.has(result[action])) {
        // Keep default only if not already claimed; otherwise leave unassigned fallback to default if free
        const fallback = DEFAULT_SHORTCUTS[action];
        result[action] = used.has(fallback) ? '' : fallback;
      }
      if (result[action]) used.add(result[action]);
    }
  }
  return result;
}

export function rebindShortcut(
  current: ShortcutMap,
  action: ShortcutAction,
  rawKey: string
): ShortcutMap {
  const key = normalizeShortcutKey(rawKey);
  if (!key) return current;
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
  for (const action of ALL_ACTIONS) {
    if (map[action] === normalizedKey) return action;
  }
  return null;
}
