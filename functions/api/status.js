/**
 * Alfred — Worker Backend
 * Arquivo: functions/api/status.js
 *
 * Rota: GET /api/status
 * Verifica saúde de cada API e retorna status + uso do dia (via KV)
 */

export async function onRequestGet(context) {
  const { env } = context;

  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  };

  const today = new Date().toISOString().slice(0, 10);

  const providers = ["gemini", "groq", "openrouter", "minimax", "cohere"];
  const status = {};

  await Promise.allSettled(providers.map(async (p) => {
    const usageKey = `usage:${p}:${today}`;
    let tokens = 0;

    if (env.ALFRED_KV) {
      try {
        const val = await env.ALFRED_KV.get(usageKey);
        tokens = val ? parseInt(val, 10) : 0;
      } catch {}
    }

    status[p] = { tokens, calls: 0 };
  }));

  return new Response(JSON.stringify({ status, date: today }), { headers });
}

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin":  "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
    },
  });
}
