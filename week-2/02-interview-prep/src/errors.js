/** An error whose status and client-safe message are decided by our own code. */
export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const firstLine = (err) => String(err?.message ?? err).split("\n")[0].slice(0, 300);

export const notFound = (what) => new AppError(404, `${what} not found`);

export const aiUnavailable = () =>
  new AppError(502, "The AI service is unavailable right now. Please try again later.");

export const aiEmpty = () => new AppError(502, "The AI service returned an empty answer. Please try again.");

export const aiBadFormat = () =>
  new AppError(502, "The AI service returned an answer in an unexpected format. Please try again.");
