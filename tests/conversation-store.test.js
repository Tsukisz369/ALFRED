import test from "node:test";
import assert from "node:assert/strict";
import { createConversationStore } from "../public/conversation-store.js";

function createMemoryIndexedDB(){
 const databases=new Map();
 return {
  open(name){
   const request={result:null,error:null};
   queueMicrotask(()=>{
    let db=databases.get(name);
    const fresh=!db;
    if(!db){db={rows:new Map(),objectStoreNames:{contains:n=>n==="topics"},createObjectStore(){return {createIndex(){}}}};databases.set(name,db);}
    request.result={
     objectStoreNames:db.objectStoreNames,
     createObjectStore:db.createObjectStore,
     transaction(){
      const tx={error:null};
      const store={
       getAll(){const r={};queueMicrotask(()=>{r.result=[...db.rows.values()];r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return r;},
       get(id){const r={};queueMicrotask(()=>{r.result=db.rows.get(id);r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return r;},
       put(value){const r={};queueMicrotask(()=>{db.rows.set(value.id,value);r.result=value.id;r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return r;},
       delete(id){const r={};queueMicrotask(()=>{db.rows.delete(id);r.result=undefined;r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return r;}
      };
      tx.objectStore=()=>store;
      return tx;
     }
    };
    if(fresh) request.onupgradeneeded?.();
    request.onsuccess?.();
   });
   return request;
  }
 };
}

test("atlas-conversations creates, lists, retrieves, and deletes conversations in IndexedDB",async()=>{
 const indexedDB=createMemoryIndexedDB();
 const store=createConversationStore({indexedDB});
 const first={id:"topic-1",title:"Pesquisa histórica",messages:[{role:"user",content:"Olá"}]};
 const second={id:"topic-2",title:"Projeto Atlas",messages:[]};
 await store.save(first);
 await store.save(second);
 const listed=await store.list();
 assert.equal(listed.length,2);
 assert.deepEqual((await store.get("topic-1")).messages,first.messages);
 await store.delete("topic-1");
 assert.equal(await store.get("topic-1"),undefined);
 assert.deepEqual((await store.list()).map(x=>x.id),["topic-2"]);
});
