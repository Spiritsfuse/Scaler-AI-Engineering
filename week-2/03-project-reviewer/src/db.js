import mongoose from "mongoose";
import { Rubric } from "./models/Rubric.js";
import { Submission } from "./models/Submission.js";
import { Review } from "./models/Review.js";

/** Fail fast (3 s) when MongoDB is unreachable instead of hanging for the 30 s default. */
const CONNECT_OPTIONS = { serverSelectionTimeoutMS: 3000 };

/** Connects and builds indexes (the partial unique index on Review must exist before serving). */
export async function connectDb(uri) {
  await mongoose.connect(uri, CONNECT_OPTIONS);
  await Promise.all([Rubric.init(), Submission.init(), Review.init()]);
  return mongoose.connection;
}

export const disconnectDb = () => mongoose.disconnect();
