import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createKeyVault } from "../public/key-vault.js";

class MemoryStorage {
  stores = { keys: new Map(), meta: new Map() };
  async get(store, key) { return this.stores[store].get(key) ?? null; }
  async put(store, key, value) { this.stores[store].set(key, structuredClone(value)); }
  async delete(store, key) { this.stores[store].delete(key); }
  async keys(store) { return [...this.stores[store].keys()]; }
}
const makeVault = () => {
  const storage = new MemoryStorage();
  return { storage, vault: createKeyVault({ storage, crypto: webcrypto }) };
};

test("vault initializes, encrypts, saves and reads a provider key", async () => {
  const { storage, vault } = makeVault();
  await vault.initialize("uma senha local forte");
  await vault.saveKey("gemini", "secret-api-key");
  assert.equal(await vault.getKey("gemini"), "secret-api-key");
  assert.notEqual(storage.stores.keys.get("gemini").ciphertext, "secret-api-key");
  assert.equal(JSON.stringify(storage.stores.keys.get("gemini")).includes("secret-api-key"), false);
});

test("vault rejects empty and whitespace-only API keys", async () => {
  const { vault } = makeVault();
  await vault.initialize("uma senha local forte");
  await assert.rejects(vault.saveKey("groq", ""), /não pode estar vazia/);
  await assert.rejects(vault.saveKey("groq", "   "), /não pode estar vazia/);
});

test("vault lists and removes configured providers", async () => {
  const { vault } = makeVault();
  await vault.initialize("uma senha local forte");
  await vault.saveKey("groq", "gsk-test");
  await vault.saveKey("gemini", "gem-test");
  assert.deepEqual(await vault.listConfiguredProviders(), ["gemini", "groq"]);
  await vault.removeKey("groq");
  assert.deepEqual(await vault.listConfiguredProviders(), ["gemini"]);
  assert.equal(await vault.hasKey("groq"), false);
});

test("vault requires unlock and rejects an incorrect passphrase", async () => {
  const { storage, vault } = makeVault();
  await vault.initialize("uma senha local forte");
  vault.lock();
  await assert.rejects(vault.getKey("gemini"), /Desbloqueie/);
  const secondVault = createKeyVault({ storage, crypto: webcrypto });
  await assert.rejects(secondVault.unlock("senha completamente errada"), /incorreta/);
  await secondVault.unlock("uma senha local forte");
  assert.equal(secondVault.isUnlocked(), true);
});

test("vault refuses blank passphrases and unknown providers", async () => {
  const { vault } = makeVault();
  await assert.rejects(vault.initialize("     "), /senha local/);
  await vault.initialize("uma senha local forte");
  await assert.rejects(vault.saveKey("provider-inventado", "abc"), /não suportado/);
});
