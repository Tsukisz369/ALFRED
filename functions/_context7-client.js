export function isContext7Configured(env = {}) {
  return Boolean(String(env.CONTEXT7_API_KEY || "").trim());
}

export async function fetchContext7(env, input, init = {}) {
  const apiKey = String(env?.CONTEXT7_API_KEY || "").trim();
  if (!apiKey) throw new Error("Context7 exige a Secret CONTEXT7_API_KEY.");
  const headers = new Headers(init.headers || {});
  headers.set("Accept", "application/json");
  headers.set("Authorization", "Bearer " + apiKey);
  return fetch(input, { ...init, headers });
}
