import { universityInformation } from "./data/universityInformation.js";

export const AVAILABLE_TOPICS = Object.freeze(universityInformation.map((entry) => entry.topic));

/**
 * Common ways people name a topic. Keys are normalised (lower case, single spaces).
 * This only maps wording to an existing topic; it never creates new information.
 */
const ALIASES = Object.freeze({
  exam: "examination",
  exams: "examination",
  examinations: "examination",
  "end term": "examination",
  "end-term exams": "examination",
  fee: "fees",
  "fee payment": "fees",
  "semester fee": "fees",
  "semester fees": "fees",
  payment: "fees",
  "library hours": "library",
  "library timings": "library",
  assignment: "assignments",
  "late submission": "assignments",
  "late submissions": "assignments",
  scholarships: "scholarship",
  "merit scholarship": "scholarship",
  "attendance requirement": "attendance",
});

/** Lower-cases, trims and collapses inner whitespace. */
export function normaliseTopic(topic) {
  return String(topic).trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Plain JavaScript lookup, usable without any AI.
 * @returns {{found: true, topic: string, information: string} | {found: false, requestedTopic: string, message: string, availableTopics: string[]}}
 */
export function findUniversityInformation(topic) {
  const key = normaliseTopic(topic);
  const resolved = ALIASES[key] ?? key;
  const entry = universityInformation.find((item) => item.topic === resolved);

  if (!entry) {
    return {
      found: false,
      requestedTopic: key,
      message: "No university information is recorded for this topic.",
      availableTopics: [...AVAILABLE_TOPICS],
    };
  }
  return { found: true, topic: entry.topic, information: entry.information };
}
