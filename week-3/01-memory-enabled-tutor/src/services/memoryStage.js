import { createArrayHistory } from "./arrayHistory.js";
import { createConversationMemory } from "./conversationMemory.js";
import { createStatelessTutor } from "./statelessTutor.js";

const STAGES = { stateless: createStatelessTutor, array: createArrayHistory, map: createConversationMemory };

/**
 * The ONE place where MEMORY_MODE selects a stage. A teaching aid so the real server can be
 * run in each stage for the stage trace; production uses "map".
 */
export function createMemoryStage(mode = "map") {
  const create = STAGES[mode];
  if (!create) throw new Error(`Unknown memory mode: ${mode}`);
  return create();
}
