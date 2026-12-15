import React from "react";

const LABELS = ["Verdict", "Correctness", "Missing concepts", "Reasoning", "Improvement"];

/** Splits the evaluator's plain text into labelled sections; falls back to raw text. */
export function parseFeedback(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    const label = LABELS.find((l) => line.startsWith(`${l}:`));
    if (label) rows.push({ label, text: line.slice(label.length + 1).trim() });
    else if (rows.length > 0 && line.trim()) rows[rows.length - 1].text += ` ${line.trim()}`;
  }
  return rows;
}

export default function Feedback({ review }) {
  const rows = parseFeedback(review.feedback);
  return (
    <div className="feedback">
      <div className="meta">
        <span className="tag">{review.rubric} rubric</span>
        <time>{new Date(review.createdAt).toLocaleString()}</time>
      </div>
      {rows.length === 0 ? (
        <p className="plain">{review.feedback}</p>
      ) : (
        <dl>
          {rows.map((r) => (
            <React.Fragment key={r.label}>
              <dt>{r.label}</dt>
              <dd>{r.text}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
    </div>
  );
}
