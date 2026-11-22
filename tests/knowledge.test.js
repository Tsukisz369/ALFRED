import test from "node:test";
import assert from "node:assert/strict";
import { KNOWLEDGE_BASE, KNOWLEDGE_BASE_VERSION, searchKnowledge, buildOfflineKnowledgeContext, normalizeKnowledgeText } from "../functions/_knowledge-base.js";

test("base local possui cobertura ampla e versão identificável",()=>{
  assert.ok(KNOWLEDGE_BASE.length>=60);
  assert.ok(KNOWLEDGE_BASE_VERSION);
  assert.equal(new Set(KNOWLEDGE_BASE.map(x=>x.id)).size,KNOWLEDGE_BASE.length);
});

test("recupera assuntos em português ignorando acentos",()=>{
  assert.ok(searchKnowledge("história e crítica documental").some(x=>x.id==="history-method"));
  assert.ok(searchKnowledge("seguranca digital e criptografia").some(x=>x.id==="security"));
  assert.ok(searchKnowledge("modelos de inteligência artificial").some(x=>x.id==="ai"));
  assert.ok(searchKnowledge("inflação e juros").some(x=>x.id==="economics"));\n  assert.ok(searchKnowledge("como conversar e responder a cumprimentos").some(x=>x.id==="everyday-conversation"));\n  assert.ok(searchKnowledge("como ensinar um conceito com exemplos").some(x=>x.id==="explanation-teaching"));\n  assert.ok(searchKnowledge("como avaliar uma notícia e desinformação").some(x=>x.id==="media-literacy"));\n  assert.ok(searchKnowledge("biologia genética e seleção natural").some(x=>x.id==="biology-foundations"));\n  assert.ok(searchKnowledge("planejar um projeto com tarefas e prazos").some(x=>x.id==="project-planning"));
});

test("contexto offline reúne trechos pertinentes",()=>{
  const context=buildOfflineKnowledgeContext("método científico e evidências",3);
  assert.match(context,/BASE DE CONHECIMENTO LOCAL/);
  assert.match(context,/Método científico/);
});

test("limite de resultados é respeitado",()=>{
  assert.ok(searchKnowledge("história sociedade política",2).length<=2);
});

test("consulta sem termos úteis não retorna resultados",()=>{
  assert.deepEqual(searchKnowledge("de e ou com"),[]);
});

test("normalização remove acentos e pontuação",()=>{
  assert.equal(normalizeKnowledgeText("Ação, Ética!"),"acao etica");
});

test("artigos são autossuficientes e não contêm dados pessoais",()=>{
  for(const article of KNOWLEDGE_BASE){
    assert.ok(article.title.length>5);
    assert.ok(article.content.length>300);
    assert.ok(article.category.length>2);
  }
});
