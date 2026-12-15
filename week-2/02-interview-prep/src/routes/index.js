import { Router } from "express";
import { createProfile, listProfiles, listReviews } from "../controllers/profile.controller.js";
import { createPracticeController } from "../controllers/practice.controller.js";

export function createApiRouter(llm) {
  const practice = createPracticeController(llm);
  const router = Router();
  router.post("/profiles", createProfile);
  router.get("/profiles", listProfiles);
  router.get("/profiles/:id/reviews", listReviews);
  router.post("/practice/generate", practice.generate);
  router.post("/practice/review", practice.review);
  return router;
}
