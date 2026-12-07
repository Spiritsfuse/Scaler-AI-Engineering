import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage } from "@langchain/core/messages";

/**
 * Offline stand-in for Gemini. Each model turn takes the next step from `script`:
 *   { toolCalls: [{ name, args }] }   -> the model asks for tool calls
 *   { text: "..." }                   -> the model gives a final answer
 *   (messages) => step                -> decide from the conversation so far (e.g. read tool results)
 *   { throw: Error }                  -> simulate an upstream failure
 * `seen` records the messages of every turn so tests can inspect what the model received.
 */
export class ScriptedChatModel extends BaseChatModel {
  constructor(script) {
    super({});
    this.script = [...script];
    this.seen = [];
    this.boundTools = [];
  }

  _llmType() {
    return "scripted-fake";
  }

  bindTools(tools) {
    this.boundTools = tools;
    return this;
  }

  async _generate(messages) {
    this.seen.push(messages);
    let step = this.script.shift();
    if (step === undefined) throw new Error("ScriptedChatModel: script exhausted");
    if (typeof step === "function") step = step(messages);
    if (step.throw) throw step.throw;

    const toolCalls = (step.toolCalls ?? []).map((call, i) => ({
      id: `call_${this.seen.length}_${i}`,
      type: "tool_call",
      name: call.name,
      args: call.args ?? {},
    }));
    const message = new AIMessage({ content: step.text ?? "", tool_calls: toolCalls });
    return { generations: [{ text: step.text ?? "", message }] };
  }
}

/** Helper: content of all tool messages the model has received so far. */
export function toolResults(messages) {
  return messages
    .filter((m) => (typeof m.getType === "function" ? m.getType() : m.type) === "tool")
    .map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)));
}

export const silentLogger = { info() {}, error() {}, warn() {} };

/** Collects log lines in memory so tests can assert on tool logging. */
export function memoryLogger() {
  const lines = [];
  return {
    lines,
    info: (line) => lines.push(line),
    error: (line) => lines.push(line),
    warn: (line) => lines.push(line),
  };
}
