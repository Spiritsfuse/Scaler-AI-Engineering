/** Tag names we use as delimiters around untrusted text. */
export const DATA_TAGS = Object.freeze(["project_name", "submission_summary", "code_excerpt"]);

const TAG_PATTERN = new RegExp(`<(\\/?)(${DATA_TAGS.join("|")})\\b`, "gi");

/** Stops untrusted text from closing or forging our delimiter tags. */
export function neutraliseTags(text) {
  return String(text).replace(TAG_PATTERN, "[$1$2");
}
