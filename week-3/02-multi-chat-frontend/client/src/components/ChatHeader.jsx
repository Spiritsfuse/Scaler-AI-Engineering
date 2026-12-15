import React from "react";

/** Active chat title, its full conversation ID (what the API receives) and the delete actions. */
export default function ChatHeader({ chat, disabled, onRemoveLocal, onDeleteAll }) {
  return (
    <header className="chat-header">
      <div>
        <h2>{chat.title}</h2>
        <code className="conv-id" title="Sent as conversationId with every request">
          {chat.id}
        </code>
      </div>
      <div className="header-actions">
        <button type="button" className="ghost" disabled={disabled} onClick={() => onRemoveLocal(chat.id)}
          title="Removes the chat from this page only. The server keeps its copy of the history until restart.">
          Remove from list
        </button>
        <button type="button" className="danger" disabled={disabled} onClick={() => onDeleteAll(chat.id)}
          title="Removes the chat here AND calls DELETE /api/tutor/conversations/:id so the server forgets the history.">
          Delete + forget on server
        </button>
      </div>
    </header>
  );
}
