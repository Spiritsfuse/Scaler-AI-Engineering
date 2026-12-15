/** Joins plain text parts of string or multi-part message content; thought parts are skipped. */
export function contentToText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part && part.type === "text" && !part.thought && typeof part.text === "string")
    .map((part) => part.text)
    .join("");
}

/** Text of a model reply (AIMessage-like object or bare string), trimmed. */
export function replyText(message) {
  const content = message !== null && typeof message === "object" ? message.content : message;
  return contentToText(content).trim();
}
