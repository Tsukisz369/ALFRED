(function(){
"use strict";
const languages=["pt-BR","en","es","fr","de","it","ja","ko","zh-CN","zh-TW","ar","hi","bn","ru","uk","nl","pl","tr","sv","no","da","fi","el","he","th","vi","id","ms","fil","sw","ro","cs","hu","bg","ca","fa","ur"];
const cacheKey="alfred-i18n-cache-v6";
let cache={};try{cache=JSON.parse(localStorage.getItem(cacheKey)||"{}")}catch{}
const originalsText=new WeakMap(),renderedText=new WeakMap(),originalsAttrs=new WeakMap(),renderedAttrs=new WeakMap();
const pending=[];
const inFlight=new Map();
let draining=false,activeLanguage=null,revision=0,lastProvider="unavailable",successfulBatches=0,failedBatches=0;
const dictionaries={
 en:{"Nova Conversa":"New chat","Mais recursos":"More resources","Fontes de Inteligência":"Intelligence sources","Conversas":"Conversations","Verificar todos os provedores":"Check all providers","Biblioteca e arquivos":"Library and files","Privacidade e dados":"Privacy and data","Configurações":"Settings","Meu perfil e preferências":"My profile and preferences","Conectar GitHub":"Connect GitHub","Sair da conta":"Sign out","Salvar preferências":"Save preferences","Cancelar":"Cancel","Escolher foto":"Choose photo","Remover foto":"Remove photo","Confirmar foto":"Confirm photo","O que aconteceu?":"What happened?","Fazer Login":"Log in","Às suas ordens, Senhor.":"At your service, Sir.","Aparência e idioma":"Appearance and language","Modo noturno":"Dark mode","Modo diário":"Light mode","Usar preferência do sistema":"Use system preference","Idioma da interface":"Interface language","Fontes de inteligência":"Intelligence sources","Verificação":"Diagnostics","Termos de Serviço":"Terms of Service","Notícias":"News","IA & Tecnologia":"AI & Technology","Ciência":"Science","Redação":"Writing","Imagem":"Image","Código":"Code","Mensagem para Alfred":"Message to Alfred","Programação":"Programming","Automático":"Automatic","O Alfred escolhe o melhor modelo disponível.":"Alfred chooses the best available model.","— Em espera —":"— Idle —","Assistente de Inteligência Pessoal":"Personal AI Assistant","Memória de conversas:":"Conversation memory:","tópicos no total":"topics in total","Armazenamento: calculando…":"Storage: calculating…","Escolha o que deseja ajustar":"Choose what you want to adjust","Personalização":"Personalization","Tema, idioma e preferências de exibição":"Theme, language, and display preferences","Inteligência e integrações":"Intelligence and integrations","Provedores, modelos, estado e testes":"Providers, models, status, and tests","Estado dos serviços e conexões":"Service and connection status","Plugins e integrações":"Plugins and integrations","Catálogo de ferramentas e serviços":"Tools and services catalog","Sistema e conta":"System and account","Modo desenvolvedor":"Developer mode","Codex, GitHub e ambiente de execução":"Codex, GitHub, and execution environment","Biblioteca de arquivos":"File library","Arquivos pessoais e Google Drive":"Personal files and Google Drive","Centro de dados":"Data center","Exportar ou excluir informações":"Export or delete information","Relatar um bug":"Report a bug","Enviar um relatório com capturas de tela":"Send a report with screenshots","Informações legais":"Legal information","Condições de uso do Alfred":"Alfred terms of use","Política de Privacidade e controles da conta":"Privacy policy and account controls","← Voltar":"← Back","Modo de exibição":"Display mode","Escolha a aparência em todas as telas compatíveis do Alfred.":"Choose the appearance across all supported Alfred screens.","Escolha entre os idiomas disponíveis.":"Choose from the available languages.","Idioma salvo. Traduzindo a interface…":"Language saved. Translating the interface…","Idioma aplicado à interface. As novas respostas seguirão esta preferência.":"Language applied to the interface. New replies will follow this preference.","Serviço de tradução indisponível. Parte da interface pode permanecer no idioma original.":"Translation service unavailable. Some interface text may remain in its original language.","Idioma aplicado parcialmente. Alguns textos poderão permanecer no idioma original até uma nova tentativa.":"Language partially applied. Some text may remain in its original language until another attempt.","Não foi possível aplicar o idioma neste momento.":"The language could not be applied right now."},
 es:{"Nova Conversa":"Nueva conversación","Mais recursos":"Más recursos","Fontes de Inteligência":"Fuentes de inteligencia","Conversas":"Conversaciones","Verificar todos os provedores":"Verificar proveedores","Biblioteca e arquivos":"Biblioteca y archivos","Privacidade e dados":"Privacidad y datos","Configurações":"Configuración","Meu perfil e preferências":"Mi perfil y preferencias","Conectar GitHub":"Conectar GitHub","Sair da conta":"Cerrar sesión","Salvar preferências":"Guardar preferencias","Cancelar":"Cancelar","Escolher foto":"Elegir foto","Remover foto":"Quitar foto","Confirmar foto":"Confirmar foto","Aparência e idioma":"Apariencia e idioma","Modo noturno":"Modo oscuro","Modo diário":"Modo claro","Usar preferência do sistema":"Usar preferencia del sistema","Idioma da interface":"Idioma de la interfaz","Termos de Serviço":"Términos del servicio","Notícias":"Noticias","IA & Tecnologia":"IA y tecnología","Ciência":"Ciencia","Redação":"Redacción","Imagem":"Imagen","Código":"Código","Mensagem para Alfred":"Mensaje para Alfred","Programação":"Programación","Automático":"Automático","O Alfred escolhe o melhor modelo disponível.":"Alfred elige el mejor modelo disponible.","— Em espera —":"— En espera —","Assistente de Inteligência Pessoal":"Asistente personal de inteligencia","Memória de conversas:":"Memoria de conversaciones:","tópicos no total":"temas en total","Armazenamento: calculando…":"Almacenamiento: calculando…","Escolha o que deseja ajustar":"Elige qué deseas configurar","Personalização":"Personalización","Tema, idioma e preferências de exibição":"Tema, idioma y preferencias de visualización","Inteligência e integrações":"Inteligencia e integraciones","Provedores, modelos, estado e testes":"Proveedores, modelos, estado y pruebas","Estado dos serviços e conexões":"Estado de los servicios y conexiones","Plugins e integrações":"Complementos e integraciones","Catálogo de ferramentas e serviços":"Catálogo de herramientas y servicios","Sistema e conta":"Sistema y cuenta","Modo desenvolvedor":"Modo de desarrollador","Codex, GitHub e ambiente de execução":"Codex, GitHub y entorno de ejecución","Biblioteca de arquivos":"Biblioteca de archivos","Arquivos pessoais e Google Drive":"Archivos personales y Google Drive","Centro de dados":"Centro de datos","Exportar ou excluir informações":"Exportar o eliminar información","Relatar um bug":"Informar de un error","Enviar um relatório com capturas de tela":"Enviar un informe con capturas de pantalla","Informações legais":"Información legal","Condições de uso do Alfred":"Condiciones de uso de Alfred","Política de Privacidade e controles da conta":"Política de privacidad y controles de la cuenta","← Voltar":"← Volver","Modo de exibição":"Modo de visualización","Escolha a aparência em todas as telas compatíveis do Alfred.":"Elige la apariencia en todas las pantallas compatibles de Alfred.","Escolha entre os idiomas disponíveis.":"Elige entre los idiomas disponibles.","Idioma salvo. Traduzindo a interface…":"Idioma guardado. Traduciendo la interfaz…","Idioma aplicado à interface. As novas respostas seguirão esta preferência.":"Idioma aplicado a la interfaz. Las nuevas respuestas seguirán esta preferencia.","Serviço de tradução indisponível. Parte da interface pode permanecer no idioma original.":"El servicio de traducción no está disponible. Parte de la interfaz puede permanecer en el idioma original.","Idioma aplicado parcialmente. Alguns textos poderão permanecer no idioma original até uma nova tentativa.":"Idioma aplicado parcialmente. Algunos textos pueden permanecer en el idioma original hasta un nuevo intento.","Não foi possível aplicar o idioma neste momento.":"No se pudo aplicar el idioma en este momento."}
};
function lang(){try{const value=localStorage.getItem("alfred-language")||"pt-BR";return languages.includes(value)?value:"pt-BR"}catch{return "pt-BR"}}
function syncLanguage(){
 const next=lang();
 if(next!==activeLanguage){activeLanguage=next;revision++;lastProvider="cache";successfulBatches=0;failedBatches=0}
 document.documentElement.lang=activeLanguage;
 document.documentElement.dir=["ar","he","fa","ur"].includes(activeLanguage.split("-")[0])?"rtl":"ltr";
 return {language:activeLanguage,revision};
}
function excludedText(el){
 return !el||el.closest("script,style,textarea,input,code,pre,.balao-msg,.nome-msg,.nome-arquivo,.file-name,[contenteditable=true],[data-no-translate]");
}
function excludedAttribute(el){
 return !el||el.closest("script,style,[contenteditable=true],[data-no-translate],.nome-arquivo,.file-name");
}
function textNodes(root){
 const nodes=[],walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){
  const node=walker.currentNode;
  if(!excludedText(node.parentElement)&&node.nodeValue.trim().length>1)nodes.push(node);
 }
 return nodes;
}
function valueWithWhitespace(original,value){
 const leading=(original.match(/^\s*/)||[""])[0],trailing=(original.match(/\s*$/)||[""])[0];
 return leading+value+trailing;
}
function translateChunk(text,target){
 const dict=dictionaries[target]||dictionaries[target.split("-")[0]];
 if(dict){
  if(Object.prototype.hasOwnProperty.call(dict,text))return Promise.resolve(dict[text]);
  const suffix=Object.keys(dict).filter(key=>key.length>3).sort((a,b)=>b.length-a.length).find(key=>text.endsWith(key));
  if(suffix)return Promise.resolve(text.slice(0,-suffix.length)+dict[suffix]);
 }
 const key=target+"|"+text;
 if(Object.prototype.hasOwnProperty.call(cache,key))return Promise.resolve(cache[key]);
 if(inFlight.has(key))return inFlight.get(key);
 let resolveItem;
 const promise=new Promise(resolve=>{resolveItem=resolve});
 inFlight.set(key,promise);
 pending.push({text,target,key,resolve:resolveItem});
 drainQueue();
 return promise.then(value=>{if(inFlight.get(key)===promise)inFlight.delete(key);return value});
}
function translateOne(text,target){
 if(text.length<=850)return translateChunk(text,target);
 const chunks=[];
 let rest=text;
 while(rest.length>850){
  const boundaries=[rest.lastIndexOf(" ",850),rest.lastIndexOf("\n",850),rest.lastIndexOf("\t",850),rest.lastIndexOf(". ",850)+1,rest.lastIndexOf("? ",850)+1,rest.lastIndexOf("! ",850)+1];
  const boundary=Math.max(...boundaries);
  const cut=boundary>550?boundary+1:850;
  chunks.push(rest.slice(0,cut));
  rest=rest.slice(cut);
 }
 if(rest)chunks.push(rest);
 return Promise.all(chunks.map(chunk=>translateChunk(chunk,target))).then(parts=>parts.join(""));
}
async function requestBatch(items){
 let data=null,lastError=null;
 for(let attempt=0;attempt<2;attempt++){
  try{
   const response=await fetch("/api/translate",{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({target:items[0].target,texts:items.map(item=>item.text)})
   });
   if(!response.ok){
    const error=new Error("Translation service returned HTTP "+response.status);
    error.status=response.status;
    if(response.status===429||(response.status<500&&response.status!==408))error.permanent=true;
    throw error;
   }
   data=await response.json();
   const values=Array.isArray(data.translations)?data.translations:[];
   if(values.length!==items.length)throw new Error("Translation response size does not match the source batch");
   break;
  }catch(error){
   lastError=error;
   if(error.permanent||attempt===1)break;
   await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
  }
 }
 if(!data){
  if(items[0].target===activeLanguage){failedBatches++;lastProvider=successfulBatches?"partial":"unavailable"}
  items.forEach(item=>item.resolve(item.text));
  if(items[0].target===activeLanguage)document.documentElement.dataset.i18nStatus=lastProvider==="partial"?"partial":"fallback";
  console.warn("Alfred interface translation:",lastError?.message||lastError);
  return;
 }
 const values=data.translations,failedIndices=new Set(Array.isArray(data.failedIndices)?data.failedIndices.map(Number):[]);
 const failed=Number(data.failed||0);
 if(items[0].target===activeLanguage){
  successfulBatches++;
  if(failed>0)failedBatches++;
  lastProvider=failedBatches?"partial":String(data.provider||"google-translate");
 }
 items.forEach((item,index)=>{
  const value=String(values[index]??item.text).trim()||item.text;
  if(!failedIndices.has(index)&&!(failed>0&&value===item.text&&!Array.isArray(data.failedIndices)))cache[item.key]=value;
  item.resolve(value);
 });
}
async function drainQueue(){
 if(draining||!pending.length)return;
 draining=true;
 try{
  while(pending.length){
   const target=pending[0].target,group=[];let size=0;
   for(let index=0;index<pending.length;){
    const item=pending[index];
    if(item.target!==target||group.length>=24||size+item.text.length>3500){index++;continue}
    pending.splice(index,1);group.push(item);size+=item.text.length+1;
   }
   if(!group.length){const item=pending.shift();item.resolve(item.text);continue}
   await requestBatch(group);
  }
 }finally{
  draining=false;
  try{
   let serialized=JSON.stringify(cache),keys=Object.keys(cache);
   while(serialized.length>600000&&keys.length){delete cache[keys.shift()];serialized=JSON.stringify(cache)}
   localStorage.setItem(cacheKey,serialized);
  }catch{}
 }
}
function elements(root,selector){
 const result=[];
 if(root.nodeType===1&&root.matches?.(selector))result.push(root);
 if(root.querySelectorAll)result.push(...root.querySelectorAll(selector));
 return result;
}
async function applyTextNode(node,target,ticket){
 if(!originalsText.has(node))originalsText.set(node,node.nodeValue);
 const original=originalsText.get(node);
 if(target==="pt-BR"){
  if(node.nodeValue!==original){node.nodeValue=original;renderedText.set(node,original)}
  return;
 }
 const source=original.trim();if(!source)return;
 const value=await translateOne(source,target);
 if(ticket!==revision||!node.isConnected)return;
 const next=valueWithWhitespace(original,value||source);
 if(node.nodeValue!==next){node.nodeValue=next;renderedText.set(node,next)}
}
async function applyAttributes(root,target,ticket){
 const attrs=["placeholder","aria-label","title","alt"];
 const targets=[...new Set([...elements(root,"input,select,option,button,a,[role=button],img,textarea,label"),...elements(root,".chip-sugestao[data-msg]")])];
 await Promise.all(targets.map(async el=>{
  if(excludedAttribute(el))return;
  let originals=originalsAttrs.get(el);if(!originals){originals={};originalsAttrs.set(el,originals)}
  let rendered=renderedAttrs.get(el);if(!rendered){rendered={};renderedAttrs.set(el,rendered)}
  const applicableAttrs=el.matches(".chip-sugestao[data-msg]")?[...attrs,"data-msg"]:attrs;
  for(const attr of applicableAttrs){
   const current=el.getAttribute(attr);if(current==null||!current.trim()||current.length>240)continue;
   if(!Object.prototype.hasOwnProperty.call(originals,attr))originals[attr]=current;
   const source=originals[attr];
   if(target==="pt-BR"){if(current!==source){el.setAttribute(attr,source);rendered[attr]=source}continue}
   const value=await translateOne(source.trim(),target);
   if(ticket!==revision||!el.isConnected)return;
   const next=valueWithWhitespace(source,value||source);
   if(el.getAttribute(attr)!==next){el.setAttribute(attr,next);rendered[attr]=next}
  }
 }));
}
async function translate(root=document){
 const state=syncLanguage(),target=state.language,ticket=state.revision;
 if(root===document){lastProvider="cache";successfulBatches=0;failedBatches=0}
 const nodes=textNodes(root);
 await Promise.all(nodes.map(node=>applyTextNode(node,target,ticket)));
 await applyAttributes(root,target,ticket);
 if(ticket===revision){
  document.documentElement.dataset.i18nStatus=target==="pt-BR"?"original":lastProvider==="unavailable"?"fallback":lastProvider==="partial"?"partial":"translated";
  document.documentElement.dataset.i18nProvider=target==="pt-BR"?"none":lastProvider;
 }
 return {language:target,provider:lastProvider};
}
function refresh(root=document){return translate(root).catch(error=>{console.warn("Alfred i18n:",error);return {language:lang(),provider:"unavailable",error:String(error)}})}
function setLanguage(value){
 if(!languages.includes(value))return Promise.reject(new Error("Unsupported language"));
 try{localStorage.setItem("alfred-language",value)}catch{}
 return refresh(document);
}
function boot(){
 refresh(document);
 const observer=new MutationObserver(records=>{
  const roots=new Set();
  for(const record of records){
   if(record.type==="childList"){
    for(const node of record.addedNodes)if(node.nodeType===1)roots.add(node);else if(node.nodeType===3&&node.parentElement)roots.add(node.parentElement);
   }else if(record.type==="characterData"){
    const node=record.target;
    if(renderedText.get(node)===node.nodeValue)continue;
    if(originalsText.has(node))originalsText.set(node,node.nodeValue);
    if(node.parentElement)roots.add(node.parentElement);
   }else if(record.type==="attributes"){
    const el=record.target,attr=record.attributeName,rendered=renderedAttrs.get(el);
    if(rendered&&rendered[attr]===el.getAttribute(attr))continue;
    let originals=originalsAttrs.get(el);if(!originals){originals={};originalsAttrs.set(el,originals)}
    originals[attr]=el.getAttribute(attr);
    roots.add(el);
   }
  }
  roots.forEach(root=>refresh(root));
 });
 observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["placeholder","aria-label","title","alt","data-msg"]});
 window.addEventListener("storage",event=>{if(event.key==="alfred-language")refresh(document)});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
window.AlfredI18n={refresh,setLanguage,languages,getLanguage:lang};
})();
