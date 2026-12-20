import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";
const OWNER="Tsukisz369", REPO="ALFRED", BASE="main";
const clean=(v,n=500)=>String(v??"").trim().slice(0,n);
const ghHeaders=token=>({Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"});
async function github(path,token,options={}) {
  const r=await fetch("https://api.github.com"+path,{...options,headers:{...ghHeaders(token),...(options.headers||{})},signal:AbortSignal.timeout(12000)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error("GitHub API "+r.status+": "+clean(data.message||"falha",220));
  return data;
}
async function cloudflare(path,token,options={}) {
  const r=await fetch("https://api.cloudflare.com/client/v4"+path,{...options,headers:{Authorization:"Bearer "+token,Accept:"application/json"},signal:AbortSignal.timeout(12000)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok||!data.success)throw new Error("Cloudflare API "+r.status+": "+clean(data.errors?.[0]?.message||"falha",220));
  return data.result;
}
async function record(db,userId,values) {
  const now=new Date().toISOString();
  await db.prepare(`INSERT INTO alfred_self_updates(id,user_id,branch,pr_url,pr_number,preview_url,deployment_id,status,summary,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET pr_url=excluded.pr_url,pr_number=excluded.pr_number,preview_url=excluded.preview_url,deployment_id=excluded.deployment_id,status=excluded.status,summary=excluded.summary,updated_at=excluded.updated_at`)
    .bind(values.id,userId,values.branch,values.pr_url||null,values.pr_number||null,values.preview_url||null,values.deployment_id||null,values.status,values.summary||"",values.created_at||now,now).run();
}
function config(env) {
  const missing=[];
  for(const key of ["GITHUB_TOKEN","CLOUDFLARE_API_TOKEN","CLOUDFLARE_ACCOUNT_ID","CLOUDFLARE_PAGES_PROJECT"])if(!env[key])missing.push(key);
  return {missing,github:!!env.GITHUB_TOKEN,cloudflare:!!(env.CLOUDFLARE_API_TOKEN&&env.CLOUDFLARE_ACCOUNT_ID&&env.CLOUDFLARE_PAGES_PROJECT)};
}
function validPath(path){return typeof path==="string"&&path.length>0&&path.length<=240&&!path.startsWith("/")&&!path.split("/").some(p=>!p||p==="."||p==="..")&&!/[\x00-\x1f\\]/.test(path);}
export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const limit=await rateLimit(request,env,"self-update-read:"+user.id,30,60);if(!limit.ok)return json({error:"Limite de consultas ao painel atingido."},429);
  const url=new URL(request.url);
  if(url.searchParams.get("context")==="1"){
    const [preferences,memories]=await Promise.all([
      env.DB.prepare("SELECT tone,detail_level,initiative,humor FROM alfred_social_preferences WHERE user_id=?").bind(user.id).first().catch(()=>null),
      env.DB.prepare("SELECT category,content,confidence,updated_at FROM alfred_memories WHERE user_id=? AND status='active' AND (lower(category) LIKE '%prefer%' OR lower(category) LIKE '%project%' OR lower(content) LIKE '%código%' OR lower(content) LIKE '%codigo%' OR lower(content) LIKE '%design%' OR lower(content) LIKE '%programa%') ORDER BY confidence DESC,updated_at DESC LIMIT 12").bind(user.id).all().catch(()=>({results:[]}))
    ]);
    return json({preferences:preferences||null,codeMemories:(memories.results||[]).map(row=>({category:row.category,content:row.content,confidence:row.confidence,updated_at:row.updated_at}))});
  }
  const cfg=config(env),health={github:{configured:cfg.github,connected:false,error:null},cloudflare:{configured:cfg.cloudflare,connected:false,error:null},missing:cfg.missing,project:env.CLOUDFLARE_PAGES_PROJECT||null,repository:OWNER+"/"+REPO,deployments:[],pullRequests:[],history:[]};
  const tasks=[];
  if(cfg.github)tasks.push((async()=>{try{const [repo,prs,commits,issues]=await Promise.all([github("/repos/"+OWNER+"/"+REPO,env.GITHUB_TOKEN),github("/repos/"+OWNER+"/"+REPO+"/pulls?state=open&per_page=30",env.GITHUB_TOKEN),github("/repos/"+OWNER+"/"+REPO+"/commits?per_page=8",env.GITHUB_TOKEN),github("/repos/"+OWNER+"/"+REPO+"/issues?state=open&per_page=8",env.GITHUB_TOKEN)]);health.github.connected=!!repo.permissions?.push;health.github.defaultBranch=repo.default_branch;health.recentCommits=(commits||[]).map(x=>({sha:x.sha,message:x.commit?.message?.split("\n")[0],url:x.html_url,created_at:x.commit?.author?.date}));health.recentIssues=(issues||[]).filter(x=>!x.pull_request).map(x=>({number:x.number,title:x.title,url:x.html_url,state:x.state}));health.pullRequests=prs.filter(p=>p.user?.login?.toLowerCase().includes("alfred")||p.head?.ref?.startsWith("self-update/")).map(p=>({number:p.number,title:p.title,url:p.html_url,branch:p.head.ref,state:p.state}));}catch(e){health.github.error=clean(e.message,240);}})());
  if(cfg.cloudflare)tasks.push((async()=>{try{const items=await cloudflare("/accounts/"+env.CLOUDFLARE_ACCOUNT_ID+"/pages/projects/"+env.CLOUDFLARE_PAGES_PROJECT+"/deployments?per_page=20",env.CLOUDFLARE_API_TOKEN);health.cloudflare.connected=true;health.deployments=(items||[]).map(d=>({id:d.id,environment:d.environment,url:d.url,created_on:d.created_on,branch:d.deployment_trigger?.metadata?.branch,commit:d.deployment_trigger?.metadata?.commit_hash,status:d.latest_stage?.status,stage:d.latest_stage?.name}));health.latestProduction=health.deployments.find(d=>d.environment==="production")||null;}catch(e){health.cloudflare.error=clean(e.message,240);}})());
  await Promise.all(tasks);
  try{
    const rows=await env.DB.prepare("SELECT id,branch,pr_url,pr_number,preview_url,deployment_id,status,summary,created_at,updated_at FROM alfred_self_updates WHERE user_id=? ORDER BY created_at DESC LIMIT 20").bind(user.id).all();
    health.history=(rows.results||[]).map(row=>{const deployment=(health.deployments||[]).find(d=>d.environment==="preview"&&d.branch===row.branch);if(deployment){row.preview_url=deployment.url;row.deployment_id=deployment.id;row.status=deployment.status==="success"?"preview_ready":"preview_building";env.DB.prepare("UPDATE alfred_self_updates SET preview_url=?,deployment_id=?,status=?,updated_at=? WHERE id=? AND user_id=?").bind(row.preview_url,row.deployment_id,row.status,new Date().toISOString(),row.id,user.id).run().catch(()=>{});}return row;});
  }catch(e){health.historyError=clean(e.message,180);}
  return json({health});
}
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const limit=await rateLimit(request,env,"self-update-write:"+user.id,8,3600);if(!limit.ok)return json({error:"Limite de operações de auto-atualização atingido."},429);
  let body;try{body=await request.json();}catch{return json({error:"JSON inválido."},400);}
  const action=clean(body.action,32),cfg=config(env);
  try{
    if(action==="create_pr"){
      if(!cfg.github)return json({error:"Configure GITHUB_TOKEN no servidor para habilitar a auto-atualização."},503);
      const files=body.files;
      if(!Array.isArray(files)||files.length<1||files.length>25)return json({error:"Envie de 1 a 25 arquivos revisados."},400);
      let total=0;const seen=new Set();
      for(const f of files){if(!f||!validPath(f.path)||typeof f.content!=="string"||f.content.length>250000||seen.has(f.path))return json({error:"Arquivo inválido, duplicado ou acima do limite."},400);seen.add(f.path);total+=f.content.length;}
      if(total>700000)return json({error:"A proposta excede 700 KB."},413);
      const base=await github("/repos/"+OWNER+"/"+REPO+"/git/ref/heads/"+BASE,env.GITHUB_TOKEN),baseSha=base.object.sha;
      const baseCommit=await github("/repos/"+OWNER+"/"+REPO+"/git/commits/"+baseSha,env.GITHUB_TOKEN);
      const tree=await github("/repos/"+OWNER+"/"+REPO+"/git/trees",env.GITHUB_TOKEN,{method:"POST",body:JSON.stringify({base_tree:baseCommit.tree.sha,tree:files.map(f=>({path:f.path,mode:"100644",type:"blob",content:f.content}))})});
      const slug=clean(body.slug||"melhoria",48).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9-]+/g,"-").replace(/^-|-$/g,"")||"melhoria";
      const branch="self-update/"+Date.now()+"-"+slug;
      const message=clean(body.message||"Alfred: atualização proposta",160);
      const commit=await github("/repos/"+OWNER+"/"+REPO+"/git/commits",env.GITHUB_TOKEN,{method:"POST",body:JSON.stringify({message,tree:tree.sha,parents:[baseSha]})});
      await github("/repos/"+OWNER+"/"+REPO+"/git/refs",env.GITHUB_TOKEN,{method:"POST",body:JSON.stringify({ref:"refs/heads/"+branch,sha:commit.sha})});
      let pr;
      try{pr=await github("/repos/"+OWNER+"/"+REPO+"/pulls",env.GITHUB_TOKEN,{method:"POST",body:JSON.stringify({title:clean(body.title||message,240),head:branch,base:BASE,body:clean(body.summary||"Atualização proposta e revisada pelo Alfred. Os checks de CI e o Preview devem validar a alteração antes da publicação.",6000)})});}
      catch(e){await github("/repos/"+OWNER+"/"+REPO+"/git/refs/heads/"+encodeURIComponent(branch),env.GITHUB_TOKEN,{method:"DELETE"}).catch(()=>{});throw e;}
      const id=crypto.randomUUID();await record(env.DB,user.id,{id,branch,pr_url:pr.html_url,pr_number:pr.number,status:"pr_open",summary:clean(body.summary,2000)});
      return json({ok:true,id,branch,commit:commit.sha,pullRequest:{number:pr.number,url:pr.html_url},previewUrl:null,previewPending:true});
    }
    if(action==="update_pr"){
      if(!cfg.github)return json({error:"GITHUB_TOKEN não configurado."},503);
      const number=Number(body.prNumber),targetBranch=clean(body.branch,180),files=body.files;
      if(!Number.isInteger(number)||number<1||!/^self-update\/[0-9]+-[a-z0-9-]+$/.test(targetBranch))return json({error:"PR ou branch self-update inválida."},400);
      if(!Array.isArray(files)||!files.length||files.length>25)return json({error:"Envie de 1 a 25 arquivos revisados."},400);
      const pr=await github("/repos/"+OWNER+"/"+REPO+"/pulls/"+number,env.GITHUB_TOKEN);
      if(pr.state!=="open"||pr.head.ref!==targetBranch||pr.base.ref!==BASE)return json({error:"A branch não pertence à PR aberta informada."},409);
      const ref=await github("/repos/"+OWNER+"/"+REPO+"/git/ref/heads/"+encodeURIComponent(targetBranch),env.GITHUB_TOKEN),parentSha=ref.object.sha;
      const parent=await github("/repos/"+OWNER+"/"+REPO+"/git/commits/"+parentSha,env.GITHUB_TOKEN);
      const seen=new Set();let total=0;
      for(const file of files){
        if(!file||!validPath(file.path)||typeof file.content!=="string"||file.content.length>250000||seen.has(file.path))return json({error:"Arquivo inválido ou duplicado."},400);
        seen.add(file.path);total+=file.content.length;
        if(total>700000)return json({error:"A proposta excede 700 KB."},413);
        const current=await github("/repos/"+OWNER+"/"+REPO+"/contents/"+file.path.split("/").map(encodeURIComponent).join("/")+"?ref="+encodeURIComponent(targetBranch),env.GITHUB_TOKEN).catch(()=>null);
        if(file.isNew){if(current)return json({error:"O arquivo já existe na branch: "+file.path},409);}
        else if(!current||current.sha!==file.sha)return json({error:"O arquivo mudou desde a revisão: "+file.path},409);
      }
      const tree=await github("/repos/"+OWNER+"/"+REPO+"/git/trees",env.GITHUB_TOKEN,{method:"POST",body:JSON.stringify({base_tree:parent.tree.sha,tree:files.map(file=>({path:file.path,mode:"100644",type:"blob",content:file.content}))})});
      const title=clean(body.message||"Alfred: corrigir falha de CI",160);
      const commit=await github("/repos/"+OWNER+"/"+REPO+"/git/commits",env.GITHUB_TOKEN,{method:"POST",body:JSON.stringify({message:title,tree:tree.sha,parents:[parentSha]})});
      await github("/repos/"+OWNER+"/"+REPO+"/git/refs/heads/"+encodeURIComponent(targetBranch),env.GITHUB_TOKEN,{method:"PATCH",body:JSON.stringify({sha:commit.sha,force:false})});
      const updated=await github("/repos/"+OWNER+"/"+REPO+"/pulls/"+number,env.GITHUB_TOKEN,{method:"PATCH",body:JSON.stringify({body:clean(body.summary||pr.body,6000)})});
      await env.DB.prepare("UPDATE alfred_self_updates SET status='repair_pushed',summary=?,updated_at=? WHERE user_id=? AND pr_number=?").bind(clean(body.summary||title,2000),new Date().toISOString(),user.id,number).run().catch(()=>{});
      return json({ok:true,branch:targetBranch,commit:commit.sha,pullRequest:{number:updated.number,url:updated.html_url},files:files.map(f=>f.path)});
    }
    if(action==="status"){
      if(!cfg.github)return json({error:"GITHUB_TOKEN não configurado."},503);
      const number=Number(body.prNumber);if(!Number.isInteger(number)||number<1)return json({error:"Número de PR inválido."},400);
      const pr=await github("/repos/"+OWNER+"/"+REPO+"/pulls/"+number,env.GITHUB_TOKEN);
      const [checks,status,runs]=await Promise.all([
        github("/repos/"+OWNER+"/"+REPO+"/commits/"+pr.head.sha+"/check-runs?per_page=100",env.GITHUB_TOKEN),
        github("/repos/"+OWNER+"/"+REPO+"/commits/"+pr.head.sha+"/status",env.GITHUB_TOKEN),
        github("/repos/"+OWNER+"/"+REPO+"/actions/runs?head_sha="+encodeURIComponent(pr.head.sha)+"&per_page=20",env.GITHUB_TOKEN)
      ]);
      const cf=cfg.cloudflare?await cloudflare("/accounts/"+env.CLOUDFLARE_ACCOUNT_ID+"/pages/projects/"+env.CLOUDFLARE_PAGES_PROJECT+"/deployments?per_page=30",env.CLOUDFLARE_API_TOKEN).catch(()=>[]):[];
      const preview=(cf||[]).find(d=>d.environment==="preview"&&d.deployment_trigger?.metadata?.commit_hash===pr.head.sha);
      if(preview)await env.DB.prepare("UPDATE alfred_self_updates SET preview_url=?,deployment_id=?,status=?,updated_at=? WHERE user_id=? AND pr_number=?").bind(preview.url,preview.id,preview.latest_stage?.status==="success"?"preview_ready":"preview_building",new Date().toISOString(),user.id,number).run().catch(()=>{});
      const failed=(checks.check_runs||[]).filter(x=>x.status==="completed"&&x.conclusion!=="success");
      const failedRuns=(runs.workflow_runs||[]).filter(x=>x.conclusion==="failure").slice(0,5);
      const failureJobs=await Promise.all(failedRuns.map(async run=>{try{const data=await github("/repos/"+OWNER+"/"+REPO+"/actions/runs/"+run.id+"/jobs?per_page=50",env.GITHUB_TOKEN);return {run:run.name,runUrl:run.html_url,jobs:(data.jobs||[]).map(job=>({name:job.name,conclusion:job.conclusion,html_url:job.html_url,steps:(job.steps||[]).filter(step=>step.conclusion==="failure").map(step=>({name:step.name,conclusion:step.conclusion}))}))};}catch{return {run:run.name,runUrl:run.html_url,jobs:[],error:"Permissão Actions: read necessária."};}}));
      return json({pr:{number:pr.number,url:pr.html_url,branch:pr.head.ref,sha:pr.head.sha,state:pr.state},checks:checks.check_runs||[],combinedStatus:status.state,workflowRuns:(runs.workflow_runs||[]).map(x=>({id:x.id,name:x.name,status:x.status,conclusion:x.conclusion,html_url:x.html_url})),failureJobs,preview:preview?{id:preview.id,url:preview.url,status:preview.latest_stage?.status,stage:preview.latest_stage?.name}:null,criticalFailures:failed.length,mergeReady:(status.state==="success"||(status.state==="pending"&&!(status.statuses||[]).length))&&failed.length===0&&(checks.check_runs||[]).length>0&&(checks.check_runs||[]).every(x=>x.status==="completed"&&x.conclusion==="success")});
    }
    if(action==="deployment_logs"){
      if(!cfg.cloudflare)return json({error:"Configure CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_PAGES_PROJECT."},503);
      const id=clean(body.deploymentId,80);if(!/^[0-9a-f-]{30,40}$/i.test(id))return json({error:"ID de deployment inválido."},400);
      const logs=await cloudflare("/accounts/"+env.CLOUDFLARE_ACCOUNT_ID+"/pages/projects/"+env.CLOUDFLARE_PAGES_PROJECT+"/deployments/"+id+"/history/logs",env.CLOUDFLARE_API_TOKEN);
      return json({logs:(logs.data||[]).slice(-250),total:logs.total||0,includesContainerLogs:!!logs.includes_container_logs});
    }
    if(action==="rollback"){
      if(!cfg.cloudflare)return json({error:"Configure CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_PAGES_PROJECT."},503);
      if(body.confirmed!==true)return json({error:"Confirmação explícita necessária para rollback."},400);
      const id=clean(body.deploymentId,80);const list=await cloudflare("/accounts/"+env.CLOUDFLARE_ACCOUNT_ID+"/pages/projects/"+env.CLOUDFLARE_PAGES_PROJECT+"/deployments?env=production&per_page=50",env.CLOUDFLARE_API_TOKEN);
      const target=(list||[]).find(d=>d.id===id&&d.environment==="production"&&d.latest_stage?.status==="success"&&!d.is_skipped);
      if(!target)return json({error:"O deployment escolhido não é uma versão de produção concluída com sucesso."},409);
      const latest=(list||[]).filter(d=>d.environment==="production").sort((a,b)=>new Date(b.created_on)-new Date(a.created_on))[0];
      if(latest?.id===id)return json({error:"O deployment escolhido já é a versão de produção atual."},409);
      const result=await cloudflare("/accounts/"+env.CLOUDFLARE_ACCOUNT_ID+"/pages/projects/"+env.CLOUDFLARE_PAGES_PROJECT+"/deployments/"+id+"/rollback",env.CLOUDFLARE_API_TOKEN,{method:"POST"});
      return json({ok:true,rollback:result});
    }
    if(action==="merge"){
      if(!cfg.github)return json({error:"GITHUB_TOKEN não configurado."},503);
      if(env.SELF_UPDATE_AUTO_MERGE!=="true"&&body.confirmed!==true)return json({error:"Auto-merge desativado; confirmação explícita exigida."},403);
      const number=Number(body.prNumber);if(!Number.isInteger(number)||number<1)return json({error:"Número de PR inválido."},400);
      const pr=await github("/repos/"+OWNER+"/"+REPO+"/pulls/"+number,env.GITHUB_TOKEN);
      if(pr.state!=="open")return json({error:"A PR não está aberta."},409);
      const [checks,status]=await Promise.all([github("/repos/"+OWNER+"/"+REPO+"/commits/"+pr.head.sha+"/check-runs?per_page=100",env.GITHUB_TOKEN),github("/repos/"+OWNER+"/"+REPO+"/commits/"+pr.head.sha+"/status",env.GITHUB_TOKEN)]);
      const runs=checks.check_runs||[];
      if((status.state!=="success"&&!(status.state==="pending"&&!(status.statuses||[]).length))||!runs.length||runs.some(x=>x.status!=="completed"||x.conclusion!=="success"))return json({error:"Merge bloqueado: todos os checks precisam estar concluídos e aprovados.",checks:runs.map(x=>({name:x.name,status:x.status,conclusion:x.conclusion})),combinedStatus:status.state},409);
      const merged=await github("/repos/"+OWNER+"/"+REPO+"/pulls/"+number+"/merge",env.GITHUB_TOKEN,{method:"PUT",body:JSON.stringify({merge_method:"squash"})});
      if(!merged.merged)return json({error:"GitHub não confirmou o merge.",message:merged.message},409);
      return json({ok:true,merged:true,sha:merged.sha,message:merged.message});
    }
    return json({error:"Ação desconhecida."},400);
  }catch(error){return json({error:"Falha na operação de auto-atualização.",detail:clean(error.message,360)},502);}
}
