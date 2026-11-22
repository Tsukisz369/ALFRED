const PRIORITY_FILES = new Set(["package.json","wrangler.toml","vite.config.js","vitest.config.js","vitest.config.ts"]);
export function scoreSourcePath(path) {
  const p=String(path||"").toLowerCase();
  let score=0;
  if(PRIORITY_FILES.has(p))score+=100;
  if(p.startsWith("migrations/"))score+=95;
  if(/(^|\/)(test|tests|__tests__|spec)(\/|\.)/.test(p)||/\.(test|spec)\.[cm]?[jt]sx?$/.test(p))score+=90;
  if(/(^|\/)(functions|src)\//.test(p))score+=65;
  if(/prometheus|auth|chat|self-awareness|self\.js/.test(p))score+=35;
  if(p.startsWith(".github/workflows/"))score+=20;
  if(p.startsWith("public/"))score+=10;
  if(/(\.lock$|\.map$|\.min\.|\.svg$|\.png$|\.jpg$|\.webp$|\.pdf$|\.md$)/.test(p))score-=60;
  if(/(^|\/)(node_modules|dist|build|coverage|\.git)(\/|$)/.test(p))score-=200;
  if(/(^|\/)(\.env|secrets?)(\/|$)/.test(p))score-=300;
  return score;
}
export function selectEvidenceFiles(entries,maxFiles=32) {
  return (Array.isArray(entries)?entries:[])
    .filter(entry=>entry&&entry.type==="blob"&&Number(entry.size)<=180000&&scoreSourcePath(entry.path)>0)
    .sort((a,b)=>scoreSourcePath(b.path)-scoreSourcePath(a.path)||String(a.path).localeCompare(String(b.path)))
    .slice(0,Math.max(0,Number(maxFiles)||0));
}
export function withLineNumbers(source) {
  return String(source??"").split("\n").map((line,index)=>String(index+1).padStart(4," ")+" | "+line).join("\n");
}
