import StudyPlan from "../models/StudyPlan.js";
import StudyGoal from "../models/StudyGoal.js";
import { createPlanSchema, updatePlanSchema, parseOrThrow } from "../validation.js";
import { requireObjectId } from "../lib/objectId.js";
import { HttpError, notFound } from "../lib/errors.js";

export async function listPlans(_req, res) {
  res.json(await StudyPlan.find().populate("goalId", "subject").sort({ createdAt: -1 }));
}

export async function getPlan(req, res) {
  const plan = await StudyPlan.findById(requireObjectId(req.params.id, "plan id")).populate("goalId", "subject");
  if (!plan) throw notFound("Plan not found");
  res.json(plan);
}

/** Manual plans only (source "manual"). AI plans are created by POST /api/plans/confirm. */
export async function createPlan(req, res) {
  const { goalId, title, generatedPlan = "", tasks = [] } = parseOrThrow(createPlanSchema, req.body);
  if (!(await StudyGoal.exists({ _id: goalId }))) throw notFound("Goal not found");
  res.status(201).json(await StudyPlan.create({ goalId, title, generatedPlan, tasks, source: "manual" }));
}

export async function updatePlan(req, res) {
  const id = requireObjectId(req.params.id, "plan id");
  const updates = parseOrThrow(updatePlanSchema, req.body);
  const plan = await StudyPlan.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
  if (!plan) throw notFound("Plan not found");
  res.json(plan);
}

export async function deletePlan(req, res) {
  if (!(await StudyPlan.findByIdAndDelete(requireObjectId(req.params.id, "plan id")))) throw notFound("Plan not found");
  res.status(204).end();
}

/** Retired: the old route generated AND saved in one step, so a student could never review the text first. */
export function retiredGenerate(_req, _res) {
  throw new HttpError(410, "POST /api/plans/generate is retired. Use POST /api/plans/preview, then POST /api/plans/confirm.");
}
