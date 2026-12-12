"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * State mirrored to localStorage (this device only). `key` may change (e.g. a
 * per-file key); the value is reloaded when it does. Writes are immediate.
 */
export function useLocalState<T>(
  key: string,
  parse: (json: string | null) => T,
  serialize: (v: T) => string,
): [T, (update: T | ((prev: T) => T)) => void, boolean] {
  const [value, setValue] = useState<T>(() => parse(null));
  const [loaded, setLoaded] = useState(false);
  const ref = useRef(value);
  ref.current = value;

  useEffect(() => {
    let v: T;
    try {
      v = parse(localStorage.getItem(key));
    } catch {
      v = parse(null);
    }
    setValue(v);
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const set = useCallback(
    (update: T | ((prev: T) => T)) => {
      const next =
        typeof update === "function"
          ? (update as (p: T) => T)(ref.current)
          : update;
      ref.current = next;
      setValue(next);
      try {
        localStorage.setItem(key, serialize(next));
      } catch {}
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return [value, set, loaded];
}
