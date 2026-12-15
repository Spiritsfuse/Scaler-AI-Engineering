import { test, before } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { AIMessage } from "@langchain/core/messages";
import { connectTestDatabase, dropTestDatabase, startServer } from "./helpers.js";

// Own file (own process): this test closes the shared Mongoose connection.
before(connectTestDatabase);

test("database unavailable: every route answers a controlled 500 with no false success", async () => {
  const ctx = await startServer(async () => new AIMessage("never stored"));
  try {
    assert.equal((await ctx.chat({ conversationId: "ok", prompt: "works while connected" })).status, 200);
    await dropTestDatabase(); // drops the temp DB, then closes the connection
    assert.equal(mongoose.connection.readyState, 0);

    const modelCallsBefore = ctx.calls.length;
    const chat = await ctx.chat({ conversationId: "ok", prompt: "now the database is gone" });
    assert.equal(chat.status, 500);
    assert.deepEqual(chat.body, { error: "Internal server error" });
    assert.equal(ctx.calls.length, modelCallsBefore, "history read fails first, so the model is not called");

    assert.equal((await ctx.get("/api/conversations")).status, 500);
    assert.equal((await ctx.get("/api/conversations/ok/messages")).status, 500);
    assert.equal((await ctx.get("/health")).status, 200);
  } finally {
    await ctx.close();
  }
});
