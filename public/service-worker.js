const CACHE_NAME="alfred-shell-v18";
const SHELL=["/","/manifest.webmanifest","/design-system.css?v=8","/interface-refinement.css?v=6","/theme.css?v=6","/theme.js?v=2","/i18n.js?v=6","/navigation.js","/configuracoes/garantias.html","/icons/alfred.svg","/alfred-core.js?v=1"];
self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    await Promise.allSettled(SHELL.map(url=>cache.add(url)));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith("alfred-shell-")&&key!==CACHE_NAME).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET")return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||url.pathname.startsWith("/api/")||url.pathname.startsWith("/auth/"))return;
  if(request.mode==="navigate"){
    event.respondWith((async()=>{
      try{
        const response=await fetch(request);
        if(response.ok){const cache=await caches.open(CACHE_NAME);cache.put("/",response.clone());}
        return response;
      }catch{
        return (await caches.match(request))||(await caches.match("/"))||new Response("Alfred está offline. Reconecte-se à internet para entrar e sincronizar seus dados.",{status:503,headers:{"Content-Type":"text/plain;charset=utf-8"}});
      }
    })());
    return;
  }
  if(/\.(?:css|js|svg|png|webmanifest|woff2?)$/i.test(url.pathname)){
    event.respondWith((async()=>{
      const cached=await caches.match(request);
      const network=fetch(request).then(response=>{
        if(response.ok){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy));}
        return response;
      }).catch(()=>null);
      return cached||(await network)||new Response("",{status:504});
    })());
  }
});