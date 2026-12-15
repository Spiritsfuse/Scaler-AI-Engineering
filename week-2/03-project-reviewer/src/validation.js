import { z } from "zod";
import { badRequest } from "./errors.js";

export const LIMITS = Object.freeze({
  title: 120,
  criteriaMax: 10,
  criterionName: 80,
  criterionDescription: 500,
  instructions: 2000,
  projectName: 120,
  summary: 3000,
  codeExcerpt: 6000,
  finalFeedback: 5000,
});

/** A required, trimmed, non-blank string with readable error messages. */
function requiredText(field, maxLength) {
  return z
    .string({ error: (issue) => (issue.input === undefined ? `${field} is required` : `${field} must be a string`) })
    .trim()
    .min(1, `${field} must not be empty`)
    .max(maxLength, `${field} must be at most ${maxLength} characters`);
}

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const objectIdSchema = (field) =>
  z.string({ error: `${field} must be a string` }).regex(OBJECT_ID, `${field} must be a valid id`);

const criterionSchema = z.object(
  {
    name: requiredText("criteria.name", LIMITS.criterionName),
    description: requiredText("criteria.description", LIMITS.criterionDescription),
  },
  { error: "each criterion must be an object with name and description" }
);

export const rubricSchema = z.object(
  {
    title: requiredText("title", LIMITS.title),
    criteria: z
      .array(criterionSchema, { error: "criteria is required and must be an array" })
      .min(1, "criteria must contain at least one criterion")
      .max(LIMITS.criteriaMax, `criteria must contain at most ${LIMITS.criteriaMax} criteria`),
    assignmentInstructions: requiredText("assignmentInstructions", LIMITS.instructions),
  },
  { error: "Request body must be a JSON object" }
);

export const submissionSchema = z.object(
  {
    rubricId: objectIdSchema("rubricId"),
    projectName: requiredText("projectName", LIMITS.projectName),
    summary: requiredText("summary", LIMITS.summary),
    // Optional: omitted, null or blank means "summary only" and is stored as an empty string.
    codeExcerpt: z
      .string({ error: "codeExcerpt must be a string" })
      .max(LIMITS.codeExcerpt, `codeExcerpt must be at most ${LIMITS.codeExcerpt} characters`)
      .nullish(),
  },
  { error: "Request body must be a JSON object" }
);

export const approvalSchema = z.object(
  { finalFeedback: requiredText("finalFeedback", LIMITS.finalFeedback) },
  { error: "Request body must be a JSON object" }
);

const toDetails = (zodError) =>
  zodError.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : "body",
    message: issue.message,
  }));

/** Parses `data` with `schema` or throws a 400 HttpError with per-field details. */
export function parseOrThrow(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) throw badRequest("Invalid request", toDetails(result.error));
  return result.data;
}

/** Validates a path id (24 hex characters) or throws a 400. */
export function parseId(value, field = "id") {
  return parseOrThrow(objectIdSchema(field), value);
}
