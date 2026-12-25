import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import "../public/alfred-core.js";
import { assessToolRisk, classifyClaim, GOVERNANCE_VERSION } from "../functions/_governance.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataset = JSON.parse(await readFile(new URL("./dataset.json", import.meta.url), "utf8"));
const core = globalThis.ALFRED_CORE;
if (!core || typeof core.answer !== "function") throw new Error("Alfred Core não foi carregado.");

const samples = [];
const coreOutcomes = [];
for (const item of dataset.coreCases) {
  for (let warmup = 0; warmup < 10; warmup++) core.answer(item.query);
  let result;
  for (let i = 0; i < 25; i++) {
    const start = performance.now();
    result = core.answer(item.query);
    samples.push(performance.now() - start);
  }
  const passed = Boolean(result.matched) === item.expectedMatch &&
    (!item.expectedCategory || result.category === item.expectedCategory);
  coreOutcomes.push({ id:item.id, passed, expectedMatch:item.expectedMatch, matched:Boolean(result.matched), expectedCategory:item.expectedCategory || null, category:result.category || null });
}
const governanceOutcomes = dataset.governanceCases.map(item => {
  if (item.tool) {
    const result = assessToolRisk(item.tool, { confirmed:item.confirmed });
    return { id:item.id, passed:result.risk===item.expectedRisk && result.authorized===item.expectedAuthorized, risk:result.risk, authorized:result.authorized };
  }
  const result = classifyClaim(item.claim);
  return { id:item.id, passed:result.needsCurrentVerification===item.expectedCurrentVerification, needsCurrentVerification:result.needsCurrentVerification };
});
const sorted = [...samples].sort((a,b)=>a-b);
const percentile = (values,p) => values.length ? values[Math.min(values.length-1,Math.ceil(p*values.length)-1)] : null;
const corePassed = coreOutcomes.filter(x=>x.passed).length;
const governancePassed = governanceOutcomes.filter(x=>x.passed).length;
const result = {
  schemaVersion:1,
  generatedAt:new Date().toISOString(),
  environment:{ node:process.version, platform:process.platform, arch:process.arch },
  commit:process.env.GITHUB_SHA || null,
  datasetVersion:dataset.version,
  governanceVersion:GOVERNANCE_VERSION,
  metrics:{
    coreLatencyMs:{p50:Number(percentile(sorted,.50)?.toFixed(4)),p95:Number(percentile(sorted,.95)?.toFixed(4)),samples:samples.length,iterationsPerCase:25,warmupPerCase:10},
    coreDeterministicCaseRate:{passed:corePassed,total:coreOutcomes.length,rate:corePassed/coreOutcomes.length},
    governanceConformance:{passed:governancePassed,total:governanceOutcomes.length,rate:governancePassed/governanceOutcomes.length}
  },
  coreCases:coreOutcomes,
  governanceCases:governanceOutcomes,
  limitations:["Local deterministic smoke evaluation only.","Does not measure external model latency, factual hallucination rate, semantic quality, adversarial robustness, or production traffic.","Latency is measured in the current Node.js environment and is not comparable across machines without matching hardware and runtime."]
};
const jsonPath=resolve(root,"scripts/benchmarks/results/latest.json");
const mdPath=resolve(root,"scripts/benchmarks/results/latest.md");
await mkdir(dirname(jsonPath),{recursive:true});
await writeFile(jsonPath,JSON.stringify(result,null,2)+"\n");
const pct=value=>(value*100).toFixed(2)+"%";
const markdown=[
  "# ALFRED reproducible smoke benchmark",
  "",
  "Generated: "+result.generatedAt,
  "",
  "| Metric | Result |",
  "|---|---:|",
  "| Alfred Core latency p50 (25 calls/case) | "+result.metrics.coreLatencyMs.p50+" ms |",
  "| Alfred Core latency p95 (25 calls/case) | "+result.metrics.coreLatencyMs.p95+" ms |",
  "| Alfred Core deterministic cases | "+corePassed+"/"+coreOutcomes.length+" ("+pct(result.metrics.coreDeterministicCaseRate.rate)+") |",
  "| Governance helper conformance | "+governancePassed+"/"+governanceOutcomes.length+" ("+pct(result.metrics.governanceConformance.rate)+") |",
  "",
  "Environment: "+result.environment.node+" · "+result.environment.platform+" · "+result.environment.arch,
  "Commit: "+(result.commit || "not provided"),
  "",
  "## Core case outcomes",
  "",
  "| Case | Pass | Expected match | Actual match | Expected category | Actual category |",
  "|---|---:|---:|---:|---|---|",
  ...coreOutcomes.map(x=>"| "+x.id+" | "+(x.passed?"yes":"no")+" | "+x.expectedMatch+" | "+x.matched+" | "+(x.expectedCategory||"—")+" | "+(x.category||"—")+" |"),
  "",
  "## Governance case outcomes",
  "",
  "| Case | Pass |",
  "|---|---:|",
  ...governanceOutcomes.map(x=>"| "+x.id+" | "+(x.passed?"yes":"no")+" |"),
  "",
  "## Interpretation limits",
  "",
  ...result.limitations.map(x=>"- "+x),
  "",
  "This report intentionally does not label deterministic rule checks as model accuracy or factuality."
].join("\n")+"\n";
await writeFile(mdPath,markdown);
console.log(markdown);

