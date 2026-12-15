import React from "react";

export default function SubmissionList({ submissions, rubrics, selectedId, onSelect }) {
  const rubricTitle = (id) => rubrics.find((r) => r._id === id)?.title ?? "unknown rubric";
  return (
    <section className="panel list" aria-label="Submissions">
      <h2>Submissions</h2>
      {submissions.length === 0 && <p>No submissions yet. Create a rubric, then a submission.</p>}
      <ul>
        {submissions.map((s) => (
          <li key={s._id}>
            <button className={`item ${s._id === selectedId ? "selected" : ""}`} onClick={() => onSelect(s._id)}>
              <strong>{s.projectName}</strong>
              <span className="muted">{rubricTitle(s.rubricId)}</span>
              <span className={`badge ${s.status}`}>{s.status}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
