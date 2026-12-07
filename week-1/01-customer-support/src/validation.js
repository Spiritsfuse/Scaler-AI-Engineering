import { z } from "zod";

export const TONES = Object.freeze(["professional", "friendly", "apologetic"]);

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

export const supportReplySchema = z.object(
  {
    customerName: requiredText("customerName", 100),
    complaint: requiredText("complaint", 2000),
    tone: requiredText("tone", 20)
      .toLowerCase()
      .pipe(z.enum(TONES, { error: `tone must be one of: ${TONES.join(", ")}` })),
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
