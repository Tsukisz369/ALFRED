import { json, getUser, rateLimit } from "../_auth.js";
import corpusCatalog from "../../knowledge/corpus-catalog.js";

const STOP = new Set(["que","como","qual","quais","quem","para","por","com","uma","das","dos","de","da","do","em","no","na","e","ou","the","and","for","of","in"]);

function normalize(value) {
  return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

export function searchCorpusCatalog(query, catalog = corpusCatalog, limit = 8) {
  const terms = normalize(query).split(" ").filter(term => term.length > 2 && !STOP.has(term)).slice(0, 12);
  if (!terms.length) return [];
  return (catalog.collections || []).map(collection => {
    const searchable = normalize([
      collection.id, collection.label, ...(collection.topics || []),
      ...(collection.sources || []).flatMap(source => [source.title, source.type, source.rights])
    ].join(" "));
    const matched = terms.filter(term => searchable.includes(term)).length;
    return { ...collection, score: matched / terms.length };
  }).filter(item => item.score >= Math.max(0.5, Math.ceil(terms.length * 0.5) / terms.length))
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label, "pt-BR"))
    .slice(0, Math.max(1, Math.min(12, Number(limit) || 8)));
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, "corpus:" + user.id, 30, 60);
  if (!rate.ok) return json({ error: "Limite de consultas ao catálogo atingido." }, 429, rate.headers);
  const url = new URL(request.url);
  const query = String(url.searchParams.get("q") || "").trim().slice(0, 300);
  if (query.length < 3) return json({ collections: [], query, searched: false });
  const limit = Math.max(1, Math.min(12, Number(url.searchParams.get("limit")) || 8));
  const collections = searchCorpusCatalog(query, corpusCatalog, limit);
  return json({
    collections, query, searched: true, catalogVersion: corpusCatalog.version,
    attributionRequired: true,
    notice: "Catálogo de fontes e edições. A presença de um link não significa que toda a obra esteja em domínio público ou licenciada para redistribuição."
  }, 200, { "Cache-Control": "private, no-store" });
}

export async function onRequestOptions() { return new Response(null, { status: 204 }); }
