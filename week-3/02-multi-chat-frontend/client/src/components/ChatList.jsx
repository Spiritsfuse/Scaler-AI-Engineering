import React from "react";

/** Sidebar: New Chat button and the list of local chats. Disabled while a request is pending. */
export default function ChatList({ chats, activeId, disabled, onNewChat, onSelect }) {
  return (
    <aside className="sidebar" aria-label="Chats">
      <button type="button" className="new-chat" onClick={onNewChat} disabled={disabled}>
        + New Chat
      </button>
      <ul className="chat-list">
        {chats.map((chat) => (
          <li key={chat.id}>
            <button
              type="button"
              className={`chat-item${chat.id === activeId ? " active" : ""}`}
              aria-current={chat.id === activeId ? "true" : undefined}
              disabled={disabled}
              onClick={() => onSelect(chat.id)}
            >
              <span className="chat-title">{chat.title}</span>
              <span className="chat-meta">
                {chat.messages.length} msg - {chat.id.slice(0, 8)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {disabled && <p className="lock-note">Switching is locked while a reply is loading.</p>}
    </aside>
  );
}
