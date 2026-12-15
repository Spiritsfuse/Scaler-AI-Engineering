import { z } from "zod";
import { badRequest } from "./lib/errors.js";
import { isObjectId } from "./lib/objectId.js";

export const PROFICIENCIES = Object.freeze(["Beginner", "Intermediate", "Advanced"]);
export const STATUSES = Object.freeze(["active", "completed"]);
export const MAX_PLAN_CHARS = 50_000; // same limit as the StudyPlan model

const requiredError = (field) => (issue) => (issue.input === undefined ? `${field} is required` : `${field} must be a string`);

const objectId = (field) =>
  z.string({ error: requiredError(field) }).refine(isObjectId, `${field} must be a valid 24-character id`);

const text = (field, max) =>
  z.string({ error: requiredError(field) }).trim().min(1, `${field} must not be empty`).max(max, `${field} must be at most ${max} characters`);

/** "2026-12-19" or a full ISO string; stored as a Date. Date-only strings are UTC midnight. */
const dateField = (field) =>
  z
    .string({ error: requiredError(field) })
    .refine((v) => !Number.isNaN(Date.parse(v)), `${field} must be a valid date`)
    .transform((v) => new Date(v));

const goalFields = {
  subject: text("subject", 120),
  topics: z
    .array(text("topic", 200), { error: "topics must be an array of strings" })
    .min(1, "topics must contain at least one topic")
    .max(30, "topics must contain at most 30 topics"),
  deadline: dateField("deadline"),
  hoursPerDay: z
    .number({ error: "hoursPerDay must be a number" })
    .min(0.5, "hoursPerDay must be at least 0.5")
    .max(24, "hoursPerDay must be at most 24"),
  proficiency: z.enum(PROFICIENCIES, { error: `proficiency must be one of: ${PROFICIENCIES.join(", ")}` }),
  status: z.enum(STATUSES, { error: `status must be one of: ${STATUSES.join(", ")}` }),
};

export const createGoalSchema = z.object(
  { ...goalFields, proficiency: goalFields.proficiency.optional(), status: goalFields.status.optional() },
  { error: "Request body must be a JSON object" }
);

export const updateGoalSchema = z
  .object(
    Object.fromEntries(Object.entries(goalFields).map(([key, schema]) => [key, schema.optional()])),
    { error: "Request body must be a JSON object" }
  )
  .refine((body) => Object.keys(body).length > 0, "At least one goal field is required");

const taskSchema = z.object({
  _id: objectId("task _id").optional(),
  title: text("task title", 500),
  completed: z.boolean({ error: "task completed must be a boolean" }).optional(),
});

const planFields = {
  title: text("title", 120),
  generatedPlan: z.string({ error: requiredError("generatedPlan") }).max(MAX_PLAN_CHARS, `generatedPlan must be at most ${MAX_PLAN_CHARS} characters`),
  tasks: z.array(taskSchema, { error: "tasks must be an array" }).max(200, "tasks must contain at most 200 items"),
};

export const createPlanSchema = z.object(
  { goalId: objectId("goalId"), title: planFields.title, generatedPlan: planFields.generatedPlan.optional(), tasks: planFields.tasks.optional() },
  { error: "Request body must be a JSON object" }
);

export const updatePlanSchema = z
  .object(
    Object.fromEntries(Object.entries(planFields).map(([key, schema]) => [key, schema.optional()])),
    { error: "Request body must be a JSON object" }
  )
  .refine((body) => Object.keys(body).length > 0, "At least one plan field is required");

export const previewSchema = z.object({ goalId: objectId("goalId") }, { error: "Request body must be a JSON object" });

export const confirmSchema = z.object(
  {
    goalId: objectId("goalId"),
    goalVersion: z
      .string({ error: requiredError("goalVersion") })
      .refine((v) => !Number.isNaN(Date.parse(v)), "goalVersion must be the ISO date returned by the preview"),
    // Not trimmed: the approved text is stored exactly as the student approved it, but must contain something.
    generatedPlan: z
      .string({ error: requiredError("generatedPlan") })
      .refine((v) => v.trim().length > 0, "generatedPlan must not be blank")
      .refine((v) => v.length <= MAX_PLAN_CHARS, `generatedPlan must be at most ${MAX_PLAN_CHARS} characters`),
  },
  { error: "Request body must be a JSON object" }
);

export const chatSchema = z.object({ prompt: text("prompt", 4000) }, { error: "Request body must be a JSON object" });

/** Parses `data` with `schema` or throws a 400 HttpError listing every problem. */
export function parseOrThrow(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  throw badRequest(
    "Invalid request",
    result.error.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join(".") : "body",
      message: issue.message,
    }))
  );
}
