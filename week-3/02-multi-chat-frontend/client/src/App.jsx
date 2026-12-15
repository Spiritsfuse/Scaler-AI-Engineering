import React from "react";
import ChatList from "./components/ChatList.jsx";
import ChatHeader from "./components/ChatHeader.jsx";
import Transcript from "./components/Transcript.jsx";
import Composer from "./components/Composer.jsx";
import { selectActiveChat, selectChatList } from "./state/chatState.js";
import { useChat } from "./state/useChat.js";

export default function App() {
  const { state, busy, pending, notice, newChat, selectChat, send, removeLocally, deleteEverywhere } = useChat();
  const activeChat = selectActiveChat(state);

  return (
    <div className="app">
      <ChatList
        chats={selectChatList(state)}
        activeId={state.activeId}
        disabled={busy}
        onNewChat={newChat}
        onSelect={selectChat}
      />
      <main className="main">
        <ChatHeader chat={activeChat} disabled={busy} onRemoveLocal={removeLocally} onDeleteAll={deleteEverywhere} />
        {notice && <p className="notice" role="alert">{notice}</p>}
        <Transcript chat={activeChat} loading={pending} />
        <Composer disabled={busy} loading={pending} onSend={send} />
        <footer className="footnote">
          Chats are kept only in this page's memory: refreshing the page clears the list (nothing is saved in the
          browser). The server keeps each conversation's history in RAM until it restarts.
        </footer>
      </main>
    </div>
  );
}
