'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface Options<T> {
  /** The current state, as it is right now (read from a ref, so it is never stale). */
  read: () => T;
  /** Put a past state back. */
  restore: (snapshot: T) => void;
  enabled?: boolean;
  /** Edits closer together than this form one undo step (typing, a run of nudges). */
  groupMs?: number;
  limit?: number;
}

export interface UndoHistory {
  /** Call before every edit (not for automatic adjustments). */
  record: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Changes on every undo or redo; use it as a key to remount editors that keep their own content. */
  version: number;
}

/**
 * Undo / redo by snapshots: `record` stores the state before an edit; undo and redo swap it back.
 * Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo, except inside a text field, which keeps its
 * own typing undo.
 */
export function useUndoHistory<T>({ read, restore, enabled = true, groupMs = 700, limit = 100 }: Options<T>): UndoHistory {
  const stacks = useRef<{ past: T[]; future: T[]; lastAt: number }>({ past: [], future: [], lastAt: 0 });
  const [state, setState] = useState({ canUndo: false, canRedo: false, version: 0 });
  const latest = useRef({ read, restore });
  useLayoutEffect(() => {
    latest.current = { read, restore };
  });

  const sync = (restored: boolean) => {
    const { past, future } = stacks.current;
    setState((s) => ({ canUndo: past.length > 0, canRedo: future.length > 0, version: s.version + (restored ? 1 : 0) }));
  };

  const record = () => {
    if (!enabled) return;
    const h = stacks.current;
    const now = Date.now();
    if (h.past.length === 0 || now - h.lastAt > groupMs) {
      h.past.push(latest.current.read());
      if (h.past.length > limit) h.past.shift();
    }
    h.lastAt = now;
    h.future = [];
    sync(false);
  };

  const step = (from: 'past' | 'future') => {
    const h = stacks.current;
    const target = h[from].pop();
    if (target === undefined) return;
    h[from === 'past' ? 'future' : 'past'].push(latest.current.read());
    h.lastAt = 0;
    latest.current.restore(target);
    sync(true);
  };
  const undo = () => step('past');
  const redo = () => step('future');

  const keys = useRef({ undo, redo });
  useLayoutEffect(() => {
    keys.current = { undo, redo };
  });
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      e.preventDefault();
      if (key === 'y' || e.shiftKey) keys.current.redo();
      else keys.current.undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);

  return { record, undo, redo, ...state };
}
