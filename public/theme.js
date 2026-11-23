(function(){
"use strict";
const key="alfred-theme";
const allowed=new Set(["dark","light","system"]);
function preference(){try{const value=localStorage.getItem(key)||"dark";return allowed.has(value)?value:"dark"}catch{return "dark"}}
function apply(){
 const pref=preference(),media=window.matchMedia?.("(prefers-color-scheme: light)");
 const light=pref==="light"||(pref==="system"&&Boolean(media?.matches));
 const root=document.documentElement,scheme=light?"light":"dark";
 root.dataset.tema=light?"claro":"escuro";
 root.style.colorScheme=scheme;
 let meta=document.querySelector('meta[name="theme-color"]');
 if(!meta){meta=document.createElement("meta");meta.name="theme-color";document.head?.append(meta)}
 meta.content=light?"#f5f5f8":"#08080b";
 let colorScheme=document.querySelector('meta[name="color-scheme"]');
 if(!colorScheme){colorScheme=document.createElement("meta");colorScheme.name="color-scheme";document.head?.prepend(colorScheme)}
 colorScheme.content=scheme;
 return {preference:pref,active:scheme};
}
apply();
window.AlfredTheme={apply,preference};
const media=window.matchMedia?.("(prefers-color-scheme: light)");
media?.addEventListener?.("change",()=>{if(preference()==="system")apply()});
window.addEventListener("storage",event=>{if(event.key===key)apply()});
})();