import test from "node:test";
import assert from "node:assert/strict";
import { buildIdentitySystemPrompt } from "../functions/_identity-core.js";

test("system prompt preserves dynamic profile names and treatments in PT, EN and ES", () => {
  const profiles = [
    { name: "Ana Clara", honorific: "Dra." },
    { preferredName: "João Pedro", formOfAddress: "Senhor" },
    { displayName: "K. P.", treatment: "Mx." },
  ];
  for (const profile of profiles) {
    for (const locale of ["pt-BR", "en", "es"]) {
      const prompt = buildIdentitySystemPrompt(profile, locale);
      const name = profile.preferredName ?? profile.displayName ?? profile.name;
      const treatment = profile.honorific ?? profile.formOfAddress ?? profile.treatment;
      assert.ok(prompt.includes(name), `profile name changed: ${name}`);
      assert.ok(prompt.includes(treatment), `profile treatment changed: ${treatment}`);
    }
  }
});
