import mongoose from "mongoose";

/** Short timeouts so a dead database becomes a fast, controlled 500 instead of a hang. */
export function connectDb(uri) {
  return mongoose.connect(uri, { serverSelectionTimeoutMS: 3000, bufferTimeoutMS: 3000 });
}

export const disconnectDb = () => mongoose.disconnect();
