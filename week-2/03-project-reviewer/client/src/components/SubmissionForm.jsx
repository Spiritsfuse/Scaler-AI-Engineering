import React, { useState } from "react";
import { api } from "../services/api.js";

export default function SubmissionForm({ rubrics, onCreated, onError }) {
  const [form, setForm] = useState({ rubricId: "", projectName: "", summary: "", codeExcerpt: "" });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    onError("");
    try {
      const body = { ...form, rubricId: form.rubricId || rubrics[0]?._id };
      onCreated(await api.createSubmission(body));
    } catch (err) {
      onError(err.message);
    }
  }

  return (
    <form className="panel" onSubmit={submit}>
      <h2>New submission (synthetic data only)</h2>
      <label>Rubric
        <select value={form.rubricId} onChange={set("rubricId")}>
          {rubrics.map((r) => <option key={r._id} value={r._id}>{r.title}</option>)}
        </select>
      </label>
      <label>Project name<input value={form.projectName} onChange={set("projectName")} /></label>
      <label>Summary<textarea value={form.summary} onChange={set("summary")} /></label>
      <label>Code excerpt (optional; leave empty for a summary-only submission)
        <textarea className="mono" value={form.codeExcerpt} onChange={set("codeExcerpt")} />
      </label>
      <div className="actions"><button type="submit">Save submission</button></div>
    </form>
  );
}
