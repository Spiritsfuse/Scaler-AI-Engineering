/** Joins plain text parts of string or multi-part message content; skips Gemini `thought` parts. */
export function contentToText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part && part.type === "text" && !part.thought && typeof part.text === "string")
    .map((part) => part.text)
    .join("");
}
