import { z } from "zod";

export const DIFFICULTIES = Object.freeze(["beginner", "intermediate", "advanced"]);

/** A required, trimmed, non-blank string with readable error messages. */
function requiredText(field, maxLength) {
  return z
    .string({
      error: (issue) =>
        issue.input === undefined ? `${field} is required` : `${field} must be a string`,
    })
    .trim()
    .min(1, `${field} must not be empty`)
    .max(maxLength, `${field} must be at most ${maxLength} characters`);
}

export const evaluateSchema = z.object(
  {
    topic: requiredText("topic", 100),
    difficulty: requiredText("difficulty", 30)
      .toLowerCase()
      .pipe(z.enum(DIFFICULTIES, { error: `difficulty must be one of: ${DIFFICULTIES.join(", ")}` })),
    question: requiredText("question", 1000),
    candidateAnswer: requiredText("candidateAnswer", 5000),
    // Bonus: optional; when present it must be a non-blank string (never defaulted).
    referenceAnswer: requiredText("referenceAnswer", 5000).optional(),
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
