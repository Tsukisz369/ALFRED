import { buildBriefing } from "../../functions/_jarvis-cognitive.js";
// Bind this handler to a Cloudflare Cron Trigger only after the deployment owner
// explicitly configures the schedule and D1 binding. No schedule is assumed here.
export default {
  async scheduled(controller, env, ctx) {
    if (!env.DB) return;
    const users=await env.DB.prepare("SELECT DISTINCT user_id FROM proactive_briefings LIMIT 500").all().catch(()=>({results:[]}));
    const now=new Date();const briefing=buildBriefing({hour:now.getUTCHours(),now:now.toISOString()});
    for (const row of users.results||[]) {
      await env.DB.prepare("INSERT INTO jarvis_briefings (id,user_id,briefing_json,generated_at) VALUES (?,?,?,?)")
        .bind(crypto.randomUUID(),row.user_id,JSON.stringify(briefing),briefing.generatedAt).run().catch(()=>{});
    }
  }
};
