export function evaluateTelemetry(telemetry,now=Date.now()){
 const reasons=[];const battery=Number(telemetry?.battery);const temperature=Number(telemetry?.temperature);const integrity=Number(telemetry?.integrity);const heartbeat=telemetry?.heartbeatAt?Date.parse(telemetry.heartbeatAt):now;
 if(Number.isFinite(battery)&&battery<=10)reasons.push("battery_critical");
 if(Number.isFinite(temperature)&&temperature>=85)reasons.push("over_temperature");
 if(Number.isFinite(integrity)&&integrity<0.5)reasons.push("integrity_anomaly");
 if(!Number.isFinite(heartbeat)||now-heartbeat>30000||heartbeat>now+5000)reasons.push("heartbeat_lost");
 for(const[key,value]of Object.entries(telemetry||{}))if(typeof value==="number"&&!Number.isFinite(value))reasons.push("sensor_non_finite:"+key);
 return{safeMode:reasons.length>0,reasons};
}
export async function activateGlobalLockdown(db,actorId){
 const now=new Date().toISOString();
 await db.batch([
  db.prepare("INSERT INTO fleet_control_state (id, locked, reason, actor_id, updated_at) VALUES (1, 1, 'operator_killswitch', ?, ?) ON CONFLICT(id) DO UPDATE SET locked=1, reason='operator_killswitch', actor_id=excluded.actor_id, updated_at=excluded.updated_at").bind(String(actorId),now),
  db.prepare("UPDATE fleet_assets SET mode='simulate', updated_at=? WHERE mode='live'").bind(now),
 ]);
 return{locked:true,reason:"global_lockdown",updatedAt:now};
}
export async function releaseGlobalLockdown(db,actorId){
 const now=new Date().toISOString();
 await db.prepare("UPDATE fleet_control_state SET locked=0, reason='operator_released', actor_id=?, updated_at=? WHERE id=1").bind(String(actorId),now).run();
 return{locked:false,reason:"operator_released",updatedAt:now};
}
