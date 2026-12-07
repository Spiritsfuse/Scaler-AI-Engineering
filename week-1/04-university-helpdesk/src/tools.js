import { tool } from "langchain";
import { z } from "zod";
import { AVAILABLE_TOPICS, findUniversityInformation } from "./lookup.js";

/**
 * The single custom tool. The callback runs on our server; the model only sees
 * the name, description and schema and asks for a call.
 */
export const getUniversityInformation = tool(
  async ({ topic }) => JSON.stringify(findUniversityInformation(topic)),
  {
    name: "get_university_information",
    description:
      `Look up the official university policy or date for ONE topic. ` +
      `Known topics: ${AVAILABLE_TOPICS.join(", ")}. ` +
      `Call it once per topic; call it several times for questions that mention several topics. ` +
      `Returns {found:false} when the university has no information on a topic.`,
    schema: z.object({
      topic: z
        .string()
        .trim()
        .min(1)
        .max(60)
        .describe(`A single topic keyword, ideally one of: ${AVAILABLE_TOPICS.join(", ")}`),
    }),
  }
);

export const helpdeskTools = [getUniversityInformation];
