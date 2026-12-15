/**
 * In-RAM conversation memory: a Map keyed by conversation ID, each value an array of
 * `{ role: "user" | "assistant", content }`. Lost on restart; shared by every client that knows an ID
 * (IDs partition history, they are NOT authentication). Single process only.
 *
 * Reads return a COPY so callers (and the prompt builder) can never mutate stored history.
 */
export function createConversationStore() {
  const conversations = new Map();

  return {
    /** Copy of the history for an ID ([] when unknown). */
    get(id) {
      return (conversations.get(id) ?? []).map((message) => ({ ...message }));
    },

    /** Stores one completed turn. Called only after a successful, non-empty model answer. */
    appendTurn(id, userText, assistantText) {
      const history = conversations.get(id) ?? [];
      history.push({ role: "user", content: userText }, { role: "assistant", content: assistantText });
      conversations.set(id, history);
    },

    /** Forgets one conversation. Returns true when something was removed. */
    delete(id) {
      return conversations.delete(id);
    },

    size() {
      return conversations.size;
    },
  };
}
