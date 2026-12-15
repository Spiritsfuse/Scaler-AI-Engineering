/**
 * Pure calendar logic for the study planner. No I/O, no hidden clock: "today" is always a parameter,
 * so tests are deterministic and the same function is used on preview and on confirm.
 */
export const MAX_PLAN_DAYS = 30;
const MS_PER_DAY = 86_400_000;

export class PlanningWindowError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PlanningWindowError";
    this.code = code;
  }
}

/** UTC midnight (as epoch ms) of the calendar day containing `value`. */
export function utcDayStart(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new PlanningWindowError("INVALID_DATE", "Invalid date");
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** Inclusive UTC calendar days from `today` to `deadline`: same day = 1, tomorrow = 2. Can be <= 0. */
export function inclusiveUtcDays(deadline, today) {
  return (utcDayStart(deadline) - utcDayStart(today)) / MS_PER_DAY + 1;
}

/** Rounds to 2 decimals so 1.5 h x 5 days = 7.5 and float noise never leaks into the prompt. */
export const roundHours = (hours) => Math.round(hours * 100) / 100;

/**
 * Validates the deadline against the planning rules and returns the time budget.
 * @returns {{ days: number, availableHours: number }}
 * @throws {PlanningWindowError} PAST_DEADLINE or TOO_LONG
 */
export function computePlanningWindow({ deadline, hoursPerDay, today }) {
  const days = inclusiveUtcDays(deadline, today);
  if (days <= 0) {
    throw new PlanningWindowError("PAST_DEADLINE", "The study goal deadline has already passed. Update the goal's deadline first.");
  }
  if (days > MAX_PLAN_DAYS) {
    throw new PlanningWindowError(
      "TOO_LONG",
      `AI plans support at most ${MAX_PLAN_DAYS} days; this goal spans ${days} days. Choose a nearer deadline.`
    );
  }
  return { days, availableHours: roundHours(days * hoursPerDay) };
}

/** "2026-12-15" style date of the UTC day `offset` days after `start`. */
export function utcDateLabel(start, offset = 0) {
  return new Date(utcDayStart(start) + offset * MS_PER_DAY).toISOString().slice(0, 10);
}
