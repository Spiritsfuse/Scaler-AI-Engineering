import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../services/api.js";

export const MAX_PLAN_CHARS = 50000;

const INITIAL = { phase: "idle", preview: null, draft: "", error: "", saved: null };

/**
 * State machine of the AI plan flow: idle -> loading -> preview -> saving -> saved,
 * with `error` (preview failed) and `stale` (409: the goal changed after the preview).
 * The preview is dropped whenever the selected goal changes or the goal is edited (its updatedAt moves).
 */
export function usePlanPreview(goal, onSaved) {
  const [state, setState] = useState(INITIAL);
  const requestId = useRef(0);
  const goalId = goal?._id ?? "";
  const goalUpdatedAt = goal?.updatedAt ?? "";

  useEffect(() => {
    requestId.current += 1; // also discards any response still in flight for the previous goal
    setState(INITIAL);
  }, [goalId, goalUpdatedAt]);

  const isCurrent = (id) => id === requestId.current;

  const requestPreview = useCallback(async () => {
    if (!goalId) return;
    const id = ++requestId.current;
    setState({ ...INITIAL, phase: "loading" });
    try {
      const preview = await api("/plans/preview", "POST", { goalId });
      if (isCurrent(id)) setState({ ...INITIAL, phase: "preview", preview, draft: preview.generatedPlan });
    } catch (err) {
      if (isCurrent(id)) setState({ ...INITIAL, phase: "error", error: err.message });
    }
  }, [goalId]);

  const setDraft = useCallback((draft) => setState((s) => ({ ...s, draft })), []);

  const confirm = useCallback(async () => {
    const { preview, draft } = state;
    if (!preview || state.phase !== "preview") return; // blocks double clicks while saving
    const id = requestId.current;
    setState((s) => ({ ...s, phase: "saving", error: "" }));
    try {
      const saved = await api("/plans/confirm", "POST", {
        goalId: preview.goalId,
        goalVersion: preview.goalVersion,
        generatedPlan: draft,
      });
      if (isCurrent(id)) setState((s) => ({ ...s, phase: "saved", saved }));
      onSaved?.();
    } catch (err) {
      const phase = err.status === 409 ? "stale" : "preview";
      if (isCurrent(id)) setState((s) => ({ ...s, phase, error: err.message }));
    }
  }, [state, onSaved]);

  return { ...state, requestPreview, setDraft, confirm };
}
