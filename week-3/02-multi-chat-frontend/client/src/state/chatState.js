/**
 * Pure chat state for the multi-conversation UI (no React, no network, no randomness).
 *
 * state = {
 *   activeId: string,                       the conversation the user is looking at
 *   order: string[],                        chat IDs in creation order (drives the sidebar list)
 *   chats: { [id]: { id, title, messages } },  keyed collection of local chat records
 *   pendingId: string | null,               the conversation whose request is in flight (one at a time)
 * }
 * message = { role: "user" | "assistant" | "error", text }
 *   "error" entries are UI-only notices. They are never an assistant reply and are never sent to the API.
 *
 * Every reducer branch returns a NEW object (immutable updates). IDs are passed IN by the caller
 * (`crypto.randomUUID()` in a lazy initializer / New Chat handler) so the reducer stays deterministic.
 */

export const DEFAULT_TITLE = "New chat";
export const MAX_TITLE_LENGTH = 32;

export const ACTIONS = Object.freeze({
  NEW_CHAT: "NEW_CHAT",
  SELECT_CHAT: "SELECT_CHAT",
  SEND_STARTED: "SEND_STARTED",
  REPLY_RECEIVED: "REPLY_RECEIVED",
  REQUEST_FAILED: "REQUEST_FAILED",
  CHAT_REMOVED: "CHAT_REMOVED",
});

const emptyChat = (id) => ({ id, title: DEFAULT_TITLE, messages: [] });

export function createInitialState(id) {
  return { activeId: id, order: [id], chats: { [id]: emptyChat(id) }, pendingId: null };
}

/** Chat title from the first user message: whitespace collapsed, cut at MAX_TITLE_LENGTH. No LLM involved. */
export function titleFromText(text) {
  const clean = String(text).replace(/\s+/g, " ").trim();
  if (clean === "") return DEFAULT_TITLE;
  return clean.length > MAX_TITLE_LENGTH ? `${clean.slice(0, MAX_TITLE_LENGTH - 3).trimEnd()}...` : clean;
}

export const isBlank = (text) => typeof text !== "string" || text.trim() === "";

/** The transcript on screen is DERIVED from activeId; it is not stored separately. */
export const selectActiveChat = (state) => state.chats[state.activeId];
export const selectChatList = (state) => state.order.map((id) => state.chats[id]);
export const isPending = (state) => state.pendingId !== null;

/** Immutable append of one message to ONE chat, addressed by ID (never by "whatever is active now"). */
function appendMessage(state, id, message) {
  const chat = state.chats[id];
  if (!chat) return state;
  return { ...state, chats: { ...state.chats, [id]: { ...chat, messages: [...chat.messages, message] } } };
}

function newChat(state, { id }) {
  if (isPending(state) || state.chats[id]) return state;
  return {
    ...state,
    activeId: id,
    order: [...state.order, id],
    chats: { ...state.chats, [id]: emptyChat(id) },
  };
}

function selectChat(state, { id }) {
  if (isPending(state) || !state.chats[id]) return state;
  return { ...state, activeId: id };
}

function sendStarted(state, { id, text }) {
  const chat = state.chats[id];
  if (isPending(state) || !chat || isBlank(text)) return state;
  const clean = text.trim();
  const title = chat.messages.length === 0 ? titleFromText(clean) : chat.title;
  const next = appendMessage(state, id, { role: "user", text: clean });
  return { ...next, pendingId: id, chats: { ...next.chats, [id]: { ...next.chats[id], title } } };
}

function settle(state, id) {
  return state.pendingId === id ? { ...state, pendingId: null } : state;
}

function replyReceived(state, { id, text }) {
  return settle(appendMessage(state, id, { role: "assistant", text }), id);
}

function requestFailed(state, { id, message }) {
  return settle(appendMessage(state, id, { role: "error", text: message }), id);
}

/** Local removal only. Deleting the server copy is a separate network call made by the caller. */
function chatRemoved(state, { id, replacementId }) {
  if (isPending(state) || !state.chats[id]) return state;
  const index = state.order.indexOf(id);
  const order = state.order.filter((chatId) => chatId !== id);
  const { [id]: _removed, ...chats } = state.chats;

  if (order.length === 0) {
    return { activeId: replacementId, order: [replacementId], chats: { [replacementId]: emptyChat(replacementId) }, pendingId: null };
  }
  const activeId = state.activeId === id ? order[Math.max(0, index - 1)] : state.activeId;
  return { ...state, activeId, order, chats };
}

const HANDLERS = {
  [ACTIONS.NEW_CHAT]: newChat,
  [ACTIONS.SELECT_CHAT]: selectChat,
  [ACTIONS.SEND_STARTED]: sendStarted,
  [ACTIONS.REPLY_RECEIVED]: replyReceived,
  [ACTIONS.REQUEST_FAILED]: requestFailed,
  [ACTIONS.CHAT_REMOVED]: chatRemoved,
};

export function chatReducer(state, action) {
  const handler = HANDLERS[action.type];
  return handler ? handler(state, action) : state;
}
