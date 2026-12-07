import { collectSearchEvidence } from "./searchEvidence.js";

export const LINK_REMOVED = "[link removed: not returned by search]";
export const SEARCH_FAILED_NOTE =
  "\n\nNote: the external price search failed, so no online prices could be verified. Store prices above come from our catalogue.";

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING = /[.,;:)\]>"']+$/;

/** Lower-case host, no trailing slash, no fragment; undefined if not a valid URL. */
export function normaliseUrl(raw) {
  try {
    const u = new URL(raw);
    u.hash = "";
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
  } catch {
    return undefined;
  }
}

/** Replaces every URL that tavily_search did not return in THIS request. */
export function stripUnverifiedLinks(text, allowedUrls) {
  const allowed = new Set(allowedUrls.map(normaliseUrl).filter(Boolean));
  let removed = 0;
  const cleaned = text.replace(URL_PATTERN, (match) => {
    const trailing = TRAILING.exec(match)?.[0] ?? "";
    const url = trailing ? match.slice(0, -trailing.length) : match;
    const key = normaliseUrl(url);
    if (key && allowed.has(key)) return match;
    removed += 1;
    return `${LINK_REMOVED}${trailing}`;
  });
  return { text: cleaned, removed };
}

/** Code-level rules applied to the model's final text, after the agent has finished. */
export function applyGuards({ text, toolCalls, logger = console, requestId = "-" }) {
  const evidence = collectSearchEvidence(toolCalls);
  const tag = `[shopping] req#${requestId}`;

  const links = stripUnverifiedLinks(text, evidence.urls);
  logger.info(`${tag} guard: removed ${links.removed} link(s) not returned by search (${evidence.urls.length} allowed)`);
  let final = links.text;

  // External claims must carry the real links: if search succeeded but no retrieved URL survived
  // in the text (e.g. the model wrote "[1]" style citations), append the retrieved sources.
  if (evidence.succeeded > 0) {
    const allowed = new Set(evidence.urls.map(normaliseUrl).filter(Boolean));
    const present = (final.match(URL_PATTERN) ?? []).some((m) => allowed.has(normaliseUrl(m.replace(TRAILING, ""))));
    if (!present) {
      final += `\n\nSources (retrieved by search):\n${evidence.urls.slice(0, 5).map((u) => `- ${u}`).join("\n")}`;
      logger.info(`${tag} guard: appended ${Math.min(5, evidence.urls.length)} retrieved source link(s)`);
    }
  }

  if (evidence.calls > 0 && evidence.succeeded === 0) {
    final += SEARCH_FAILED_NOTE;
    logger.info(`${tag} guard: all ${evidence.calls} tavily_search call(s) failed; appended search-failure note`);
  }
  return { text: final, evidence, removedLinks: links.removed };
}
