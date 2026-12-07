const SEARCH_TOOL = "tavily_search";

/**
 * KNOWN TRAP: Tavily reports failures (and empty results) as DATA - a JSON body with an `error`
 * field - instead of throwing. So each search call is judged from its ToolMessage content:
 * success = parseable, no `error`, non-empty `results`.
 * Returns { calls, succeeded, failed, urls } for tavily_search calls only.
 */
export function collectSearchEvidence(toolCalls) {
  const searchCalls = (toolCalls ?? []).filter((c) => c.name === SEARCH_TOOL);
  const urls = [];
  let succeeded = 0;

  for (const call of searchCalls) {
    const data = parseContent(call.result);
    const results = Array.isArray(data?.results) ? data.results : [];
    if (call.ok && data && typeof data === "object" && !data.error && results.length > 0) {
      succeeded += 1;
      for (const r of results) if (typeof r?.url === "string") urls.push(r.url);
    }
  }
  return { calls: searchCalls.length, succeeded, failed: searchCalls.length - succeeded, urls };
}

function parseContent(content) {
  if (content && typeof content === "object" && !Array.isArray(content)) return content;
  const text = Array.isArray(content)
    ? content.map((p) => (typeof p === "string" ? p : p?.text ?? "")).join("")
    : content;
  if (typeof text !== "string") return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
