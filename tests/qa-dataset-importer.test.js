import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { gzipSync } from "node:zlib";

function runImport(dataset,rows,gzip=false){
  const dir=mkdtempSync(join(tmpdir(),"alfred-qa-"));
  const input=join(dir,gzip?"data.jsonl.gz":"data.jsonl");
  const output=join(dir,"sql");
  const jsonl=rows.map(row=>JSON.stringify(row)).join("\n")+"\n";
  writeFileSync(input,gzip?gzipSync(jsonl):jsonl);
  const result=spawnSync(process.execPath,["scripts/import-qa-datasets.mjs",input,dataset,output],{encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  const sql=readdirSync(output).sort().map(name=>readFileSync(join(output,name),"utf8")).join("\n");
  return {dir,sql,stdout:result.stdout};
}

test("importador MKQA lê gzip e preserva perguntas/respostas multilíngues",()=>{
  const result=runImport("mkqa",[{
    example_id:"mkqa-1",
    query:"who wrote Hamlet?",
    queries:{en:"who wrote Hamlet?",pt:"quem escreveu Hamlet?"},
    answers:{en:[{type:"entity",text:"William Shakespeare"}],pt:[{type:"entity",text:"William Shakespeare"}]}
  }],true);
  try {
    assert.match(result.sql,/quem escreveu Hamlet/);
    assert.match(result.sql,/William Shakespeare/);
    assert.match(result.sql,/CC BY-SA 3\.0/);
    assert.equal((result.sql.match(/\),\n\(/g)||[]).length,1);
  } finally { rmSync(result.dir,{recursive:true,force:true}); }
});

test("importador Natural Questions extrai respostas curtas dos tokens",()=>{
  const result=runImport("natural-questions",[{
    example_id:"nq-1",
    question_text:"Who wrote Hamlet?",
    document_tokens:[{token:"William"},{token:"Shakespeare"}],
    annotations:[{short_answers:[{start_token:0,end_token:2}],long_answer:{start_token:-1,end_token:-1}}]
  }]);
  try {
    assert.match(result.sql,/Who wrote Hamlet/);
    assert.match(result.sql,/William Shakespeare/);
    assert.match(result.sql,/natural-questions/);
    assert.match(result.sql,/naturalquestions|natural-questions/);
  } finally { rmSync(result.dir,{recursive:true,force:true}); }
});
