/* Posicionamento do seletor de modelos relativo à viewport, não à barra inferior. */
(function(){
  "use strict";
  const details=document.getElementById("menu-modelos");
  if(!details)return;
  const summary=details.querySelector(":scope > summary");
  const panel=details.querySelector(":scope > .painel-menu");
  if(!summary||!panel)return;
  const home=panel.parentNode;
  const next=panel.nextSibling;
  let frame=0;

  function restore(){
    panel.classList.remove("menu-modelos-painel-portal");
    panel.removeAttribute("style");
    if(panel.parentNode!==home)home.insertBefore(panel,next&&next.parentNode===home?next:null);
  }

  function place(){
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(!details.open||panel.parentNode!==document.body)return;
      const anchor=summary.getBoundingClientRect();
      const vv=window.visualViewport;
      const vw=Math.max(1,Math.min(window.innerWidth||document.documentElement.clientWidth,vv?.width||Infinity));
      const vh=Math.max(1,Math.min(window.innerHeight||document.documentElement.clientHeight,vv?.height||Infinity));
      const offsetLeft=vv?.offsetLeft||0;
      const offsetTop=vv?.offsetTop||0;
      const margin=12;
      const width=Math.max(1,Math.min(270,vw-margin*2));
      panel.style.setProperty("width",width+"px","important");
      panel.style.setProperty("max-width",width+"px","important");
      panel.style.setProperty("max-height",Math.max(120,Math.min(320,vh*.44))+"px","important");
      panel.style.setProperty("left",Math.max(offsetLeft+margin,Math.min(anchor.right+offsetLeft-width,offsetLeft+vw-width-margin))+"px","important");
      panel.style.setProperty("right","auto","important");
      panel.style.setProperty("bottom","auto","important");
      panel.style.setProperty("top",offsetTop+margin+"px","important");
      const height=panel.getBoundingClientRect().height;
      let top=anchor.top+offsetTop-height-8;
      if(top<offsetTop+margin)top=Math.min(offsetTop+vh-height-margin,anchor.bottom+offsetTop+8);
      top=Math.max(offsetTop+margin,Math.min(top,offsetTop+vh-height-margin));
      panel.style.setProperty("top",top+"px","important");
    });
  }

  function open(){
    if(!details.open)return;
    panel.classList.add("menu-modelos-painel-portal");
    document.body.appendChild(panel);
    place();
    window.addEventListener("resize",place,{passive:true});
    window.addEventListener("scroll",place,true);
    window.visualViewport?.addEventListener("resize",place,{passive:true});
    window.visualViewport?.addEventListener("scroll",place,{passive:true});
  }
  function close(){
    window.removeEventListener("resize",place);
    window.removeEventListener("scroll",place,true);
    window.visualViewport?.removeEventListener("resize",place);
    window.visualViewport?.removeEventListener("scroll",place);
    cancelAnimationFrame(frame);
    restore();
  }

  details.addEventListener("toggle",()=>details.open?open():close());
  summary.addEventListener("click",()=>{
    if(details.open)requestAnimationFrame(open);
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&details.open){
      details.open=false;
      details.querySelector(":scope > summary")?.focus();
    }
  });
  if(details.open)open();
})();
