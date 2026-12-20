const DB_NAME="atlas-conversations";
const DB_VERSION=1;
function openDb(indexedDB=globalThis.indexedDB) {
  if(!indexedDB) throw new Error("IndexedDB indisponível.");
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains("topics")){const s=db.createObjectStore("topics",{keyPath:"id"});s.createIndex("updatedAt","updatedAt");}};
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||new Error("Não foi possível abrir o histórico local."));
  });
}
export function createConversationStore(options={}) {
  const indexedDB=options.indexedDB||globalThis.indexedDB;
  async function run(mode,fn){const db=await openDb(indexedDB);return new Promise((resolve,reject)=>{const tx=db.transaction("topics",mode);const req=fn(tx.objectStore("topics"));let result; if(req){req.onsuccess=()=>result=req.result;req.onerror=()=>reject(req.error);}tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
  return Object.freeze({
    list:()=>run("readonly",s=>s.getAll()).then(rows=>rows.sort((a,b)=>b.updatedAt-a.updatedAt)),
    get:id=>run("readonly",s=>s.get(id)),
    save:topic=>run("readwrite",s=>s.put({...topic,updatedAt:Date.now()})),
    delete:id=>run("readwrite",s=>s.delete(id)),
  });
}
