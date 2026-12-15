import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useAction } from "../hooks.js";
import ErrorBanner from "../components/ErrorBanner.jsx";
import Feedback from "../components/Feedback.jsx";
import ProfileSelect from "../components/ProfileSelect.jsx";

export default function History({ profiles, profileId, onSelect }) {
  const [reviews, setReviews] = useState([]);
  const { busy, error, run, clearError } = useAction();

  const load = useCallback(async () => {
    if (!profileId) return setReviews([]);
    const list = await run(() => api(`/profiles/${profileId}/reviews`));
    if (list) setReviews(list);
  }, [profileId, run]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section>
      <h1>Feedback history</h1>
      <div className="card">
        <ProfileSelect profiles={profiles} value={profileId} onChange={onSelect} />
        <button type="button" className="secondary" onClick={load} disabled={busy || !profileId}>
          Refresh
        </button>
      </div>
      <ErrorBanner message={error} onDismiss={clearError} />
      {busy && <p role="status">Loading reviews...</p>}
      {!busy && profileId && reviews.length === 0 && !error && <p className="muted">No reviews saved for this profile yet.</p>}
      {reviews.map((r) => (
        <article key={r._id} className="card">
          <h3>{r.question}</h3>
          <p className="answer"><strong>Your answer:</strong> {r.answer}</p>
          <Feedback review={r} />
        </article>
      ))}
    </section>
  );
}
