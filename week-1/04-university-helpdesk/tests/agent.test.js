import { test } from "node:test";
import assert from "node:assert/strict";
import { createHelpdeskAgent, SYSTEM_PROMPT } from "../src/agent/helpdeskAgent.js";
import { universityInformation } from "../src/data/universityInformation.js";
import { ScriptedChatModel, toolResults, memoryLogger } from "./helpers/scriptedModel.js";

test("system prompt names topics but never contains the policies themselves", () => {
  for (const { information } of universityInformation) assert.equal(SYSTEM_PROMPT.includes(information), false);
});

test("agent executes the real tool, logs it, and returns only the final text", async () => {
  const logger = memoryLogger();
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "get_university_information", args: { topic: "attendance" } }] },
    (messages) => {
      const [result] = toolResults(messages);
      assert.match(result, /75%/); // the model really received the tool output
      return { text: "70% is below the required 75% minimum attendance." };
    },
  ]);
  const agent = createHelpdeskAgent({ model, logger });
  const { text, toolCalls } = await agent.ask("Is 70% attendance enough?");

  assert.equal(text, "70% is below the required 75% minimum attendance.");
  assert.deepEqual(toolCalls.map((c) => c.args.topic), ["attendance"]);
  assert.ok(logger.lines.some((l) => /TOOL get_university_information called with \{"topic":"attendance"\}/.test(l)));
  assert.ok(logger.lines.some((l) => /TOOL get_university_information returned/.test(l)));
});

test("multi-topic questions can call the tool several times", async () => {
  const model = new ScriptedChatModel([
    {
      toolCalls: [
        { name: "get_university_information", args: { topic: "examination" } },
        { name: "get_university_information", args: { topic: "fees" } },
      ],
    },
    (messages) => {
      const results = toolResults(messages).join(" ");
      assert.match(results, /December 15/);
      assert.match(results, /December 5/);
      return { text: "Exams begin December 15; fees are due December 5." };
    },
  ]);
  const { toolCalls } = await createHelpdeskAgent({ model, logger: memoryLogger() }).ask("When are exams and fees due?");
  assert.deepEqual(toolCalls.map((c) => c.args.topic), ["examination", "fees"]);
});

test("invalid tool arguments become a short error message, not a stack trace", async () => {
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "get_university_information", args: { topic: 123 } }] },
    (messages) => {
      const [result] = toolResults(messages);
      assert.doesNotMatch(result, /\n\s+at /); // no stack frames
      return { text: "Sorry, I could not look that up." };
    },
  ]);
  const { text, toolCalls } = await createHelpdeskAgent({ model, logger: memoryLogger() }).ask("library?");
  assert.equal(text, "Sorry, I could not look that up.");
  assert.equal(toolCalls[0].ok, false);
});

test("each request gets its own context", async () => {
  const model = new ScriptedChatModel([{ text: "a" }, { text: "b" }]);
  const agent = createHelpdeskAgent({ model, logger: memoryLogger() });
  const [a, b] = await Promise.all([agent.ask("one"), agent.ask("two")]);
  assert.equal(a.toolCalls.length + b.toolCalls.length, 0);
});
