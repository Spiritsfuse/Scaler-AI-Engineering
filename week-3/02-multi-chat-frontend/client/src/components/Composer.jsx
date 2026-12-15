import React, { useEffect, useRef, useState } from "react";
import { isBlank } from "../state/chatState.js";

/** Message box. Empty or whitespace-only input never reaches the network. */
export default function Composer({ disabled, loading, onSend }) {
  const [draft, setDraft] = useState("");
  const [hint, setHint] = useState("");
  const box = useRef(null);

  useEffect(() => {
    if (!disabled) box.current?.focus();
  }, [disabled]);

  function submit(event) {
    event.preventDefault();
    if (disabled) return;
    if (isBlank(draft)) {
      setHint("Type a message first.");
      return;
    }
    setHint("");
    onSend(draft);
    setDraft("");
  }

  function onKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey) submit(event);
  }

  return (
    <form className="composer" onSubmit={submit}>
      <label htmlFor="prompt">Your question</label>
      <textarea
        id="prompt"
        ref={box}
        rows={2}
        value={draft}
        disabled={disabled}
        placeholder="Ask about JavaScript, React or interviews (Enter to send, Shift+Enter for a new line)"
        onChange={(event) => {
          setDraft(event.target.value);
          setHint("");
        }}
        onKeyDown={onKeyDown}
      />
      <div className="composer-row">
        <span className="hint" role="status">{hint}</span>
        <button type="submit" disabled={disabled || isBlank(draft)}>
          {loading ? "Sending..." : "Send"}
        </button>
      </div>
    </form>
  );
}
