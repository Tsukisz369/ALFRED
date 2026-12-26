import { json, getUser, rateLimit } from "../_auth.js";

function fromB64(value) {
  const raw = atob(String(value || "").replace(/\s/g, ""));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
function fromHex(value) {
  if (!/^[a-f0-9]{64}$/i.test(value || "")) throw new Error("Chave de criptografia indisponível.");
  return new Uint8Array((value.match(/.{2}/g) || []).map(x => parseInt(x, 16)));
}
async function decryptToken(row, env) {
  const key = await crypto.subtle.importKey("raw", fromHex(env.GITHUB_TOKEN_ENCRYPTION_KEY), { name: "AES-GCM" }, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(row.iv) }, key, fromB64(row.encrypted_token));
  return new TextDecoder().decode(plain);
}
async function gh(url, token) {
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Alfred-Self-Knowledge" },
    signal: AbortSignal.timeout(12000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "GitHub HTTP " + response.status);
  return data;
}
function decodeContent(data) {
  if (!data?.content || data.encoding !== "base64") return "";
  const bytes = fromB64(data.content);
  return new TextDecoder().decode(bytes);
}
function extractDesign(html) {
  const style = html.match(/:root\s*\{([^}]+)\}/i)?.[1] || "";
  const tokens = style.split(";").map(x => x.trim()).filter(x => /^--/.test(x) && /(color|bg-|roxo|fonte|borda)/i.test(x)).slice(0, 35);
  const fonts = [...new Set([...html.matchAll(/font-family\s*:\s*([^;}{]+)/gi)].map(m => m[1].trim().replace(/['"]/g, "").slice(0, 90)))].slice(0, 12);
  const classes = [...new Set([...html.matchAll(/\.([a-zA-Z][\w-]*)\s*\{/g)].map(m => m[1]))];
  return { designTokens: tokens, fonts, cssClassCount: classes.length, representativeComponents: classes.filter(x => /sidebar|mensag|balao|composer|login|modal|menu|botao|painel|chat/i.test(x)).slice(0, 35) };
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `self-knowledge:${user.id}`, 8, 60);
  if (!rate.ok) return json({ error: "Aguarde um minuto antes de atualizar o autoconhecimento." }, 429, rate.headers);

  if (!env.DB || !env.GITHUB_TOKEN_ENCRYPTION_KEY) {
    return json({ available: false, githubConnected: false, reason: "A integração GitHub ou sua chave de criptografia ainda não está configurada.", deploymentStatus: "not_connected" });
  }

  try {
    const connection = await env.DB.prepare("SELECT repo_owner, repo_name, default_branch, encrypted_token, iv FROM github_connections WHERE user_id = ?").bind(user.id).first();
    if (!connection) {
      return json({ available: false, githubConnected: false, reason: "Conecte o repositório GitHub do Alfred no painel GitHub para habilitar a leitura da própria evolução.", deploymentStatus: "not_connected" });
    }

    const token = await decryptToken(connection, env);
    const base = "https://api.github.com/repos/" + encodeURIComponent(connection.repo_owner) + "/" + encodeURIComponent(connection.repo_name);
    const branch = connection.default_branch || "main";
    const ref = await gh(base + "/git/ref/heads/" + encodeURIComponent(branch), token);
    const headSha = ref.object?.sha;
    const commits = await gh(base + "/commits?sha=" + encodeURIComponent(branch) + "&per_page=10", token);
    const commitDetails = await Promise.all((Array.isArray(commits) ? commits : []).slice(0, 10).map(async item => {
      try {
        const detail = await gh(base + "/commits/" + encodeURIComponent(item.sha), token);
        return {
          sha: item.sha,
          shortSha: String(item.sha || "").slice(0, 7),
          date: item.commit?.author?.date || item.commit?.committer?.date || null,
          author: item.commit?.author?.name || null,
          message: String(item.commit?.message || "").slice(0, 240),
          files: (detail.files || []).slice(0, 25).map(file => ({
            path: file.filename, status: file.status,
            additions: file.additions || 0, deletions: file.deletions || 0
          }))
        };
      } catch {
        return { sha: item.sha, shortSha: String(item.sha || "").slice(0, 7), message: String(item.commit?.message || "").slice(0, 240), files: [], detailUnavailable: true };
      }
    }));

    let design = null;
    let architectureFiles = [];
    try {
      const tree = await gh(base + "/git/trees/" + encodeURIComponent(headSha) + "?recursive=1", token);
      architectureFiles = (tree.tree || []).filter(item => item.type === "blob" && /^(functions\/api\/|public\/|migrations\/|automation-worker\/|ALFRED_CONSTITUTION\.md|wrangler\.toml)/.test(item.path))
        .map(item => item.path).slice(0, 100);
    } catch {}

    try {
      const indexData = await gh(base + "/contents/public/index.html?ref=" + encodeURIComponent(branch), token);
      if (Number(indexData.size || 0) <= 450000) design = extractDesign(decodeContent(indexData));
    } catch {}

    return json({
      available: true,
      githubConnected: true,
      repository: connection.repo_owner + "/" + connection.repo_name,
      branch,
      sourceCommit: headSha,
      sourceVersion: String(headSha || "").slice(0, 7),
      sourceUpdatedAt: commitDetails[0]?.date || null,
      versionHistory: commitDetails,
      architectureFiles,
      currentDesign: design,
      deploymentStatus: "not_connected",
      deploymentNote: "Esta leitura confirma o código no GitHub. Não confirma que esse commit já foi publicado no Cloudflare Pages."
    });
  } catch (error) {
    return json({ available: false, githubConnected: true, error: "Não foi possível atualizar o autoconhecimento pelo GitHub.", detail: error.message, deploymentStatus: "not_connected" }, 502);
  }
}
