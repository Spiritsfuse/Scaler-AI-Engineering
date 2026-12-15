import { FEEDBACK_LABELS } from "../prompts/evaluatorPrompt.js";

/** True when every label starts a line, in the required order, each with some text. */
export function hasRequiredSections(text) {
  let from = 0;
  for (const label of FEEDBACK_LABELS) {
    const match = new RegExp(`^${label}:[ \\t]*\\S`, "mi").exec(text.slice(from));
    if (!match) return false;
    from += match.index + match[0].length;
  }
  return true;
}
