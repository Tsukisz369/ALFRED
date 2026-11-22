// Arquitetura e leitura estática do repositório Alfred. Carregado pelo painel Autoconhecimento.

async function architectureScan(){
 const status=$("arch-status"),filesBox=$("arch-files");$("arch-scan").disabled=true;status.textContent="Lendo árvore e arquivos do GitHub…";
 try{
  const tr=await fetch("/api/github?tree=1",{credentials:"same-origin",cache:"no-store"});const td=await tr.json();if(!tr.ok||!td.connected)throw Error(td.error||"Conecte o GitHub para ler a árvore.");
  const all=(td.files||[]).map(x=>x.path);window.__alfredRepoFiles=all;
  const groups=[["Interface",p=>p.startsWith("public/")],["API e backend",p=>p.startsWith("functions/")],["Banco de dados",p=>p.startsWith("migrations/")||/\.sql$/i.test(p)],["Automação",p=>p.startsWith("automation-worker/")],["Configuração e documentação",p=>/^(wrangler\.toml|ALFRED_CONSTITUTION\.md|README\.md|\.github\/)/i.test(p)]];
  const count=all.length;$("arch-summary").innerHTML=[["Arquivos indexados",count],["Commit analisado",String(td.commit||"").slice(0,7)],["Branch",td.branch||"—"],["Árvore truncada",td.truncated?"Sim":"Não"]].map(([a,b])=>'<div class="arch-node"><small>'+esc(a)+'</small><strong>'+esc(b)+'</strong></div>').join("");
  $("arch-map").innerHTML=groups.map(([name,test])=>{const n=all.filter(test);return '<div class="arch-node"><strong>'+esc(name)+'</strong><div class="big">'+n.length+'</div><small>'+esc(n.slice(0,5).join(" · ")||"Nenhum arquivo identificado")+(n.length>5?" · …":"")+'</small><div class="arch-meter"><i style="width:'+Math.min(100,count?n.length/count*100:0)+'%"></i></div></div>';}).join("");
  renderArchFiles(all);
  const priorities=["functions/_auth.js","functions/api/github.js","functions/api/self.js","functions/api/self-awareness.js","functions/api/memory.js","functions/api/evaluation.js","wrangler.toml","ALFRED_CONSTITUTION.md","migrations/0002_evolution.sql","public/autoconhecimento.html"];
  const chosen=priorities.filter(p=>all.includes(p)).slice(0,8);
  const params=new URLSearchParams({files:"1"});chosen.forEach(p=>params.append("path",p));
  let contents=[];if(chosen.length){const fr=await fetch("/api/github?"+params.toString(),{credentials:"same-origin",cache:"no-store"});const fd=await fr.json();if(fr.ok)contents=fd.files||[];else status.textContent="Árvore lida; leitura de lote limitada: "+(fd.detail||fd.error||"");}
  window.__alfredArchContents=contents;
  const imports=[],endpoints=[],findings=[];
  for(const file of contents){const src=file.content||"";for(const m of src.matchAll(/(?:from\s*|import\s*\()\s*["']([^"']+)["']/g))imports.push({from:file.path,to:m[1]});for(const m of src.matchAll(/["']\/api\/([a-zA-Z0-9_/?=-]+)/g))endpoints.push({from:file.path,to:"/api/"+m[1]});
   if(/TODO|FIXME|XXX/.test(src))findings.push({kind:"Pendência registrada",file:file.path,detail:"O arquivo contém marcadores TODO/FIXME/XXX; revisar contexto."});
   if(/catch\s*\([^)]*\)\s*\{\s*\}/.test(src))findings.push({kind:"Tratamento silencioso",file:file.path,detail:"Há ao menos um catch vazio; avaliar se falhas importantes estão sendo ocultadas."});
   if(/localStorage/.test(src)&&/token|secret|password|api.?key/i.test(src))findings.push({kind:"Revisão de armazenamento",file:file.path,detail:"Há uso de localStorage e termos relacionados a credenciais; confirmar que segredos não são persistidos no navegador."});
  }
  const mapEdges=imports.slice(0,30).map(x=>esc(x.from)+" → "+esc(x.to));const apiList=[...new Set(endpoints.map(x=>x.to))].slice(0,20);
  $("arch-findings").innerHTML='<div class="item"><strong>Dependências importadas identificadas ('+imports.length+')</strong><small>'+(mapEdges.join("<br>")||"Nenhuma importação estática encontrada nos arquivos lidos.")+'</small></div><div class="item"><strong>Rotas API referenciadas ('+apiList.length+')</strong><small>'+esc(apiList.join(" · ")||"Nenhuma rota identificada nos arquivos lidos.")+'</small></div>'+(findings.length?findings.map(x=>'<div class="item"><strong>'+esc(x.kind)+' — '+esc(x.file)+'</strong><small>'+esc(x.detail)+'</small></div>').join(""):'<div class="item"><strong>Nenhum marcador heurístico encontrado</strong><small>Isso não comprova ausência de bugs.</small></div>');
  status.textContent="Análise concluída: "+all.length+" caminhos indexados; "+contents.length+" arquivos lidos. Commit "+String(td.commit||"").slice(0,7)+".";
 }catch(e){status.textContent=e.message;filesBox.textContent="Não foi possível carregar os arquivos.";}finally{$("arch-scan").disabled=false;}
}
function renderArchFiles(paths){const q=($("arch-filter").value||"").toLowerCase();const shown=(paths||[]).filter(p=>p.toLowerCase().includes(q)).slice(0,250);$("arch-files").innerHTML=shown.map(p=>'<div class="arch-file"><span>'+esc(p)+'</span><button data-arch-file="'+esc(p)+'">Ler</button></div>').join("")||'<div class="empty">Nenhum caminho corresponde ao filtro.</div>';}
async function readArchFile(path){if(!path)return;const box=$("arch-reader");box.textContent="Lendo "+path+"…";try{const u=new URLSearchParams({path});const r=await fetch("/api/github?"+u.toString(),{credentials:"same-origin",cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.detail||d.error||"Falha ao ler arquivo.");const f=d.file;box.textContent=f.path+" · "+f.size+" bytes · SHA "+f.sha+"\n\n"+f.content;}catch(e){box.textContent=e.message;}}
$("arch-scan").addEventListener("click",architectureScan);$("arch-filter").addEventListener("input",()=>renderArchFiles(window.__alfredRepoFiles||[]));$("arch-files").addEventListener("click",e=>{const b=e.target.closest("[data-arch-file]");if(b)readArchFile(b.dataset.archFile);});$("arch-read").addEventListener("click",()=>readArchFile($("arch-path").value.trim()));
