import { Rubric } from "../models/Rubric.js";
import { Submission } from "../models/Submission.js";
import { Review } from "../models/Review.js";
import { buildReviewMessages } from "../prompts/reviewPrompt.js";
import { checkDraft } from "./draftCheck.js";
import { conflict, notFound } from "../errors.js";

const DUPLICATE_KEY = 11000;

/**
 * Review use cases. The model only produces draftFeedback text; every state change (draft -> approved,
 * pending -> reviewed) is made here, in code, as a conditional database update.
 */
export function createReviewService({ llm, modelName, logger = console }) {
  /** Loads submission + rubric (404 if either is missing) before the model is ever called. */
  async function loadContext(submissionId) {
    const submission = await Submission.findById(submissionId).lean();
    if (!submission) throw notFound("Submission");
    const rubric = await Rubric.findById(submission.rubricId).lean();
    if (!rubric) throw notFound("Rubric");
    return { submission, rubric };
  }

  async function generateDraft(submissionId) {
    const { submission, rubric } = await loadContext(submissionId);
    const draftFeedback = await llm.generateText(buildReviewMessages(rubric, submission));
    const warnings = checkDraft(draftFeedback, rubric.criteria);
    // Always a NEW document: a second draft never overwrites an earlier draft or an approved review.
    const review = await Review.create({ submissionId, draftFeedback, modelName, warnings });
    logger.info(`[review] draft ${review.id} created for submission ${submissionId} (warnings: ${warnings.length})`);
    return review;
  }

  async function approve(reviewId, finalFeedback) {
    const existing = await Review.findById(reviewId).lean();
    if (!existing) throw notFound("Review");
    if (existing.status === "approved") throw conflict("This review is already approved");

    const approved = await approveDraftAtomically(reviewId, finalFeedback);
    await Submission.updateOne({ _id: approved.submissionId }, { $set: { status: "reviewed" } });
    logger.info(`[review] review ${reviewId} approved; submission ${approved.submissionId} marked reviewed`);
    return approved;
  }

  /** Conditional update: only a still-draft review can be approved, so racing approvals cannot both win. */
  async function approveDraftAtomically(reviewId, finalFeedback) {
    try {
      const approved = await Review.findOneAndUpdate(
        { _id: reviewId, status: "draft" },
        { $set: { status: "approved", finalFeedback, approvedAt: new Date() } },
        { new: true }
      ).lean();
      if (!approved) throw conflict("This review is already approved");
      return approved;
    } catch (err) {
      // The partial unique index: this submission already has a different approved review.
      if (err?.code === DUPLICATE_KEY) throw conflict("This submission already has an approved review");
      throw err;
    }
  }

  async function listForSubmission(submissionId) {
    if (!(await Submission.exists({ _id: submissionId }))) throw notFound("Submission");
    return Review.find({ submissionId }).sort({ createdAt: -1, _id: -1 }).lean();
  }

  return { generateDraft, approve, listForSubmission };
}
