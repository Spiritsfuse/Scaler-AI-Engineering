import { Router } from "express";

/** Express 5 forwards rejected promises to the error handler, so handlers can simply be async. */
export function createChatRouter(controller) {
  const router = Router();
  router.post("/tutor/chat", controller.chat);
  router.get("/conversations", controller.list);
  router.get("/conversations/:id/messages", controller.messages);
  return router;
}
