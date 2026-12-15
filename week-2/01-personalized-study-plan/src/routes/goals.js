import { Router } from "express";
import { listGoals, createGoal, updateGoal, deleteGoal } from "../controllers/goals.js";

const router = Router();
router.route("/").get(listGoals).post(createGoal);
router.route("/:id").patch(updateGoal).delete(deleteGoal);
export default router;
