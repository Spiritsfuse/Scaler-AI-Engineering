import { SystemMessage, HumanMessage } from "@langchain/core/messages";
import { STUDY_ASSISTANT_SYSTEM_PROMPT } from "../prompts/ChatSystemPrompt.js";
import { replyText } from "../lib/extractText.js";
import { badGateway, firstLine } from "../lib/errors.js";

/** Stateless: each question is a fresh [system, human] call. No history, no memory. */
export async function answerQuestion({ model, prompt, logger }) {
  let text;
  try {
    text = replyText(await model.invoke([new SystemMessage(STUDY_ASSISTANT_SYSTEM_PROMPT), new HumanMessage(prompt)]));
  } catch (err) {
    logger.error(`[chat] 502 upstream failure: ${firstLine(err)}`);
    throw badGateway("The AI service is unavailable right now. Please try again later.");
  }
  if (text === "") throw badGateway("The AI service returned an empty answer. Please try again.");
  return text;
}
