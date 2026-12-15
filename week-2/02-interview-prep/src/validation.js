import { z } from "zod";

export const EXPERIENCE_LEVELS = Object.freeze(["Beginner", "Intermediate", "Advanced"]);
export const RUBRICS = Object.freeze(["conceptual", "coding"]);
export const MAX_TOPICS = 10;

/** A required, trimmed, non-blank string with readable error messages. */
function requiredText(field, maxLength) {
  return z
    .string({ error: (issue) => (issue.input === undefined ? `${field} is required` : `${field} must be a string`) })
    .trim()
    .min(1, `${field} must not be empty`)
    .max(maxLength, `${field} must be at most ${maxLength} characters`);
}

/** 24 hex characters; stricter than mongoose.isValidObjectId (which accepts any 12-char string). */
export const objectIdSchema = (field) =>
  z
    .string({ error: (issue) => (issue.input === undefined ? `${field} is required` : `${field} must be a string`) })
    .regex(/^[0-9a-fA-F]{24}$/, `${field} must be a valid ObjectId`);

const body = { error: "Request body must be a JSON object" };

export const profileSchema = z.object(
  {
    role: requiredText("role", 100),
    experienceLevel: z.enum(EXPERIENCE_LEVELS, {
      error: `experienceLevel must be one of: ${EXPERIENCE_LEVELS.join(", ")}`,
    }),
    topics: z
      .array(requiredText("topics item", 60), { error: "topics must be an array of strings" })
      .min(1, "topics must contain at least one topic")
      .max(MAX_TOPICS, `topics must contain at most ${MAX_TOPICS} topics`),
  },
  body
);

export const generateSchema = z.object(
  {
    profileId: objectIdSchema("profileId"),
    questionCount: z
      .number({ error: "questionCount must be a number" })
      .int("questionCount must be an integer")
      .min(1, "questionCount must be between 1 and 10")
      .max(10, "questionCount must be between 1 and 10"),
  },
  body
);

export const reviewSchema = z.object(
  {
    profileId: objectIdSchema("profileId"),
    question: requiredText("question", 1000),
    answer: requiredText("answer", 5000),
    rubric: z.enum(RUBRICS, { error: `rubric must be one of: ${RUBRICS.join(", ")}` }).default("conceptual"),
  },
  body
);

export const idParamSchema = z.object({ id: objectIdSchema("id") });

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
