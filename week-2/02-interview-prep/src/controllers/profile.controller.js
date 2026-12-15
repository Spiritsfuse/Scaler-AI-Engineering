import { InterviewProfile } from "../models/InterviewProfile.js";
import { notFound } from "../errors.js";
import { idParamSchema, profileSchema } from "../validation.js";
import { AnswerReview } from "../models/AnswerReview.js";
import { parseOrThrow } from "./http.js";

/** Loads a saved profile or throws 404. Used by every route that needs profile context. */
export async function requireProfile(id) {
  const profile = await InterviewProfile.findById(id).lean();
  if (!profile) throw notFound("Profile");
  return profile;
}

export async function createProfile(req, res) {
  const data = parseOrThrow(profileSchema, req.body);
  const profile = await InterviewProfile.create(data);
  res.status(201).json(profile);
}

export async function listProfiles(_req, res) {
  res.status(200).json(await InterviewProfile.find().sort({ createdAt: -1 }).lean());
}

export async function listReviews(req, res) {
  const { id } = parseOrThrow(idParamSchema, req.params);
  await requireProfile(id);
  res.status(200).json(await AnswerReview.find({ profileId: id }).sort({ createdAt: -1 }).lean());
}
