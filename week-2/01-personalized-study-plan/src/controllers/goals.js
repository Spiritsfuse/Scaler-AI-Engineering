import StudyGoal from "../models/StudyGoal.js";
import StudyPlan from "../models/StudyPlan.js";
import { createGoalSchema, updateGoalSchema, parseOrThrow } from "../validation.js";
import { requireObjectId } from "../lib/objectId.js";
import { notFound, conflict } from "../lib/errors.js";

export async function listGoals(_req, res) {
  res.json(await StudyGoal.find().sort({ createdAt: -1 }));
}

export async function createGoal(req, res) {
  const data = parseOrThrow(createGoalSchema, req.body);
  res.status(201).json(await StudyGoal.create(data));
}

export async function updateGoal(req, res) {
  const id = requireObjectId(req.params.id, "goal id");
  const data = parseOrThrow(updateGoalSchema, req.body);
  const goal = await StudyGoal.findByIdAndUpdate(id, data, { new: true, runValidators: true });
  if (!goal) throw notFound("Goal not found");
  res.json(goal);
}

export async function deleteGoal(req, res) {
  const id = requireObjectId(req.params.id, "goal id");
  if (await StudyPlan.exists({ goalId: id })) throw conflict("Delete associated plans first");
  if (!(await StudyGoal.findByIdAndDelete(id))) throw notFound("Goal not found");
  res.status(204).end();
}
