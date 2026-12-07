/**
 * Returns the text of the agent's final answer: the last AI message that does not
 * request more tool calls. Thought/reasoning parts and tool messages are ignored.
 */
export function extractFinalText(messages) {
  if (!Array.isArray(messages)) return "";

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    const type = typeof message?.getType === "function" ? message.getType() : message?.type;
    if (type !== "ai") continue;
    if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) return "";
    return contentToText(message.content).trim();
  }
  return "";
}

/** Joins plain text parts of string or multi-part message content. */
export function contentToText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part && part.type === "text" && !part.thought && typeof part.text === "string")
    .map((part) => part.text)
    .join("");
}
