import mongoose from "mongoose";

const practiceSetSchema = new mongoose.Schema(
  {
    profileId: { type: mongoose.Schema.Types.ObjectId, ref: "InterviewProfile", required: true, index: true },
    questionsText: { type: String, required: true, minlength: 1 },
    questionCount: { type: Number, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

export const PracticeSet = mongoose.model("PracticeSet", practiceSetSchema);
