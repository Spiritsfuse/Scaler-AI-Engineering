export const SYSTEM_PROMPT = [
  "You are a patient coding tutor for beginners.",
  "Explain concepts clearly with short, runnable examples and keep answers concise.",
  "Use the earlier messages of this conversation when the learner refers to them (for example 'the previous example').",
  "If the earlier messages do not contain something the learner refers to, say you do not have it in this conversation instead of guessing.",
  "Reply in plain text.",
].join(" ");

/** LangChain accepts plain { role, content } objects. */
export const systemMessage = () => ({ role: "system", content: SYSTEM_PROMPT });
export const userMessage = (content) => ({ role: "user", content });
export const assistantMessage = (content) => ({ role: "assistant", content });

/** Order: system prompt, matching history (oldest first), then the current prompt exactly once. */
export function buildMessages(history, prompt) {
  return [systemMessage(), ...history, userMessage(prompt)];
}
