import { createMiddleware, ToolMessage } from "langchain";
import { getRequestContext } from "./requestContext.js";

const MAX_LOG_CHARS = 300;

function preview(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > MAX_LOG_CHARS ? `${text.slice(0, MAX_LOG_CHARS)}...` : text;
}

/**
 * Agent middleware that
 *  - prints every model call and every tool call (name, arguments, result, duration) to the terminal;
 *  - records each tool call in the request context so the HTTP layer can apply code-level rules;
 *  - turns a thrown tool error into a short ToolMessage, so stack traces never reach the model.
 */
export function createToolLoggingMiddleware({ label, logger = console }) {
  return createMiddleware({
    name: "ToolLogging",

    wrapModelCall: async (request, handler) => {
      const ctx = getRequestContext();
      const started = Date.now();
      const response = await handler(request);
      const requested = response?.tool_calls?.map((call) => call.name) ?? [];
      logger.info(
        `[${label}] req#${ctx?.requestId ?? "-"} model -> ${
          requested.length > 0 ? `requests tools: ${requested.join(", ")}` : "final answer"
        } (${Date.now() - started} ms)`
      );
      return response;
    },

    wrapToolCall: async (request, handler) => {
      const ctx = getRequestContext();
      const { name, args, id } = request.toolCall;
      const tag = `[${label}] req#${ctx?.requestId ?? "-"} TOOL ${name}`;
      logger.info(`${tag} called with ${preview(args)}`);
      const started = Date.now();
      const record = { name, args, ok: true, result: undefined };
      ctx?.toolCalls.push(record);

      try {
        const result = await handler(request);
        record.result = result?.content;
        // LangChain may already have turned a tool error into an error ToolMessage.
        record.ok = result?.status !== "error";
        logger.info(`${tag} returned ${preview(result?.content ?? "")} (${Date.now() - started} ms)`);
        return result;
      } catch (err) {
        record.ok = false;
        // Log the real reason on the server; give the model only a short, safe message.
        const firstLine = String(err?.message ?? err).split("\n")[0];
        logger.error(`${tag} FAILED: ${firstLine}`);
        return new ToolMessage({
          tool_call_id: id,
          name,
          status: "error",
          content: JSON.stringify({ error: `The ${name} tool could not run with those arguments.` }),
        });
      }
    },
  });
}
