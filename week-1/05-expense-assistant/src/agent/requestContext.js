import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Per-request state shared between the HTTP handler, tools and middleware
 * without passing it through the model. Each request gets its own store.
 */
const storage = new AsyncLocalStorage();
let nextRequestId = 1;

/** Runs `fn` inside a fresh request context and returns its result. */
export function runWithRequestContext(fn, initial = {}) {
  const context = { requestId: nextRequestId++, toolCalls: [], ...initial };
  return storage.run(context, () => fn(context));
}

/** The current request's context, or undefined outside a request (e.g. direct tool tests). */
export function getRequestContext() {
  return storage.getStore();
}
