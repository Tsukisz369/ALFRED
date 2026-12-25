import { FilesetResolver, PoseLandmarker, HandLandmarker, ObjectDetector } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22";
import { computePoseAngles, normalizeLandmarks, hasSignificantChange } from "./vision-geometry.js?v=1";

const $=id=>document.getElementById(id);
const video=$("camera"),canvas=$("overlay"),ctx=canvas.getContext("2d");
let pose=null,hand=null,objects=null,stream=null,raf=0,lastTick=0,lastAngles=null,lastKeyframeAt=0;
let latest={angles:{},coordinates:{pose:[],hands:[]},objects:[]},keyframes=[];
const modelUrls={
 pose:"https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
 hand:"https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
 object:"https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float32/1/efficientdet_lite0.tflite"
};
async function createTask(factory,options){try{return await factory.createFromOptions(await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm"),{...options,baseOptions:{...options.baseOptions,delegate:"GPU"}});}catch{return await factory.createFromOptions(await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm"),{...options,baseOptions:{...options.baseOptions,delegate:"CPU"}});}}
async function initialize(){
 $("status").textContent="Carregando modelos locais…";
 try{
  pose=await createTask(PoseLandmarker,{baseOptions:{modelAssetPath:modelUrls.pose},runningMode:"VIDEO",numPoses:1});
  hand=await createTask(HandLandmarker,{baseOptions:{modelAssetPath:modelUrls.hand},runningMode:"VIDEO",numHands:2});
  objects=await createTask(ObjectDetector,{baseOptions:{modelAssetPath:modelUrls.object},runningMode:"VIDEO",scoreThreshold:.42,maxResults:6});
  $("status").textContent="Modelos prontos. O processamento é feito neste navegador.";
 }catch(error){$("status").textContent="Não foi possível carregar os modelos: "+String(error.message||error).slice(0,180);}
}
function drawConnections(landmarks,connections){
 if(!landmarks?.length)return;
 ctx.lineWidth=1.5;ctx.strokeStyle="rgba(220,220,220,.78)";
 for(const [a,b] of connections){const p=landmarks[a],q=landmarks[b];if(!p||!q)continue;ctx.beginPath();ctx.moveTo(p.x*canvas.width,p.y*canvas.height);ctx.lineTo(q.x*canvas.width,q.y*canvas.height);ctx.stroke();}
 ctx.fillStyle="#fff";for(const p of landmarks){ctx.beginPath();ctx.arc(p.x*canvas.width,p.y*canvas.height,2.1,0,Math.PI*2);ctx.fill();}
}
const POSE_CONNECTIONS=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
const HAND_CONNECTIONS=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
function render(results){
 const source=$("image").src && !$("image").hidden ? $("image") : video;
 const rect=source.getBoundingClientRect();
 canvas.style.width=rect.width+"px";canvas.style.height=rect.height+"px";
 ctx.clearRect(0,0,canvas.width,canvas.height);
 const landmarks=results.pose?.landmarks?.[0]||[];
 drawConnections(landmarks,POSE_CONNECTIONS);
 const hands=results.hands?.landmarks||[];
 hands.forEach(points=>drawConnections(points,HAND_CONNECTIONS));
 const angles=computePoseAngles(landmarks,hands);
 latest={angles,coordinates:{pose:normalizeLandmarks(landmarks),hands:hands.map(normalizeLandmarks)},objects:(results.objects?.detections||[]).map(d=>({label:d.categories?.[0]?.categoryName||"objeto",score:d.categories?.[0]?.score||0,box:d.boundingBox||null}))};
 $("metrics").textContent=JSON.stringify(angles,null,2);
 if(hasSignificantChange(lastAngles,angles)&&Date.now()-lastKeyframeAt>500){captureKeyframe("movement");lastAngles=angles;lastKeyframeAt=Date.now();}
}
function captureKeyframe(reason){
 const source=$("image").src? $("image") : video;
 if(!source||(!video.srcObject&&!$("image").src))return;
 const w=source.videoWidth||source.naturalWidth||source.width,h=source.videoHeight||source.naturalHeight||source.height;
 if(!w||!h)return;
 const frame=document.createElement("canvas");frame.width=Math.min(960,w);frame.height=Math.round(h*frame.width/w);
 frame.getContext("2d").drawImage(source,0,0,frame.width,frame.height);
 const dataUrl=frame.toDataURL("image/jpeg",.62);
 keyframes.push({timestamp:Date.now(),reason,dataUrl,angles:structuredClone(latest.angles),coordinates:structuredClone(latest.coordinates),objects:structuredClone(latest.objects)});
 if(keyframes.length>40)keyframes.shift();
 $("keyframes").textContent=String(keyframes.length);
}
async function loop(now){
 if(!stream)return;
 if(video.readyState<2){raf=requestAnimationFrame(loop);return;}
 if(!pose||!hand||!objects){$("status").textContent="Modelos de visão indisponíveis.";return;}
 if(now-lastTick>=100){
  lastTick=now;canvas.width=video.videoWidth;canvas.height=video.videoHeight;
  const poseResult=pose.detectForVideo(video,now),handResult=hand.detectForVideo(video,now),objectResult=objects.detectForVideo(video,now);
  render({pose:poseResult,hands:handResult,objects:objectResult});
 }
 raf=requestAnimationFrame(loop);
}
$("start").addEventListener("click",async()=>{
 try{if(!pose||!hand||!objects)throw new Error("Aguarde o carregamento dos modelos MediaPipe.");stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment",width:{ideal:1280},height:{ideal:720}},audio:false});video.srcObject=stream;await video.play();$("image").removeAttribute("src");$("image").hidden=true;video.hidden=false;canvas.hidden=false;raf=requestAnimationFrame(loop);$("status").textContent="Câmera ativa — rastreamento local, sem transmissão contínua.";}catch(error){$("status").textContent="A câmera não pôde ser iniciada: "+String(error.message||error);}
});
$("stop").addEventListener("click",()=>{if(raf)cancelAnimationFrame(raf);stream?.getTracks().forEach(track=>track.stop());stream=null;video.srcObject=null;ctx.clearRect(0,0,canvas.width,canvas.height);$("status").textContent="Câmera interrompida.";});
$("upload").addEventListener("change",async event=>{
 const file=event.target.files?.[0];if(!file||!/^image\\/(jpeg|png|webp)$/.test(file.type))return;
 if(!pose||!hand||!objects){$("status").textContent="Modelos de visão indisponíveis.";return;}
 if(raf)cancelAnimationFrame(raf);stream?.getTracks().forEach(track=>track.stop());stream=null;video.srcObject=null;
 $("image").src=URL.createObjectURL(file);$("image").hidden=false;video.hidden=true;canvas.hidden=false;
 await $("image").decode();canvas.width=$("image").naturalWidth;canvas.height=$("image").naturalHeight;
 const poseResult=pose.detect($("image")),handResult=hand.detect($("image")),objectResult=objects.detect($("image"));
 render({pose:poseResult,hands:handResult,objects:objectResult});captureKeyframe("upload");$("status").textContent="Imagem analisada localmente. Nenhum dado foi enviado.";
});
$("analyze").addEventListener("click",async()=>{
 if(!keyframes.length)captureKeyframe("manual");
 const frame=keyframes.at(-1);if(!frame)return;
 $("status").textContent="Enviando apenas um keyframe e os dados articulares…";
 try{
  const [header,data]=frame.dataUrl.split(",");
  const mime=header.match(/data:([^;]+)/)?.[1]||"image/jpeg";
  const compactCoordinates={pose:frame.coordinates.pose.map(point=>[point.index,Number(point.x.toFixed(3)),Number(point.y.toFixed(3)),Number(point.z.toFixed(3))]),hands:frame.coordinates.hands.map(hand=>hand.map(point=>[point.index,Number(point.x.toFixed(3)),Number(point.y.toFixed(3)),Number(point.z.toFixed(3))]))};
  const prompt="Analise o keyframe e os dados biomecânicos anexos. Responda em JSON válido com: object (objeto identificado e função, sem inventar), graspPoints (affordances/pontos de pega), currentMovement (análise do movimento observado), replicationSteps (instruções passo a passo), uncertainty (limitações). Dados articulares compactos: "+JSON.stringify({angles:frame.angles,coordinates:compactCoordinates,objects:frame.objects});
  const response=await fetch("/api/vision",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt,mime_type:mime,data})});
  const result=await response.json();if(!response.ok)throw new Error(result.error||"Análise multimodal indisponível.");
  $("analysis").textContent=result.text||JSON.stringify(result);$("status").textContent="Análise concluída. Keyframe enviado: "+new Date(frame.timestamp).toLocaleTimeString();
 }catch(error){$("status").textContent=String(error.message||error);}
});
$("export").addEventListener("click",()=>{
 const payload={schemaVersion:1,exportedAt:new Date().toISOString(),frames:keyframes.map(frame=>({timestamp:frame.timestamp,angles:frame.angles,coordinates:frame.coordinates,objects:frame.objects}))};
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="alfred-vision-trajectory.json";a.click();URL.revokeObjectURL(url);
});
window.addEventListener("pagehide",()=>{stream?.getTracks().forEach(track=>track.stop());});
initialize();
