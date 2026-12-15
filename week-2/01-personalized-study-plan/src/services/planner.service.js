import { buildPlannerMessages } from "../prompts/GoalPrompt.js";
import { replyText } from "../lib/extractText.js";
import { badGateway, firstLine } from "../lib/errors.js";

/** How many "Day N" section headings the text has; advisory only (logged, never enforced). */
export function countDayHeadings(text) {
  return (text.match(/^\s*Day\s+\d+\b/gim) ?? []).length;
}

/**
 * Asks the model for a plan. Pure generation: it never touches the database.
 * Provider failures and empty answers become a 502 with a generic client message.
 */
export async function generateStudyPlan({ model, goal, window, today, logger }) {
  logger.info(`[planner] invoking model goal=${goal._id} days=${window.days} hours=${window.availableHours}`);
  let text;
  try {
    text = replyText(await model.invoke(buildPlannerMessages({ goal, window, today })));
  } catch (err) {
    logger.error(`[planner] 502 upstream failure: ${firstLine(err)}`);
    throw badGateway("The AI service is unavailable right now. Please try again later.");
  }
  if (text === "") {
    logger.error("[planner] 502 model returned an empty plan");
    throw badGateway("The AI service returned an empty plan. Please try again.");
  }
  logger.info(`[planner] model answered chars=${text.length} dayHeadings=${countDayHeadings(text)}/${window.days}`);
  return text;
}
