import { z } from "zod";

export const MAX_PROMPT_LENGTH = 4000;

/** A required string with readable error messages. */
function requiredString(field) {
  return z.string({
    error: (issue) => (issue.input === undefined ? `${field} is required` : `${field} must be a string`),
  });
}

/** 1-100 letters, digits, hyphens or underscores. Not trimmed: " chat" is invalid, never silently fixed. */
export const conversationIdSchema = requiredString("conversationId")
  .min(1, "conversationId must not be empty")
  .max(100, "conversationId must be at most 100 characters")
  .regex(/^[A-Za-z0-9_-]+$/, "conversationId may only contain letters, digits, hyphens and underscores");

export const chatSchema = z.object(
  {
    conversationId: conversationIdSchema,
    prompt: requiredString("prompt")
      .trim()
      .min(1, "prompt must not be empty")
      .max(MAX_PROMPT_LENGTH, `prompt must be at most ${MAX_PROMPT_LENGTH} characters`),
  },
  { error: "Request body must be a JSON object" }
);

export const idParamSchema = z.object({ id: conversationIdSchema });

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
