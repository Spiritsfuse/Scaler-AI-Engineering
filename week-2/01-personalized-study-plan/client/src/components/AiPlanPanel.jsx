import React, { useState } from "react";
import { usePlanPreview, MAX_PLAN_CHARS } from "../hooks/usePlanPreview.js";

function GoalSummary({ goal }) {
  return (
    <p className="goal-summary">
      {goal.topics.join(", ")} · deadline {goal.deadline.slice(0, 10)} · {goal.hoursPerDay} h/day · {goal.proficiency}
    </p>
  );
}

function PreviewMeta({ preview }) {
  return (
    <p className="preview-meta" data-testid="preview-meta">
      <strong>{preview.days}</strong> day(s) · <strong>{preview.availableHours}</strong> h budget · nothing is saved until you confirm
    </p>
  );
}

function DraftEditor({ draft, onChange, disabled }) {
  const tooLong = draft.length > MAX_PLAN_CHARS;
  return (
    <label>
      Draft plan (you can edit it before saving)
      <textarea className="draft" value={draft} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      <small className={tooLong ? "count over" : "count"}>
        {draft.length} / {MAX_PLAN_CHARS} characters
      </small>
    </label>
  );
}

export default function AiPlanPanel({ goals, onSaved }) {
  const [goalId, setGoalId] = useState("");
  const goal = goals.find((g) => g._id === goalId);
  const flow = usePlanPreview(goal, onSaved);
  const { phase, preview, draft, error, saved } = flow;

  const busy = phase === "loading" || phase === "saving";
  const canConfirm = phase === "preview" && draft.trim().length > 0 && draft.length <= MAX_PLAN_CHARS;

  return (
    <section className="panel" aria-labelledby="ai-plan-title">
      <h2 id="ai-plan-title">AI study plan</h2>
      <label>
        Study goal
        <select value={goalId} onChange={(e) => setGoalId(e.target.value)} disabled={busy}>
          <option value="">Select a goal</option>
          {goals.map((g) => (
            <option key={g._id} value={g._id}>
              {g.subject}
            </option>
          ))}
        </select>
      </label>
      {goal && <GoalSummary goal={goal} />}

      {phase === "loading" && (
        <p role="status" className="loading">
          Generating your plan with Gemini... this can take a few seconds.
        </p>
      )}
      {phase === "error" && (
        <p role="alert" className="error">
          Could not generate a plan: {error}
        </p>
      )}
      {phase === "stale" && (
        <p role="alert" className="error">
          {error} Your draft was not saved. Use "Regenerate" to get a fresh preview.
        </p>
      )}
      {phase === "preview" && error && (
        <p role="alert" className="error">
          Could not save the plan: {error}
        </p>
      )}
      {phase === "saved" && (
        <p role="status" className="success">
          Saved as "{saved.title}". It now appears under your saved plans below.
        </p>
      )}

      {preview && <PreviewMeta preview={preview} />}
      {preview && <DraftEditor draft={draft} onChange={flow.setDraft} disabled={busy || phase === "saved"} />}

      <div className="actions">
        {!preview && (
          <button type="button" disabled={!goal || busy} onClick={flow.requestPreview}>
            {phase === "loading" ? "Generating..." : "Preview plan"}
          </button>
        )}
        {preview && (
          <>
            <button type="button" className="secondary" disabled={busy} onClick={flow.requestPreview}>
              {phase === "saved" ? "Preview again" : "Regenerate"}
            </button>
            <button type="button" disabled={!canConfirm} onClick={flow.confirm}>
              {phase === "saving" ? "Saving..." : "Confirm and save"}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
