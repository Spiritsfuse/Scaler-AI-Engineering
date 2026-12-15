import { chatSchema, parseOrThrow } from "../validation.js";
import { answerQuestion } from "../services/chat.service.js";

export function createChatController({ model, logger }) {
  return {
    async chat(req, res) {
      const { prompt } = parseOrThrow(chatSchema, req.body);
      res.json({ response: await answerQuestion({ model, prompt, logger }) });
    },
  };
}
