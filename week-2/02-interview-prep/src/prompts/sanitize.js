/** Delimiter tags we use around untrusted text. */
export const DATA_TAGS = Object.freeze(["interview_profile", "question", "candidate_answer"]);

const TAG_PATTERN = new RegExp(`<(/?)(${DATA_TAGS.join("|")})\\b`, "gi");

/** Stops untrusted text from closing or forging our delimiter tags. */
export const neutraliseTags = (text) => String(text).replace(TAG_PATTERN, "[$1$2");

/** Wraps untrusted text in a delimited data block. */
export const dataBlock = (tag, text) => `<${tag}>\n${neutraliseTags(text)}\n</${tag}>`;
