import { Rubric } from "../models/Rubric.js";
import { Submission } from "../models/Submission.js";
import { notFound } from "../errors.js";
import { parseOrThrow, submissionSchema } from "../validation.js";

export async function createSubmission(req, res) {
  const { codeExcerpt, ...data } = parseOrThrow(submissionSchema, req.body);
  if (!(await Rubric.exists({ _id: data.rubricId }))) throw notFound("Rubric");
  const submission = await Submission.create({ ...data, codeExcerpt: codeExcerpt?.trim() ?? "" });
  res.status(201).json(submission);
}

export async function listSubmissions(_req, res) {
  res.json(await Submission.find().sort({ createdAt: -1 }).lean());
}
