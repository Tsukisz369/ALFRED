export default {
  async fetch(request, env) {
    if (request.method !== "POST") return Response.json({ service: "alfred-code-sandbox", status: "online" });
    if (!env.SANDBOX_SECRET || request.headers.get("X-Alfred-Sandbox-Key") !== env.SANDBOX_SECRET) {
      return Response.json({ error: "Não autorizado." }, { status: 403 });
    }
    let body;
    try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido." }, { status: 400 }); }
    const code = String(body.code || "");
    if (!code.trim() || code.length > 16000) return Response.json({ error: "Envie código JavaScript de até 16 KB." }, { status: 400 });
    try {
      const source = `
        import { WorkerEntrypoint } from "cloudflare:workers";
        export class Code extends WorkerEntrypoint {
          async evaluate() {
            ${code}
          }
        }
      `;
      const sandbox = env.LOADER.load({
        compatibilityDate: "2026-11-21",
        mainModule: "code.js",
        modules: { "code.js": source },
        globalOutbound: null,
        limits: { cpuMs: 1000 }
      });
      const result = await sandbox.getEntrypoint("Code").evaluate();
      let serialized;
      try { serialized = JSON.stringify(result); } catch { throw new Error("O resultado não pode ser convertido para JSON."); }
      if (serialized && serialized.length > 50000) throw new Error("Resultado maior que 50 KB.");
      return Response.json({ ok: true, result: result === undefined ? null : result, runtime: "Cloudflare Dynamic Worker" });
    } catch (error) {
      return Response.json({ ok: false, error: String(error?.message || error).slice(0, 3000) }, { status: 400 });
    }
  }
};
