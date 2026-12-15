import mongoose from "mongoose";

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 500 },
  completed: { type: Boolean, default: false },
});

const schema = new mongoose.Schema(
  {
    goalId: { type: mongoose.Schema.Types.ObjectId, ref: "StudyGoal", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    generatedPlan: { type: String, default: "", maxlength: 50000 },
    source: { type: String, enum: ["manual", "ai"], default: "manual" },
    tasks: [taskSchema],
    // Bonus: idempotency key of the approved draft (see lib/draftKey.js). Unique, and only present on
    // plans created through POST /api/plans/confirm, so manual plans are unaffected (sparse index).
    draftKey: { type: String, unique: true, sparse: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.draftKey; // internal bookkeeping, not part of the public plan shape
        return ret;
      },
    },
  }
);

export default mongoose.model("StudyPlan", schema);
