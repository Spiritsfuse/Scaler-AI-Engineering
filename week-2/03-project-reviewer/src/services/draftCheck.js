/**
 * Cheap, deterministic post-checks on a draft. They never block a draft (regexes have false positives and the
 * instructor reviews every draft anyway); they attach advisory warnings that the dashboard shows next to it.
 * Limits: they catch common phrasings only, not every way a model could mislead.
 */

const NUMERIC_GRADE = [
  /\b\d+(?:\.\d+)?\s*\/\s*(?:5|10|20|25|50|100)\b/,
  /\b(?:score|grade|mark|marks|rating)\s*(?:of|is|:|=)?\s*\d/i,
  /\b\d{1,3}\s*(?:%|percent)\s*(?:score|grade|mark)/i,
  /\b[Gg]rade\s*(?:of|is|:)?\s*[A-F][+-]?(?![A-Za-z0-9])/,
];

const EXECUTION_CLAIM = [
  /\b(?:I|we)\s+(?:have\s+|also\s+|then\s+)?(?:ran|run|executed|tested|cloned|compiled|checked out|inspected|opened|browsed|visited)\b/i,
  /\b(?:after|when|upon)\s+(?:I\s+)?(?:running|executing|cloning)\b/i,
  /\bin\s+my\s+(?:testing|test run|execution)\b/i,
  /\b(?:I|we)\s+(?:have\s+)?(?:reviewed|looked at|read)\s+the\s+(?:repo|repository|full code|entire code|codebase)\b/i,
];

const matchesAny = (patterns, text) => patterns.some((pattern) => pattern.test(text));

const normalise = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Criteria whose exact name never appears in the draft. */
function missingCriteria(draft, criteria) {
  const haystack = normalise(draft);
  return criteria.filter((c) => !haystack.includes(normalise(c.name))).map((c) => c.name);
}

/** @returns {string[]} human-readable warnings (empty when nothing was flagged) */
export function checkDraft(draft, criteria) {
  const warnings = [];
  if (matchesAny(NUMERIC_GRADE, draft)) {
    warnings.push("The draft appears to contain a numeric grade or score. Drafts must not grade; check before approving.");
  }
  if (matchesAny(EXECUTION_CLAIM, draft)) {
    warnings.push("The draft appears to claim it ran code, ran tests or inspected a repository, which the model cannot do. Check before approving.");
  }
  for (const name of missingCriteria(draft, criteria)) {
    warnings.push(`The draft does not appear to address the criterion "${name}".`);
  }
  return warnings;
}
