import mongoose from "mongoose";
import { Conversation, TITLE_MAX_LENGTH } from "../models/Conversation.js";
import { Message } from "../models/Message.js";
import { toHistoryEntry } from "./history.js";

export const makeTitle = (prompt) => prompt.slice(0, TITLE_MAX_LENGTH);

/**
 * Creates the conversation on its first successful turn and keeps the original title afterwards:
 * title and createdAt are written only on insert; updatedAt moves on every turn.
 */
export function touchConversation(conversationId, firstPrompt, now) {
  return Conversation.updateOne(
    { _id: conversationId },
    { $setOnInsert: { title: makeTitle(firstPrompt), createdAt: now }, $set: { updatedAt: now } },
    { upsert: true, timestamps: false }
  );
}

/**
 * Builds the user/assistant pair so the order is deterministic even if clocks tie:
 * the user message gets the smaller ObjectId (generated first) and an earlier-or-equal createdAt.
 */
export function buildTurnMessages(conversationId, prompt, answer, now) {
  const userId = new mongoose.Types.ObjectId();
  const assistantId = new mongoose.Types.ObjectId();
  return [
    { _id: userId, conversationId, role: "user", content: prompt, createdAt: now, updatedAt: now },
    { _id: assistantId, conversationId, role: "assistant", content: answer, createdAt: new Date(now.getTime() + 1), updatedAt: new Date(now.getTime() + 1) },
  ];
}

/**
 * Persists one successful turn. NOT atomic (a standalone mongod has no transactions):
 * 1) upsert metadata, 2) insertMany([user, assistant], ordered). A failure in between leaves a
 * conversation with zero or only the user message; see README "What if a write fails midway".
 */
export async function recordTurn(conversationId, prompt, answer, now = new Date()) {
  await touchConversation(conversationId, prompt, now);
  await Message.insertMany(buildTurnMessages(conversationId, prompt, answer, now), { ordered: true });
}

/** `[{ id, title, updatedAt }]`, most recently updated first. */
export async function listConversations() {
  const docs = await Conversation.find().sort({ updatedAt: -1, _id: 1 }).select("title updatedAt").lean();
  return docs.map((d) => ({ id: d._id, title: d.title, updatedAt: d.updatedAt }));
}

/** Returns the ordered `{role, content}` list, or `null` when the conversation does not exist. */
export async function findConversationMessages(conversationId) {
  if (!(await Conversation.exists({ _id: conversationId }))) return null;
  const docs = await Message.find({ conversationId }).sort({ createdAt: 1, _id: 1 }).select("role content").lean();
  return docs.map(toHistoryEntry);
}
