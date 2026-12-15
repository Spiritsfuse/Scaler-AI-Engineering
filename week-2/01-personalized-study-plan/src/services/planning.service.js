import StudyGoal from "../models/StudyGoal.js";
import StudyPlan from "../models/StudyPlan.js";
import { generateStudyPlan } from "./planner.service.js";
import { computePlanningWindow, PlanningWindowError } from "../lib/planningWindow.js";
import { draftKey } from "../lib/draftKey.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";

const DUPLICATE_KEY = 11000;

async function loadGoal(goalId) {
  const goal = await StudyGoal.findById(goalId);
  if (!goal) throw notFound("Study goal not found");
  return goal;
}

/** Deadline rules computed in code from the stored goal; client-supplied hours/deadlines are never read. */
function windowFor(goal, today) {
  try {
    return computePlanningWindow({ deadline: goal.deadline, hoursPerDay: goal.hoursPerDay, today });
  } catch (err) {
    if (err instanceof PlanningWindowError) throw badRequest(err.message);
    throw err;
  }
}

/** The goal's version is its updatedAt: any edit changes it. */
const versionOf = (goal) => goal.updatedAt.toISOString();

const sameInstant = (isoA, isoB) => Date.parse(isoA) === Date.parse(isoB);

/**
 * Preview/regenerate and confirm. `now` is injected so the calendar rules are testable.
 * @param {{ model: { invoke: Function }, now: () => Date, logger: Console }} deps
 */
export function createPlanningService({ model, now, logger }) {
  /** Preview: reads the goal, calls the model, writes NOTHING. */
  async function preview(goalId) {
    const goal = await loadGoal(goalId);
    const today = now();
    const window = windowFor(goal, today); // 400 here means the model is never called
    const generatedPlan = await generateStudyPlan({ model, goal, window, today, logger });
    return {
      goalId: String(goal._id),
      days: window.days,
      availableHours: window.availableHours,
      goalVersion: versionOf(goal),
      generatedPlan,
    };
  }

  async function findByKey(key) {
    return StudyPlan.findOne({ draftKey: key });
  }

  /** Writes the approved draft. Duplicate confirmation returns the already saved plan instead. */
  async function saveDraft(goal, generatedPlan) {
    const key = draftKey({ goalId: String(goal._id), goalVersion: versionOf(goal), generatedPlan });
    const existing = await findByKey(key);
    if (existing) return { plan: existing, replayed: true };
    try {
      const plan = await StudyPlan.create({
        goalId: goal._id,
        title: `AI Study Plan: ${goal.subject}`.slice(0, 120),
        generatedPlan,
        source: "ai",
        tasks: [],
        draftKey: key,
      });
      return { plan, replayed: false };
    } catch (err) {
      if (err?.code !== DUPLICATE_KEY) throw err;
      return { plan: await findByKey(key), replayed: true }; // lost a race with an identical confirm
    }
  }

  /** Confirm: no model call. Revalidates the goal, the version and the date, then saves once. */
  async function confirm({ goalId, goalVersion, generatedPlan }) {
    const goal = await loadGoal(goalId);
    if (!sameInstant(goalVersion, versionOf(goal))) {
      throw conflict("The study goal was edited after this preview. Request a new preview before saving.");
    }
    windowFor(goal, now());
    return saveDraft(goal, generatedPlan);
  }

  return { preview, confirm };
}
