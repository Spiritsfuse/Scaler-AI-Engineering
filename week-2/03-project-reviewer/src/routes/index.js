import { Router } from "express";
import { createRubric, listRubrics } from "../controllers/rubrics.controller.js";
import { createSubmission, listSubmissions } from "../controllers/submissions.controller.js";
import { createReviewsController } from "../controllers/reviews.controller.js";

export function createApiRouter(reviewService) {
  const reviews = createReviewsController(reviewService);
  const router = Router();

  router.post("/rubrics", createRubric);
  router.get("/rubrics", listRubrics);

  router.post("/submissions", createSubmission);
  router.get("/submissions", listSubmissions);
  router.post("/submissions/:id/reviews", reviews.generate);
  router.get("/submissions/:id/reviews", reviews.list);

  router.patch("/reviews/:id/approve", reviews.approve);
  return router;
}
