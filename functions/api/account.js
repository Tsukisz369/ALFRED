import { json, sameOrigin, getUser, rateLimit, sessionCookie } from "../_auth.js";

export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `account-delete:${user.id}`, 2, 3600);
  if (!rate.ok) return json({ error: "Limite de tentativas atingido." }, 429, rate.headers);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  if (body.confirmation !== "EXCLUIR MINHA CONTA") {
    return json({ error: "Confirmação incorreta. Digite EXCLUIR MINHA CONTA." }, 400);
  }
  try {
    // Remove primeiro os objetos binários do R2; os metadados são apagados em cascata.
    const files = await env.DB.prepare("SELECT storage_key FROM user_files WHERE user_id=?").bind(user.id).all().catch(()=>({results:[]}));
    if (env.FILES) {
      for (const file of files.results || []) {
        try { await env.FILES.delete(file.storage_key); } catch (error) {
          return json({ error: "Não foi possível remover todos os arquivos da biblioteca. A conta não foi excluída.", detail: error.message }, 502);
        }
      }
    }
    // O vínculo OAuth é apagado pela exclusão em cascata. Revogação remota pode exigir
    // configuração adicional do provedor e não é presumida aqui.
    const deleted = await env.DB.prepare("DELETE FROM users WHERE id=?").bind(user.id).run();
    if (!Number(deleted.meta?.changes || 0)) return json({ error: "A conta não foi encontrada." }, 404);
    return json({ ok: true, deleted: true, message: "Conta e registros vinculados removidos do banco do Alfred." }, 200, {
      "Set-Cookie": sessionCookie("", true)
    });
  } catch (error) {
    return json({ error: "Não foi possível concluir a exclusão da conta.", detail: error.message }, 500);
  }
}
