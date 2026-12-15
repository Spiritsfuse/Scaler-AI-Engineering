import React, { useState } from "react";
import { api } from "../services/api.js";

const MOCK_CRITERIA = [
  { name: "Functionality", description: "The project does what the assignment asks." },
  { name: "Validation", description: "Inputs are checked and rejected with clear messages." },
  { name: "Error handling", description: "Failures are handled and reported without crashing or leaking internals." },
  { name: "Code organization", description: "Code is split into small, readable, well-named units." },
];

export default function RubricForm({ onCreated, onError }) {
  const [title, setTitle] = useState("Mock rubric: signup API");
  const [instructions, setInstructions] = useState("Build a small signup endpoint with input validation and error handling.");
  const [criteria, setCriteria] = useState(MOCK_CRITERIA);

  const setField = (i, key, value) => setCriteria(criteria.map((c, j) => (j === i ? { ...c, [key]: value } : c)));

  async function submit(e) {
    e.preventDefault();
    onError("");
    try {
      await api.createRubric({ title, assignmentInstructions: instructions, criteria });
      onCreated();
    } catch (err) {
      onError(err.message);
    }
  }

  return (
    <form className="panel" onSubmit={submit}>
      <h2>New rubric</h2>
      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Assignment instructions<textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} /></label>
      <h3>Criteria</h3>
      {criteria.map((c, i) => (
        <div className="formgrid" key={i}>
          <label>Name<input value={c.name} onChange={(e) => setField(i, "name", e.target.value)} /></label>
          <label>Description<input value={c.description} onChange={(e) => setField(i, "description", e.target.value)} /></label>
          <button type="button" className="danger" onClick={() => setCriteria(criteria.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <div className="actions">
        <button type="button" className="secondary" onClick={() => setCriteria([...criteria, { name: "", description: "" }])}>Add criterion</button>
        <button type="submit">Save rubric</button>
      </div>
    </form>
  );
}
