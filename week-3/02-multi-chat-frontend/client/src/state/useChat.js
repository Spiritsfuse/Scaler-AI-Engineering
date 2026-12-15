import { useCallback, useReducer, useRef, useState } from "react";
import { ACTIONS, chatReducer, createInitialState, isBlank, isPending } from "./chatState.js";
import { deleteConversation, sendChat } from "../services/api.js";

const newId = () => crypto.randomUUID();

/** Network failures (server down) have no useful text; API errors already carry a safe message. */
const friendlyMessage = (err) =>
  err instanceof TypeError ? "Could not reach the server. Check that the API is running." : err.message;

/**
 * Wires the pure reducer to React and the network.
 * - The first conversation ID is created ONCE, by the lazy initializer (never per request or per render).
 * - Every later ID is created in the New Chat handler.
 */
export function useChat() {
  const [state, dispatch] = useReducer(chatReducer, undefined, () => createInitialState(newId()));
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState("");
  const inFlight = useRef(false); // closes the gap between a double click and the next render

  const busy = isPending(state) || deleting;

  const newChat = useCallback(() => {
    if (!busy) dispatch({ type: ACTIONS.NEW_CHAT, id: newId() });
  }, [busy]);

  const selectChat = useCallback(
    (id) => {
      if (!busy) dispatch({ type: ACTIONS.SELECT_CHAT, id });
    },
    [busy]
  );

  /**
   * Layer 1: the UI blocks switching while pending. Layer 2 (this function): the originating ID is captured
   * BEFORE the await and the reply is dispatched with it, so it can only ever land in the chat that asked.
   */
  const send = useCallback(
    async (text) => {
      if (inFlight.current || busy || isBlank(text)) return;
      const originId = state.activeId;
      inFlight.current = true;
      setNotice("");
      dispatch({ type: ACTIONS.SEND_STARTED, id: originId, text });
      try {
        const reply = await sendChat(originId, text.trim());
        dispatch({ type: ACTIONS.REPLY_RECEIVED, id: originId, text: reply });
      } catch (err) {
        dispatch({ type: ACTIONS.REQUEST_FAILED, id: originId, message: friendlyMessage(err) });
      } finally {
        inFlight.current = false;
      }
    },
    [busy, state.activeId]
  );

  /** Local-only removal: the server keeps its copy of that conversation's history in RAM. */
  const removeLocally = useCallback(
    (id) => {
      if (!busy) dispatch({ type: ACTIONS.CHAT_REMOVED, id, replacementId: newId() });
    },
    [busy]
  );

  /** Server delete first (DELETE /api/tutor/conversations/:id), then the local removal. On failure keep the chat. */
  const deleteEverywhere = useCallback(
    async (id) => {
      if (busy) return;
      setDeleting(true);
      setNotice("");
      try {
        await deleteConversation(id);
        dispatch({ type: ACTIONS.CHAT_REMOVED, id, replacementId: newId() });
      } catch (err) {
        setNotice(`Could not delete the server copy: ${friendlyMessage(err)} The chat was kept.`);
      } finally {
        setDeleting(false);
      }
    },
    [busy]
  );

  return { state, busy, pending: isPending(state), notice, newChat, selectChat, send, removeLocally, deleteEverywhere };
}
