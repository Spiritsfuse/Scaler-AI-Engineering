import mongoose from "mongoose";

export const TITLE_MAX_LENGTH = 100;

// _id is the client's string conversation id, so the id and the primary key are the same value.
// bufferCommands:false makes a closed/never-connected database fail fast instead of hanging for 10 s.
const conversationSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    title: { type: String, required: true, maxlength: TITLE_MAX_LENGTH },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { versionKey: false, bufferCommands: false }
);

// Serves GET /api/conversations (latest-updated first).
conversationSchema.index({ updatedAt: -1 });

export const Conversation = mongoose.models.Conversation ?? mongoose.model("Conversation", conversationSchema);
