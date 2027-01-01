import { useCallback, useEffect, useRef, useState } from "react";
import { friendlyError } from "./supabase";

interface DataState<T> {
  data: T | null;
  loading: boolean;
  /** True only for the first load, so a refresh does not blank the screen. */
  initialLoading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Runs a loader whenever its dependencies change and reports loading, errors and data.
 * Stale results are ignored, so a slow answer cannot overwrite a newer one.
 */
export function useData<T>(loader: () => Promise<T>, deps: unknown[], { enabled = true }: { enabled?: boolean } = {}): DataState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const request = useRef(0);
  const hasLoaded = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const id = ++request.current;
    setLoading(true);
    loader()
      .then((result) => {
        if (id !== request.current) return;
        setData(result);
        setError(null);
        hasLoaded.current = true;
      })
      .catch((cause: unknown) => {
        if (id !== request.current) return;
        setError(friendlyError(cause));
      })
      .finally(() => {
        if (id === request.current) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  return { data, loading, initialLoading: loading && !hasLoaded.current, error, reload };
}

interface ActionState<Result> {
  running: boolean;
  error: string | null;
  result: Result | null;
  reset: () => void;
}

/**
 * Wraps a write action (save, submit, verify) with running, error and result state.
 * `run` never throws: it reports `{ ok, value }`, so a page can act on the outcome.
 */
export function useAction<A extends unknown[], Result>(action: (...args: A) => Promise<Result>) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = useCallback(
    async (...args: A): Promise<{ ok: boolean; value: Result | null }> => {
      setRunning(true);
      setError(null);
      try {
        const value = await action(...args);
        if (alive.current) setResult(value);
        return { ok: true, value };
      } catch (cause: unknown) {
        if (alive.current) setError(friendlyError(cause));
        return { ok: false, value: null };
      } finally {
        if (alive.current) setRunning(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const reset = useCallback(() => {
    setError(null);
    setResult(null);
  }, []);

  const state: ActionState<Result> = { running, error, result, reset };
  return Object.assign(run, state);
}
