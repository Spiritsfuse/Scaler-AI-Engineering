/** An error that carries the HTTP status and client-safe message to send. */
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message, details) => new HttpError(400, message, details);
export const notFound = (message) => new HttpError(404, message);
export const conflict = (message) => new HttpError(409, message);
export const badGateway = (message) => new HttpError(502, message);

/** First line only, capped: safe to log, never sent to clients. */
export const firstLine = (err) => String(err?.message ?? err).split("\n")[0].slice(0, 300);
