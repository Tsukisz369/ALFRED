(function(){
"use strict";
const dict={
"pt-BR":{login:"Fazer Login",create:"Criar uma conta",createNow:"Criar minha conta →",have:"Já tenho uma conta",name:"Como devemos chamá-lo?",yourName:"Seu nome",email:"E-mail",password:"Senha (mínimo de 10 caracteres)",region:"País / região (opcional)",birth:"Data de nascimento (opcional)",profileRegion:"País / região",profileBirth:"Data de nascimento"},
en:{login:"Log in",create:"Create an account",createNow:"Create my account →",have:"I already have an account",name:"What should we call you?",yourName:"Your name",email:"Email",password:"Password (10 characters minimum)",region:"Country / region (optional)",birth:"Date of birth (optional)",profileRegion:"Country / region",profileBirth:"Date of birth"},
es:{login:"Iniciar sesión",create:"Crear una cuenta",createNow:"Crear mi cuenta →",have:"Ya tengo una cuenta",name:"¿Cómo debemos llamarte?",yourName:"Tu nombre",email:"Correo electrónico",password:"Contraseña (mínimo 10 caracteres)",region:"País / región (opcional)",birth:"Fecha de nacimiento (opcional)",profileRegion:"País / región",profileBirth:"Fecha de nacimiento"}
};
function language(){const v=localStorage.getItem("alfred-language");if(v==="en"||v==="es"||v==="pt-BR")return v;const nav=(navigator.language||"pt-BR").toLowerCase();return nav.startsWith("en")?"en":nav.startsWith("es")?"es":"pt-BR"}
function render(){
 const l=language(),d=dict[l],$=id=>document.getElementById(id),label=(id,v)=>{const e=document.querySelector('label[for="'+id+'"]');if(e)e.textContent=v};
 const main=$("btn-auth"),toggle=$("btn-alternar-auth");
 const signup=$("grupo-nome")?.style.display==="block";
 if(main)main.innerHTML=(signup?d.createNow:d.login)+' <i data-lucide="arrow-right" aria-hidden="true"></i>';
 if(toggle)toggle.textContent=signup?d.have:d.create;
 label("campo-nome",d.name);$("campo-nome")?.setAttribute("placeholder",d.yourName);label("campo-usuario",d.email);$("campo-usuario")?.setAttribute("placeholder",l==="pt-BR"?"voce@exemplo.com":"you@example.com");label("campo-senha",d.password);
 label("cadastro-regiao",d.region);label("cadastro-aniversario",d.birth);label("perfil-regiao",d.profileRegion);label("perfil-aniversario",d.profileBirth);
 document.querySelectorAll("[data-auth-lang]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.authLang===l)));
 if(window.lucide?.createIcons)window.lucide.createIcons();
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-auth-lang]");if(!b)return;const l=b.dataset.authLang;localStorage.setItem("alfred-language",l);window.AlfredI18n?.setLanguage(l).catch(()=>{});render()});
window.AlfredAuthI18n={language,render,sync(preferred){if(!localStorage.getItem("alfred-language")&&["pt-BR","en","es"].includes(preferred))localStorage.setItem("alfred-language",preferred);window.AlfredI18n?.setLanguage(language()).catch(()=>{});render()}};
render();
})();
(function(){
"use strict";
const pad=n=>String(n).padStart(2,"0");
function localDate(d,z){const a=new Intl.DateTimeFormat("en-CA",{timeZone:z,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d),o={};a.forEach(x=>o[x.type]=x.value);return {y:+o.year,m:+o.month,d:+o.day,key:o.year+"-"+o.month+"-"+o.day}}
function easter(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),mo=Math.floor((h+l-7*m+114)/31),day=(h+l-7*m+114)%31+1;return new Date(Date.UTC(y,mo-1,day))}
function shift(d,n){const x=new Date(d);x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)}
function nth(y,m,w,n){const f=new Date(Date.UTC(y,m-1,1));return 1+(w-f.getUTCDay()+7)%7+7*(n-1)}
function thanksgiving(y,c){return c==="US"?new Date(Date.UTC(y,10,nth(y,11,4,4))).toISOString().slice(0,10):c==="CA"?new Date(Date.UTC(y,9,nth(y,10,1,2))).toISOString().slice(0,10):""}
function resolve({profile={},region="",timezone="UTC",locale="pt-BR"}){
 const lang=locale.toLowerCase().startsWith("en")?"en":locale.toLowerCase().startsWith("es")?"es":"pt-BR";
 let date;try{date=localDate(new Date(),timezone)}catch{date=localDate(new Date(),"UTC")}
 let code=String(region||"").toUpperCase().replace("_","-");const aliases={BAHIA:"BA",PERNAMBUCO:"PE",CEARA:"CE",CEARÁ:"CE",MARANHAO:"MA",MARANHÃO:"MA",PARAIBA:"PB",PARAÍBA:"PB",PIAUI:"PI",PIAUÍ:"PI",SERGIPE:"SE",ALAGOAS:"AL",RIOGRANDEDONORTE:"RN"};
 if(code.startsWith("BR-")){const r=code.slice(3).replace(/[\s-]/g,"");if(aliases[r])code="BR-"+aliases[r]}
 const country=code.split("-")[0],state=code.split("-")[1]||"",name=String(profile.display_name||"").trim(),rawTreatment=String(profile.treatment||"").trim(),treatment=rawTreatment==="Você"?"":rawTreatment,who=name||treatment;
 const w={
 "pt-BR":{birthday:n=>"Feliz aniversário, "+n+"!",christmas:n=>"Feliz Natal"+(n?", "+n:"")+".",joao:n=>"Feliz São João"+(n?", "+n:"")+"!",year:n=>"Feliz Ano Novo"+(n?", "+n:"")+"!",morning:"Bom dia",afternoon:"Boa tarde",night:"Boa noite",desc:"Sou Alfred — seu assistente de inteligência pessoal. Preparei algumas sugestões para esta ocasião."},
 en:{birthday:n=>"Happy birthday, "+n+"!",christmas:n=>"Merry Christmas"+(n?", "+n:"")+".",joao:n=>"Happy São João"+(n?", "+n:"")+"!",year:n=>"Happy New Year"+(n?", "+n:"")+"!",morning:"Good morning",afternoon:"Good afternoon",night:"Good evening",desc:"I am Alfred, your personal intelligence assistant. I have prepared a few suggestions for the occasion."},
 es:{birthday:n=>"¡Feliz cumpleaños, "+n+"!",christmas:n=>"Feliz Navidad"+(n?", "+n:"")+".",joao:n=>"¡Feliz São João"+(n?", "+n:"")+"!",year:n=>"¡Feliz Año Nuevo"+(n?", "+n:"")+"!",morning:"Buenos días",afternoon:"Buenas tardes",night:"Buenas noches",desc:"Soy Alfred, tu asistente personal de inteligencia. He preparado algunas sugerencias para esta ocasión."}
 }[lang];
 let title="",suggestions=[];
 const bd=String(profile.birth_date||"");
 if(/^\d{4}-\d{2}-\d{2}$/.test(bd)&&bd.slice(5)===pad(date.m)+"-"+pad(date.d)){
  title=w.birthday(name||(lang==="en"?"there":lang==="es"?"amigo/a":""));suggestions=lang==="en"?["Plan a memorable birthday","Write a birthday message","Suggest a special celebration"]:lang==="es"?["Planear un cumpleaños especial","Escribir un mensaje de cumpleaños","Ideas para celebrar"]:["Planeje uma celebração especial","Escreva uma mensagem de aniversário","Sugira receitas para comemorar"];
 }else if(date.m===12&&(date.d===24||date.d===25)){
  title=w.christmas(who);suggestions=lang==="en"?["Suggest a festive menu","Write a Christmas message","Plan the year-end holidays"]:lang==="es"?["Sugerir un menú navideño","Escribir un mensaje de Navidad","Planificar el fin de año"]:["Sugira um cardápio natalino","Escreva uma mensagem de Natal","Organize o fim de ano"];
 }else if(country==="BR"&&date.m===6&&(date.d===23||date.d===24)&&["BA","AL","CE","MA","PB","PE","PI","RN","SE"].includes(state)){
  title=w.joao(who);suggestions=lang==="en"?["Explore São João traditions in Northeast Brazil","Suggest traditional festa junina recipes","Plan a June festival celebration"]:lang==="es"?["Tradiciones de São João en el Nordeste","Recetas típicas de las fiestas juninas","Ideas para celebrar"]:["Conheça tradições do São João nordestino","Sugira receitas típicas juninas","Planeje uma celebração junina"];
 }else if((date.m===12&&date.d===31)||(date.m===1&&date.d===1)){
  title=w.year(who);suggestions=lang==="en"?["Review the past year","Set meaningful goals","Build a yearly plan"]:lang==="es"?["Hacer balance del año","Definir metas significativas","Crear un plan anual"]:["Faça uma retrospectiva do ano","Defina metas possíveis","Monte um planejamento anual"];
 }else if(country==="BR"&&state==="BA"&&date.m===7&&date.d===2){
  title=lang==="en"?"Bahia Independence Day":lang==="es"?"Día de la Independencia de Bahía":"2 de Julho — Independência da Bahia";suggestions=lang==="en"?["Explore Bahia's independence history","Learn about the 2 July celebrations"]:lang==="es"?["Historia de la independencia de Bahía","Tradiciones del 2 de julio"]:["Conheça a história da Independência da Bahia","Explore as celebrações do 2 de Julho"];
 }else if(country==="BR"&&[shift(easter(date.y),-49),shift(easter(date.y),-48),shift(easter(date.y),-47)].includes(date.key)){
  title=lang==="en"?"Happy Carnival!":lang==="es"?"¡Feliz Carnaval!":"Feliz Carnaval!";suggestions=lang==="en"?["Explore Brazilian Carnival traditions","Plan a Carnival itinerary","Discover samba and frevo"]:lang==="es"?["Tradiciones del Carnaval brasileño","Planear un itinerario de Carnaval","Descubrir samba y frevo"]:["Conheça tradições do Carnaval brasileiro","Planeje seu Carnaval","Explore samba, frevo e marchinhas"];
 }else if(thanksgiving(date.y,country)===date.key){
  title=lang==="en"?"Happy Thanksgiving!":"Feliz Día de Acción de Gracias";suggestions=lang==="en"?["Plan a Thanksgiving dinner","Write a gratitude message","Explore Thanksgiving traditions"]:["Ideas para una cena de Acción de Gracias","Escribir un mensaje de gratitud","Conocer sus tradiciones"];
 }else{
  const hour=+new Intl.DateTimeFormat("en-US",{timeZone:timezone,hour:"2-digit",hourCycle:"h23"}).format(new Date());title=(hour<12?w.morning:hour<18?w.afternoon:w.night)+(who?", "+who:"")+".";
  suggestions=lang==="en"?["What is happening in the world today?","Help me plan my day","Explore a topic in depth"]:lang==="es"?["¿Qué ocurre hoy en el mundo?","Ayúdame a planificar el día","Explorar un tema en profundidad"]:["O que acontece no mundo hoje?","Ajude-me a organizar meu dia","Explore um assunto em profundidade"];
 }
 return {title,description:w.desc,suggestions};
}
window.AlfredContextualWelcome={resolve};
})();