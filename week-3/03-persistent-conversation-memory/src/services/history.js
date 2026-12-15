import { Message } from "../models/Message.js";
import { buildMessages } from "../prompts/tutor.js";

/** Chronological order; _id breaks ties between messages that share a createdAt. */
export const HISTORY_SORT = Object.freeze({ createdAt: 1, _id: 1 });

/** Drops everything except what the model needs: `{ role, content }`. */
export function toHistoryEntry(doc) {
  return { role: doc.role, content: doc.content };
}

/**
 * Reads the stored messages of ONE conversation as plain objects (no Mongoose documents),
 * projected to role + content, oldest first. This is the exact list passed to the model.
 */
export async function fetchHistory(conversationId) {
  const docs = await Message.find({ conversationId }).sort(HISTORY_SORT).select("role content").lean();
  return docs.map(toHistoryEntry);
}

/**
 * Shows each step of the transformation for one conversation, for documentation and debugging:
 * raw lean documents -> `{role, content}` entries -> the messages the model would receive.
 */
export async function inspectHistory(conversationId, nextPrompt = "<next prompt>") {
  const rawDocuments = await Message.find({ conversationId }).sort(HISTORY_SORT).lean();
  const entries = rawDocuments.map(toHistoryEntry);
  const modelMessages = buildMessages(entries, nextPrompt).map((m) => ({ type: m.getType(), content: m.content }));
  return { rawDocuments, entries, modelMessages };
}
