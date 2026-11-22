import test from "node:test";
import assert from "node:assert/strict";
import { scoreSourcePath, selectEvidenceFiles, withLineNumbers } from "../functions/api/prometheus-evidence.mjs";

test("prioriza configuração, migrações e testes",()=>{
  assert.ok(scoreSourcePath("package.json")>scoreSourcePath("README.md"));
  assert.ok(scoreSourcePath("migrations/0001_initial.sql")>scoreSourcePath("public/about.html"));
  assert.ok(scoreSourcePath("tests/prometheus.test.mjs")>scoreSourcePath("public/about.html"));
});

test("não seleciona segredos, dependências ou arquivos de build",()=>{
  for(const path of [".env","secrets/token.txt","node_modules/pkg/index.js","dist/bundle.js","coverage/report.html"])
    assert.equal(scoreSourcePath(path)>0,false,path);
});

test("seleciona somente arquivos relevantes e respeita limite",()=>{
  const entries=[
    {type:"blob",path:"README.md",size:100},
    {type:"blob",path:"functions/api/prometheus.js",size:100},
    {type:"blob",path:"migrations/0001_initial.sql",size:100},
    {type:"blob",path:".env",size:100},
    {type:"tree",path:"functions",size:0}
  ];
  const selected=selectEvidenceFiles(entries,2);
  assert.equal(selected.length,2);
  assert.ok(selected.some(x=>x.path==="migrations/0001_initial.sql"));
  assert.ok(selected.some(x=>x.path==="functions/api/prometheus.js"));
});

test("ordena os arquivos de forma estável em caso de empate",()=>{
  const entries=["functions/z.js","functions/a.js"].map(path=>({type:"blob",path,size:10}));
  assert.deepEqual(selectEvidenceFiles(entries,2).map(x=>x.path),["functions/a.js","functions/z.js"]);
});

test("anexa números de linha explícitos ao conteúdo",()=>{
  assert.equal(withLineNumbers("const a = 1;\nreturn a;"),"   1 | const a = 1;\n   2 | return a;");
});
