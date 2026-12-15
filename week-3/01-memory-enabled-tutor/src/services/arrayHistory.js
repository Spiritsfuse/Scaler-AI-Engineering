import { assistantMessage, userMessage } from "../prompts/tutorPrompt.js";

/**
 * STAGE 2 (teaching aid, UNSAFE BY DESIGN): ONE module-level array shared by every caller.
 * Whatever any conversation says is sent to every other conversation (cross-conversation leak),
 * and the array only ever grows. The conversation id is ignored on purpose.
 */
const sharedHistory = [];

export function createArrayHistory() {
  return {
    name: "array",
    history: () => [...sharedHistory],
    remember(_conversationId, prompt, answer) {
      sharedHistory.push(userMessage(prompt), assistantMessage(answer));
    },
    // An array cannot be partitioned: clearing "one" conversation clears everybody's.
    clear: () => {
      sharedHistory.length = 0;
    },
  };
}

/** Test helper: the stage is a singleton, so tests reset it explicitly. */
export const resetArrayHistory = () => {
  sharedHistory.length = 0;
};
