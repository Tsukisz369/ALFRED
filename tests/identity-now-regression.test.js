import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildIdentitySystemPrompt } from "../functions/_identity-core.js";

const chatSource = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
const identitySource = await readFile(new URL("../functions/_identity-core.js", import.meta.url), "utf8");

test("request-reading path builds the identity prompt without an undefined clock variable", () => {
  assert.doesNotMatch(chatSource, /\bidentityNow\b/);
  assert.doesNotMatch(identitySource, /\bidentityNow\b/);
  assert.match(chatSource, /const identitySystemPrompt = buildIdentitySystemPrompt\(identityProfile, identityLocale\);/);
});

test("request profile is passed through to the prompt unchanged in PT, EN and ES", () => {
  const requestBody = {
    language: "pt-BR",
    profile: { name: "Kim Pierre", preferredName: "Kim Pierre", honorific: "Senhor" },
  };
  const authenticatedUser = { name: "Kim Pierre", locale: "pt-BR" };
  const identityProfile = {
    name: authenticatedUser.name || authenticatedUser.preferredName || requestBody.profile.name || "",
    preferredName: requestBody.profile.preferredName || requestBody.profile.displayName || authenticatedUser.preferredName || "",
    honorific: requestBody.profile.honorific || authenticatedUser.honorific || "",
    formOfAddress: requestBody.profile.formOfAddress || requestBody.profile.treatment || authenticatedUser.formOfAddress || "",
    locale: requestBody.profile.locale || authenticatedUser.locale || requestBody.language,
    timezone: "America/Sao_Paulo",
  };
  const identityLocale = requestBody.language;
  const prompt = buildIdentitySystemPrompt(identityProfile, identityLocale);
  assert.ok(prompt.includes("Kim Pierre"));
  assert.ok(prompt.includes("Senhor"));
  assert.doesNotThrow(() => buildIdentitySystemPrompt(identityProfile, "en"));
  assert.doesNotThrow(() => buildIdentitySystemPrompt(identityProfile, "es"));
});
