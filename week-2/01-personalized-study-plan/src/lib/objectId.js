import { badRequest } from "./errors.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;

export const isObjectId = (value) => typeof value === "string" && OBJECT_ID.test(value);

/** Returns the id or throws a 400; used for `:id` route params. */
export function requireObjectId(value, label = "id") {
  if (!isObjectId(value)) throw badRequest(`${label} must be a valid 24-character id`);
  return value;
}
