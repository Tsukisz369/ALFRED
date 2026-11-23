import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = path => readFile(new URL(path, import.meta.url), "utf8");
test("o backend aceita todos os idiomas expostos e cria instrução de resposta", async () => {
 const chat = await read("../functions/api/chat.js");
 for (const locale of ["pt-BR","en","es","fr","de","it","ja","ko","zh-CN","zh-TW","ar","hi","bn","ru","uk","nl","pl","tr","sv","no","da","fi","el","he","th","vi","id","ms","fil","sw","ro","cs","hu","bg","ca","fa","ur"]) assert.ok(chat.includes('"' + locale + '"'),"locale ausente: " + locale);
 assert.match(chat,/promptIdioma/); assert.match(chat,/systemPromptEfetivo/); assert.match(chat,/provider/);
});