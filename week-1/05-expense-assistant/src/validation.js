import { z } from "zod";

export const chatSchema = z.object(
  {
    prompt: z
      .string({
        error: (issue) => (issue.input === undefined ? "prompt is required" : "prompt must be a string"),
      })
      .trim()
      .min(1, "prompt must not be empty")
      .max(1000, "prompt must be at most 1000 characters"),
    // Strict boolean: "yes", 1 or "true" are rejected rather than coerced.
    authorizeWrite: z.boolean({ error: "authorizeWrite must be a boolean (true or false)" }).optional(),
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
