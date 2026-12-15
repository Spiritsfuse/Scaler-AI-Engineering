/** Joins the plain text parts of a model reply (string or array of content parts); skips `thought` parts. */
export function contentToText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part && part.type === "text" && !part.thought && typeof part.text === "string")
    .map((part) => part.text)
    .join("");
}

/** Text of an AIMessage-like value (or a bare string), trimmed. */
export function replyText(message) {
  const content = message !== null && typeof message === "object" ? message.content : message;
  return contentToText(content).trim();
}
