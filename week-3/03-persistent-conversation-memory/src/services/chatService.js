import { buildMessages } from "../prompts/tutor.js";
import { contentToText } from "../extractText.js";
import { ProviderError } from "../errors.js";
import { fetchHistory } from "./history.js";
import { recordTurn } from "./conversationStore.js";

/** Calls the model; every failure here is a provider failure (502), never a database one. */
async function generateAnswer(model, messages) {
  let reply;
  try {
    reply = await model.invoke(messages);
  } catch (err) {
    throw new ProviderError("Model call failed", { cause: err });
  }
  const content = reply !== null && typeof reply === "object" ? reply.content : reply;
  const text = contentToText(content).trim();
  if (text === "") throw new ProviderError("Model returned an empty answer");
  return text;
}

/**
 * One tutor turn: read history (DB) -> call model -> write the pair (DB).
 * Database errors propagate untouched (500); a failed or empty model call writes nothing.
 */
export async function runChatTurn({ model, conversationId, prompt }) {
  const history = await fetchHistory(conversationId);
  const answer = await generateAnswer(model, buildMessages(history, prompt));
  await recordTurn(conversationId, prompt, answer);
  return { answer, historyLength: history.length };
}
