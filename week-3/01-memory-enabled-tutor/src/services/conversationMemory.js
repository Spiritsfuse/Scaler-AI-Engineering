import { assistantMessage, userMessage } from "../prompts/tutorPrompt.js";

/**
 * STAGE 3 (production): Map keyed by conversation ID. Process memory only: lost on restart,
 * not shared between replicas, unbounded per conversation. IDs partition data; they do not authenticate.
 * Every instance owns its own Map (no module-level state).
 */
export function createConversationMemory() {
  const conversations = new Map();

  return {
    name: "map",
    /** A COPY of the history (oldest first). Unseen IDs give []; nothing is created by reading. */
    history: (id) => [...(conversations.get(id) ?? [])],
    /** Appends one user/assistant pair. Called only after a successful, non-empty answer. */
    remember(id, prompt, answer) {
      const existing = conversations.get(id) ?? [];
      conversations.set(id, [...existing, userMessage(prompt), assistantMessage(answer)]);
    },
    /** Removes one conversation. Returns false for an unknown id (callers treat that as success). */
    clear: (id) => conversations.delete(id),
    has: (id) => conversations.has(id),
    size: () => conversations.size,
  };
}
