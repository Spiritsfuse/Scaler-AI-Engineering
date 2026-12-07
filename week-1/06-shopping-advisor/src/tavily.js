import { tool } from "langchain";
import { z } from "zod";
import { TavilySearch } from "@langchain/tavily";

/** Real Tavily search (external evidence only; it cannot know store stock). */
export function createSearchTool({ tavilyApiKey, simulateFailure = false, logger = console }) {
  if (simulateFailure) {
    logger.info("[shopping] SIMULATE_SEARCH_FAILURE=true: tavily_search is replaced by a failing stand-in");
    return tool(
      async () => JSON.stringify({ error: "Simulated search failure (SIMULATE_SEARCH_FAILURE=true)" }),
      {
        name: "tavily_search",
        description: "Search the web for external prices, reviews and specifications.",
        schema: z.object({ query: z.string().describe("Search query") }),
      }
    );
  }
  return new TavilySearch({ maxResults: 5, topic: "general", searchDepth: "basic", tavilyApiKey });
}
