import React from "react";

const LABELS = { user: "You", assistant: "Tutor", error: "Request failed" };

function Entry({ message }) {
  const isError = message.role === "error";
  return (
    <div className={`entry entry-${message.role}`} role={isError ? "alert" : undefined}>
      <strong>{LABELS[message.role]}</strong>
      <p>{message.text}</p>
      {isError && <small>This is an error notice, not an answer. The server did not save this turn.</small>}
    </div>
  );
}

/** The visible transcript of the ACTIVE chat only. */
export default function Transcript({ chat, loading }) {
  return (
    <div className="transcript" aria-live="polite">
      {chat.messages.length === 0 && !loading && <p className="empty">Blank chat. Ask a question to start.</p>}
      {chat.messages.map((message, index) => (
        <Entry key={`${message.role}-${index}`} message={message} />
      ))}
      {loading && <p className="loading">Tutor is thinking...</p>}
    </div>
  );
}
