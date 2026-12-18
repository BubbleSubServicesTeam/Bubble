// Device-local emergency keyboard shortcuts (set in Security settings).
// A shortcut is a normalized string like "Alt+Space" or "Ctrl+Shift+L".

export type HotkeyKind = 'lock' | 'logout';

const LOCK_KEY = (userId: string) => `bubble-hotkey-lock-${userId}`;
const LOGOUT_KEY = (userId: string) => `bubble-hotkey-logout-${userId}`;

const NAMED_KEYS: Record<string, string> = {
  Escape: 'Esc',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
};

// macOS sends Option+Space with a non-printing space character (non-breaking
// space), so normalize all whitespace to a readable "Space" before labeling.
function keyLabel(key: string): string {
  if (key.trim() === '' || key === ' ') return 'Space';
  return NAMED_KEYS[key] ?? (key.length === 1 ? key.toUpperCase() : key);
}

export function comboFromEvent(e: KeyboardEvent): string | null {
  // Standalone modifier presses are not a usable combo.
  if (['Control', 'Alt', 'Shift', 'Meta', 'CapsLock', 'Tab'].includes(e.key)) return null;
  const named = keyLabel(e.key);
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Cmd');
  if (parts.length === 0) return null;
  parts.push(named);
  return parts.join('+');
}

// Live label shown while a shortcut is being recorded — includes standalone
// modifier presses, so the user sees every key as they press it.
export function eventToLiveLabel(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Opt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('⌘');
  if (!['Control', 'Alt', 'Shift', 'Meta', 'CapsLock'].includes(e.key)) {
    const named = keyLabel(e.key);
    if (!parts.includes(named)) parts.push(named);
  }
  return parts.join(' + ');
}

export function comboToLabel(combo: string): string {
  return combo.split('+').map(p => (p === 'Cmd' ? '⌘' : p === 'Ctrl' ? 'Ctrl' : p === 'Alt' ? 'Opt' : p)).join(' + ');
}

export function getStoredHotkey(userId: string, kind: HotkeyKind): string | null {
  try { return localStorage.getItem((kind === 'lock' ? LOCK_KEY : LOGOUT_KEY)(userId)); } catch { return null; }
}

export function storeHotkey(userId: string, kind: HotkeyKind, combo: string | null) {
  const key = (kind === 'lock' ? LOCK_KEY : LOGOUT_KEY)(userId);
  try {
    if (combo) localStorage.setItem(key, combo);
    else localStorage.removeItem(key);
  } catch { /* ignore */ }
}

export function comboMatches(e: KeyboardEvent, combo: string | null): boolean {
  if (!combo) return false;
  return comboFromEvent(e) === combo;
}
