import test from "node:test";
import assert from "node:assert/strict";
import { splitSpeechSentences } from "../public/voice-stream.js";

test("TTS splits complete sentences and line breaks", () => {
  assert.deepEqual(splitSpeechSentences("Olá. Tudo bem?\nEstou aqui!"), ["Olá.","Tudo bem?","Estou aqui!"]);
  assert.deepEqual(splitSpeechSentences(""), []);
});
