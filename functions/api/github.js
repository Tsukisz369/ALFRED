import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

async function ensureTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS github_connections (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      repo_owner TEXT NOT NULL, repo_name TEXT NOT NULL, default_branch TEXT NOT NULL,
      encrypted_token TEXT NOT NULL, iv TEXT NOT NULL, updated_at TEXT NOT NULL
    )
  `).run();
}
function fromHex(value) {
  if (!/^[a-f0-9]{64}$/i.test(value || "")) throw new Error("GITHUB_TOKEN_ENCRYPTION_KEY deve ter exatamente 64 caracteres hexadecimais.");
  return new Uint8Array((value.match(/.{2}/g)||[]).map(x=>parseInt(x,16)));
}
function toB64(bytes) {
  let s=""; for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b); return btoa(s);
}
function fromB64(text) {
  const s=atob(text); const out=new Uint8Array(s.length); for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i); return out;
}
async function encryptToken(token, env) {
  const key=await crypto.subtle.importKey("raw",fromHex(env.GITHUB_TOKEN_ENCRYPTION_KEY),{name:"AES-GCM"},false,["encrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(token));
  return {encrypted_token:toB64(encrypted),iv:toB64(iv)};
}
async function decryptToken(row, env) {
  const key=await crypto.subtle.importKey("raw",fromHex(env.GITHUB_TOKEN_ENCRYPTION_KEY),{name:"AES-GCM"},false,["decrypt"]);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(row.iv)},key,fromB64(row.encrypted_token));
  return new TextDecoder().decode(plain);
}
function apiHeaders(token) {
  return { "Authorization":"Bearer "+token, "Accept":"application/vnd.github+json", "X-GitHub-Api-Version":"2022-11-28", "User-Agent":"Alfred-Assistant" };
}
export async function getConnection(db,userId) {
  await ensureTable(db);
  return db.prepare("SELECT * FROM github_connections WHERE user_id=?").bind(userId).first();
}
function validPath(path) {
  return typeof path==="string" && path.length>0 && path.length<=400 && !path.startsWith("/") && !path.split("/").some(p=>p===".."||p==="."||!p);
}
export async function githubFetch(url,token,options={}) {
  const response=await fetch(url,{...options,headers:{...apiHeaders(token),...(options.headers||{})},signal:AbortSignal.timeout(20000)});
  let data={};try{data=await response.json();}catch{}
  if(!response.ok) throw new Error(data.message||"GitHub respondeu HTTP "+response.status);
  return data;
}
export function repoApi(row, suffix) {
  return "https://api.github.com/repos/"+encodeURIComponent(row.repo_owner)+"/"+encodeURIComponent(row.repo_name)+suffix;
}
export async function readRepoFile(row,token,path,branch=row.default_branch) {
  if(!validPath(path))throw new Error("Caminho inválido: "+path);
  const data=await githubFetch(repoApi(row,"/contents/"+path.split("/").map(encodeURIComponent).join("/")+"?ref="+encodeURIComponent(branch)),token);
  if(Array.isArray(data)||data.type!=="file"||!data.content)throw new Error("O caminho não corresponde a um arquivo de texto: "+path);
  const raw=fromB64(data.content.replace(/\s/g,""));
  if(raw.length>300000)throw new Error("Arquivo acima de 300 KB: "+path);
  return {path,sha:data.sha,content:new TextDecoder("utf-8",{fatal:false}).decode(raw),size:data.size};
}

export async function onRequestGet({request,env}) {
  const user=await getUser(request,env); if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,`github:${user.id}`,50,60);if(!rate.ok)return json({error:"Limite de operações GitHub atingido. Aguarde um minuto."},429);
  if(!env.GITHUB_TOKEN_ENCRYPTION_KEY)return json({connected:false,configured:false,error:"Integração GitHub aguardando a chave de criptografia no Cloudflare."});
  try{
    const row=await getConnection(env.DB,user.id); if(!row)return json({connected:false,configured:true});
    const url=new URL(request.url);
    const token=await decryptToken(row,env);
    const requestedBranch=String(url.searchParams.get("branch")||row.default_branch);
    if(!/^[A-Za-z0-9._/-]{1,200}$/.test(requestedBranch)||requestedBranch.includes("..")||requestedBranch.includes("//"))return json({error:"Branch inválida."},400);
    if(url.searchParams.get("branches")==="1"){
      const result=await githubFetch(repoApi(row,"/branches?per_page=100"),token);
      return json({connected:true,repository:row.repo_owner+"/"+row.repo_name,defaultBranch:row.default_branch,branches:(Array.isArray(result)?result:[]).map(item=>({name:item.name,sha:item.commit?.sha,protected:Boolean(item.protected)}))});
    }
    if(url.searchParams.get("checks")==="1"){
      const ref=String(url.searchParams.get("ref")||requestedBranch).slice(0,200);
      const commit=await githubFetch(repoApi(row,"/commits/"+encodeURIComponent(ref)),token);
      const sha=commit.sha;
      const [checksResult,statusResult,runsResult]=await Promise.allSettled([
        githubFetch(repoApi(row,"/commits/"+sha+"/check-runs?per_page=100"),token),
        githubFetch(repoApi(row,"/commits/"+sha+"/status"),token),
        githubFetch(repoApi(row,"/actions/runs?head_sha="+encodeURIComponent(sha)+"&per_page=8"),token)
      ]);
      if(checksResult.status!=="fulfilled"||statusResult.status!=="fulfilled")throw new Error("GitHub não permitiu consultar os checks deste commit.");
      const checks=checksResult.value,status=statusResult.value;
      const actionsUnavailable=runsResult.status!=="fulfilled";
      const recent=actionsUnavailable?[]:(runsResult.value.workflow_runs||[]).slice(0,5);
      const jobs=await Promise.all(recent.map(async run=>{
        try{const payload=await githubFetch(repoApi(row,"/actions/runs/"+run.id+"/jobs?per_page=30"),token);return {runId:run.id,name:run.name,status:run.status,conclusion:run.conclusion,jobs:(payload.jobs||[]).map(job=>({name:job.name,status:job.status,conclusion:job.conclusion,steps:(job.steps||[]).map(step=>({name:step.name,status:step.status,conclusion:step.conclusion}))}))};}
        catch(error){return {runId:run.id,name:run.name,status:run.status,conclusion:run.conclusion,error:String(error.message||error).slice(0,180)};}
      }));
      return json({repository:row.repo_owner+"/"+row.repo_name,ref,sha,checks:(checks.check_runs||[]).map(x=>({name:x.name,status:x.status,conclusion:x.conclusion,detailsUrl:x.html_url,summary:String(x.output?.summary||"").slice(0,1200)})),combinedStatus:status.state,statuses:(status.statuses||[]).map(x=>({context:x.context,state:x.state,description:x.description,targetUrl:x.target_url})),workflowRuns:jobs,actionsUnavailable,actionsError:actionsUnavailable?String(runsResult.reason?.message||"Permissão Actions: read necessária.").slice(0,240):null});
    }
    if(url.searchParams.get("compare")==="1"){
      const base=String(url.searchParams.get("base")||""),head=String(url.searchParams.get("head")||"");
      if(!/^[a-f0-9]{7,40}$/i.test(base)||!/^[a-f0-9]{7,40}$/i.test(head))return json({error:"Informe dois SHAs válidos para comparar."},400);
      const comparison=await githubFetch(repoApi(row,"/compare/"+encodeURIComponent(base)+"..."+encodeURIComponent(head)),token);
      return json({
        repository:row.repo_owner+"/"+row.repo_name,base,head,status:comparison.status,
        aheadBy:comparison.ahead_by,behindBy:comparison.behind_by,totalCommits:comparison.total_commits,
        files:(comparison.files||[]).slice(0,30).map(file=>({path:file.filename,status:file.status,additions:file.additions||0,deletions:file.deletions||0,changes:file.changes||0,patch:String(file.patch||"").slice(0,9000)}))
      });
    }
    if(url.searchParams.get("pull")==="1"){
      const number=Number(url.searchParams.get("number"));
      if(!Number.isInteger(number)||number<1||number>1000000)return json({error:"Informe um número de pull request válido."},400);
      const pull=await githubFetch(repoApi(row,"/pulls/"+number),token);
      const files=await githubFetch(repoApi(row,"/pulls/"+number+"/files?per_page=100"),token);
      const list=Array.isArray(files)?files:[];
      return json({
        repository:row.repo_owner+"/"+row.repo_name,
        pullRequest:{
          number:pull.number,title:String(pull.title||"").slice(0,300),state:pull.state,
          draft:Boolean(pull.draft),merged:Boolean(pull.merged),
          body:String(pull.body||"").slice(0,3000),
          author:String(pull.user?.login||""),
          baseRef:String(pull.base?.ref||""),baseSha:String(pull.base?.sha||""),
          headRef:String(pull.head?.ref||""),headSha:String(pull.head?.sha||""),
          additions:Number(pull.additions||0),deletions:Number(pull.deletions||0),
          changedFiles:Number(pull.changed_files||list.length),
        },
        files:list.slice(0,20).map(file=>({
          path:String(file.filename||"").slice(0,400),status:String(file.status||""),
          additions:Number(file.additions||0),deletions:Number(file.deletions||0),
          changes:Number(file.changes||0),patch:String(file.patch||"").slice(0,2000),
        })),
        truncated:list.length>20,
      });
    }
    if(url.searchParams.get("tree")==="1"){
      const ref=await githubFetch(repoApi(row,"/git/ref/heads/"+encodeURIComponent(requestedBranch)),token);
      const tree=await githubFetch(repoApi(row,"/git/trees/"+ref.object.sha+"?recursive=1"),token);
      const allowed=/\.(js|mjs|cjs|ts|tsx|jsx|json|md|mdx|css|html|py|sql|toml|ya?ml|sh|txt)$/i;
      const files=(tree.tree||[]).filter(item=>item.type==="blob"&&allowed.test(item.path)&&Number(item.size||0)<=300000)
        .slice(0,1200).map(item=>({path:item.path,sha:item.sha,size:item.size}));
      return json({connected:true,repository:row.repo_owner+"/"+row.repo_name,branch:requestedBranch,defaultBranch:row.default_branch,commit:ref.object.sha,files,truncated:Boolean(tree.truncated)||(tree.tree||[]).length>1200});
    }
    if(url.searchParams.get("files")==="1"){
      const paths=url.searchParams.getAll("path");
      if(!paths.length||paths.length>10||paths.some(p=>!validPath(p)))return json({error:"Informe de 1 a 10 caminhos válidos."},400);
      const files=await Promise.all(paths.map(p=>readRepoFile(row,token,p,requestedBranch)));
      const total=files.reduce((sum,f)=>sum+f.content.length,0);
      if(total>120000)return json({error:"O conjunto selecionado ultrapassa 120 KB. Selecione menos arquivos."},413);
      return json({repository:row.repo_owner+"/"+row.repo_name,branch:requestedBranch,files});
    }
    const path=url.searchParams.get("path");
    if(!path)return json({connected:true,configured:true,repository:row.repo_owner+"/"+row.repo_name,branch:requestedBranch});
    if(!validPath(path))return json({error:"Caminho de arquivo inválido."},400);
    return json({file:{...(await readRepoFile(row,token,path,requestedBranch)),branch:requestedBranch,repository:row.repo_owner+"/"+row.repo_name}});
  }catch(error){return json({error:"Não foi possível consultar o GitHub.",detail:error.message},502);}
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,`github-connect:${user.id}`,5,3600);if(!rate.ok)return json({error:"Limite de tentativas de conexão GitHub atingido."},429);
  if(!env.GITHUB_TOKEN_ENCRYPTION_KEY)return json({error:"Configure GITHUB_TOKEN_ENCRYPTION_KEY no Cloudflare para habilitar a integração."},503);
  let body;try{body=await request.json();}catch{return json({error:"Dados inválidos."},400);}
  if(body.action==="create_pr"){
    const prRate=await rateLimit(request,env,"github-pr:"+user.id,5,3600);if(!prRate.ok)return json({error:"Limite de criação de PR atingido."},429);
    if(!env.GITHUB_TOKEN_ENCRYPTION_KEY)return json({error:"Integração GitHub não configurada."},503);
    try{
      const row=await getConnection(env.DB,user.id);if(!row)return json({error:"GitHub não conectado."},404);
      const token=await decryptToken(row,env);
      const files=body.files;
      if(!Array.isArray(files)||!files.length||files.length>20)return json({error:"Envie de 1 a 20 arquivos revisados."},400);
      const baseBranch=String(body.base||row.default_branch).slice(0,200);
      if(!/^[A-Za-z0-9._/-]+$/.test(baseBranch)||baseBranch.includes("..")||baseBranch.includes("//"))return json({error:"Branch base inválida."},400);
      const baseRef=await githubFetch(repoApi(row,"/git/ref/heads/"+encodeURIComponent(baseBranch)),token);
      const baseSha=baseRef.object.sha;
      const baseCommit=await githubFetch(repoApi(row,"/git/commits/"+baseSha),token);
      const seen=new Set();let total=0;
      for(const file of files){
        const isNew=file?.isNew===true;
        if(!file||!validPath(file.path)||typeof file.content!=="string"||file.content.length>300000||(!isNew&&(!file.sha||typeof file.sha!=="string"))||(isNew&&file.sha))return json({error:"Arquivo, SHA ou conteúdo inválido."},400);
        if(seen.has(file.path))return json({error:"Caminho duplicado: "+file.path},400);
        seen.add(file.path);total+=file.content.length;
        if(total>600000)return json({error:"O conjunto de arquivos excede 600 KB."},413);
      }
      const treeNow=await githubFetch(repoApi(row,"/git/trees/"+baseCommit.tree.sha+"?recursive=1"),token);
      if(treeNow.truncated)return json({error:"A árvore GitHub foi truncada; não é seguro validar os caminhos novos."},409);
      const existing=new Set((treeNow.tree||[]).filter(x=>x.type==="blob").map(x=>x.path));
      for(const file of files){
        if(file.isNew){if(existing.has(file.path))return json({error:"O arquivo já existe: "+file.path},409);}
        else {const current=await readRepoFile(row,token,file.path,baseBranch);if(current.sha!==file.sha)return json({error:"O arquivo mudou desde a revisão: "+file.path},409);}
      }
      const requested=String(body.branch||"").trim();
      const suffix=crypto.randomUUID().slice(0,8);
      const branch=(requested||("alfred/"+new Date().toISOString().slice(0,10)+"/"+suffix)).slice(0,180);
      if(!/^[A-Za-z0-9._/-]+$/.test(branch)||branch.includes("..")||branch.includes("//")||branch===baseBranch)return json({error:"Nome de branch inválido."},400);
      const tree=await githubFetch(repoApi(row,"/git/trees"),token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({base_tree:baseCommit.tree.sha,tree:files.map(file=>({path:file.path,mode:"100644",type:"blob",content:file.content}))})});
      const message=String(body.message||"Alfred: atualização revisada").trim().slice(0,180);
      const commit=await githubFetch(repoApi(row,"/git/commits"),token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({message,tree:tree.sha,parents:[baseSha]})});
      await githubFetch(repoApi(row,"/git/refs"),token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ref:"refs/heads/"+branch,sha:commit.sha})});
      try{
        const pull=await githubFetch(repoApi(row,"/pulls"),token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:String(body.title||message).slice(0,240),body:String(body.body||"Proposta revisada no Alfred Codex. Validação estática executada no navegador; os checks de CI do GitHub devem confirmar o resultado.").slice(0,5000),head:branch,base:baseBranch})});
        return json({ok:true,repository:row.repo_owner+"/"+row.repo_name,branch,base:baseBranch,commit:commit.sha,commitUrl:commit.html_url,pullRequest:{number:pull.number,url:pull.html_url,title:pull.title},files:files.map(x=>x.path)});
      }catch(error){await githubFetch(repoApi(row,"/git/refs/heads/"+encodeURIComponent(branch)),token,{method:"DELETE"}).catch(()=>{});throw error;}
    }catch(error){return json({error:"Não foi possível criar a branch e a pull request.",detail:String(error.message||error).slice(0,400)},502);}
  }
  if(!env.GITHUB_TOKEN_ENCRYPTION_KEY)return json({error:"Configure GITHUB_TOKEN_ENCRYPTION_KEY no Cloudflare para habilitar a integração."},503);
  const rate=await rateLimit(request,env,"github-connect:"+user.id,5,3600);if(!rate.ok)return json({error:"Limite de tentativas de conexão GitHub atingido."},429);
  const token=String(body.token||"").trim(),owner=String(body.owner||"").trim(),repo=String(body.repo||"").trim();
  if(token.length<20||token.length>500||! /^[A-Za-z0-9-]+$/.test(owner)||! /^[A-Za-z0-9_.-]+$/.test(repo))return json({error:"Informe um token válido e o proprietário/repositório."},400);
  try{
    const account=await githubFetch("https://api.github.com/user",token);
    const repository=await githubFetch("https://api.github.com/repos/"+encodeURIComponent(owner)+"/"+encodeURIComponent(repo),token);
    if(!repository.permissions?.push)return json({error:"O token não tem permissão de escrita neste repositório. Conceda apenas Contents: Read and write e Metadata: Read-only."},403);
    const encrypted=await encryptToken(token,env);
    await ensureTable(env.DB);
    await env.DB.prepare(`
      INSERT INTO github_connections (user_id,repo_owner,repo_name,default_branch,encrypted_token,iv,updated_at)
      VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET repo_owner=excluded.repo_owner,repo_name=excluded.repo_name,default_branch=excluded.default_branch,encrypted_token=excluded.encrypted_token,iv=excluded.iv,updated_at=excluded.updated_at
    `).bind(user.id,owner,repo,repository.default_branch||"main",encrypted.encrypted_token,encrypted.iv,new Date().toISOString()).run();
    return json({ok:true,connected:true,account:account.login,repository:owner+"/"+repo,branch:repository.default_branch||"main"});
  }catch(error){return json({error:"Não foi possível conectar ao GitHub.",detail:error.message},502);}
}

async function commitFilesAtomically(row,token,files,message) {
  if(!Array.isArray(files)||files.length<1||files.length>20)throw new Error("O lote deve conter de 1 a 20 arquivos.");
  const paths=new Set();let total=0;
  for(const file of files){
    const isNew=file?.isNew===true;
    if(!file||!validPath(file.path)||typeof file.content!=="string"||(!isNew&&(typeof file.sha!=="string"||!file.sha))||(isNew&&file.sha))throw new Error("Cada arquivo existente precisa de SHA; arquivos novos devem estar explicitamente marcados como novos.");
    if(paths.has(file.path))throw new Error("Caminho duplicado no lote: "+file.path);
    paths.add(file.path);total+=file.content.length;
    if(file.content.length>300000)throw new Error("Arquivo acima de 300 KB: "+file.path);
  }
  if(total>600000)throw new Error("O lote ultrapassa 600 KB.");
  const ref=await githubFetch(repoApi(row,"/git/ref/heads/"+encodeURIComponent(row.default_branch)),token);
  const baseSha=ref.object.sha;
  const base=await githubFetch(repoApi(row,"/git/commits/"+baseSha),token);
  if(files.some(file=>file.isNew===true)){
    const currentTree=await githubFetch(repoApi(row,"/git/trees/"+base.tree.sha+"?recursive=1"),token);
    if(currentTree.truncated)throw new Error("A árvore do repositório é extensa demais para confirmar que o novo caminho ainda está livre. Recarregue e tente novamente.");
    const existingPaths=new Set((currentTree.tree||[]).filter(item=>item.type==="blob").map(item=>item.path));
    for(const file of files){
      if(file.isNew===true){
        if(existingPaths.has(file.path))throw new Error("O arquivo "+file.path+" já existe no GitHub. Recarregue-o como arquivo existente.");
      }else{
        const current=await readRepoFile(row,token,file.path);
        if(current.sha!==file.sha)throw new Error("O arquivo "+file.path+" mudou no GitHub desde que foi lido. Recarregue-o antes de aplicar.");
      }
    }
  }else{
    for(const file of files){
      const current=await readRepoFile(row,token,file.path);
      if(current.sha!==file.sha)throw new Error("O arquivo "+file.path+" mudou no GitHub desde que foi lido. Recarregue-o antes de aplicar.");
    }
  }
  const tree=await githubFetch(repoApi(row,"/git/trees"),token,{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({base_tree:base.tree.sha,tree:files.map(file=>({path:file.path,mode:"100644",type:"blob",content:file.content}))})
  });
  const commit=await githubFetch(repoApi(row,"/git/commits"),token,{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({message,tree:tree.sha,parents:[baseSha]})
  });
  await githubFetch(repoApi(row,"/git/refs/heads/"+encodeURIComponent(row.default_branch)),token,{
    method:"PATCH",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({sha:commit.sha,force:false})
  });
  return {commit:commit.sha,commitUrl:commit.html_url,branch:row.default_branch,base:baseSha,files:files.map(f=>f.path)};
}

export async function onRequestPut({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  return json({error:"Gravações diretas em branches padrão foram desativadas. Use POST /api/github com action=create_pr para criar uma branch e uma pull request revisável."},410);
}

export async function onRequestDelete({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  await ensureTable(env.DB);
  await env.DB.prepare("DELETE FROM github_connections WHERE user_id=?").bind(user.id).run();
  return json({ok:true,disconnected:true});
}
