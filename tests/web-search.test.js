import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSearchText, parseDuckDuckGoResults } from "../functions/_web-search.js";

test("normaliza acentos e pontuação para pesquisa", () => {
  assert.equal(normalizeSearchText("Pokémon: trajetória de Abreuolindo!"), "pokemon trajetoria de abreuolindo");
});

test("extrai título, resumo e URL de resultados DuckDuckGo", () => {
  const html = '<div class="result results_links"><a rel="nofollow" class="result__a" href="https://www.smogon.com/forums/members/abreuolindo.123/">Abreuolindo - Smogon Forums</a><a class="result__snippet">Perfil e atividade do usuário Abreuolindo na comunidade Smogon.</a></div>';
  const results = parseDuckDuckGoResults(html, "qual a trajetória de Abreuolindo na Smogon");
  assert.equal(results.length, 1);
  assert.match(results[0].title, /Abreuolindo/);
  assert.match(results[0].snippet, /comunidade Smogon/);
  assert.equal(results[0].source, "smogon.com");
  assert.match(results[0].url, /^https:\/\/www\.smogon\.com\//);
});

test("resolve redirecionamento DuckDuckGo e decodifica entidades", () => {
  const target = encodeURIComponent("https://example.org/perfil?id=42");
  const html = '<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=' + target + '">Perfil &amp; histórico</a><div class="result__snippet">Histórico do perfil.</div></div>';
  const results = parseDuckDuckGoResults(html, "perfil histórico");
  assert.equal(results.length, 1);
  assert.equal(results[0].url, "https://example.org/perfil?id=42");
  assert.equal(results[0].title, "Perfil & histórico");
});

test("não retorna resultados sem correspondência lexical mínima", () => {
  const html = '<div class="result"><a class="result__a" href="https://example.org/">Receita de bolo</a><div class="result__snippet">Como preparar uma sobremesa.</div></div>';
  assert.deepEqual(parseDuckDuckGoResults(html, "trajetória de Abreuolindo na Smogon"), []);
});
