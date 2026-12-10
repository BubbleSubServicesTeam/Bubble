// Device-local emergency keyboard shortcuts (set in Security settings).
// A shortcut is a normalized string like "Alt+Space" or "Ctrl+Shift+L".

export type HotkeyKind = 'lock' | 'logout';

const LOCK_KEY = (userId: string) => `bubble-hotkey-lock-${userId}`;
const LOGOUT_KEY = (userId: string) => `bubble-hotkey-logout-${userId}`;

const NAMED_KEYS: Record<string, string> = {
  ' ': 'Space',
  Escape: 'Esc',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
};

export function comboFromEvent(e: KeyboardEvent): string | null {
  const named = NAMED_KEYS[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  // Standalone modifier presses are not a usable combo.
  if (['Control', 'Alt', 'Shift', 'Meta', 'CapsLock', 'Tab'].includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Cmd');
  if (parts.length === 0) return null;
  parts.push(named);
  return parts.join('+');
}

export function comboToLabel(combo: string): string {
  return combo.split('+').map(p => (p === 'Cmd' ? '⌘' : p === 'Ctrl' ? 'Ctrl' : p)).join(' + ');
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
