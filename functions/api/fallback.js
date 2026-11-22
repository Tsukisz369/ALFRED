import { json, getUser, rateLimit } from "../_auth.js";

function calculate(source) {
  const s = String(source || "").replace(/,/g, ".").replace(/×/g, "*").replace(/÷/g, "/").replace(/\s+/g, "");
  if (!s || s.length > 180) return null;
  if (!/^[0-9+*/().%\-^]+$/.test(s)) return null;
  let i = 0;
  function expr() { let v = term(); while (s[i] === "+" || s[i] === "-") { const op=s[i++]; const n=term(); v=op==="+"?v+n:v-n; } return v; }
  function term() { let v = power(); while (s[i] === "*" || s[i] === "/" || s[i] === "%") { const op=s[i++]; const n=power(); if ((op==="/" || op==="%") && n===0) throw new Error("Divisão por zero."); v=op==="*"?v*n:op==="/"?v/n:v%n; } return v; }
  function power() { let v=unary(); if(s[i]==="^"){i++;v=Math.pow(v,power());} return v; }
  function unary() { if(s[i]==="+"){i++;return unary();} if(s[i]==="-"){i++;return -unary();} return atom(); }
  function atom() { if(s[i]==="("){i++;const v=expr();if(s[i++]!==")")throw new Error("Parênteses inválidos.");return v;} const m=s.slice(i).match(/^(?:\d+\.?\d*|\.\d+)/); if(!m)throw new Error("Expressão inválida.");i+=m[0].length;return Number(m[0]); }
  const value=expr(); if(i!==s.length || !Number.isFinite(value))throw new Error("Não foi possível calcular essa expressão."); return value;
}

export async function onRequestPost({request,env}) {
  const user=await getUser(request,env); if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,`fallback:${user.id}`,60,60); if(!rate.ok)return json({error:"Limite temporário atingido."},429);
  let body; try{body=await request.json();}catch{return json({error:"Pedido inválido."},400);}
  const prompt=String(body.prompt||"").trim().slice(0,2000);
  if(!prompt)return json({error:"Escreva uma pergunta."},400);
  const candidate=prompt.replace(/^(quanto é|calcule|calcular|resolva)\s*/i,"").replace(/[?=]$/,"").trim();
  try {
    const result=calculate(candidate);
    if(result!==null)return json({text:`O resultado é **${Number(result.toPrecision(12))}**.\n\n*Resposta calculada localmente pelo Alfred, sem consultar uma API externa.*`,mode:"local-calculator"});
  } catch(error) { if(/zero|inválida|calcular/.test(error.message))return json({text:error.message,mode:"local-calculator"}); }
  return json({text:"Estou em modo de contingência: os provedores de IA não responderam. Ainda consigo fazer cálculos aritméticos básicos localmente, mas não vou inventar uma resposta para uma pergunta que exige conhecimento ou pesquisa. Tente novamente quando uma fonte de inteligência estiver disponível.",mode:"offline-fallback"});
}

export async function onRequestOptions(){return new Response(null,{status:204});}
