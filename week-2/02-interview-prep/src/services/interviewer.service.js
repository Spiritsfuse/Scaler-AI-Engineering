import { buildInterviewerMessages } from "../prompts/interviewerPrompt.js";
import { aiBadFormat } from "../errors.js";
import { hasExactQuestionCount } from "./questionFormat.js";

/** Asks the model for `count` questions for a saved profile. Returns plain text or throws a 502 AppError. */
export async function generateQuestions(llm, profile, count) {
  const text = await llm.completeText(buildInterviewerMessages(profile, count), "interviewer");
  if (!hasExactQuestionCount(text, count)) throw aiBadFormat();
  return text;
}
