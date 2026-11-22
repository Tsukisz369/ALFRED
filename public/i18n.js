(function(){
"use strict";
const dictionaries={
 en:{
 "Nova Conversa":"New chat","Mais recursos":"More resources","Fontes de Inteligência":"Intelligence sources","Conversas":"Conversations","Verificar todos os provedores":"Check all providers","Biblioteca e arquivos":"Library and files","Privacidade e dados":"Privacy and data","Configurações":"Settings","Meu perfil e preferências":"My profile and preferences","Conectar GitHub":"Connect GitHub","Sair da conta":"Sign out","Salvar preferências":"Save preferences","Salvar perfil":"Save profile","Cancelar":"Cancel","Escolher foto":"Choose photo","Remover foto":"Remove photo","Confirmar foto":"Confirm photo","O que aconteceu?":"What happened?","Fazer Login":"Log in","Às suas ordens, Senhor.":"At your service, Sir.","Às suas ordens, Chefe.":"At your service, Boss."
 },
 es:{
 "Nova Conversa":"Nueva conversación","Mais recursos":"Más recursos","Fontes de Inteligência":"Fuentes de inteligencia","Conversas":"Conversaciones","Verificar todos os provedores":"Verificar proveedores","Biblioteca e arquivos":"Biblioteca y archivos","Privacidade e dados":"Privacidad y datos","Configurações":"Configuración","Meu perfil e preferências":"Mi perfil y preferencias","Conectar GitHub":"Conectar GitHub","Sair da conta":"Cerrar sesión","Salvar preferências":"Guardar preferencias","Cancelar":"Cancelar","Escolher foto":"Elegir foto","Remover foto":"Quitar foto","Confirmar foto":"Confirmar foto"
 }
};
const lang=()=>{try{return localStorage.getItem("alfred-language")||"pt-BR"}catch{return "pt-BR"}};
function translate(root=document){
 const map=dictionaries[lang()];document.documentElement.lang=lang();if(!map)return;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){
  const n=walker.currentNode,el=n.parentElement;
  if(!el||el.closest(".msg,.conteudo-msg,.balao-msg,.boas-vindas p,textarea,script,style,[contenteditable=true]"))continue;
  const original=n.__alfredOriginal??n.nodeValue.trim();
  if(!n.__alfredOriginal)n.__alfredOriginal=original;
  const translated=map[original];
  if(translated&&n.nodeValue.trim()!==translated)n.nodeValue=n.nodeValue.replace(n.nodeValue.trim(),translated);
 }
 root.querySelectorAll?.("input[placeholder],textarea[placeholder],button[aria-label],button[title]").forEach(el=>{
  for(const attr of ["placeholder","aria-label","title"]){const v=el.getAttribute(attr);if(v&&map[v])el.setAttribute(attr,map[v]);}
 });
}
function boot(){translate();new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1)translate(n);}).observe(document.body,{childList:true,subtree:true});window.addEventListener("storage",e=>{if(e.key==="alfred-language")translate()});}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
window.AlfredI18n={refresh:translate};
})();