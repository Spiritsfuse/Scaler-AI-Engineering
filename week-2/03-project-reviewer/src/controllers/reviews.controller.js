import { approvalSchema, parseId, parseOrThrow } from "../validation.js";

/** Controllers stay thin: validate input, call the service, shape the response. */
export function createReviewsController(reviewService) {
  return {
    async generate(req, res) {
      const submissionId = parseId(req.params.id, "submission id");
      res.status(201).json(await reviewService.generateDraft(submissionId));
    },

    async approve(req, res) {
      const reviewId = parseId(req.params.id, "review id");
      const { finalFeedback } = parseOrThrow(approvalSchema, req.body);
      res.status(200).json(await reviewService.approve(reviewId, finalFeedback));
    },

    async list(req, res) {
      const submissionId = parseId(req.params.id, "submission id");
      res.json(await reviewService.listForSubmission(submissionId));
    },
  };
}
