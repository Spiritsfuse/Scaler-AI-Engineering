/** The AI provider failed or returned nothing useful: mapped to HTTP 502. */
export class ProviderError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "ProviderError";
  }
}

/** The client sent something invalid: mapped to HTTP 400. */
export class ValidationError extends Error {
  constructor(payload) {
    super("Invalid request");
    this.name = "ValidationError";
    this.payload = payload;
  }
}

/** A conversation id with no stored conversation: mapped to HTTP 404. */
export class NotFoundError extends Error {
  constructor(message = "Conversation not found") {
    super(message);
    this.name = "NotFoundError";
  }
}
