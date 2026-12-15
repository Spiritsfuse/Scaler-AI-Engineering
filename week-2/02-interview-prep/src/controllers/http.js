import { AppError } from "../errors.js";
import { toValidationError } from "../validation.js";

/** Validates input with a zod schema; throws a 400 AppError carrying the details. */
export function parseOrThrow(schema, input) {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const err = new AppError(400, "Invalid request");
  err.payload = toValidationError(parsed.error);
  throw err;
}
