import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";
function keyBytes(value){if(!/^[a-f0-9]{64}$/i.test(value||""))throw new Error("Chave GitHub inválida.");return new Uint8Array((value.match(/.{2}/g)||[]).map(x=>parseInt(x,16)));}
function fromB64(value){const s=atob(value);const a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a;}
async function decrypt(row,env){const k=await crypto.subtle.importKey("raw",keyBytes(env.GITHUB_TOKEN_ENCRYPTION_KEY),{name:"AES-GCM"},false,["decrypt"]);const p=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(row.iv)},k,fromB64(row.encrypted_token));return new TextDecoder().decode(p);}
function headers(token){return {Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"Alfred-Assistant","Content-Type":"application/json"};}
async function gh(url,token,options={}){const r=await fetch(url,{...options,headers:{...headers(token),...(options.headers||{})},signal:AbortSignal.timeout(25000)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||"GitHub HTTP "+r.status);return d;}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:"Origem não autorizada."},403);
 const user=await getUser(request,env);if(!user)return json({error:"Entre na sua conta para enviar um relatório."},401);
 const limit=await rateLimit(request,env,"bug-report:"+user.id,5,3600);if(!limit.ok)return json({error:"Limite de relatórios atingido. Tente novamente mais tarde."},429);
 if(!env.GITHUB_TOKEN_ENCRYPTION_KEY)return json({error:"A integração GitHub não está configurada."},503);
 let body;try{body=await request.json()}catch{return json({error:"Dados inválidos."},400)}
 const title=String(body.title||"").trim().slice(0,120),description=String(body.description||"").trim().slice(0,8000),images=Array.isArray(body.images)?body.images:[];
 if(!title||!description||images.length>3)return json({error:"Informe título e descrição e anexe até três imagens."},400);
 if(images.some(x=>!x||!/^image\/(png|jpeg|webp)$/.test(x.type)||typeof x.data!=="string"||x.data.length>5600000||!/^[A-Za-z0-9+/=]+$/.test(x.data)))return json({error:"Imagem inválida ou acima do limite."},400);
 try{
  const row=await env.DB.prepare("SELECT * FROM github_connections WHERE user_id=?").bind(user.id).first();
  if(!row)return json({error:"Conecte o GitHub em Mais opções → Conectar GitHub antes de enviar relatórios."},409);
  const token=await decrypt(row,env),root="https://api.github.com/repos/"+encodeURIComponent(row.repo_owner)+"/"+encodeURIComponent(row.repo_name);
  const ref=await gh(root+"/git/ref/heads/"+encodeURIComponent(row.default_branch),token);
  const base=await gh(root+"/git/commits/"+ref.object.sha,token);
  const stamp=new Date().toISOString().replace(/[:.]/g,"-"),id=crypto.randomUUID().slice(0,8),folder="bug-reports/"+stamp+"-"+id,tree=[];
  const imageNames=[];
  for(let i=0;i<images.length;i++){
   const image=images[i],ext=image.type==="image/png"?"png":image.type==="image/webp"?"webp":"jpg",path=folder+"/imagem-"+(i+1)+"."+ext;
   const blob=await gh(root+"/git/blobs",token,{method:"POST",body:JSON.stringify({content:image.data,encoding:"base64"})});
   tree.push({path,mode:"100644",type:"blob",sha:blob.sha});imageNames.push(path.split("/").pop());
  }
  const clean=v=>String(v||"").replace(/\r/g,"").slice(0,8000);
  const md="# "+title+"\n\n"+clean(description)+"\n\n## Informações técnicas\n- Conta interna: "+user.id+"\n- Data UTC: "+new Date().toISOString()+"\n- Página: "+clean(body.route||"/")+"\n- Navegador: "+clean(body.userAgent||"não informado")+"\n\n## Capturas de tela\n"+(imageNames.length?imageNames.map((n,i)=>"![Captura "+(i+1)+"]("+n+")").join("\n\n"):"Nenhuma imagem anexada.")+"\n";
  const report=await gh(root+"/git/blobs",token,{method:"POST",body:JSON.stringify({content:md,encoding:"utf-8"})});
  tree.push({path:folder+"/relatorio.md",mode:"100644",type:"blob",sha:report.sha});
  const next=await gh(root+"/git/trees",token,{method:"POST",body:JSON.stringify({base_tree:base.tree.sha,tree})});
  const commit=await gh(root+"/git/commits",token,{method:"POST",body:JSON.stringify({message:"Relatório de bug: "+title.slice(0,70),tree:next.sha,parents:[ref.object.sha]})});
  await gh(root+"/git/refs/heads/"+encodeURIComponent(row.default_branch),token,{method:"PATCH",body:JSON.stringify({sha:commit.sha,force:false})});
  return json({ok:true,path:folder+"/relatorio.md",commit:commit.sha,url:commit.html_url});
 }catch(error){console.error("Bug report:",error?.message||error);return json({error:"Não foi possível salvar o relatório no GitHub.",detail:error.message},502)}
}
