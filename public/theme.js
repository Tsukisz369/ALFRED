(function(){
"use strict";
const key="alfred-theme";
function preference(){try{return localStorage.getItem(key)||"dark"}catch{return "dark"}}
function apply(){
 const pref=preference(),system=window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches;
 const light=pref==="light"||(pref==="system"&&system);
 const root=document.documentElement;
 root.dataset.tema=light?"claro":"escuro";
 root.style.colorScheme=light?"light":"dark";
 const meta=document.querySelector('meta[name="theme-color"]');
 if(meta)meta.content=light?"#f5f5f8":"#0a0a0b";
}
apply();
window.AlfredTheme={apply,preference};
window.matchMedia?.("(prefers-color-scheme: light)").addEventListener?.("change",()=>{if(preference()==="system")apply()});
window.addEventListener("storage",event=>{if(event.key===key)apply()});
})();