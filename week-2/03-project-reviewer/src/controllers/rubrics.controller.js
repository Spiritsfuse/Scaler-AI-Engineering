import { Rubric } from "../models/Rubric.js";
import { parseOrThrow, rubricSchema } from "../validation.js";

export async function createRubric(req, res) {
  const data = parseOrThrow(rubricSchema, req.body);
  const rubric = await Rubric.create(data);
  res.status(201).json(rubric);
}

export async function listRubrics(_req, res) {
  res.json(await Rubric.find().sort({ createdAt: -1 }).lean());
}
