import mongoose from "mongoose";
import { EXPERIENCE_LEVELS } from "../validation.js";

const interviewProfileSchema = new mongoose.Schema(
  {
    role: { type: String, required: true, trim: true },
    experienceLevel: { type: String, required: true, enum: EXPERIENCE_LEVELS },
    topics: {
      type: [String],
      required: true,
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: "topics must not be empty" },
    },
  },
  { timestamps: true, versionKey: false }
);

export const InterviewProfile = mongoose.model("InterviewProfile", interviewProfileSchema);
