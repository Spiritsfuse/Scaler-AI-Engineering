import { buildMessages } from "../prompts/tutorPrompt.js";
import { replyToText } from "../extractText.js";

export class ProviderError extends Error {}
export class EmptyAnswerError extends Error {}

/**
 * One tutor turn. Memory is read first, the model is called, and memory is written ONLY after a
 * successful non-empty answer, so a failed turn leaves history untouched.
 */
export async function runTurn({ model, memory, conversationId, prompt }) {
  const messages = buildMessages(memory.history(conversationId), prompt);

  let answer;
  try {
    answer = replyToText(await model.invoke(messages));
  } catch (err) {
    throw new ProviderError(String(err?.message ?? err).split("\n")[0].slice(0, 300));
  }
  if (answer === "") throw new EmptyAnswerError("model returned an empty answer");

  memory.remember(conversationId, prompt, answer);
  return answer;
}
