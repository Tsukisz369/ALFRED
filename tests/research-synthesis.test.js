import test from "node:test";
import assert from "node:assert/strict";
import { synthesizeResearchEvidence } from "../functions/_research-synthesis.js";

test("gera síntese estruturada quando há apenas um resultado com estatísticas", () => {
  const text = synthesizeResearchEvidence("Qual a trajetória de Abreuolindo na Smogon?", [{
    title: "abreuolindo's history - SmogonArchives",
    snippet: "Competitor Played From September 2025 to September 2025 Player Score -60 Rank # 20098 Overall record 0 - 3 0% winrate",
    url: "https://www.smogon-unofficial-archives.com/player/707057",
    source: "smogon-unofficial-archives.com"
  }]);
  assert.match(text, /setembro de 2025/);
  assert.match(text, /registro 0-3/);
  assert.match(text, /0% de vitórias/);
  assert.match(text, /posição #20098/);
  assert.match(text, /apenas um registro útil/);
  assert.match(text, /SmogonArchives/);
});

test("organiza registros datados antes dos resultados sem data", () => {
  const text = synthesizeResearchEvidence("histórico competitivo", [
    { title: "Torneio recente", snippet: "Participou em 2026.", url: "https://example.org/recent", source: "example.org" },
    { title: "Registro anterior", snippet: "Played from March 2025 to April 2025.", url: "https://example.org/old", source: "example.org" }
  ]);
  assert.ok(text.indexOf("março de 2025") < text.indexOf("Torneio recente"));
  assert.match(text, /não significa que ele não ocorreu/);
});

test("não inventa uma resposta quando não há fontes utilizáveis", () => {
  assert.equal(synthesizeResearchEvidence("pergunta", []), null);
});
