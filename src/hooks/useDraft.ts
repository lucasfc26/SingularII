import { useCallback, useRef, useState } from 'react';

/**
 * Draft state of an editor form.
 *
 * `set(k, v)` and `field(k)` are stable across renders, and `field(k)` returns
 * the same setter for the same key every time, so it can be passed straight to
 * memoized fields (`onChange={field('topics')}`): typing in one field then
 * re-renders only the components whose value changed.
 */
export function useDraft<T extends object>(initial: T, startDirty = false) {
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(startDirty);

  const set = useCallback(<K extends keyof T>(k: K, v: T[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setDirty(true);
  }, []);

  const setters = useRef(new Map<keyof T, (v: never) => void>());
  const field = useCallback(
    <K extends keyof T>(k: K): ((v: T[K]) => void) => {
      let fn = setters.current.get(k);
      if (!fn) {
        fn = (v: T[K]) => set(k, v);
        setters.current.set(k, fn as (v: never) => void);
      }
      return fn as (v: T[K]) => void;
    },
    [set],
  );

  return { draft, setDraft, set, field, dirty, setDirty };
}
