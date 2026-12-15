import React, { useState } from "react";
import { api } from "../api.js";
import { useAction } from "../hooks.js";
import ErrorBanner from "../components/ErrorBanner.jsx";
import Feedback from "../components/Feedback.jsx";
import ProfileSelect from "../components/ProfileSelect.jsx";

/** Pulls "1. question" lines out of the plain-text question set so each can be answered. */
export function splitQuestions(text) {
  return text
    .split("\n")
    .map((line) => /^\s*\d{1,2}[.)]\s+(.*\S)/.exec(line))
    .filter(Boolean)
    .map((m) => m[1]);
}

export default function Practice({ profiles, profileId, onSelect }) {
  const [count, setCount] = useState(5);
  const [practiceSet, setPracticeSet] = useState(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [rubric, setRubric] = useState("conceptual");
  const [review, setReview] = useState(null);
  const gen = useAction();
  const rev = useAction();

  async function generate() {
    setReview(null);
    const created = await gen.run(() => api("/practice/generate", "POST", { profileId, questionCount: Number(count) }));
    if (created) setPracticeSet(created);
  }

  async function submitReview(e) {
    e.preventDefault();
    const saved = await rev.run(() => api("/practice/review", "POST", { profileId, question, answer, rubric }));
    if (saved) setReview(saved);
  }

  return (
    <section>
      <h1>Practice</h1>
      <div className="card">
        <ProfileSelect profiles={profiles} value={profileId} onChange={onSelect} />
        <label>
          Number of questions (1-10)
          <input type="number" min="1" max="10" value={count} onChange={(e) => setCount(e.target.value)} />
        </label>
        <button type="button" onClick={generate} disabled={gen.busy || !profileId}>
          {gen.busy ? "Generating questions..." : "Generate questions"}
        </button>
        <ErrorBanner message={gen.error} onDismiss={gen.clearError} />
      </div>

      {practiceSet && (
        <div className="card">
          <h2>Question set</h2>
          <pre className="questions">{practiceSet.questionsText}</pre>
          <div className="chips">
            {splitQuestions(practiceSet.questionsText).map((q, i) => (
              <button key={q} type="button" className="secondary" onClick={() => setQuestion(q)}>
                Answer question {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={submitReview} className="card">
        <h2>Answer and get feedback</h2>
        <label>
          Question
          <textarea rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={1000} placeholder="Pick a generated question or type your own" />
        </label>
        <label>
          Your answer
          <textarea rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={5000} />
        </label>
        <label>
          Rubric
          <select value={rubric} onChange={(e) => setRubric(e.target.value)}>
            <option value="conceptual">Conceptual interview</option>
            <option value="coding">Coding interview</option>
          </select>
        </label>
        <button type="submit" disabled={rev.busy || !profileId}>
          {rev.busy ? "Evaluating answer..." : "Get feedback"}
        </button>
        <ErrorBanner message={rev.error} onDismiss={rev.clearError} />
      </form>

      {review && (
        <div className="card">
          <h2>Feedback (saved)</h2>
          <Feedback review={review} />
        </div>
      )}
    </section>
  );
}
