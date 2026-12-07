import { z } from "zod";

const requiredText = (field, max) =>
  z
    .string({
      error: (issue) => (issue.input === undefined ? `${field} is required` : `${field} must be a string`),
    })
    .trim()
    .min(1, `${field} must not be empty`)
    .max(max, `${field} must be at most ${max} characters`);

export const DEFAULT_WEEKS = 4;

export const analyzeSchema = z.object(
  {
    targetRole: requiredText("targetRole", 100),
    experienceLevel: requiredText("experienceLevel", 50),
    location: requiredText("location", 100),
    currentSkills: z
      .array(requiredText("currentSkills item", 60), {
        error: (issue) =>
          issue.input === undefined ? "currentSkills is required" : "currentSkills must be an array of strings",
      })
      .max(30, "currentSkills must contain at most 30 items"),
    weeksAvailable: z
      .number({ error: "weeksAvailable must be an integer between 1 and 12" })
      .int("weeksAvailable must be an integer between 1 and 12")
      .min(1, "weeksAvailable must be an integer between 1 and 12")
      .max(12, "weeksAvailable must be an integer between 1 and 12")
      .optional(),
  },
  { error: "Request body must be a JSON object" }
);

/** Converts a ZodError into a client-friendly 400 payload. */
export function toValidationError(zodError) {
  return {
    error: "Invalid request",
    details: zodError.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join(".") : "body",
      message: issue.message,
    })),
  };
}
