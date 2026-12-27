// Free AI models that run on the phone itself. First use downloads them; pictures are not uploaded.
const HF='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.3/+esm';
const MP='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODELS='https://storage.googleapis.com/mediapipe-models/';
let depthModel,poseModel,handModel;

// Plain light backdrop, which the models read more easily
function onGray(src,sx=0,sy=0,sw=src.width,sh=src.height,out=Math.max(sw,sh)){
  const k=out/Math.max(sw,sh),c=document.createElement('canvas');c.width=Math.round(sw*k*1.2);c.height=Math.round(sh*k*1.2);
  const g=c.getContext('2d');g.fillStyle='#bbb';g.fillRect(0,0,c.width,c.height);
  const x=sw*k*.1,y=sh*k*.1;g.drawImage(src,sx,sy,sw,sh,x,y,sw*k,sh*k);
  return {c,map:p=>[sx+(p.x*c.width-x)/k,sy+(p.y*c.height-y)/k]};
}

// AI depth: how near each pixel of the front view is
export async function aiDepth(canvas){
  if(!depthModel){const {pipeline}=await import(HF);depthModel=await pipeline('depth-estimation','onnx-community/depth-anything-v2-small');}
  const {depth}=await depthModel(canvas.toDataURL('image/png'));
  return {d:depth.data,w:depth.width,h:depth.height};
}

async function load(){
  if(poseModel)return;
  const {FilesetResolver,PoseLandmarker,HandLandmarker}=await import(MP+'/+esm'),files=await FilesetResolver.forVisionTasks(MP+'/wasm');
  handModel=await HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:MODELS+'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'},numHands:1,minHandDetectionConfidence:.3});
  poseModel=await PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:MODELS+'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},minPoseDetectionConfidence:.3});
}

// AI joints: positions as shares of the picture, named like our bones
export async function aiJoints(canvas){
  await load();
  const full=onGray(canvas),found=poseModel.detect(full.c).landmarks[0];
  if(!found)throw new Error('no person found in this picture');
  const P=found.map(full.map),out={},mid=(a,b,t=.5)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const hips=mid(P[23],P[24]),chest=mid(P[11],P[12]);
  Object.assign(out,{Hips:mid(hips,chest,.05),Spine:mid(hips,chest,.3),Chest:mid(hips,chest,.55),UpperChest:mid(hips,chest,.8),Neck:mid(chest,P[0],.3),Head:mid(chest,P[0],.85)});
  let hands=0;
  for(const [side,o] of [['Left',0],['Right',1]]){
    const sh=P[11+o],el=P[13+o],wr=P[15+o];
    Object.assign(out,{[side+'Shoulder']:mid(chest,sh,.25),[side+'UpperArm']:sh,[side+'LowerArm']:el,[side+'Hand']:wr,
      [side+'UpperLeg']:P[23+o],[side+'LowerLeg']:P[25+o],[side+'Foot']:P[27+o],[side+'Toes']:P[31+o]});
    // look closely at each hand for the fingers
    const size=Math.hypot(wr[0]-el[0],wr[1]-el[1])*1.5,c=mid(el,wr,1.35),crop=onGray(canvas,c[0]-size/2,c[1]-size/2,size,size,480);
    const hand=handModel.detect(crop.c).landmarks[0];
    if(hand){hands++;const H=hand.map(crop.map);out[side+'Hand']=H[0];
      ['Thumb','Index','Middle','Ring','Little'].forEach((f,i)=>[0,1,2].forEach(j=>out[side+f+(j+1)]=H[i*4+1+j]));}
  }
  for(const k in out)out[k]=[out[k][0]/canvas.width,out[k][1]/canvas.height];
  return {joints:out,hands};
}
