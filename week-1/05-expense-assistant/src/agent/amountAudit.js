const AMOUNT_RE = /(?:INR|₹|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/gi;
const NUMBER_RE = /[0-9][0-9,]*(?:\.[0-9]+)?/g;

const parse = (raw) => Number.parseFloat(raw.replace(/,/g, ""));

/** Every INR / Rs / rupee-sign amount found in `text`, as numbers. */
export function extractAmounts(text) {
  return [...String(text ?? "").matchAll(AMOUNT_RE)].map((m) => parse(m[1])).filter(Number.isFinite);
}

function numbersIn(texts) {
  const set = new Set();
  for (const t of texts) for (const m of String(t ?? "").matchAll(NUMBER_RE)) set.add(parse(m[0]));
  return set;
}

/**
 * Returns the amounts in `answer` that appear neither in this request's tool results nor in the
 * user's prompt. Pure check: it never changes the answer text.
 */
export function findUnverifiedAmounts({ answer, toolResults = [], prompt = "" }) {
  const allowed = numbersIn([...toolResults, prompt]);
  return extractAmounts(answer).filter((n) => !allowed.has(n));
}

/** Logs a warning for each unverified amount; returns the list. */
export function auditAmounts({ answer, toolCalls = [], prompt, logger = console, requestId = "-" }) {
  const results = toolCalls.map((c) => (typeof c.result === "string" ? c.result : JSON.stringify(c.result ?? "")));
  const unverified = findUnverifiedAmounts({ answer, toolResults: results, prompt });
  for (const n of unverified) {
    logger.warn(`[expenses] req#${requestId} WARN unverified amount ${n} in answer (not in tool results or prompt)`);
  }
  return unverified;
}
