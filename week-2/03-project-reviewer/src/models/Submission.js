import mongoose from "mongoose";

export const SUBMISSION_STATUSES = Object.freeze(["pending", "reviewed"]);

const submissionSchema = new mongoose.Schema(
  {
    rubricId: { type: mongoose.Schema.Types.ObjectId, ref: "Rubric", required: true, index: true },
    projectName: { type: String, required: true, trim: true },
    summary: { type: String, required: true, trim: true },
    // Optional: a summary-only submission has no code excerpt (the prompt says so explicitly).
    codeExcerpt: { type: String, trim: true, default: "" },
    status: { type: String, enum: SUBMISSION_STATUSES, default: "pending", index: true },
  },
  { timestamps: true, versionKey: false }
);

export const Submission = mongoose.models.Submission || mongoose.model("Submission", submissionSchema);
