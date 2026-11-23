import test from "node:test";
import assert from "node:assert/strict";
import { searchResearchSources } from "../functions/_research-sources.js";

test("consulta vazia não dispara chamadas externas",async()=>{
  const original=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw new Error("não deveria consultar");};
  try {
    const result=await searchResearchSources("de e com");
    assert.equal(result.results.length,0);
    assert.equal(calls,0);
  } finally { globalThis.fetch=original; }
});

test("pesquisa federada agrega fontes acadêmicas, enciclopédicas, código e datasets",async()=>{
  const original=globalThis.fetch;
  const urls=[];
  globalThis.fetch=async(input)=>{
    const url=String(input);urls.push(url);
    if(url.includes("wikipedia.org"))return new Response(JSON.stringify({query:{search:[{title:"História do Brasil",snippet:"Resumo enciclopédico"}]}}),{status:200});
    if(url.includes("api.crossref.org"))return new Response(JSON.stringify({message:{items:[{title:["Artigo acadêmico"],URL:"https://doi.org/10.1000/example",author:[{given:"Ana",family:"Silva"}]}]}}),{status:200});
    if(url.includes("api.openalex.org"))return new Response(JSON.stringify({results:[{display_name:"Pesquisa científica",doi:"https://doi.org/10.1000/openalex",authorships:[]}]}),{status:200});
    if(url.includes("export.arxiv.org"))return new Response("<feed><entry><title>Preprint sobre IA</title><summary>Resumo do estudo</summary><id>https://arxiv.org/abs/1234.5678</id></entry></feed>",{status:200});
    if(url.includes("api.github.com"))return new Response(JSON.stringify({items:[{full_name:"org/projeto",description:"Código aberto",html_url:"https://github.com/org/projeto",stargazers_count:10}]}),{status:200});
    if(url.includes("huggingface.co/api/datasets"))return new Response(JSON.stringify([{id:"org/dataset",downloads:50}]),{status:200});
    throw new Error("URL inesperada: "+url);
  };
  try {
    const result=await searchResearchSources("inteligência artificial e história");
    assert.ok(result.results.length>=6);
    assert.ok(result.results.some(item=>item.source==="Crossref"));
    assert.ok(result.results.some(item=>item.source==="OpenAlex"));
    assert.ok(result.results.some(item=>item.source==="arXiv"));
    assert.ok(result.results.some(item=>item.source==="GitHub"));
    assert.ok(result.results.some(item=>item.source==="Hugging Face"));
    assert.equal(result.engines.find(item=>item.name==="Brave Search").configured,false);
    assert.equal(urls.length,6);
  } finally { globalThis.fetch=original; }
});
