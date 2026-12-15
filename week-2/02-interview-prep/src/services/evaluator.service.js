import { buildEvaluatorMessages } from "../prompts/evaluatorPrompt.js";
import { aiBadFormat } from "../errors.js";
import { hasRequiredSections } from "./feedbackFormat.js";

/** Asks the model to evaluate one answer for a saved profile. Returns plain text or throws a 502 AppError. */
export async function evaluateAnswer(llm, profile, question, answer, rubric) {
  const text = await llm.completeText(buildEvaluatorMessages(profile, question, answer, rubric), "evaluator");
  if (!hasRequiredSections(text)) throw aiBadFormat();
  return text;
}
