import { Router } from "express";

export function createAiRouter(chat) {
  const router = Router();
  router.post("/chat", chat.chat);
  return router;
}
