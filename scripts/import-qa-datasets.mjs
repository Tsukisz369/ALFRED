#!/usr/bin/env node
import { createReadStream, mkdirSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";
import { createGunzip } from "node:zlib";
import { join } from "node:path";

const [input, dataset, outputDir = "tmp/qa-sql", languageFilter = "all"] = process.argv.slice(2);
if (!input || !["mkqa","natural-questions"].includes(dataset) || !/^(?:all|[a-z]{2,3}(?:-[a-z0-9]{2,8})?)$/i.test(languageFilter)) {
  console.error("Uso: node scripts/import-qa-datasets.mjs <arquivo.jsonl> <mkqa|natural-questions> [pasta-saida] [idioma|all]");
  process.exit(2);
}
const SOURCES = {
  mkqa: { url:"https://huggingface.co/datasets/apple/mkqa", license:"CC BY-SA 3.0" },
  "natural-questions": { url:"https://github.com/google-research-datasets/natural-questions", license:"CC BY-SA 3.0 para os dados; confira os termos do código separadamente" }
};
function sql(value) { return value == null ? "NULL" : "'" + String(value).replace(/'/g,"''").replace(/\u0000/g,"") + "'"; }
function stableId(value) { return createHash("sha256").update(dataset + "|" + value).digest("hex"); }
function answerText(value) {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(answerText).filter(Boolean).join(" / ");
  if (value && typeof value === "object") {
    if (value.type === "unanswerable") return "";
    return String(value.text || value.answer || value.entity || "").trim();
  }
  return "";
}
function mkqa(row, language = "all") {
  const output = [];
  const queries = row.queries && typeof row.queries === "object" ? row.queries : {en:row.query};
  for (const [lang,question] of Object.entries(queries).filter(([lang]) => language === "all" || lang.toLowerCase() === language.toLowerCase())) {
    const answers = row.answers?.[lang] ?? row.answers?.en ?? [];
    const answer = answerText(answers);
    if (question && answer) output.push({key:String(row.example_id || row.id || question) + "|" + lang,question,answer,lang});
  }
  return output;
}
function natural(row, language = "all") {
  if (language !== "all" && language.toLowerCase() !== "en") return [];
  const question = String(row.question_text || row.question || "").trim();
  if (!question) return [];
  const tokens = Array.isArray(row.document_tokens) ? row.document_tokens : [];
  const annotations = Array.isArray(row.annotations) ? row.annotations : [];
  const answers = [];
  for (const annotation of annotations) {
    const short = Array.isArray(annotation.short_answers) ? annotation.short_answers : [];
    for (const item of short) {
      const start = Number(item.start_token), end = Number(item.end_token);
      if (Number.isInteger(start) && Number.isInteger(end) && end > start && end-start < 120) {
        answers.push(tokens.slice(start,end).map(token=>typeof token==="string"?token:token?.token||"").join(" "));
      }
    }
    if (!answers.length && annotation.long_answer) {
      const start=Number(annotation.long_answer.start_token),end=Number(annotation.long_answer.end_token);
      if(Number.isInteger(start)&&Number.isInteger(end)&&end>start&&end-start<300)
        answers.push(tokens.slice(start,end).map(token=>typeof token==="string"?token:token?.token||"").join(" "));
    }
  }
  const answer = answers.map(x=>x.replace(/\s+/g," ").trim()).filter(Boolean).sort((a,b)=>a.length-b.length)[0] || answerText(row.answer);
  return answer ? [{key:String(row.example_id || row.id || question),question,answer,lang:"en"}] : [];
}
function sqlRow(item,split) {
  const source=SOURCES[dataset],id=stableId(item.key);
  return "(" + [id,dataset,item.question,item.answer,item.lang,source.license,source.url,split,JSON.stringify({upstream_id:item.key}),new Date().toISOString()].map(sql).join(",") + ")";
}
mkdirSync(outputDir,{recursive:true});
const inputStream=createReadStream(input);
const decodedStream=input.toLowerCase().endsWith(".gz")?inputStream.pipe(createGunzip()):inputStream;
const reader=createInterface({input:decodedStream,crlfDelay:Infinity});
let batch=[],batchBytes=0,fileNo=0,total=0,skipped=0;
const MAX_SQL_BYTES=80000;
const SQL_PREFIX="INSERT OR IGNORE INTO qa_examples (id,dataset,question,answer,language,license,source_url,split,metadata_json,created_at) VALUES\\n";
const split=input.match(/(train|dev|test)/i)?.[1]?.toLowerCase() || "unspecified";
function flushBatch() {
  if (!batch.length) return;
  const sqlText=SQL_PREFIX+batch.join(",\\n")+";\\n";
  writeFileSync(join(outputDir,"part-"+String(++fileNo).padStart(5,"0")+".sql"),sqlText);
  batch=[];
  batchBytes=0;
}
for await (const line of reader) {
  if (!line.trim()) continue;
  let row; try { row=JSON.parse(line); } catch { skipped++; continue; }
  const normalized=dataset==="mkqa"?mkqa(row,languageFilter):natural(row,languageFilter);
  for (const item of normalized) {
    if (item.question.length<3 || item.answer.length<1 || item.answer.length>12000) { skipped++; continue; }
    batch.push(sqlRow(item,split)); total++;
    if (batch.length>=200) {
      const sqlText="INSERT OR IGNORE INTO qa_examples (id,dataset,question,answer,language,license,source_url,split,metadata_json,created_at) VALUES\n"+batch.join(",\n")+";\n";
      writeFileSync(join(outputDir,"part-"+String(++fileNo).padStart(5,"0")+".sql"),sqlText);
      batch=[];
    }
  }
}
if (batch.length) {
  const sqlText="INSERT OR IGNORE INTO qa_examples (id,dataset,question,answer,language,license,source_url,split,metadata_json,created_at) VALUES\n"+batch.join(",\n")+";\n";
  writeFileSync(join(outputDir,"part-"+String(++fileNo).padStart(5,"0")+".sql"),sqlText);
}
console.log(JSON.stringify({dataset,input,outputDir,language:languageFilter,rows:total,skipped,files:fileNo,split,source:SOURCES[dataset]},null,2));
