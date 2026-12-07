import { useCallback, useEffect, useRef, useState } from 'react';
import { storageGet, storageSet } from '../extension/browserApi';

/**
 * React state backed by chrome.storage.local (with localStorage fallback in dev mode)
 * and debounced writes to avoid thrashing storage while typing.
 */
export function usePersistentState<T>(
  key: string,
  initialValue: T,
  debounceMs = 250,
): [T, (value: T | ((prev: T) => T)) => void, boolean] {
  const [state, setState] = useState<T>(initialValue);
  const [loaded, setLoaded] = useState(false);
  // Mirrors the latest state synchronously so updater functions never need to
  // run side effects inside React's `setState` callback.
  const stateRef = useRef(state);
  stateRef.current = state;
  const timerRef = useRef<number | null>(null);
  const initialRef = useRef(initialValue);
  const dirtyRef = useRef(false);
  const pendingValueRef = useRef<{ hasPending: boolean; value: T }>({
    hasPending: false,
    value: initialValue,
  });

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const saved = await storageGet<T>(key, initialRef.current);
      if (mounted && !dirtyRef.current) {
        setState(saved);
      }
      if (mounted) {
        setLoaded(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [key]);

  const flushPending = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (pendingValueRef.current.hasPending) {
      pendingValueRef.current.hasPending = false;
      void storageSet(key, pendingValueRef.current.value);
    }
  };

  const setPersistedState = useCallback(
    (value: T | ((prev: T) => T)) => {
      dirtyRef.current = true;
      const next = typeof value === 'function' ? (value as (p: T) => T)(stateRef.current) : value;
      stateRef.current = next;
      pendingValueRef.current = { hasPending: true, value: next };
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        pendingValueRef.current.hasPending = false;
        void storageSet(key, next);
      }, debounceMs);
      setState(next);
    },
    [debounceMs, key],
  );

  useEffect(() => {
    window.addEventListener('pagehide', flushPending);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      flushPending();
    };
  }, [key]);

  return [state, setPersistedState, loaded];
}
