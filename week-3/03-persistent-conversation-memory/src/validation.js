import { z } from "zod";

export const CONVERSATION_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;
export const MAX_PROMPT_LENGTH = 4000;

const conversationId = z
  .string({
    error: (issue) =>
      issue.input === undefined ? "conversationId is required" : "conversationId must be a string",
  })
  .regex(CONVERSATION_ID_PATTERN, "conversationId must be 1-100 letters, digits, hyphens or underscores");

const prompt = z
  .string({
    error: (issue) => (issue.input === undefined ? "prompt is required" : "prompt must be a string"),
  })
  .trim()
  .min(1, "prompt must not be empty")
  .max(MAX_PROMPT_LENGTH, `prompt must be at most ${MAX_PROMPT_LENGTH} characters`);

export const chatSchema = z.object({ conversationId, prompt }, { error: "Request body must be a JSON object" });

/** Validates a route parameter; returns a ZodSafeParse-like result for the id. */
export function parseConversationId(value) {
  return conversationId.safeParse(value);
}

/** Converts a ZodError into a client-friendly 400 payload. */
export function toValidationError(zodError) {
  return {
    error: "Invalid request",
    details: zodError.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join(".") : "conversationId",
      message: issue.message,
    })),
  };
}
