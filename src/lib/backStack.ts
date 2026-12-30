import { useEffect, useRef } from 'react';

interface BackEntry {
  id: symbol;
  close: () => void;
}

const backStack: BackEntry[] = [];

export function registerBackHandler(close: () => void): () => void {
  const id = Symbol('back-handler');
  backStack.push({ id, close });
  return () => {
    const idx = backStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      backStack.splice(idx, 1);
    }
  };
}

/**
 * Invokes and removes the most recently registered active overlay/modal Back handler.
 * Returns true if an overlay handled the Back action.
 */
export function runTopBackHandler(): boolean {
  const top = backStack.pop();
  if (!top) return false;
  top.close();
  return true;
}

/**
 * Registers a modal/drawer/dialog with the global Android hardware Back button
 * and header Close (X) button handler in LIFO order.
 */
export function useBackHandler(isOpen: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    return registerBackHandler(() => closeRef.current());
  }, [isOpen]);
}

let historyDepth = 0;

export function getHistoryDepth(): number {
  return historyDepth;
}

export function syncHistoryDepthFromState(state: unknown): void {
  if (state && typeof state === 'object' && 'gkDepth' in state) {
    const d = (state as { gkDepth?: unknown }).gkDepth;
    if (typeof d === 'number' && Number.isFinite(d) && d >= 0) {
      historyDepth = d;
      return;
    }
  }
  historyDepth = 0;
}

/**
 * Push a genuine user-gesture history entry so mobile Chrome & Android WebView
 * never apply History Manipulation Intervention and exit the app on Back press.
 */
export function pushRealHistoryGuard(): void {
  if (typeof window === 'undefined') return;
  try {
    const nextDepth = historyDepth + 1;
    window.history.pushState(
      { gkGuard: true, gkDepth: nextDepth },
      '',
      window.location.href
    );
    historyDepth = nextDepth;
  } catch {
    // Ignore history API restrictions in locked webviews
  }
}

export function ensureRootHistoryGuard(): void {
  if (typeof window === 'undefined') return;
  try {
    const st = window.history.state as { gkGuard?: boolean; gkDepth?: number } | null;
    if (st && st.gkGuard) {
      syncHistoryDepthFromState(st);
      if (historyDepth < 1) historyDepth = 1;
      return;
    }
    window.history.pushState({ gkGuard: true, gkDepth: 1 }, '', window.location.href);
    historyDepth = 1;
  } catch {
    // Ignore history API restrictions
  }
}
