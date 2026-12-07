import { tool } from "@langchain/core/tools";
import { z } from "zod";

/** Offline stand-in for TavilySearch: returns canned JSON, or throws when `result` is an Error. */
export function fakeSearchTool(result) {
  const calls = [];
  const t = tool(
    async ({ query }) => {
      calls.push(query);
      if (result instanceof Error) throw result;
      return JSON.stringify(result);
    },
    { name: "tavily_search", description: "Search the web.", schema: z.object({ query: z.string() }) }
  );
  t.calls = calls;
  return t;
}

export const GOOD_RESULTS = {
  results: [
    { url: "https://jobs.example.com/backend-india/", title: "Backend jobs India", content: "Node.js, SQL, Docker, REST." },
    { url: "https://Careers.Example.org/guide#skills", title: "Guide", content: "Cloud basics." },
  ],
};
export const TAVILY_ERROR = { error: "Tavily request failed: 401 Unauthorized" };
export const NO_RESULTS = { results: [] };
