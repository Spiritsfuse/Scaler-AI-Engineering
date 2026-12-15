import { Router } from "express";
import { listPlans, getPlan, createPlan, updatePlan, deletePlan, retiredGenerate } from "../controllers/plans.js";

export function createPlansRouter(planning) {
  const router = Router();
  router.post("/preview", planning.preview);
  router.post("/confirm", planning.confirm);
  router.post("/generate", retiredGenerate);
  router.route("/").get(listPlans).post(createPlan);
  router.route("/:id").get(getPlan).patch(updatePlan).delete(deletePlan);
  return router;
}
