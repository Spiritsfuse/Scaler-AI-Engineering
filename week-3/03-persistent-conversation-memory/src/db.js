import mongoose from "mongoose";

/** Connects the default Mongoose connection; fails fast (3 s) if the server is unreachable. */
export function connectDatabase(uri) {
  return mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
}

/** Builds the indexes declared in the schemas (idempotent). */
export async function ensureIndexes(models) {
  await Promise.all(models.map((model) => model.init()));
}
