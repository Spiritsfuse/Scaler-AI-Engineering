import mongoose from "mongoose";

export const REVIEW_STATUSES = Object.freeze(["draft", "approved"]);

const reviewSchema = new mongoose.Schema(
  {
    submissionId: { type: mongoose.Schema.Types.ObjectId, ref: "Submission", required: true, index: true },
    // What the model wrote. Never edited after creation.
    draftFeedback: { type: String, required: true },
    // What the instructor approved. Absent until approval; kept separate from the draft.
    finalFeedback: { type: String },
    status: { type: String, enum: REVIEW_STATUSES, default: "draft" },
    approvedAt: { type: Date },
    modelName: { type: String, required: true },
    // Output checks that failed (numeric grade, claimed execution, criterion not covered). Advisory only.
    warnings: { type: [String], default: [] },
  },
  { timestamps: true, versionKey: false }
);

// At most one approved review per submission, enforced by the database even under concurrent approvals.
reviewSchema.index(
  { submissionId: 1 },
  { unique: true, partialFilterExpression: { status: "approved" }, name: "one_approved_per_submission" }
);

export const Review = mongoose.models.Review || mongoose.model("Review", reviewSchema);
