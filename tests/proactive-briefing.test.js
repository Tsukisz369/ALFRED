import test from "node:test";
import assert from "node:assert/strict";
import { buildBriefing } from "../workers/proactive/src/index.js";

test("morning briefing is structured and safe when optional sources are absent", () => {
  const briefing = buildBriefing({pendingTasks:[{id:"1",title:"Estudar",task_type:"reminder",next_run_at:null}]});
  assert.equal(briefing.schemaVersion,1);
  assert.equal(briefing.summary.pendingTasks,1);
  assert.equal(briefing.repository.skipped,true);
  assert.equal(briefing.weather,null);
  assert.equal(briefing.pendingTasks[0].title,"Estudar");
});
