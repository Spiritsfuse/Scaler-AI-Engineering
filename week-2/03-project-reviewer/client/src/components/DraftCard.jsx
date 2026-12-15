import React, { useState } from "react";

const when = (iso) => new Date(iso).toLocaleString();

function Warnings({ warnings }) {
  if (!warnings?.length) return null;
  return (
    <div className="warn" role="note">
      <strong>Automatic checks flagged this draft:</strong>
      <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
    </div>
  );
}

function ApprovedCard({ review }) {
  return (
    <article className="review approved">
      <header><span className="badge approved">APPROVED</span> <span className="muted">approved {when(review.approvedAt)}</span></header>
      <h4>Instructor-approved feedback</h4>
      <p className="notes final">{review.finalFeedback}</p>
      <details>
        <summary>Original AI draft (kept unchanged)</summary>
        <p className="notes">{review.draftFeedback}</p>
      </details>
    </article>
  );
}

function DraftEditor({ review, onApprove }) {
  const [text, setText] = useState(review.draftFeedback);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    await onApprove(review._id, text);
    setBusy(false);
  }

  return (
    <article className="review draft">
      <header>
        <span className="badge draft">AI DRAFT - NOT APPROVED</span>
        <span className="muted">generated {when(review.createdAt)} by {review.modelName}</span>
      </header>
      <Warnings warnings={review.warnings} />
      <h4>AI-generated draft (read-only)</h4>
      <p className="notes">{review.draftFeedback}</p>
      <label>
        Feedback to release (edit freely; this becomes the final feedback only after you approve)
        <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="actions">
        <button onClick={submit} disabled={busy || text.trim() === ""}>{busy ? "Approving..." : "Approve and release"}</button>
        <button className="secondary" onClick={() => setText(review.draftFeedback)} disabled={busy}>Reset to AI draft</button>
      </div>
    </article>
  );
}

export default function DraftCard({ review, onApprove }) {
  return review.status === "approved" ? <ApprovedCard review={review} /> : <DraftEditor review={review} onApprove={onApprove} />;
}
