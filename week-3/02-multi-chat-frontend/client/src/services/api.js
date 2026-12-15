const BASE = import.meta.env?.VITE_API_URL || "/api";

/** Error with a safe, user-facing message (the API never forwards upstream error text). */
async function readError(res) {
  try {
    const data = await res.json();
    return data.error || `Request failed (HTTP ${res.status})`;
  } catch {
    return `Request failed (HTTP ${res.status})`;
  }
}

/** POST /api/tutor/chat. Resolves with the reply text; rejects with an Error whose message can be shown. */
export async function sendChat(conversationId, prompt) {
  const res = await fetch(`${BASE}/tutor/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId, prompt }),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = await res.json();
  if (data.conversationId !== conversationId) throw new Error("The server answered for a different conversation");
  return data.response;
}

/** DELETE /api/tutor/conversations/:id - forgets the SERVER-side history for that ID only. */
export async function deleteConversation(conversationId) {
  const res = await fetch(`${BASE}/tutor/conversations/${encodeURIComponent(conversationId)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(await readError(res));
}
