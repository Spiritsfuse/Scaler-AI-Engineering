import mongoose from "mongoose";

const criterionSchema = new mongoose.Schema(
  { name: { type: String, required: true, trim: true }, description: { type: String, required: true, trim: true } },
  { _id: false }
);

const rubricSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    criteria: { type: [criterionSchema], validate: (v) => v.length > 0 },
    assignmentInstructions: { type: String, required: true, trim: true },
  },
  { timestamps: true, versionKey: false }
);

export const Rubric = mongoose.models.Rubric || mongoose.model("Rubric", rubricSchema);
