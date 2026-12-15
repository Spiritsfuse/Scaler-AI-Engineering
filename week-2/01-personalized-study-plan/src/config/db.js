import mongoose from "mongoose";
import StudyPlan from "../models/StudyPlan.js";

/**
 * Connects and makes sure the unique draftKey index exists before requests are served.
 * A short server-selection timeout turns a dead database into a quick, controlled 500 instead of a 30 s hang.
 */
export async function connectDB(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
  await StudyPlan.init();
  return mongoose.connection.name;
}
