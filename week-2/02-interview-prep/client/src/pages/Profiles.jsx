import React, { useState } from "react";
import { api } from "../api.js";
import { useAction } from "../hooks.js";
import ErrorBanner from "../components/ErrorBanner.jsx";

const LEVELS = ["Beginner", "Intermediate", "Advanced"];
const splitTopics = (text) => text.split(",").map((t) => t.trim()).filter(Boolean);

export default function Profiles({ profiles, onCreated, onSelect, selectedId }) {
  const [role, setRole] = useState("");
  const [level, setLevel] = useState("Intermediate");
  const [topics, setTopics] = useState("");
  const { busy, error, run, clearError } = useAction();

  async function submit(e) {
    e.preventDefault();
    const created = await run(() => api("/profiles", "POST", { role, experienceLevel: level, topics: splitTopics(topics) }));
    if (!created) return;
    setRole("");
    setTopics("");
    await onCreated(created);
  }

  return (
    <section>
      <h1>Interview profiles</h1>
      <ErrorBanner message={error} onDismiss={clearError} />
      <form onSubmit={submit} className="card">
        <label>
          Role
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Frontend Developer" maxLength={100} />
        </label>
        <label>
          Experience level
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            {LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          Topics (comma separated)
          <input value={topics} onChange={(e) => setTopics(e.target.value)} placeholder="JavaScript, React, browser APIs" />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "Saving..." : "Create profile"}
        </button>
      </form>

      <h2>Saved profiles</h2>
      {profiles.length === 0 && <p className="muted">No profiles yet. Create one above.</p>}
      <ul className="list">
        {profiles.map((p) => (
          <li key={p._id} className={p._id === selectedId ? "selected" : ""}>
            <div>
              <strong>{p.role}</strong> <span className="tag">{p.experienceLevel}</span>
              <div className="muted">{p.topics.join(", ")}</div>
            </div>
            <button type="button" className="secondary" onClick={() => onSelect(p._id)}>
              {p._id === selectedId ? "Selected" : "Select"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
