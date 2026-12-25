const LANGS = Object.freeze(["pt-BR","en","es"]);
export const JARVIS_MODULES = Object.freeze([
 ["environmental_briefing","available_with_fallback"],["access_governance","available"],["diagnostics","available"],["hybrid_storage","contract_only"],["preflight_self_check","available"],["task_telemetry","contract_only"],["predictive_simulation","available_simulation"],["media_radar","external_search_required"],["wellbeing_triage","educational_only"],["osint_timeline","external_search_required"],["visual_decomposition_3d","multimodal_input_required"],["geo_routing","external_provider_optional"],["media_voice_comms","not_configured_without_provider"],["episodic_memory","existing_d1_module"],["model_audit_agent_strategy_science","contract_only"]
].map(([id,status])=>Object.freeze({id,status})));

export function buildBriefing({locale="pt-BR",hour=12,now=new Date().toISOString(),weather=null,marine=null,agenda=[],alerts=[]}={}) {
  const lang=LANGS.includes(locale)?locale:"pt-BR";
  const greeting=lang==="en"?(hour<12?"Good morning":hour<18?"Good afternoon":"Good evening"):lang==="es"?(hour<12?"Buenos días":hour<18?"Buenas tardes":"Buenas noches"):(hour<12?"Bom dia":hour<18?"Boa tarde":"Boa noite");
  const unavailable=lang==="en"?"not_configured":lang==="es"?"no_configurado":"não configurado";
  return {locale:lang,greeting,generatedAt:now,weather:weather||{status:unavailable},marine:marine||{status:unavailable},agenda:Array.isArray(agenda)?agenda.slice(0,20):[],alerts:Array.isArray(alerts)?alerts.slice(0,20):[],sources:{weather:weather?.source||null,marine:marine?.source||null,calendar:"not_configured"},mode:"fallback_safe"};
}
export function diagnoseSystem({subject,logs=[],symptoms=[]}={}) {
  const entries=(Array.isArray(logs)?logs:[]).slice(0,100).map((item,index)=>({index,level:String(item?.level||"info").slice(0,16),message:String(item?.message||item).slice(0,500)}));
  const findings=[];
  for(const line of entries){if(/timeout|timed out/i.test(line.message))findings.push({type:"latency",severity:"warning",evidence:line.message});if(/401|403|unauthori[sz]ed/i.test(line.message))findings.push({type:"authorization",severity:"high",evidence:line.message});if(/500|uncaught|exception/i.test(line.message))findings.push({type:"runtime_error",severity:"high",evidence:line.message});}
  return {subject:String(subject||"unspecified").slice(0,160),findings:[...findings,...(symptoms||[]).slice(0,20).map(s=>({type:"reported_symptom",severity:"unknown",evidence:String(s).slice(0,300)}))],evidenceCount:entries.length,versionSuggestion:findings.length?"capture a minimal reproduction and add a regression test":"baseline_observation",clinicalDiagnosis:false};
}
export function selfCheck({providers=[],apis=[],preferencesImported=false}={}) {
  const checks=[...(providers||[]).map(p=>({name:String(p.name||"provider"),status:p.configured===false?"not_configured":p.healthy===true?"healthy":p.healthy===false?"unhealthy":"unknown"})),...(apis||[]).map(a=>({name:String(a.name||"api"),status:a.configured===false?"not_configured":a.healthy===true?"healthy":a.healthy===false?"unhealthy":"unknown"}))];
  return {status:checks.some(c=>c.status==="unhealthy")?"degraded":"completed",checks,preferencesImported:Boolean(preferencesImported),noSecretsRead:true};
}
export function simulateFeasibility({steps=[],constraints={},load=1}={}) {
  const issues=[];
  if(!Array.isArray(steps)||!steps.length)issues.push("empty_plan");
  if(Number(load)>1)issues.push("load_exceeds_baseline");
  if(constraints.externalProviderRequired && !constraints.providerConfigured)issues.push("provider_not_configured");
  if(constraints.physicalHardwareRequired && !constraints.hardwareConfigured)issues.push("hardware_not_configured");
  return {feasible:issues.length===0,issues,mode:"simulation",actuation:false,confidence:"heuristic",recommendation:issues.length?"resolve blockers or run explicitly in simulation":"proceed to controlled validation"};
}
export function integrationStatus(providerConfigured=false) {
  return {status:providerConfigured?"contract_only":"not_configured",execution:false,requiresExplicitProvider:true};
}
export function wellbeingTriage(input={}) {
  const flags=[];
  if(Number(input.hoursAwake)>18)flags.push("extended_wakefulness");
  if(input.symptoms && /dor no peito|falta de ar intensa|desmaio|confusão súbita|chest pain|severe shortness of breath|fainting/i.test(String(input.symptoms)))flags.push("urgent_symptoms_seek_emergency_care");
  return {flags,diagnosis:false,advice:"Registro educativo; sintomas graves ou súbitos exigem avaliação médica urgente.",dataSource:input.wearableProvided?"user_supplied_wearable":"user_supplied_only"};
}
export function storageChoiceContract(kind="document") {
  return {kind,requiredChoice:true,options:["local_first_indexeddb","cloud_sync_d1"],default:null,backup:"user_initiated_export",no_implicit_sync:true};
}
export function mediaCommunicationContract(provider) {
  const configured=Boolean(provider?.configured);
  return {status:configured?"contract_only":"not_configured",channels:["voice","webhook","voip","media"],externalActionRequiresConfirmation:true,execution:false};
}
export function timelineDossier(items=[]) {
  return (Array.isArray(items)?items:[]).slice(0,200).map((item,index)=>({id:String(item.id||index),date:item.date||null,claim:String(item.claim||"").slice(0,500),sourceUrl:item.sourceUrl||null,verified:Boolean(item.verified),confidence:item.confidence||"unassessed"})).sort((a,b)=>String(a.date||"").localeCompare(String(b.date||"")));
}
