import { json, getUser } from "../../_auth.js";
export async function onRequestGet({request,env,params}){
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  if(!env.FILES)return json({error:"Armazenamento R2 não configurado."},503);
  const row=await env.DB.prepare("SELECT name,mime,size,storage_key FROM user_files WHERE id=? AND user_id=?").bind(params.id,user.id).first();
  if(!row)return json({error:"Arquivo não encontrado."},404);
  const object=await env.FILES.get(row.storage_key);if(!object)return json({error:"Arquivo não encontrado no armazenamento."},404);
  const headers=new Headers();
  headers.set("Content-Type",row.mime||"application/octet-stream");
  headers.set("Content-Length",String(row.size));
  headers.set("Content-Disposition",`attachment; filename*=UTF-8''${encodeURIComponent(row.name)}`);
  headers.set("Cache-Control","private, no-store");
  return new Response(object.body,{headers});
}
