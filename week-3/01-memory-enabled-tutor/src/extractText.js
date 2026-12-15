/** Joins the plain text parts of string or multi-part message content. Thought parts are skipped. */
export function contentToText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part && part.type === "text" && !part.thought && typeof part.text === "string")
    .map((part) => part.text)
    .join("");
}

/** Text of a model reply (an AIMessage-like object or a bare string), trimmed. */
export function replyToText(reply) {
  const content = reply !== null && typeof reply === "object" ? reply.content : reply;
  return contentToText(content).trim();
}
