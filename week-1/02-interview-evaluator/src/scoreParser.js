export const LABELS = Object.freeze([
  "Score",
  "Verdict",
  "Strengths",
  "Missing concepts",
  "Improved answer",
  "Follow-up",
]);

/**
 * Code-level check of the model's output. Requires all six labels, each at the start
 * of a line and in order, and a Score line that is an integer from 0 to 10.
 * Returns { ok: true, score } or { ok: false, reason }.
 */
export function parseEvaluation(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  let from = 0;
  for (const label of LABELS) {
    const idx = lines.findIndex((line, i) => i >= from && line.startsWith(`${label}:`));
    if (idx === -1) return { ok: false, reason: `missing or out-of-order label "${label}:"` };
    from = idx + 1;
  }

  const scoreLine = lines.find((line) => line.startsWith("Score:"));
  const match = /^Score:\s*(\d{1,2})\s*\/\s*10\s*$/.exec(scoreLine);
  if (!match) return { ok: false, reason: `Score line is not "Score: N/10": ${scoreLine.slice(0, 60)}` };
  const score = Number.parseInt(match[1], 10);
  if (score < 0 || score > 10) return { ok: false, reason: `score ${score} is outside 0-10` };
  return { ok: true, score };
}
