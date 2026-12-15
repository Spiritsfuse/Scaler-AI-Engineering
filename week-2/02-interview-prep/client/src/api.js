const base = import.meta.env.VITE_API_URL || "/api";

/** Calls the API and returns parsed JSON; throws Error(message) with the server's safe message on failure. */
export async function api(path, method = "GET", body) {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(describeError(data, res.status));
  return data;
}

function describeError(data, status) {
  const details = Array.isArray(data.details) ? data.details.map((d) => d.message).join("; ") : "";
  return [data.error || `Request failed (${status})`, details].filter(Boolean).join(": ");
}
