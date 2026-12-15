import React, { useCallback, useEffect, useState } from "react";
import { api } from "./services/api.js";
import SubmissionList from "./components/SubmissionList.jsx";
import ReviewPanel from "./components/ReviewPanel.jsx";
import RubricForm from "./components/RubricForm.jsx";
import SubmissionForm from "./components/SubmissionForm.jsx";

const PAGES = ["Dashboard", "New rubric", "New submission"];

export default function App() {
  const [page, setPage] = useState("Dashboard");
  const [rubrics, setRubrics] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([api.listRubrics(), api.listSubmissions()]);
    setRubrics(r);
    setSubmissions(s);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  const refresh = () => load().catch((e) => setError(e.message));
  const selected = submissions.find((s) => s._id === selectedId) || null;
  const rubricOf = (submission) => rubrics.find((r) => r._id === submission?.rubricId) || null;

  function created(submission) {
    refresh();
    setSelectedId(submission._id);
    setPage("Dashboard");
  }

  return (
    <div className="layout">
      <aside>
        <div className="brand">
          Review <span>Desk</span>
        </div>
        <small>INSTRUCTOR DASHBOARD</small>
        <nav>
          {PAGES.map((p) => (
            <button key={p} className={page === p ? "active" : ""} onClick={() => setPage(p)}>
              {p}
            </button>
          ))}
        </nav>
        <footer>Week 2 / 03 - synthetic data only</footer>
      </aside>
      <main>
        {error && (
          <div role="alert" className="error">
            <span>{error}</span>
            <button className="secondary" onClick={() => { setError(""); refresh(); }}>Dismiss and refresh</button>
          </div>
        )}
        {page === "Dashboard" && (
          <div className="split">
            <SubmissionList submissions={submissions} rubrics={rubrics} selectedId={selectedId} onSelect={setSelectedId} />
            <ReviewPanel submission={selected} rubric={rubricOf(selected)} onChanged={refresh} onError={setError} />
          </div>
        )}
        {page === "New rubric" && <RubricForm onError={setError} onCreated={() => { refresh(); setPage("New submission"); }} />}
        {page === "New submission" && <SubmissionForm rubrics={rubrics} onError={setError} onCreated={created} />}
      </main>
    </div>
  );
}
