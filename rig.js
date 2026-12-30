import * as THREE from 'three';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function pointSegmentDistance(p,a,b,outPoint){
  const ab=b.clone().sub(a),den=ab.lengthSq();
  const t=den?clamp(p.clone().sub(a).dot(ab)/den,0,1):0;
  const q=a.clone().addScaledVector(ab,t);if(outPoint)outPoint.copy(q);
  return p.distanceTo(q);
}
function lerpPoint(a,b,t){return a.clone().lerp(b,t);}

export class RigStudio {
  constructor({THREE:THREEArg=THREE,scene,root,camera,renderer,controls,transform,onStatus=()=>{},onModelChanged=()=>{},onBoneChanged=()=>{}}={}){
    this.THREE=THREEArg;this.scene=scene;this.root=root;this.camera=camera;this.renderer=renderer;this.controls=controls;this.transform=transform;
    this.onStatus=onStatus;this.onModelChanged=onModelChanged;this.onBoneChanged=onBoneChanged;
    this.model=null;this.backup=null;this.backups=new WeakMap();this.bones=[];this.boneByName=new Map();this.boneIndex=new Map();this.skeleton=null;this.bindRootMatrix=null;this.boundMeshes=[];this.helper=null;this.display=new THREE.Group();this.display.name='Rig_Controls';scene.add(this.display);
    this.markers=[];this.boneMeshes=[];this.selectedBone=null;this.tracing=false;this.stroke=[];this.strokePointer=null;this.strokeWidth=20;this.pendingSide='Left';this.pendingFinger='Index';this.rigPreset='human';this.originalBonePoses=new Map();this.xray=true;this.bound=false;this.externalSkin=false;this.testPose=null;
  }
  setModel(model){
    if(this.model===model)return;
    if(this.model&&this.backup)this.backups.set(this.model,this.backup);
    this.clearVisuals();this.model=model;this.backup=model?this.backups.get(model)||null:null;this.bones=[];this.boneByName.clear();this.boneIndex.clear();this.skeleton=null;this.bindRootMatrix=null;this.boundMeshes=[];this.bound=false;this.externalSkin=false;this.selectedBone=null;this.tracing=false;this.stroke=[];this.transform?.detach();this.onBoneChanged(null);
    if(!model)return;
    model.updateWorldMatrix(true,true);
    const discoveredBones=[],skinned=[];
    model.traverse(o=>{if(o.isBone&&(o.userData?.rigBone||o.parent?.isBone||o.parent===model))discoveredBones.push(o);if(o.isSkinnedMesh&&o.skeleton)skinned.push(o);});
    if(skinned.length){
      this.skeleton=skinned[0].skeleton;
      const bindData=model.userData?.modelMakerBindRootMatrix;this.bindRootMatrix=Array.isArray(bindData)&&bindData.length===16?new THREE.Matrix4().fromArray(bindData):model.matrixWorld.clone();
      this.bones=[...this.skeleton.bones];
      this.boundMeshes=skinned;
      this.bound=true;
      this.externalSkin=!model.userData?.modelMakerRigPreset&&skinned.some(o=>!o.userData?.modelMakerSkinned);
      this.rigPreset=model.userData?.modelMakerRigPreset||'human';
    }else if(discoveredBones.length){this.bones=discoveredBones;this.bound=false;}
    if(this.bones.length){
      this.boneByName=new Map(this.bones.map(b=>[b.name,b]));this.indexBones();
      this.originalBonePoses.clear();
      for(const b of this.bones){const r=b.userData?.rigRest;this.originalBonePoses.set(b,r?{position:new THREE.Vector3(...r.position),quaternion:new THREE.Quaternion(...r.quaternion),scale:new THREE.Vector3(...r.scale)}:{position:b.position.clone(),quaternion:b.quaternion.clone(),scale:b.scale.clone()});}
      this.createVisuals();this.refreshBoneList();
      this.say(this.bound?'Existing skin and rig restored from this project.':'Existing rig restored from this project. Bind when its placement is ready.');
    }else this.refreshBoneList();
  }
  say(s){this.onStatus(s);}
  localBounds(model){model.updateWorldMatrix(true,true);const box=new THREE.Box3().setFromObject(model);if(box.isEmpty())throw new Error('The selected object has no measurable geometry.');const corners=[];for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])corners.push(model.worldToLocal(new THREE.Vector3(x,y,z)));const local=new THREE.Box3().setFromPoints(corners);return local;}
  create(preset='human'){
    if(!this.model)throw new Error('Select a character model first.');
    if(this.bound)throw new Error('This model is already bound. Use Reset rig before rebuilding its skeleton.');
    for(const b of [...this.bones])if(b.parent?.isBone!==true)b.removeFromParent();this.clearVisuals();this.bones=[];this.boneByName.clear();this.boneIndex.clear();this.selectedBone=null;this.rigPreset=preset;
    this.backup=this.model.clone(true);this.backup.name=this.model.name||'Model_backup';this.backups.set(this.model,this.backup);this.bindRootMatrix=null;
    const box=this.localBounds(this.model),min=box.min,max=box.max,c=box.getCenter(new THREE.Vector3());
    const w=Math.max(.02,max.x-min.x),h=Math.max(.02,max.y-min.y),d=Math.max(.02,max.z-min.z);
    const x0=min.x,x1=max.x,y0=min.y,y1=max.y,zf=max.z*.75+min.z*.25,zb=min.z*.75+max.z*.25;
    const V=(x,y,z)=>new THREE.Vector3(x,y,z);
    const make=(name,pos,parent)=>this.addBone(name,pos,parent);
    const rootY=['quadruped','bird','spider','serpent'].includes(preset)?c.y:y0+h*.06;
    make('Root',V(c.x,rootY,c.z),null);
    if(preset==='simple'){
      make('Spine',V(c.x,y0+h*.48,c.z),'Root');make('Chest',V(c.x,y0+h*.72,c.z),'Spine');make('Neck',V(c.x,y0+h*.84,c.z),'Chest');make('Head',V(c.x,y0+h*.94,c.z),'Neck');
    }else if(preset==='serpent'){
      const longAxis=w>=d?'x':'z',length=Math.max(w,d),at=t=>longAxis==='x'?V(c.x+t*length*.48,c.y,c.z):V(c.x,c.y,c.z+t*length*.48);
      make('TailRoot',at(-.42),'Root');let parent='TailRoot';
      for(let i=1;i<=10;i++){const name=`Spine_${String(i).padStart(2,'0')}`;make(name,at(-.42+i*.084),parent);parent=name;}
      make('Neck',at(.46),'Spine_10');make('Head',at(.51),'Neck');
    }else if(preset==='spider'){
      make('Body',V(c.x,y0+h*.58,c.z),'Root');make('Head',V(c.x,y0+h*.72,c.z+d*.11),'Body');
      const lanes=[-.39,-.13,.13,.39];
      for(const side of ['Left','Right']){const sign=side==='Left'?-1:1;for(let i=0;i<4;i++){
        const z=c.z+lanes[i]*d,hip=`${side}_Leg${i+1}_Hip`,knee=`${side}_Leg${i+1}_Knee`,ankle=`${side}_Leg${i+1}_Ankle`;
        make(hip,V(c.x+sign*w*.14,y0+h*.56,z),'Body');
        make(knee,V(c.x+sign*w*.31,y0+h*.49,z+lanes[i]*d*.1),hip);
        make(ankle,V(c.x+sign*w*.46,y0+h*.24,z+lanes[i]*d*.17),knee);
        make(`${side}_Leg${i+1}_Foot`,V(c.x+sign*w*.51,y0+h*.21,z+lanes[i]*d*.2),ankle);
      }}
    }else if(preset==='quadruped'||preset==='bird'){
      // Horizontal spine follows the model's longest plan-view axis. The positive
      // end is treated as the head; the user can mirror/rotate the rig if needed.
      const longAxis=w>=d?'x':'z',length=Math.max(w,d),lateralWidth=Math.min(w,d);
      const at=(along,side,y)=>longAxis==='x'?V(c.x+along*length,y,c.z+side*lateralWidth):V(c.x+side*lateralWidth,y,c.z+along*length);
      make('Pelvis',at(-.18,0,y0+h*.48),'Root');
      make('Spine_01',at(-.06,0,y0+h*.53),'Pelvis');make('Spine_02',at(.08,0,y0+h*.56),'Spine_01');
      make('Chest',at(.22,0,y0+h*.58),'Spine_02');make('Neck',at(.38,0,y0+h*.64),'Chest');make('Head',at(.49,0,y0+h*.67),'Neck');
      make('Tail_01',at(-.34,0,y0+h*.46),'Pelvis');make('Tail_02',at(-.44,0,y0+h*.43),'Tail_01');make('Tail_03',at(-.50,0,y0+h*.40),'Tail_02');
      for(const side of ['Left','Right']){
        const sign=side==='Left'?-1:1;
        for(const limb of (preset==='bird'?['Back']:['Front','Back'])){
          const along=limb==='Front'?.23:-.20,hipName=`${side}_${limb}Hip`,kneeName=`${side}_${limb}Knee`,ankleName=`${side}_${limb}Ankle`;
          const hip=at(along,sign*.34,y0+h*.47),knee=at(along+ (limb==='Front'?.04:-.04),sign*.37,y0+h*.25),ankle=at(along,sign*.37,y0+h*.07);
          make(hipName,hip,limb==='Front'?'Chest':'Pelvis');make(kneeName,knee,hipName);make(ankleName,ankle,kneeName);make(`${side}_${limb}Foot`,at(along+.05,sign*.40,y0+h*.035),ankleName);
        }
        if(preset==='bird'){
          make(`${side}_Wing`,at(.05,sign*.24,y0+h*.67),'Chest');
          make(`${side}_WingTip`,at(.08,sign*.48,y0+h*.65),`${side}_Wing`);
          make(`${side}_WingEnd`,at(.10,sign*.50,y0+h*.63),`${side}_WingTip`);
        }
      }
    }else{
      make('Hips',V(c.x,y0+h*.52,c.z),'Root');make('Spine',V(c.x,y0+h*.63,c.z),'Hips');make('Chest',V(c.x,y0+h*.74,c.z),'Spine');make('Neck',V(c.x,y0+h*.86,c.z),'Chest');make('Head',V(c.x,y0+h*.96,c.z),'Neck');
      for(const side of ['Left','Right']){
        const s=side==='Left'?-1:1;
        const shoulderX=c.x+s*w*.20,elbowX=c.x+s*w*.34,wristX=c.x+s*w*.45,handX=c.x+s*w*.49,armY=y0+h*.73;
        make(`${side}Shoulder`,V(shoulderX,armY,c.z),'Chest');make(`${side}UpperArm`,V(elbowX,y0+h*.68,c.z),`${side}Shoulder`);make(`${side}Forearm`,V(wristX,y0+h*.64,c.z),`${side}UpperArm`);make(`${side}Hand`,V(handX,y0+h*.63,zf),`${side}Forearm`);make(`${side}Palm`,V(handX+s*w*.018,y0+h*.625,zf+d*.025),`${side}Hand`);
        const fingerDefs=[['Thumb',-.55],['Index',-.22],['Middle',0],['Ring',.22],['Little',.43]];
        for(const [finger,spread] of fingerDefs){const origin=V(handX+s*w*.025,y0+h*(.62+spread*.012),zf+d*.04);const len=h*(finger==='Middle'?.047:finger==='Thumb'?.038:.043);const direction=V(s,spread*.14,.08).normalize();let p=origin;let parent=`${side}Palm`;for(let j=1;j<=3;j++){const name=`${side}_${finger}_${j}`;p=origin.clone().addScaledVector(direction,len*j/3);make(name,p,parent);parent=name;}}
        const hipX=c.x+s*w*.085;make(`${side}Hip`,V(hipX,y0+h*.51,c.z),'Hips');make(`${side}Thigh`,V(hipX,y0+h*.34,c.z),`${side}Hip`);make(`${side}Knee`,V(hipX+s*w*.01,y0+h*.24,c.z),`${side}Thigh`);make(`${side}Shin`,V(hipX,y0+h*.11,c.z),`${side}Knee`);make(`${side}Foot`,V(hipX,y0+h*.055,zf+d*.08),`${side}Shin`);make(`${side}Toe`,V(hipX,y0+h*.045,zf+d*.2),`${side}Foot`);
      }
    }
    this.model.userData.modelMakerRigPreset=preset;this.model.updateWorldMatrix(true,true);this.indexBones();this.captureRestPose();this.createVisuals();this.refreshBoneList();this.say(`Created ${preset} starting rig with ${this.bones.length} bones. Inspect placement before binding.`);return this.bones.length;
  }
  addBone(name,modelLocalPosition,parentName){
    const bone=new THREE.Bone();bone.name=name;
    const parent=parentName?this.boneByName.get(parentName):null;
    if(parent){this.model.updateWorldMatrix(true,true);parent.updateWorldMatrix(true,false);const worldPoint=this.model.localToWorld(modelLocalPosition.clone());parent.add(bone);bone.position.copy(parent.worldToLocal(worldPoint));}
    else{bone.position.copy(modelLocalPosition);this.model.add(bone);}
    bone.userData.rigBone=true;this.bones.push(bone);this.boneByName.set(name,bone);return bone;
  }
  boneWorldLocal(bone){this.model.updateWorldMatrix(true,true);const p=new THREE.Vector3();bone.getWorldPosition(p);return this.model.worldToLocal(p);}
  indexBones(){this.boneIndex.clear();this.bones.forEach((b,i)=>this.boneIndex.set(b.name,i));}
  captureRestPose(){this.originalBonePoses.clear();for(const b of this.bones){const pose={position:b.position.clone(),quaternion:b.quaternion.clone(),scale:b.scale.clone()};this.originalBonePoses.set(b,pose);b.userData.rigRest={position:pose.position.toArray(),quaternion:pose.quaternion.toArray(),scale:pose.scale.toArray()};}}
  segments(){this.model.updateWorldMatrix(true,true);return this.bones.filter(b=>b.parent?.isBone).map(b=>({bone:b,parent:b.parent,a:this.boneWorldLocal(b.parent),b:this.boneWorldLocal(b)}));}
  weightForPoint(p,segments,maxCount=4){const candidates=segments.map((s)=>({i:this.boneIndex.get(s.bone.name),d:pointSegmentDistance(p,s.a,s.b)})).filter(x=>x.i!==undefined).sort((a,b)=>a.d-b.d).slice(0,maxCount);if(!candidates.length)return [[0,1]];const vals=candidates.map(x=>1/Math.max(.0005,x.d*x.d));const sum=vals.reduce((a,b)=>a+b,0)||1;return candidates.map((x,i)=>[x.i,vals[i]/sum]);}
  bind(){
    if(!this.model)throw new Error('Select a model first.');if(!this.bones.length)throw new Error('Create a rig first.');if(this.bound)return this.say('The skin is already bound.');
    const meshes=[];this.model.traverse(o=>{if(o.isMesh&&!o.isSkinnedMesh)meshes.push(o);});if(!meshes.length)throw new Error('No editable mesh was found inside the selected model.');
    // Capture the artist-adjusted skeleton as the actual bind/rest pose.
    this.captureRestPose();
    this.model.updateWorldMatrix(true,true);const invRoot=this.model.matrixWorld.clone().invert();const segs=this.segments();
    const replacements=[];
    for(const source of meshes){
      source.updateWorldMatrix(true,false);const toRoot=invRoot.clone().multiply(source.matrixWorld);const geo=source.geometry.clone();geo.applyMatrix4(toRoot);if(!geo.getAttribute('normal'))geo.computeVertexNormals();
      const count=geo.getAttribute('position').count,skinIndices=new Uint16Array(count*4),skinWeights=new Float32Array(count*4),p=new THREE.Vector3();
      const positions=geo.getAttribute('position');for(let i=0;i<count;i++){p.fromBufferAttribute(positions,i);const ws=this.weightForPoint(p,segs);for(let j=0;j<Math.min(4,ws.length);j++){skinIndices[i*4+j]=ws[j][0];skinWeights[i*4+j]=ws[j][1];}}
      geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skinIndices,4));geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(skinWeights,4));
      const material=Array.isArray(source.material)?source.material.map(m=>m.clone()):source.material.clone();const skinned=new THREE.SkinnedMesh(geo,material);skinned.name=source.name||'SkinnedMesh';skinned.castShadow=true;skinned.receiveShadow=true;skinned.frustumCulled=false;skinned.userData.modelMakerSkinned=true;replacements.push({source,skinned});
    }
    // Vertices are baked into model-local space; retain the model's world bind matrix so moving/scaling the root stays correct.
    this.model.updateWorldMatrix(true,true);this.bindRootMatrix=this.model.matrixWorld.clone();this.model.userData.modelMakerBindRootMatrix=this.bindRootMatrix.toArray();
    for(const {source,skinned} of replacements){this.model.add(skinned);skinned.bind(new THREE.Skeleton(this.bones),this.bindRootMatrix);source.removeFromParent();}
    this.model.updateWorldMatrix(true,true);this.skeleton=replacements[0].skinned.skeleton;for(const {skinned} of replacements)skinned.bind(this.skeleton,this.bindRootMatrix);
    this.boundMeshes=replacements.map(x=>x.skinned);this.bound=true;this.indexBones();this.createVisuals();this.say(`Skin bound to ${this.bones.length} bones across ${this.boundMeshes.length} mesh part(s).`);return true;
  }
  getFingerHand(side){return this.boneByName.get(`${side}Palm`)||this.boneByName.get(`${side}Hand`)||this.bones.find(b=>new RegExp(side,'i').test(b.name)&&/hand|wrist/i.test(b.name));}
  beginTrace({side='Left',finger='Index',width=20}={}){if(!this.model)throw new Error('Select a character first.');if(this.externalSkin)throw new Error('Finger tracing is available on Model Maker humanoid rigs. Create a fresh Humanoid rig to use the guided finger tool.');if(!this.bound)throw new Error('Create the starting rig and press Bind skin before tracing fingers.');if(!this.getFingerHand(side))throw new Error('Finger tracing requires the Humanoid rig preset with hand and palm bones.');this.tracing=true;this.stroke=[];this.strokePointer=null;this.pendingSide=side;this.pendingFinger=finger;this.strokeWidth=width;this.transform?.detach();if(this.controls)this.controls.enabled=false;this.say(`Trace ${side.toLowerCase()} ${finger.toLowerCase()}: drag from the palm end toward the fingertip.`);}
  cancelTrace(){this.tracing=false;this.stroke=[];try{if(this.strokePointer!==null)this.renderer?.domElement?.releasePointerCapture(this.strokePointer);}catch{}this.strokePointer=null;if(this.controls)this.controls.enabled=true;this.clearStroke();this.say('Finger trace cancelled.');}
  clearStroke(){const line=document.getElementById('gestureLine');if(line)line.setAttribute('points','');}
  pointerDown(e){if(!this.tracing)return false;this.strokePointer=e.pointerId;this.stroke=[{x:e.clientX,y:e.clientY}];try{this.renderer?.domElement?.setPointerCapture(e.pointerId);}catch{}return true;}
  pointerMove(e){if(!this.tracing||this.strokePointer!==e.pointerId)return false;const last=this.stroke[this.stroke.length-1];if(Math.hypot(e.clientX-last.x,e.clientY-last.y)>3)this.stroke.push({x:e.clientX,y:e.clientY});const line=document.getElementById('gestureLine');if(line){const r=this.renderer.domElement.getBoundingClientRect();line.setAttribute('points',this.stroke.map(p=>`${p.x-r.left},${p.y-r.top}`).join(' '));}return true;}
  async pointerUp(e){if(!this.tracing||this.strokePointer!==e.pointerId)return false;this.pointerMove(e);const points=this.stroke.slice();this.tracing=false;try{this.renderer?.domElement?.releasePointerCapture(e.pointerId);}catch{}this.strokePointer=null;if(this.controls)this.controls.enabled=true;this.stroke=[];try{const count=this.createFingerFromStroke(points,this.pendingSide,this.pendingFinger,this.strokeWidth);this.say(count<8?`Finger chain created, but only ${count} nearby vertices were weighted. Increase selection width and trace again.`:`Created ${this.pendingSide} ${this.pendingFinger} finger chain. Weighted ${count.toLocaleString()} nearby vertices.`);}catch(err){this.say(err.message||'Finger trace could not be used. Try a longer stroke along the visible finger.');}finally{this.clearStroke();}return true;}
  createFingerFromStroke(screenPoints,side,finger,width){
    if(screenPoints.length<2)throw new Error('The trace is too short. Drag from the finger base toward the fingertip.');
    const rect=this.renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster(),hits=[];const hitMeshes=this.boundMeshes.length?this.boundMeshes:[this.model];
    const samples=Math.max(10,Math.min(40,screenPoints.length*2));
    for(let i=0;i<samples;i++){const t=i/(samples-1),ix=t*(screenPoints.length-1),lo=Math.floor(ix),hi=Math.min(screenPoints.length-1,lo+1),p=lerpPoint(new THREE.Vector3(screenPoints[lo].x,screenPoints[lo].y,0),new THREE.Vector3(screenPoints[hi].x,screenPoints[hi].y,0),ix-lo);const ndc=new THREE.Vector2((p.x-rect.left)/rect.width*2-1,1-(p.y-rect.top)/rect.height*2);ray.setFromCamera(ndc,this.camera);const hit=ray.intersectObjects(hitMeshes,true)[0];if(hit){const local=this.model.worldToLocal(hit.point.clone());if(!hits.length||local.distanceTo(hits[hits.length-1])>.004)hits.push(local);}}
    if(hits.length<3)throw new Error('I could not follow that stroke on the model surface. Zoom closer and trace along the visible finger.');
    // Smooth the traced path lightly while preserving base-to-tip direction.
    const path=[];for(let i=0;i<4;i++){const t=i/3,idx=t*(hits.length-1),lo=Math.floor(idx),hi=Math.min(hits.length-1,lo+1);path.push(lerpPoint(hits[lo],hits[hi],idx-lo));}
    const baseName=`${side}_${finger}`;const existing=this.bones.filter(b=>b.name.startsWith(baseName+'_')).sort((a,b)=>Number(a.name.split('_').at(-1))-Number(b.name.split('_').at(-1)));
    const hand=this.getFingerHand(side);if(!hand)throw new Error('Finger tracing requires the Humanoid rig preset with hand and palm bones.');let parent=hand;const created=[];for(let i=1;i<=3;i++){let b=existing[i-1];if(!b)b=this.addBone(`${baseName}_${i}`,path[i],parent.name);else{if(b.parent!==parent){const worldPos=b.getWorldPosition(new THREE.Vector3());parent.add(b);parent.updateWorldMatrix(true,false);b.position.copy(parent.worldToLocal(worldPos));}this.model.updateWorldMatrix(true,true);parent.updateWorldMatrix(true,false);b.position.copy(parent.worldToLocal(this.model.localToWorld(path[i].clone())));}created.push(b);const rest={position:b.position.clone(),quaternion:new THREE.Quaternion(),scale:new THREE.Vector3(1,1,1)};this.originalBonePoses.set(b,rest);b.userData.rigRest={position:rest.position.toArray(),quaternion:rest.quaternion.toArray(),scale:rest.scale.toArray()};parent=b;}
    this.model.updateWorldMatrix(true,true);this.indexBones();this.rebuildSkeleton();
    const segs=created.map(b=>({bone:b,parent:b.parent,a:this.boneWorldLocal(b.parent),b:this.boneWorldLocal(b)}));const allowed=segs;
    let affected=0;const stroke2=screenPoints;
    for(const mesh of this.boundMeshes){const pos=mesh.geometry.getAttribute('position');let idx=mesh.geometry.getAttribute('skinIndex'),wei=mesh.geometry.getAttribute('skinWeight');if(!idx||!wei)continue;const indices=idx.array.slice(),weights=wei.array.slice(),v=new THREE.Vector3();for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i);const world=mesh.localToWorld(v.clone()).project(this.camera);if(world.z<-1||world.z>1)continue;const sx=rect.left+(world.x+1)*.5*rect.width,sy=rect.top+(1-world.y)*.5*rect.height;let near=Infinity;for(let j=1;j<stroke2.length;j++){const a=stroke2[j-1],b=stroke2[j],dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy,t=den?clamp(((sx-a.x)*dx+(sy-a.y)*dy)/den,0,1):0;near=Math.min(near,Math.hypot(sx-(a.x+t*dx),sy-(a.y+t*dy)));}if(near>width)continue;
        const modelLocal=this.model.worldToLocal(mesh.localToWorld(v.clone())),candidates=allowed.map(s=>({index:this.boneIndex.get(s.bone.name),distance:pointSegmentDistance(modelLocal,s.a,s.b)})).filter(x=>x.index!==undefined).sort((a,b)=>a.distance-b.distance).slice(0,4);if(!candidates.length)continue;const raw=candidates.map(x=>1/Math.max(.0008,x.distance*x.distance)),sum=raw.reduce((a,b)=>a+b,0)||1;for(let j=0;j<4;j++){indices[i*4+j]=j<candidates.length?candidates[j].index:0;weights[i*4+j]=j<candidates.length?raw[j]/sum:0;}affected++;}
      mesh.geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));mesh.geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));mesh.geometry.attributes.skinIndex.needsUpdate=true;mesh.geometry.attributes.skinWeight.needsUpdate=true;mesh.geometry.computeBoundingSphere();}
    this.createVisuals();this.refreshBoneList();if(created[0])this.selectBone(created[0]);return affected;
  }
  rebuildSkeleton(){
    this.indexBones();
    this.model.updateWorldMatrix(true,true);
    if(this.externalSkin){
      // Imported GLBs can have non-identity bind matrices. Preserve their original
      // inverse-bind data instead of rebinding them as a Model Maker-created skin.
      const skeletons=new Set(this.boundMeshes.map(m=>m.skeleton).filter(Boolean));
      for(const skeleton of skeletons)skeleton.update();
      return;
    }
    const current=this.bones.map(b=>({position:b.position.clone(),quaternion:b.quaternion.clone(),scale:b.scale.clone()}));
    for(let i=0;i<this.bones.length;i++){const b=this.bones[i],rest=this.originalBonePoses.get(b);if(rest){b.position.copy(rest.position);b.quaternion.copy(rest.quaternion);b.scale.copy(rest.scale);}}
    this.model.updateWorldMatrix(true,true);
    const currentRootInverse=this.model.matrixWorld.clone().invert(),bindRoot=this.bindRootMatrix||this.model.matrixWorld.clone();
    const inverses=this.bones.map(b=>bindRoot.clone().multiply(currentRootInverse).multiply(b.matrixWorld).invert());
    for(let i=0;i<this.bones.length;i++){const b=this.bones[i],pose=current[i];b.position.copy(pose.position);b.quaternion.copy(pose.quaternion);b.scale.copy(pose.scale);}
    this.model.updateWorldMatrix(true,true);
    this.skeleton=new THREE.Skeleton(this.bones,inverses);
    for(const mesh of this.boundMeshes)mesh.bind(this.skeleton,bindRoot);
    this.model.updateWorldMatrix(true,true);
  }
  createVisuals(){
    this.clearVisuals();if(!this.bones.length||!this.model)return;
    this.helper=new THREE.SkeletonHelper(this.model);this.helper.material.color.set(0x7bc6f5);this.helper.material.depthTest=!this.xray;this.helper.renderOrder=5;this.scene.add(this.helper);
    for(const bone of this.bones){
      const marker=new THREE.Mesh(new THREE.OctahedronGeometry(.025,0),new THREE.MeshBasicMaterial({color:0xffbd6f,depthTest:!this.xray,transparent:true,opacity:.98}));
      marker.userData.bone=bone;marker.userData.rigMarker=true;marker.renderOrder=8;this.display.add(marker);this.markers.push(marker);
      if(bone.parent?.isBone){const segment=new THREE.Mesh(new THREE.OctahedronGeometry(1,0),new THREE.MeshBasicMaterial({color:0x65b6e8,depthTest:!this.xray,transparent:true,opacity:.62}));segment.userData.bone=bone;segment.userData.rigBoneSegment=true;segment.renderOrder=6;this.display.add(segment);this.boneMeshes.push(segment);}
    }
    this.updateVisuals();
  }
  updateVisuals(){
    if(!this.model)return;this.model.updateWorldMatrix(true,true);
    for(let i=0;i<this.markers.length;i++){const bone=this.bones[i],marker=this.markers[i];if(!bone||!marker)continue;bone.getWorldPosition(marker.position);const dist=this.camera.position.distanceTo(marker.position);marker.scale.setScalar(Math.max(.65,Math.min(1.8,dist*.035)));}
    for(const segment of this.boneMeshes){const bone=segment.userData.bone,parent=bone.parent;if(!parent?.isBone)continue;const a=parent.getWorldPosition(new THREE.Vector3()),b=bone.getWorldPosition(new THREE.Vector3()),dir=b.clone().sub(a),length=dir.length();segment.position.copy(a).add(b).multiplyScalar(.5);if(length>1e-6)segment.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());const radius=Math.min(.035,Math.max(.008,length*.12));segment.scale.set(radius,Math.max(.001,length*.5),radius);segment.material.color.set(bone===this.selectedBone?0xffbd6f:0x65b6e8);}
    this.helper?.updateMatrixWorld(true);
  }
  clearVisuals(){
    if(this.helper){this.scene.remove(this.helper);this.helper.geometry?.dispose();this.helper.material?.dispose();this.helper=null;}
    for(const m of [...this.markers,...this.boneMeshes]){this.display.remove(m);m.geometry.dispose();m.material.dispose();}
    this.markers=[];this.boneMeshes=[];
  }
  selectBone(bone){if(!bone)return;this.selectedBone=bone;this.transform?.attach(bone);this.onBoneChanged(bone);this.updateVisuals();this.say(`Selected bone: ${bone.name}. Use the gizmo or numeric fields to adjust it.`);}
  deselectBone(){this.selectedBone=null;this.onBoneChanged(null);}
  pickMarker(raycaster){const hits=raycaster.intersectObjects([...this.markers,...this.boneMeshes],false);if(hits.length){this.selectBone(hits[0].object.userData.bone);return true;}return false;}
  refreshBoneList(){const select=document.getElementById('boneList');if(!select)return;select.replaceChildren(new Option(this.bones.length?'Choose a bone…':'No rig yet',''),...this.bones.map(b=>new Option(b.name,b.name)));}
  selectByName(name){const b=this.boneByName.get(name);if(b)this.selectBone(b);return b;}
  setBonePosition(x,y,z){if(!this.selectedBone)throw new Error('Select a bone first.');this.selectedBone.position.set(x,y,z);this.model.updateWorldMatrix(true,true);this.updateVisuals();if(this.bound)this.rebuildSkeleton();}
  renameSelected(){if(!this.selectedBone)throw new Error('Select a bone first.');const next=prompt('New bone name',this.selectedBone.name);if(!next?.trim())return;const old=this.selectedBone.name;this.selectedBone.name=next.trim().replace(/\s+/g,'_');this.boneByName.delete(old);this.boneByName.set(this.selectedBone.name,this.selectedBone);this.indexBones();this.refreshBoneList();this.say(`Renamed ${old} to ${this.selectedBone.name}.`);}
  deleteSelected(){if(this.externalSkin)throw new Error('Deleting bones from imported GLB skeletons is disabled to protect their original skin data.');if(!this.selectedBone)throw new Error('Select a bone first.');if(this.selectedBone===this.bones[0])throw new Error('The root bone cannot be deleted.');const b=this.selectedBone;const host=b.parent;const removedIndex=this.boneIndex.get(b.name),parentIndex=host?.isBone?this.boneIndex.get(host.name):0;for(const child of [...b.children]){const wp=new THREE.Vector3();child.getWorldPosition(wp);host.add(child);host.updateWorldMatrix(true,false);const hp=host.worldToLocal(wp);child.position.copy(hp);}if(this.bound&&removedIndex!==undefined){for(const mesh of this.boundMeshes){const a=mesh.geometry.getAttribute('skinIndex');if(!a)continue;for(let i=0;i<a.count;i++)for(let j=0;j<4;j++){let value=a.array[i*4+j];if(value===removedIndex)value=parentIndex??0;else if(value>removedIndex)value--;a.array[i*4+j]=value;}a.needsUpdate=true;}}b.removeFromParent();this.bones=this.bones.filter(x=>x!==b);this.boneByName.delete(b.name);this.selectedBone=null;this.onBoneChanged(null);this.transform?.detach();this.indexBones();if(this.bound){this.rebuildSkeleton();this.normalizeWeights();}this.createVisuals();this.refreshBoneList();this.say('Bone deleted. Check nearby weights before exporting.');}
  paintWeights(worldPoint,mode='add',radius=.16,strength=.28){
    if(!this.bound)throw new Error('Bind the skin before painting weights.');if(!this.selectedBone)throw new Error('Select the bone that should receive the weight.');
    const boneIndex=this.boneIndex.get(this.selectedBone.name);if(boneIndex===undefined)throw new Error('The selected bone is not part of this rig.');
    let affected=0;
    for(const mesh of this.boundMeshes){const geo=mesh.geometry,pos=geo.getAttribute('position'),idx=geo.getAttribute('skinIndex'),wei=geo.getAttribute('skinWeight');if(!pos||!idx||!wei)continue;const p=new THREE.Vector3(),center=mesh.worldToLocal(worldPoint.clone());
      for(let i=0;i<pos.count;i++){p.fromBufferAttribute(pos,i);const d=p.distanceTo(center);if(d>radius)continue;const falloff=(1-d/radius)**2,step=strength*falloff;let values=[idx.getX(i),idx.getY(i),idx.getZ(i),idx.getW(i)],weights=[wei.getX(i),wei.getY(i),wei.getZ(i),wei.getW(i)];
        if(mode==='add'){let slot=values.indexOf(boneIndex);if(slot<0){slot=weights.indexOf(Math.min(...weights));values[slot]=boneIndex;weights[slot]=0;}weights[slot]=Math.min(1,weights[slot]+step);}
        else{for(let j=0;j<4;j++)if(values[j]===boneIndex)weights[j]=Math.max(0,weights[j]-step);}
        const sum=weights.reduce((a,b)=>a+b,0);if(sum<1e-6){const host=this.selectedBone.parent?.isBone?this.boneIndex.get(this.selectedBone.parent.name):0;values=[host??0,0,0,0];weights=[1,0,0,0];}else weights=weights.map(w=>w/sum);
        idx.setXYZW(i,...values);wei.setXYZW(i,...weights);affected++;
      }idx.needsUpdate=true;wei.needsUpdate=true;}
    return affected;
  }
  normalizeWeights(){let total=0;for(const mesh of this.boundMeshes){const a=mesh.geometry.getAttribute('skinWeight');if(!a)continue;for(let i=0;i<a.count;i++){let s=a.getX(i)+a.getY(i)+a.getZ(i)+a.getW(i);if(s<=1e-8){a.setXYZW(i,1,0,0,0);s=1;}a.setXYZW(i,a.getX(i)/s,a.getY(i)/s,a.getZ(i)/s,a.getW(i)/s);total++;}a.needsUpdate=true;}this.say(`Normalized weights for ${total.toLocaleString()} vertices.`);}
  setXray(on){this.xray=on;if(this.helper)this.helper.material.depthTest=!on;for(const m of [...this.markers,...this.boneMeshes])m.material.depthTest=!on;}
  restPose(){for(const [b,p] of this.originalBonePoses){if(!this.bones.includes(b))continue;b.position.copy(p.position);b.quaternion.copy(p.quaternion);b.scale.copy(p.scale);}this.model?.updateWorldMatrix(true,true);if(this.bound)this.rebuildSkeleton();this.updateVisuals();this.say('Rest pose restored.');}
  testBend(){if(!this.bound)throw new Error('Bind the skin before testing a bend.');this.restPose();const arm=this.boneByName.get('LeftUpperArm')||this.bones.find(b=>/UpperArm/i.test(b.name));const elbow=this.boneByName.get('LeftForearm')||this.bones.find(b=>/Forearm/i.test(b.name));const finger=this.bones.find(b=>/Left_Middle_2/.test(b.name));if(arm)arm.rotation.z=-.45;if(elbow)elbow.rotation.z=-.55;if(finger)finger.rotation.z=-.3;this.rebuildSkeleton();this.updateVisuals();this.say('Test bend applied. Press Rest pose to reset.');}
  resetRig(){
    if(!this.model)return null;
    if(this.backup){
      const parent=this.model.parent,old=this.model,restored=this.backup.clone(true);
      this.backups.delete(old);restored.name=old.name;restored.position.copy(old.position);restored.quaternion.copy(old.quaternion);restored.scale.copy(old.scale);
      parent.add(restored);parent.remove(old);this.model=restored;this.backup=null;this.bones=[];this.boneByName.clear();this.boundMeshes=[];this.skeleton=null;this.bindRootMatrix=null;this.bound=false;this.externalSkin=false;this.selectedBone=null;this.clearVisuals();this.transform?.detach();this.onBoneChanged(null);this.refreshBoneList();this.onModelChanged(restored);this.say('Original unbound model restored from the session backup.');return restored;
    }
    if(this.bound){
      // A project reopened from disk has no in-memory pre-bind clone. Bake the
      // saved rest pose into ordinary meshes so Reset Rig still genuinely unbinds it.
      this.restPose();this.model.updateWorldMatrix(true,true);
      for(const skinned of this.boundMeshes)skinned.updateMatrixWorld(true);
      for(const skeleton of new Set(this.boundMeshes.map(m=>m.skeleton).filter(Boolean)))skeleton.update();
      const restoredMeshes=[];
      for(const skinned of this.boundMeshes){
        skinned.updateMatrixWorld(true);
        const geometry=skinned.geometry.clone(),position=geometry.getAttribute('position'),vertex=new THREE.Vector3();
        if(position){for(let i=0;i<position.count;i++){vertex.fromBufferAttribute(position,i);skinned.applyBoneTransform(i,vertex);position.setXYZ(i,vertex.x,vertex.y,vertex.z);}position.needsUpdate=true;}
        geometry.deleteAttribute('skinIndex');geometry.deleteAttribute('skinWeight');geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
        const plain=new THREE.Mesh(geometry,skinned.material);plain.name=skinned.name;plain.position.copy(skinned.position);plain.quaternion.copy(skinned.quaternion);plain.scale.copy(skinned.scale);plain.matrix.copy(skinned.matrix);plain.matrixAutoUpdate=skinned.matrixAutoUpdate;plain.visible=skinned.visible;plain.castShadow=skinned.castShadow;plain.receiveShadow=skinned.receiveShadow;plain.renderOrder=skinned.renderOrder;plain.userData={...skinned.userData};delete plain.userData.modelMakerSkinned;
        skinned.parent.add(plain);skinned.parent.remove(skinned);restoredMeshes.push(plain);
      }
      const roots=this.bones.filter(b=>!b.parent?.isBone);for(const bone of roots)bone.removeFromParent();
      delete this.model.userData.modelMakerRigPreset;delete this.model.userData.modelMakerBindRootMatrix;
      this.boundMeshes=[];this.bones=[];this.boneByName.clear();this.boneIndex.clear();this.skeleton=null;this.bindRootMatrix=null;this.bound=false;this.externalSkin=false;this.selectedBone=null;this.originalBonePoses.clear();this.clearVisuals();this.transform?.detach();this.onBoneChanged(null);this.refreshBoneList();this.onModelChanged(this.model);this.say(`Rig removed. Rest-pose mesh restored as ${restoredMeshes.length} editable mesh part(s).`);return this.model;
    }
    if(this.bones.length){for(const bone of this.bones.filter(b=>!b.parent?.isBone))bone.removeFromParent();delete this.model.userData.modelMakerRigPreset;this.bones=[];this.boneByName.clear();this.boneIndex.clear();this.selectedBone=null;this.originalBonePoses.clear();this.clearVisuals();this.transform?.detach();this.onBoneChanged(null);this.refreshBoneList();this.onModelChanged(this.model);this.say('Unbound skeleton removed.');return this.model;}
    this.say('There is no rig to reset.');return this.model;
  }
  remove(){if(this.tracing)this.cancelTrace();this.clearVisuals();this.model=null;this.backup=null;this.bones=[];this.boneByName.clear();this.boneIndex.clear();this.boundMeshes=[];this.skeleton=null;this.bound=false;this.bindRootMatrix=null;this.externalSkin=false;this.selectedBone=null;this.originalBonePoses.clear();this.onBoneChanged(null);this.transform?.detach();this.refreshBoneList();}
  frameBone(){if(!this.selectedBone)return;const p=new THREE.Vector3();this.selectedBone.getWorldPosition(p);this.controls?.target.copy(p);this.camera.position.copy(p.clone().add(new THREE.Vector3(.35,.25,.75)));this.controls?.update();}
}
