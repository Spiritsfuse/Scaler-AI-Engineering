/** Code-level rules applied to the agent's output. The prompt asks; this file enforces. */

export const SEARCH_UNAVAILABLE_MESSAGE =
  "Market research is unavailable: the web search failed or returned no results, so no roadmap was generated. Please try again later.";
export const REMOVED_LINK = "[link removed: not returned by search]";

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING = /[.,;:)\]>"']+$/;

/** Lower-case host, no fragment, no trailing slash. */
export function normaliseUrl(url) {
  try {
    const u = new URL(url);
    u.hash = "";
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.protocol}//${u.host}${path}${u.search}`; // URL already lower-cases the host
  } catch {
    return url.replace(/#.*$/, "").replace(/\/+$/, "");
  }
}

function normalisedSet(urls) {
  return new Set([...urls].map(normaliseUrl));
}

/** Rule 2: replace every URL that search did not return. */
export function stripUnretrievedUrls(text, evidenceUrls) {
  const allowed = normalisedSet(evidenceUrls);
  let removed = 0;
  const cleaned = text.replace(URL_PATTERN, (match) => {
    const trailing = match.match(TRAILING)?.[0] ?? "";
    const url = trailing ? match.slice(0, -trailing.length) : match;
    if (allowed.has(normaliseUrl(url))) return match;
    removed += 1;
    return REMOVED_LINK + trailing;
  });
  return { text: cleaned, removed };
}

/** Rule 3: make sure at least one retrieved URL appears in the text. */
export function ensureSources(text, evidenceUrls, limit = 5) {
  const allowed = normalisedSet(evidenceUrls);
  const found = (text.match(URL_PATTERN) ?? []).some((m) => allowed.has(normaliseUrl(m.replace(TRAILING, ""))));
  if (found || evidenceUrls.size === 0) return { text, appended: false };
  const list = [...evidenceUrls].slice(0, limit).map((u) => `- ${u}`).join("\n");
  return { text: `${text}\n\nSources (retrieved by search):\n${list}`, appended: true };
}

/**
 * Applies all rules. Returns { ok:false, reason } when no roadmap may be returned,
 * otherwise { ok:true, text, removed, appended }.
 */
export function applyGuards(text, evidence) {
  if (evidence.successfulSearches === 0) {
    return {
      ok: false,
      reason:
        evidence.searchCalls === 0
          ? "the agent never called tavily_search"
          : `all ${evidence.searchCalls} search call(s) failed or returned no results`,
    };
  }
  const stripped = stripUnretrievedUrls(text, evidence.urls);
  const withSources = ensureSources(stripped.text, evidence.urls);
  return { ok: true, text: withSources.text, removed: stripped.removed, appended: withSources.appended };
}

/** Rule 4: the roadmap must contain an entry for every week 1..weeks (checked in code, not trusted to the model). */
export function missingRoadmapWeeks(text, weeks) {
  const missing = [];
  for (let w = 1; w <= weeks; w += 1) {
    if (!new RegExp(`\\bWeek ${w}\\b`).test(text)) missing.push(w);
  }
  return missing;
}
