/** An error that carries the HTTP status and a client-safe message. */
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message, details) => new HttpError(400, message, details);
export const notFound = (what) => new HttpError(404, `${what} not found`);
export const conflict = (message) => new HttpError(409, message);

/** The model call failed or returned nothing usable: always a 502 with a generic message. */
export class AiServiceError extends HttpError {
  constructor(message = "The AI service is unavailable right now. Please try again later.") {
    super(502, message);
    this.name = "AiServiceError";
  }
}

export const firstLine = (err) => String(err?.message ?? err).split("\n")[0].slice(0, 300);
