(function(){
"use strict";
function fallbackPath(){
 const path=location.pathname;
 if(path==="/configuracoes.html")return "/";
 if(path.startsWith("/configuracoes/"))return "/configuracoes.html";
 if(["/dados.html","/privacidade.html","/privacidade","/termos.html","/termos","/plugins.html","/biblioteca.html"].includes(path))return "/configuracoes.html";
 return "/";
}
function isInternalPreviousPage(){
 if(!document.referrer||history.length<2)return false;
 try{const previous=new URL(document.referrer);return previous.origin===location.origin&&previous.pathname!==location.pathname}
 catch{return false}
}
function configure(){
 const fallback=fallbackPath();
 for(const control of document.querySelectorAll("a[href],button[data-history-back]")){
  const label=(control.textContent||"").trim().replace(/\s+/g," ");
  const marked=control.hasAttribute("data-history-back");
  const looksLikeBack=/^(?:←\s*)?(?:voltar\b|alfred\b|back\b)/i.test(label);
  if(!marked&&!looksLikeBack)continue;
  if(control.tagName==="A"){
   const href=control.getAttribute("href")||fallback;
   if(!control.dataset.backFallback)control.dataset.backFallback=href==="/"||href==="#"?fallback:href;
   control.dataset.historyBack="true";
   if(href==="/"||href==="#")control.setAttribute("href",fallback);
  }
 }
}
document.addEventListener("click",event=>{
 const control=event.target.closest?.("a[data-history-back],button[data-history-back]");
 if(!control||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 if(isInternalPreviousPage()){event.preventDefault();history.back()}
});
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",configure,{once:true});else configure();
})();