import test from "node:test";
import assert from "node:assert/strict";
import * as browserGovernance from "../public/governance.js";
import * as workerGovernance from "../functions/_governance.js";
import { buildGovernancePrompt as browserPolicy } from "../public/governance.js";
import { buildGovernancePrompt as canonicalPolicy } from "../functions/_governance.js";
test("Worker e navegador expõem a mesma API e o mesmo texto de governança",()=>{
 assert.deepEqual(Object.keys(workerGovernance).sort(),Object.keys(browserGovernance).sort());
 for(const task of ["","regression","pesquisa acadêmica","segurança"])assert.equal(browserPolicy({task}),canonicalPolicy({task}));
 assert.equal(browserPolicy({task:"regression"}),browserGovernance.buildGovernancePrompt({task:"regression"}));
});
