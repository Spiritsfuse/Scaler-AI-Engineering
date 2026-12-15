import mongoose from "mongoose";
import { RUBRICS } from "../validation.js";

const answerReviewSchema = new mongoose.Schema(
  {
    profileId: { type: mongoose.Schema.Types.ObjectId, ref: "InterviewProfile", required: true, index: true },
    question: { type: String, required: true },
    answer: { type: String, required: true },
    feedback: { type: String, required: true, minlength: 1 },
    rubric: { type: String, required: true, enum: RUBRICS, default: "conceptual" },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

export const AnswerReview = mongoose.model("AnswerReview", answerReviewSchema);
