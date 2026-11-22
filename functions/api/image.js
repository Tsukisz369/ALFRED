import { json, getUser, rateLimit } from "../_auth.js";

export async function onRequestPost({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  if (!env.AI) return json({ error: "Workers AI ainda não está conectado. Configure o binding AI no projeto Pages." }, 503);
  const rate = await rateLimit(request, env, `image:${user.id}`, 2, 60);
  if (!rate.ok) return json({ error: "Aguarde antes de gerar outra imagem." }, 429);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
  const prompt = String(body.prompt || "").trim();
  if (!prompt || prompt.length > 1800) return json({ error: "Descreva a imagem em até 1.800 caracteres." }, 400);

  try {
    const result = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {
      prompt,
      steps: 4,
      width: 512,
      height: 512
    });
    if (!result?.image) throw new Error("O modelo não retornou uma imagem.");
    return json({ image: "data:image/jpeg;base64," + result.image, model: "FLUX.1 schnell" });
  } catch (err) {
    return json({ error: err?.message || "Falha na geração de imagem." }, 502);
  }
}
