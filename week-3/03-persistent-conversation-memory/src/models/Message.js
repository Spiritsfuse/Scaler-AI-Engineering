import mongoose from "mongoose";

export const MESSAGE_ROLES = Object.freeze(["user", "assistant"]);

// conversationId is a plain string reference. MongoDB does not enforce it like a foreign key.
const messageSchema = new mongoose.Schema(
  {
    conversationId: { type: String, required: true },
    role: { type: String, enum: MESSAGE_ROLES, required: true },
    content: { type: String, required: true },
  },
  { timestamps: true, versionKey: false, bufferCommands: false }
);

// One index serves "all messages of one conversation, oldest first"; _id is the deterministic tie-breaker.
messageSchema.index({ conversationId: 1, createdAt: 1, _id: 1 });

export const Message = mongoose.models.Message ?? mongoose.model("Message", messageSchema);
