import { PracticeSet } from "../models/PracticeSet.js";
import { AnswerReview } from "../models/AnswerReview.js";
import { generateSchema, reviewSchema } from "../validation.js";
import { generateQuestions } from "../services/interviewer.service.js";
import { evaluateAnswer } from "../services/evaluator.service.js";
import { parseOrThrow } from "./http.js";
import { requireProfile } from "./profile.controller.js";

/**
 * Controller factory: the LLM service is injected so tests can use a fake model.
 * Order is always: validate -> load saved profile (404) -> model -> save only a successful answer.
 */
export function createPracticeController(llm) {
  async function generate(req, res) {
    const { profileId, questionCount } = parseOrThrow(generateSchema, req.body);
    const profile = await requireProfile(profileId);
    const questionsText = await generateQuestions(llm, profile, questionCount);
    const practiceSet = await PracticeSet.create({ profileId, questionsText, questionCount });
    res.status(201).json(practiceSet);
  }

  async function review(req, res) {
    const { profileId, question, answer, rubric } = parseOrThrow(reviewSchema, req.body);
    const profile = await requireProfile(profileId);
    const feedback = await evaluateAnswer(llm, profile, question, answer, rubric);
    const saved = await AnswerReview.create({ profileId, question, answer, feedback, rubric });
    res.status(201).json(saved);
  }

  return { generate, review };
}
