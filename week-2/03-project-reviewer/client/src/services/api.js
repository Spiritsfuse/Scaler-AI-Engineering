const base = import.meta.env.VITE_API_URL || "/api";

/** Calls the API and throws an Error carrying the server's message (never raw upstream text). */
async function request(path, method = "GET", body) {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(describeError(res.status, data));
  return data;
}

function describeError(status, data) {
  const detail = Array.isArray(data.details) ? ` (${data.details.map((d) => d.message).join("; ")})` : "";
  return `${data.error || "Request failed"}${detail} [HTTP ${status}]`;
}

export const api = {
  listRubrics: () => request("/rubrics"),
  createRubric: (rubric) => request("/rubrics", "POST", rubric),
  listSubmissions: () => request("/submissions"),
  createSubmission: (submission) => request("/submissions", "POST", submission),
  listReviews: (submissionId) => request(`/submissions/${submissionId}/reviews`),
  generateDraft: (submissionId) => request(`/submissions/${submissionId}/reviews`, "POST"),
  approve: (reviewId, finalFeedback) => request(`/reviews/${reviewId}/approve`, "PATCH", { finalFeedback }),
};
