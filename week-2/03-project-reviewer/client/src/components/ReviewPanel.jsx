import React, { useCallback, useEffect, useState } from "react";
import { api } from "../services/api.js";
import DraftCard from "./DraftCard.jsx";

export default function ReviewPanel({ submission, rubric, onChanged, onError }) {
  const [reviews, setReviews] = useState([]);
  const [generating, setGenerating] = useState(false);
  const id = submission?._id;

  const loadReviews = useCallback(async () => {
    if (!id) return setReviews([]);
    setReviews(await api.listReviews(id));
  }, [id]);

  useEffect(() => {
    loadReviews().catch((e) => onError(e.message));
  }, [loadReviews, onError]);

  async function generate() {
    setGenerating(true);
    onError("");
    try {
      await api.generateDraft(id);
      await loadReviews();
    } catch (e) {
      onError(e.message);
    } finally {
      setGenerating(false);
    }
  }

  async function approve(reviewId, finalFeedback) {
    onError("");
    try {
      await api.approve(reviewId, finalFeedback);
    } catch (e) {
      onError(e.message);
    }
    await loadReviews().catch((e) => onError(e.message));
    onChanged();
  }

  if (!submission) return <section className="panel"><h2>Review</h2><p>Select a submission to review.</p></section>;

  return (
    <section className="panel" aria-label="Review">
      <h2>{submission.projectName} <span className={`badge ${submission.status}`}>{submission.status}</span></h2>
      <p className="muted">Rubric: {rubric?.title ?? "unknown"}</p>
      <h3>Summary</h3>
      <p className="notes">{submission.summary}</p>
      <h3>Code excerpt</h3>
      {submission.codeExcerpt ? <pre className="code">{submission.codeExcerpt}</pre> : <p className="muted">None supplied (summary-only submission).</p>}
      <div className="actions">
        <button onClick={generate} disabled={generating}>
          {generating ? "Generating draft..." : reviews.length ? "Generate another draft (compare)" : "Request AI draft review"}
        </button>
      </div>
      {generating && <p role="status">Asking the model for a draft. This can take up to 30 seconds.</p>}
      <h3>Drafts and approved reviews ({reviews.length})</h3>
      {reviews.length === 0 && <p className="muted">No reviews yet.</p>}
      {reviews.map((r) => <DraftCard key={r._id} review={r} onApprove={approve} />)}
    </section>
  );
}
