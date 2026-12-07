/**
 * Pure helpers that judge search results from the tool output itself.
 *
 * TRAP: TavilySearch does not throw on failure. Its _call catches errors and RETURNS
 * { error: "..." } as ordinary data (also when there are zero results), so "the tool
 * call did not throw" proves nothing. Success = parsable JSON, no `error` key, and a
 * non-empty `results` array.
 */

export const SEARCH_TOOL_NAME = "tavily_search";

function toObject(content) {
  if (content && typeof content === "object" && !Array.isArray(content)) return content;
  if (typeof content !== "string") return null;
  try {
    const parsed = JSON.parse(content);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** @returns {{ok: boolean, urls: string[]}} */
export function analyseSearchResult(content) {
  const data = toObject(content);
  if (!data || data.error || !Array.isArray(data.results) || data.results.length === 0) {
    return { ok: false, urls: [] };
  }
  const urls = data.results
    .map((r) => r?.url)
    .filter((u) => typeof u === "string" && /^https?:\/\//i.test(u.trim()))
    .map((u) => u.trim());
  return { ok: urls.length > 0, urls };
}

/** @returns {{searchCalls: number, successfulSearches: number, urls: Set<string>}} */
export function collectEvidence(toolCalls) {
  const evidence = { searchCalls: 0, successfulSearches: 0, urls: new Set() };
  for (const call of toolCalls ?? []) {
    if (call?.name !== SEARCH_TOOL_NAME) continue;
    evidence.searchCalls += 1;
    if (call.ok === false) continue;
    const { ok, urls } = analyseSearchResult(call.result);
    if (!ok) continue;
    evidence.successfulSearches += 1;
    for (const url of urls) evidence.urls.add(url);
  }
  return evidence;
}
