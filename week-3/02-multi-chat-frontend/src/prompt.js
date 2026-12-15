import { SystemMessage, HumanMessage, AIMessage } from "@langchain/core/messages";

export const SYSTEM_PROMPT = [
  "You are a concise coding tutor for interview preparation, React and JavaScript.",
  "Answer in plain text, in at most about 120 words.",
  "The only memory you have is the earlier messages of THIS conversation that are supplied to you.",
  "If the student refers to something that is not in those messages, say that you have no record of it in this conversation; do not guess.",
].join("\n");

const toMessage = ({ role, content }) => (role === "assistant" ? new AIMessage(content) : new HumanMessage(content));

/**
 * Message order for one model call: system prompt, then the stored history (oldest first),
 * then the current prompt exactly once. The system prompt is never part of stored history.
 */
export function buildMessages(history, prompt) {
  return [new SystemMessage(SYSTEM_PROMPT), ...history.map(toMessage), new HumanMessage(prompt)];
}
