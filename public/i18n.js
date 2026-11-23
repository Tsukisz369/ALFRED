(function(){
"use strict";
const languages=["pt-BR","en","es","fr","de","it","ja","ko","zh-CN","zh-TW","ar","hi","bn","ru","uk","nl","pl","tr","sv","no","da","fi","el","he","th","vi","id","ms","fil","sw","ro","cs","hu","bg","ca","fa","ur"];
const cacheKey="alfred-i18n-cache-v2";
let cache={};try{cache=JSON.parse(localStorage.getItem(cacheKey)||"{}")}catch{}
const originals=new WeakMap(),translated=new WeakMap(),pending=new Set();
let activeLanguage="pt-BR",running=false;
const dictionaries={
 en:{"Nova Conversa":"New chat","Mais recursos":"More resources","Fontes de Inteligência":"Intelligence sources","Conversas":"Conversations","Verificar todos os provedores":"Check all providers","Biblioteca e arquivos":"Library and files","Privacidade e dados":"Privacy and data","Configurações":"Settings","Meu perfil e preferências":"My profile and preferences","Conectar GitHub":"Connect GitHub","Sair da conta":"Sign out","Salvar preferências":"Save preferences","Cancelar":"Cancel","Escolher foto":"Choose photo","Remover foto":"Remove photo","Confirmar foto":"Confirm photo","O que aconteceu?":"What happened?","Fazer Login":"Log in","Às suas ordens, Senhor.":"At your service, Sir.","Aparência e idioma":"Appearance and language","Modo noturno":"Dark mode","Modo diário":"Light mode","Usar preferência do sistema":"Use system preference","Idioma da interface":"Interface language","Fontes de inteligência":"Intelligence sources","Verificação":"Diagnostics","Termos de Serviço":"Terms of Service"},
 es:{"Nova Conversa":"Nueva conversación","Mais recursos":"Más recursos","Fontes de Inteligência":"Fuentes de inteligencia","Conversas":"Conversaciones","Verificar todos os provedores":"Verificar proveedores","Biblioteca e arquivos":"Biblioteca y archivos","Privacidade e dados":"Privacidad y datos","Configurações":"Configuración","Meu perfil e preferências":"Mi perfil y preferencias","Conectar GitHub":"Conectar GitHub","Sair da conta":"Cerrar sesión","Salvar preferências":"Guardar preferencias","Cancelar":"Cancelar","Escolher foto":"Elegir foto","Remover foto":"Quitar foto","Confirmar foto":"Confirmar foto","Aparência e idioma":"Apariencia e idioma","Modo noturno":"Modo oscuro","Modo diário":"Modo claro","Usar preferência do sistema":"Usar preferencia del sistema","Idioma da interface":"Idioma de la interfaz","Termos de Serviço":"Términos del servicio"}
};
function lang(){try{return localStorage.getItem("alfred-language")||"pt-BR"}catch{return "pt-BR"}}
function excluded(el){return !el||el.closest("script,style,textarea,input,code,pre,.balao-msg,.nome-msg,.item-historico,.lista-fontes,.file,.nome-arquivo,[contenteditable=true],[data-no-translate]")}
function textNodes(root){
 const nodes=[],walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){const n=walker.currentNode;if(!excluded(n.parentElement)&&n.nodeValue.trim().length>1)nodes.push(n)}
 return nodes;
}
function translatedValue(text,target){
 const dict=dictionaries[target];if(dict&&dict[text])return Promise.resolve(dict[text]);
 const key=target+"|"+text;if(cache[key])return Promise.resolve(cache[key]);
 return new Promise(resolve=>{pending.add({text,target,resolve,key});queueMicrotask(drain)});
}
async function translateBatch(items){
 try{
  const response=await fetch("/api/translate",{
   method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{"Content-Type":"application/json"},
   body:JSON.stringify({target:items[0].target,texts:items.map(item=>item.text)})
  });
  if(!response.ok)throw new Error("Translation service unavailable");
  const data=await response.json(),translations=Array.isArray(data.translations)?data.translations:[];
  items.forEach((item,i)=>{const value=String(translations[i]||"").trim();if(value&&value!==item.text){cache[item.key]=value;item.resolve(value)}else item.resolve(item.text)});
 }catch{items.forEach(item=>item.resolve(item.text))}
}

async function drain(){
 if(running||!pending.size)return;running=true;
 try{while(pending.size){const first=pending.values().next().value,group=[];let size=0;
  for(const item of [...pending]){if(item.target!==first.target||group.length>=12||size+item.text.length>420)continue;pending.delete(item);group.push(item);size+=item.text.length+1}
  if(!group.length){pending.delete(first);first.resolve(first.text);continue}
  await translateBatch(group);
 }}finally{running=false;try{localStorage.setItem(cacheKey,JSON.stringify(cache).slice(0,450000))}catch{}}
}
function applyText(node,value){
 if(!value||!node.isConnected)return;
 if(!originals.has(node))originals.set(node,node.nodeValue.trim());
 const raw=originals.get(node);if(value!==raw)node.nodeValue=node.nodeValue.replace(node.nodeValue.trim(),value);
}
async function translate(root=document){
 activeLanguage=lang();document.documentElement.lang=activeLanguage;document.documentElement.dir=["ar","he","fa","ur"].includes(activeLanguage.split("-")[0])?"rtl":"ltr";
 if(activeLanguage==="pt-BR")return;
 const target=activeLanguage.split("-")[0],nodes=textNodes(root);
 await Promise.all(nodes.map(async node=>{const original=originals.get(node)||node.nodeValue.trim();if(!original)return;const value=await translatedValue(original,target);applyText(node,value)}));
 const attrs=["placeholder","aria-label","title","alt"];
 for(const el of root.querySelectorAll?.("input,select,option,button,a,[role=button],img")||[]){if(excluded(el))continue;for(const attr of attrs){const value=el.getAttribute(attr);if(!value||value.length>160)continue;const translated=await translatedValue(value,target);if(translated!==value)el.setAttribute(attr,translated)}}
 drain();
}
function refresh(root=document){translate(root).catch(()=>{});}
function boot(){
 refresh();
 const observer=new MutationObserver(records=>{for(const r of records){if(r.type==="childList")for(const n of r.addedNodes)if(n.nodeType===1)refresh(n);else if(n.nodeType===3)refresh(n.parentElement);}});
 observer.observe(document.body,{childList:true,subtree:true});
 window.addEventListener("storage",e=>{if(e.key==="alfred-language")refresh(document)});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
window.AlfredI18n={refresh,languages};
})();