import { createHash } from "node:crypto";

/**
 * Deterministic idempotency key of an approved draft: the same goal, the same goal version and the same
 * text always give the same key, so a double click or a replayed request cannot save two plans.
 */
export function draftKey({ goalId, goalVersion, generatedPlan }) {
  return createHash("sha256").update(`${goalId}\n${goalVersion}\n${generatedPlan}`).digest("hex");
}
