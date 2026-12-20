const PROVIDERS = Object.freeze(["gemini", "groq", "openrouter", "cohere", "minimax", "mistral", "ollama", "lmstudio"]);
const DB_NAME = "atlas-ai-key-vault";
const DB_VERSION = 1;
const ITERATIONS = 310000;
const VERIFIER = "ATLAS_AI_LOCAL_VAULT_V1";

function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function base64ToBytes(value) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}
function normalizeProvider(provider) {
  const normalized = String(provider || "").trim().toLowerCase();
  if (!PROVIDERS.includes(normalized)) throw new TypeError("Provedor não suportado pelo cofre local.");
  return normalized;
}
function requirePassphrase(value) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError("Defina uma senha local não vazia para desbloquear o cofre.");
  if (value.length < 10) throw new TypeError("A senha local deve ter pelo menos 10 caracteres.");
  return value;
}

function openIndexedDb(indexedDB) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("keys")) db.createObjectStore("keys");
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Não foi possível abrir o cofre local."));
  });
}

function createIndexedDbStorage(indexedDB) {
  let dbPromise;
  const db = () => (dbPromise ||= openIndexedDb(indexedDB));
  async function request(storeName, mode, action) {
    const connection = await db();
    return new Promise((resolve, reject) => {
      const transaction = connection.transaction(storeName, mode);
      const req = action(transaction.objectStore(storeName));
      let result;
      req.onsuccess = () => { result = req.result; };
      req.onerror = () => reject(req.error || new Error("Falha ao acessar o cofre local."));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error("Falha na transação do cofre local."));
      transaction.onabort = () => reject(transaction.error || new Error("Transação do cofre cancelada."));
    });
  }
  return {
    get: (store, key) => request(store, "readonly", objectStore => objectStore.get(key)),
    put: (store, key, value) => request(store, "readwrite", objectStore => objectStore.put(value, key)),
    delete: (store, key) => request(store, "readwrite", objectStore => objectStore.delete(key)),
    keys: async store => request(store, "readonly", objectStore => objectStore.getAllKeys()),
  };
}

/**
 * Client-side encrypted BYOK vault. API keys are encrypted with AES-GCM before
 * persistence. The PBKDF2 passphrase is never stored; the derived key stays in
 * memory until lock() or page termination. This protects data at rest, not
 * against XSS, malicious browser extensions, compromised devices, or a user
 * who enters their passphrase into a compromised page.
 */
export function createKeyVault(options = {}) {
  const cryptoApi = options.crypto || globalThis.crypto;
  const storage = options.storage || (options.indexedDB || globalThis.indexedDB
    ? createIndexedDbStorage(options.indexedDB || globalThis.indexedDB)
    : null);
  if (!cryptoApi?.subtle || !cryptoApi?.getRandomValues) throw new Error("Web Crypto API indisponível.");
  if (!storage) throw new Error("IndexedDB indisponível; o cofre não será substituído por armazenamento em texto puro.");

  let encryptionKey = null;

  async function derive(passphrase, salt) {
    const material = await cryptoApi.subtle.importKey("raw", new TextEncoder().encode(requirePassphrase(passphrase)), "PBKDF2", false, ["deriveKey"]);
    return cryptoApi.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }
  async function encrypt(value, key, additionalData) {
    const iv = cryptoApi.getRandomValues(new Uint8Array(12));
    const ciphertext = await cryptoApi.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(additionalData) },
      key,
      new TextEncoder().encode(value)
    );
    return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) };
  }
  async function decrypt(record, key, additionalData) {
    const plaintext = await cryptoApi.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(record.iv), additionalData: new TextEncoder().encode(additionalData) },
      key,
      base64ToBytes(record.ciphertext)
    );
    return new TextDecoder().decode(plaintext);
  }

  return Object.freeze({
    async initialize(passphrase) {
      if (await storage.get("meta", "salt")) throw new Error("O cofre já foi inicializado. Use unlock().");
      const salt = cryptoApi.getRandomValues(new Uint8Array(16));
      const key = await derive(passphrase, salt);
      const verifier = await encrypt(VERIFIER, key, "atlas-vault-verifier");
      await storage.put("meta", "salt", bytesToBase64(salt));
      await storage.put("meta", "verifier", verifier);
      encryptionKey = key;
      return true;
    },
    async unlock(passphrase) {
      const saltValue = await storage.get("meta", "salt");
      const verifier = await storage.get("meta", "verifier");
      if (!saltValue || !verifier) throw new Error("O cofre ainda não foi inicializado.");
      const candidate = await derive(passphrase, base64ToBytes(saltValue));
      let value;
      try { value = await decrypt(verifier, candidate, "alfred-vault-verifier"); }
      catch { throw new Error("Senha local incorreta; nenhuma chave foi alterada."); }
      if (value !== VERIFIER) throw new Error("Não foi possível validar a senha do cofre.");
      encryptionKey = candidate;
      return true;
    },
    lock() { encryptionKey = null; },
    isUnlocked() { return Boolean(encryptionKey); },
    async saveKey(provider, apiKey) {
      const name = normalizeProvider(provider);
      if (typeof apiKey !== "string" || !apiKey.trim()) throw new TypeError("A chave de API não pode estar vazia.");
      if (!encryptionKey) throw new Error("Desbloqueie o cofre antes de salvar uma chave.");
      const record = await encrypt(apiKey.trim(), encryptionKey, `provider:${name}`);
      await storage.put("keys", name, record);
      return true;
    },
    async getKey(provider) {
      const name = normalizeProvider(provider);
      if (!encryptionKey) throw new Error("Desbloqueie o cofre antes de ler uma chave.");
      const record = await storage.get("keys", name);
      return record ? decrypt(record, encryptionKey, `provider:${name}`) : null;
    },
    async removeKey(provider) {
      const name = normalizeProvider(provider);
      await storage.delete("keys", name);
      return true;
    },
    async hasKey(provider) {
      const name = normalizeProvider(provider);
      return Boolean(await storage.get("keys", name));
    },
    async listConfiguredProviders() {
      return (await storage.keys("keys")).map(String).filter(name => PROVIDERS.includes(name)).sort();
    },
  });
}

export { PROVIDERS as ALFRED_KEY_VAULT_PROVIDERS };
