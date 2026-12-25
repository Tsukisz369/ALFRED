import puppeteer from "@cloudflare/puppeteer";
import { validatePublicUrl, createObservedState, validateObservedState, requiresConfirmation, clampSteps } from "./safety.js";

const MAX_TEXT_LENGTH = 50000;
const STEP_TIMEOUT = 9000;
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});}

async function snapshot(page) {
  const raw=await page.evaluate(()=>JSON.stringify((()=>{
    const visible=element=>{const rect=element.getBoundingClientRect(),style=getComputedStyle(element);return rect.width>0&&rect.height>0&&style.visibility!=="hidden"&&style.display!=="none";};
    const clean=value=>String(value||"").replace(/\s+/g," ").trim().slice(0,220);
    const interactive=[...document.querySelectorAll("a[href],button,input:not([type=password]),textarea,select,[role=button],[role=link]")]
      .filter(visible).slice(0,60).map((element,index)=>{
        const tag=element.tagName.toLowerCase(),id=/^[A-Za-z][\w-]{0,60}$/.test(element.id||"")?"#"+element.id:"";
        const name=element.getAttribute("name");
        const path=[];let cursor=element;while(cursor&&cursor!==document.body){const cursorTag=cursor.tagName.toLowerCase();const siblings=[...cursor.parentElement.children].filter(x=>x.tagName===cursor.tagName);path.unshift(cursorTag+":nth-of-type("+(siblings.indexOf(cursor)+1)+")");cursor=cursor.parentElement;}
        const selector=id||("body > "+path.join(" > "));
        return {index:index+1,tag,role:element.getAttribute("role")||"",text:clean(element.innerText||element.getAttribute("aria-label")||element.getAttribute("placeholder")||element.value),type:clean(element.getAttribute("type")),selector,href:tag==="a"?element.href:null,disabled:Boolean(element.disabled)};
      });
    return {title:document.title,url:location.href,text:clean(document.body?.innerText).slice(0,12000),interactive};
  })()));
  return JSON.parse(raw);
}
function scoreElement(element,goal){const terms=String(goal||"").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(term=>term.length>2);const haystack=(element.text+" "+element.href+" "+element.role).toLowerCase();return terms.reduce((score,term)=>score+(haystack.includes(term)?1:0),0);}
function chooseAction(data,goal){
  const text=String(goal||"").toLowerCase();
  if(requiresConfirmation(text))return {type:"confirm"};
  const links=data.interactive.filter(item=>item.tag==="a"&&item.href&&!item.disabled).map(item=>({...item,score:scoreElement(item,goal)})).sort((a,b)=>b.score-a.score);
  if(/\b(abrir|acessar|ir para|visitar|seguir|continue|open|go to)\b/.test(text)&&links[0]?.score>0){const target=validatePublicUrl(links[0].href);if(target)return {type:"navigate",url:target,label:links[0].text};}
  if(/\b(buscar|pesquisar|search|find)\b/.test(text)){
    const field=data.interactive.find(item=>["input","textarea"].includes(item.tag)&&!["hidden","password","email"].includes(item.type));
    if(field)return {type:"type",selector:field.selector,text:String(goal).replace(/^.*?\b(?:buscar|pesquisar|search|find)\b\s*/i,"").slice(0,180)};
  }
  return {type:"extract"};
}
async function runAgent(env,{url,goal,maxSteps}){
  let currentUrl=validatePublicUrl(url);
  if(!currentUrl)return {status:"error",error:"URL pública HTTP/HTTPS inválida ou bloqueada.",finalUrl:null,stepsExecuted:0,evidence:[]};
  const limit=clampSteps(maxSteps),targetGoal=String(goal||"Extraia e resuma o conteúdo visível desta página.").trim().slice(0,1200);
  if(requiresConfirmation(targetGoal))return {status:"needs_confirmation",result:"A ação exige confirmação explícita antes de autenticação, envio, pagamento ou exclusão.",finalUrl:currentUrl,stepsExecuted:0,evidence:[]};
  if(!env.BROWSER)return {status:"error",error:"Browser Run binding BROWSER não configurado.",finalUrl:currentUrl,stepsExecuted:0,evidence:[]};
  let browser;const evidence=[];
  try{
    browser=await puppeteer.launch(env.BROWSER);const page=await browser.newPage();
    page.setDefaultNavigationTimeout(STEP_TIMEOUT);page.setDefaultTimeout(STEP_TIMEOUT);
    await page.setViewport({width:1280,height:800,deviceScaleFactor:1});
    await page.goto(currentUrl,{waitUntil:"domcontentloaded",timeout:STEP_TIMEOUT});
    let result="",status="max_steps_reached";
    for(let step=1;step<=limit;step++){
      const observed=await snapshot(page),token=await createObservedState(observed);
      evidence.push({step,action:"observe",url:observed.url,title:observed.title,stateHash:token.hash,observedAt:new Date(token.observedAt).toISOString(),visibleElements:observed.interactive.length,excerpt:observed.text.slice(0,700)});
      const action=chooseAction(observed,targetGoal);
      if(action.type==="confirm"){status="needs_confirmation";result="A meta requer autenticação, envio, pagamento ou exclusão. Nenhuma ação foi executada.";break;}
      if(action.type==="extract"){result=observed.text.slice(0,MAX_TEXT_LENGTH);status=result?"completed":"error";break;}
      const before=await snapshot(page);
      if(!(await validateObservedState(token,before))){evidence.push({step,action:action.type,status:"stale_state"});status="error";result="Estado da página mudou; execução abortada para nova observação.";break;}
      if(action.type==="navigate"){
        const target=validatePublicUrl(action.url);if(!target){status="needs_confirmation";result="Destino fora da whitelist.";break;}
        await page.goto(target,{waitUntil:"domcontentloaded",timeout:STEP_TIMEOUT});currentUrl=target;
        evidence.push({step,action:"navigate",to:target,status:"executed"});continue;
      }
      if(action.type==="type"){
        const field=observed.interactive.find(item=>item.selector===action.selector);
        if(!field||field.type==="password"||field.type==="email"||/login|senha|password|email/i.test(field.text)){status="needs_confirmation";result="Campo sensível ou não verificável; nenhuma credencial foi inserida.";break;}
        await page.click(action.selector);await page.type(action.selector,action.text);
        evidence.push({step,action:"type",selector:action.selector,status:"typed_without_submission"});
        result=(await snapshot(page)).text.slice(0,MAX_TEXT_LENGTH);status="needs_confirmation";break;
      }
    }
    return {status,result,finalUrl:page.url(),stepsExecuted:evidence.reduce((max,item)=>Math.max(max,Number(item.step)||0),0),evidence};
  }catch(error){return {status:"error",error:String(error?.message||error).slice(0,500),finalUrl:currentUrl,stepsExecuted:evidence.reduce((max,item)=>Math.max(max,Number(item.step)||0),0),evidence};}
  finally{if(browser)await browser.close().catch(()=>{});}
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(!["/extract","/agent"].includes(url.pathname))return new Response("Not found",{status:404});
    if(request.method!=="POST")return new Response("Method not allowed",{status:405});
    let body;try{body=await request.json();}catch{return json({status:"error",error:"JSON inválido.",result:null,finalUrl:null,stepsExecuted:0,evidence:[]},400);}
    if(url.pathname==="/extract"&&!body?.goal)body.goal="Extraia o conteúdo visível da página.";
    const target=validatePublicUrl(body?.url);
    if(!target)return json({status:"error",error:"Informe uma URL HTTP/HTTPS pública válida; endereços locais e IPs privados são bloqueados.",result:null,finalUrl:null,stepsExecuted:0,evidence:[]},400);
    const result=await runAgent(env,{url:target,goal:body?.goal,maxSteps:body?.maxSteps});
    return json({...result,...(url.pathname==="/extract"?{url:result.finalUrl,markdown:result.result,truncated:String(result.result||"").length>=MAX_TEXT_LENGTH}:{})},result.status==="error"?502:200);
  }
};
