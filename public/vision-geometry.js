export function calculateAngle(a,b,c) {
  if (![a,b,c].every(point=>point&&Number.isFinite(Number(point.x))&&Number.isFinite(Number(point.y)))) return null;
  const ba={x:Number(a.x)-Number(b.x),y:Number(a.y)-Number(b.y)};
  const bc={x:Number(c.x)-Number(b.x),y:Number(c.y)-Number(b.y)};
  const denominator=Math.hypot(ba.x,ba.y)*Math.hypot(bc.x,bc.y);
  if(!denominator)return null;
  const cosine=Math.max(-1,Math.min(1,(ba.x*bc.x+ba.y*bc.y)/denominator));
  return Math.round(Math.acos(cosine)*180/Math.PI*10)/10;
}
export function distance2D(a,b) {
  if(!a||!b||![a.x,a.y,b.x,b.y].every(Number.isFinite))return null;
  return Math.round(Math.hypot(a.x-b.x,a.y-b.y)*10000)/10000;
}
export function computePoseAngles(landmarks=[],hands=[]) {
  const point=(index)=>landmarks[index]?{x:landmarks[index].x,y:landmarks[index].y}:null;
  const angles={
    leftShoulder:calculateAngle(point(23),point(11),point(13)),
    rightShoulder:calculateAngle(point(24),point(12),point(14)),
    leftElbow:calculateAngle(point(11),point(13),point(15)),
    rightElbow:calculateAngle(point(12),point(14),point(16)),
    leftWrist:calculateAngle(point(13),point(15),point(17)),
    rightWrist:calculateAngle(point(14),point(16),point(18)),
  };
  const pinches=(hands||[]).map((hand,index)=>{
    const thumb=hand[4],indexTip=hand[8];
    return {hand:index+1,pinchDistance:distance2D(thumb,indexTip),pinchOpen:distance2D(thumb,indexTip)>0.055};
  });
  return { ...angles, hands:pinches };
}
export function normalizeLandmarks(landmarks=[]) {
  return (landmarks||[]).map((point,index)=>({index,x:Number(point.x)||0,y:Number(point.y)||0,z:Number(point.z)||0,visibility:Number.isFinite(point.visibility)?point.visibility:null}));
}
export function hasSignificantChange(previous,current,threshold=18) {
  if(!previous||!current)return true;
  const keys=["leftShoulder","rightShoulder","leftElbow","rightElbow","leftWrist","rightWrist"];
  return keys.some(key=>Number.isFinite(previous[key])&&Number.isFinite(current[key])&&Math.abs(previous[key]-current[key])>=threshold);
}
