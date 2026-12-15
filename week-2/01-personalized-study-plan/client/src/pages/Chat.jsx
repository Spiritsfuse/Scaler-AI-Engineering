import React, { useState } from "react";
import { api } from "../services/api.js";

/** Minimal stateless assistant: every question is answered on its own (memory is a later class). */
export default function Chat() {
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(e) {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await api("/ai/chat", "POST", { prompt: prompt.trim() });
      setAnswer({ question: prompt.trim(), text: data.response });
      setPrompt("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>AI study assistant</h1>
      <p>Each question is answered on its own: the assistant does not remember earlier questions.</p>
      <section className="panel">
        {answer && (
          <div className="bubble">
            <strong>You asked: {answer.question}</strong>
            <p>{answer.text}</p>
          </div>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <form onSubmit={send}>
          <label>
            Your question
            <textarea required value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          </label>
          <button disabled={busy || !prompt.trim()}>{busy ? "Sending..." : "Ask"}</button>
        </form>
      </section>
    </>
  );
}
