import { useCallback, useState } from "react";

/** Runs an async action with busy/error state so every page shows loading and failure the same way. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useCallback(async (action) => {
    setBusy(true);
    setError("");
    try {
      return await action();
    } catch (e) {
      setError(e.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, clearError: () => setError("") };
}

/** Keeps a string in localStorage so the selected profile survives a page reload. */
export function usePersistentState(key, initial) {
  const [value, setValue] = useState(() => localStorage.getItem(key) ?? initial);
  const update = (next) => {
    setValue(next);
    localStorage.setItem(key, next);
  };
  return [value, update];
}
