import { chatSchema, parseConversationId, toValidationError } from "../validation.js";
import { ValidationError, NotFoundError } from "../errors.js";
import { runChatTurn } from "../services/chatService.js";
import { listConversations, findConversationMessages } from "../services/conversationStore.js";

const parseOrThrow = (result) => {
  if (!result.success) throw new ValidationError(toValidationError(result.error));
  return result.data;
};

export function createChatController({ model, logger }) {
  return {
    async chat(req, res) {
      const { conversationId, prompt } = parseOrThrow(chatSchema.safeParse(req.body));
      const started = Date.now();
      const { answer, historyLength } = await runChatTurn({ model, conversationId, prompt });
      logger.info(`[tutor] 200 id=${conversationId} history=${historyLength} took ${Date.now() - started} ms`);
      res.status(200).json({ conversationId, response: answer });
    },

    async list(_req, res) {
      res.status(200).json(await listConversations());
    },

    async messages(req, res) {
      const conversationId = parseOrThrow(parseConversationId(req.params.id));
      const messages = await findConversationMessages(conversationId);
      if (messages === null) throw new NotFoundError();
      res.status(200).json({ conversationId, messages });
    },
  };
}
