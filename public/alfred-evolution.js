/* Alfred Evolution: model option, offline status and safe task-plan entry point. */
(()=>{"use strict";
 const core=()=>globalThis.ALFRED_CORE;
 function installCoreOption(){
  const menu=document.querySelector("#menu-modelos .painel-menu"),select=document.getElementById("select-modelo");
  if(!menu||!select)return false;
  if(!select.querySelector('option[value="alfred-core"]')){const o=document.createElement("option");o.value="alfred-core";o.textContent="Alfred Core · Offline";select.append(o);}
  if(!menu.querySelector('[data-modelo="alfred-core"]')){
   const b=document.createElement("button");b.type="button";b.className="opcao-modelo";b.dataset.modelo="alfred-core";
   b.innerHTML='<span class="opcao-modelo-titulo">Alfred Core · Offline</span><small class="opcao-modelo-detalhe">Local · regras + biblioteca editorial · sem rede ou tokens</small>';
   b.addEventListener("click",()=>{if(typeof window.atualizarSeletorModelo==="function")window.atualizarSeletorModelo("alfred-core");else{select.value="alfred-core";select.dispatchEvent(new Event("change",{bubbles:true}));}document.getElementById("menu-modelos")?.removeAttribute("open");});
   menu.append(b);
  }
  return true;
 }
 function announceCore(){
  const select=document.getElementById("select-modelo");
  if(select?.value==="alfred-core")return;
  const status=document.getElementById("status-modelo");
  if(status&&/alfred-core/i.test(status.textContent||""))status.textContent="Auto · provedores online";
 }
 function hideStaleRecommendation(){
  const el=document.getElementById("learning-recommendation"),input=document.getElementById("input-chat");
  if(el&&!String(input?.value||"").trim())el.hidden=true;
 }
 const start=Date.now();const timer=setInterval(()=>{if(installCoreOption()||Date.now()-start>12000)clearInterval(timer);},150);
 if(new URLSearchParams(location.search).get("mode")==="alfred-core"){const select=document.getElementById("select-modelo");if(select){select.value="alfred-core";select.dispatchEvent(new Event("change",{bubbles:true}));}}
 document.addEventListener("alfred:message-sent",()=>setTimeout(hideStaleRecommendation,0));
 document.addEventListener("alfred:new-conversation",()=>setTimeout(hideStaleRecommendation,0));
 document.getElementById("input-chat")?.addEventListener("input",()=>{if(!String(document.getElementById("input-chat")?.value||"").trim())hideStaleRecommendation();});
 window.addEventListener("online",announceCore);
 window.addEventListener("offline",()=>{const s=document.getElementById("status-modelo");if(s)s.textContent="Offline · Alfred Core disponível";});
 window.ALFRED_EVOLUTION=Object.freeze({version:"1.0.0",coreReady:()=>!!core(),coreArticles:()=>core()?.count||0});
})();
