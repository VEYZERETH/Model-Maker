import * as THREE from 'three';
import {fitHuman} from './fit.js';
import {scanAnatomy} from './anatomy.js';

const PARTS={
  all:/./,head:/Neck|Head/,body:/Hips|Spine|Chest|Neck|Shoulder|Arm|Hand$/,
  lhand:/^Left(Hand|Thumb|Index|Middle|Ring|Little)/,
  rhand:/^Right(Hand|Thumb|Index|Middle|Ring|Little)/,
  legs:/Hips|Leg|Foot/,feet:/Foot|Toes/
};
const FINGERS=['Thumb','Index','Middle','Ring','Little'];
const STEPS=['MCP · finger base','PIP · middle knuckle','DIP · last knuckle','TIP · fingertip'];
const meshesOf=o=>{const a=[];o?.traverse(x=>{if(x.isMesh)a.push(x);});return a;};
function pointsOf(o,max=32000){
  o.updateWorldMatrix(true,true);const out=[],v=new THREE.Vector3(),meshes=meshesOf(o);
  const total=meshes.reduce((n,m)=>n+(m.geometry.attributes.position?.count||0),0),stride=Math.max(1,Math.ceil(total/max));
  for(const m of meshes){const a=m.geometry.attributes.position;if(!a)continue;for(let i=0;i<a.count;i+=stride){v.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);out.push([v.x,v.y,v.z]);if(out.length>=max)break;}if(out.length>=max)break;}
  return out;
}
function octahedralGeometry(){
  // Wider octahedral profile makes bones much easier to tap on a phone.
  const p=[0,0,0,.34,.5,0,0,.5,.34,-.34,.5,0,0,.5,-.34,0,1,0],idx=[0,1,2,0,2,3,0,3,4,0,4,1,5,2,1,5,3,2,5,4,3,5,1,4];
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();return g;
}

export function setupRig({scene,parts,gizmo,say,getPicked,pick,camera,orbit,view,clips=null,onJointSelect=()=>{}}){
  let model=null,bones=[],helper=null,sel=null,bound=false,type='',part='all',mirror=true,history=[],box,size,mid,armature=null,drag=null;
  let xray=true,display='octahedral',depthOrigin=null,depthTwin=null,depthResetOrigin=null,depthTwinReset=null,depthBefore=null,depthChanged=false;
  let proxyDragging=false,proxyBefore=null,proxyStart=null,proxyTwinStart=null,proxyBone=null,armatureControl=false;
  let marking=false,markSide='Left',markFinger='Index',markPoints=[],handMarks=new Map(),pending=null,chosen=/^(Left|Right)(Thumb|Index|Middle|Ring|Little)/;
  const dots=new THREE.Group(),boneShapes=new THREE.Group(),proxy=new THREE.Object3D(),landmarkGroup=new THREE.Group();
  dots.name='RigJointPickTargets';boneShapes.name='OctahedralBones';proxy.name='JointMoveProxy';landmarkGroup.name='HandLandmarkMarkers';
  scene.add(dots,boneShapes,proxy,landmarkGroup);
  const geo=new THREE.SphereGeometry(.018,10,8),octGeo=octahedralGeometry(),markGeo=new THREE.SphereGeometry(.012,10,8);
  const plain=new THREE.MeshBasicMaterial({color:'#ffb43a',depthTest:false,depthWrite:false});
  const lit=new THREE.MeshBasicMaterial({color:'#fff4dc',depthTest:false,depthWrite:false});
  const bonePlain=new THREE.MeshStandardMaterial({color:'#d69a43',roughness:.48,metalness:.12,side:THREE.DoubleSide,depthTest:false,depthWrite:false});
  const boneLit=new THREE.MeshStandardMaterial({color:'#fff0c7',emissive:'#9b5915',emissiveIntensity:.35,roughness:.38,side:THREE.DoubleSide,depthTest:false,depthWrite:false});
  const markerMat=new THREE.MeshBasicMaterial({color:'#36e0c2',depthTest:false,depthWrite:false});
  const boneVisuals=new Map(),dotByBone=new Map(),ray=new THREE.Raycaster(),plane=new THREE.Plane(),hit=new THREE.Vector3();
  const world=b=>b.getWorldPosition(new THREE.Vector3());
  const worldEnd=b=>b?.userData?.rigEndLocal?b.localToWorld(b.userData.rigEndLocal.clone()):null;
  const safeSize=()=>Math.max(size?.x||0,size?.y||0,size?.z||0,.001);
  const at=([x,y],z=0)=>new THREE.Vector3(mid.x+x*size.x,box.min.y+y*size.y,mid.z+z);
  const twinOf=b=>{if(!b||!mirror)return null;const n=b.name.replace(/^(Left|Right)/,m=>m==='Left'?'Right':'Left');return n!==b.name?bones.find(q=>q!==b&&q.name===n)||null:null;};
  const refreshFields=()=>{
    const name=document.querySelector('#jointSelectedName'),fields={x:document.querySelector('#jointX'),y:document.querySelector('#jointY'),z:document.querySelector('#jointZ')};
    if(name)name.textContent=sel?sel.name:'None';
    if(sel){const p=world(sel);for(const axis of ['x','y','z'])if(fields[axis])fields[axis].value=p[axis].toFixed(4);}else for(const input of Object.values(fields))if(input)input.value='';
    const disabled=!sel||bound;for(const input of Object.values(fields))if(input)input.disabled=disabled;
    const slider=document.querySelector('#jointDepth'),reset=document.querySelector('#resetJointDepth');if(slider)slider.disabled=disabled;if(reset)reset.disabled=disabled;
  };
  function getLocalAxis(axis){const q=new THREE.Quaternion();if(model)model.getWorldQuaternion(q);else q.identity();const v=axis==='x'?new THREE.Vector3(1,0,0):axis==='y'?new THREE.Vector3(0,1,0):new THREE.Vector3(0,0,1);return v.applyQuaternion(q).normalize();}
  function record(){history.push(snap());if(history.length>50)history.shift();}
  const snap=()=>bones.map(world);
  function move(b,pos){
    if(!b?.parent)return;const kids=b.children.filter(c=>c.isBone),keep=kids.map(world),endKeep=worldEnd(b);
    b.parent.updateWorldMatrix(true,false);b.position.copy(b.parent.worldToLocal(pos.clone()));b.updateWorldMatrix(true,false);
    kids.forEach((c,i)=>{c.position.copy(b.worldToLocal(keep[i]));c.updateWorldMatrix(false,true);});if(endKeep)b.userData.rigEndLocal=b.worldToLocal(endKeep);
  }
  function setDisplay(mode){display=['octahedral','stick','dots'].includes(mode)?mode:'octahedral';refreshDisplay();}
  function refreshDisplay(){
    const picker=document.querySelector('#boneDisplay');if(picker&&picker.value!==display)picker.value=display;
    for(const d of dots.children)d.visible=display==='dots';for(const m of boneShapes.children)m.visible=display==='octahedral';if(helper)helper.visible=display==='stick';
  }
  function addBoneVisual(b){const d=new THREE.Mesh(geo,plain);d.userData.bone=b;d.renderOrder=10;dots.add(d);dotByBone.set(b,d);const s=new THREE.Mesh(octGeo,bonePlain);s.userData.bone=b;s.renderOrder=8;boneShapes.add(s);boneVisuals.set(b,s);}
  function joint(name,parent,pos){
    const b=new THREE.Bone();b.name=name;
    if(parent){parent.updateWorldMatrix(true,false);b.position.copy(parent.worldToLocal(pos.clone()));parent.add(b);}
    else if(armature){armature.updateWorldMatrix(true,false);b.position.copy(armature.worldToLocal(pos.clone()));armature.add(b);}
    else{b.position.copy(pos);scene.add(b);}
    bones.push(b);addBoneVisual(b);return b;
  }
  function syncProxy(){
    if(!sel||bound){gizmo.detach();proxyBone=null;return;}
    proxyBone=sel;proxy.position.copy(world(sel));model?.getWorldQuaternion(proxy.quaternion);proxy.scale.set(1,1,1);proxy.updateMatrixWorld(true);
    gizmo.setMode('translate');gizmo.setSpace('local');gizmo.setSize(.9);gizmo.attach(proxy);
  }
  function selectBone(b){
    sel=b;depthOrigin=b?world(b):null;depthResetOrigin=b?world(b):null;const t=twinOf(b);depthTwin=t?{bone:t,pos:world(t)}:null;depthTwinReset=t?{bone:t,pos:world(t)}:null;depthBefore=null;depthChanged=false;
    if(!b){depthOrigin=depthTwin=depthResetOrigin=depthTwinReset=null;}
    if(b&&!bound){armatureControl=false;syncProxy();}else if(b&&bound){proxyBone=null;gizmo.setMode('rotate');gizmo.attach(b);}else{proxyBone=null;gizmo.detach();}
    onJointSelect(b,{bound});refreshFields();return b;
  }
  function human(){const by={};for(const j of fitHuman(pointsOf(model)))by[j.name]=joint(j.name,by[j.parent]||null,new THREE.Vector3(...j.p));}
  function animal(){
    const alongX=size.x>=size.z,longAxis=alongX?getLocalAxis('x'):getLocalAxis('z'),sideAxis=alongX?getLocalAxis('z'):getLocalAxis('x'),up=getLocalAxis('y');if(model.userData.faceLeft)longAxis.negate();
    const length=Math.max(size.x,size.z)*.46,wide=Math.max(.08,Math.min(size.x,size.z)*.34),P=(l,y,w=0)=>mid.clone().addScaledVector(longAxis,l*length).addScaledVector(up,(y-.5)*size.y).addScaledVector(sideAxis,w*wide);
    const hips=joint('Hips',null,P(-.13,.49)),spine=joint('Spine',hips,P(-.02,.52)),chest=joint('Chest',spine,P(.14,.54)),neck=joint('Neck',chest,P(.31,.59));joint('Head',neck,P(.43,.62));const t=joint('Tail1',hips,P(-.31,.51));joint('Tail2',t,P(-.48,.47));
    for(const [front,k] of [[false,-.25],[true,.20]])for(const [side,label] of [[-1,'Right'],[1,'Left']]){const root=joint((front?'Front':'Rear')+label+'Hip',front?chest:hips,P(k,.47,side*.2)),knee=joint((front?'Front':'Rear')+label+'Knee',root,P(k+(front?-.015:.055),.25,side*.28)),ankle=joint((front?'Front':'Rear')+label+'Ankle',knee,P(k+(front?-.015:.055),.075,side*.29));joint((front?'Front':'Rear')+label+'Paw',ankle,P(k+(front?.045:.105),.045,side*.30));}
  }
  function bird(){
    const wingsX=size.x>=size.z,wingAxis=wingsX?getLocalAxis('x'):getLocalAxis('z'),bodyAxis=wingsX?getLocalAxis('z'):getLocalAxis('x'),up=getLocalAxis('y'),span=Math.max(size.x,size.z)*.47,body=Math.max(.08,Math.min(size.x,size.z)*.36),P=(b,y,w=0)=>mid.clone().addScaledVector(bodyAxis,b*body).addScaledVector(up,(y-.5)*size.y).addScaledVector(wingAxis,w*span);
    const hips=joint('Hips',null,P(-.12,.43)),spine=joint('Spine',hips,P(0,.52)),chest=joint('Chest',spine,P(.16,.58)),neck=joint('Neck',chest,P(.34,.72));joint('Head',neck,P(.43,.89));const t=joint('Tail1',hips,P(-.28,.38));joint('Tail2',t,P(-.45,.34));
    for(const [name,sign] of [['Left',1],['Right',-1]]){let p=chest;[.14,.30,.43,.49].forEach((w,i)=>p=joint(name+'Wing'+(i+1),p,P(.10+i*.025,.60,sign*w)));const l=joint(name+'Leg',hips,P(0,.24,sign*.10)),f=joint(name+'Foot',l,P(.03,.055,sign*.12));joint(name+'Talons',f,P(.08,.025,sign*.12));}
  }
  function spider(){
    const x=getLocalAxis('x'),z=getLocalAxis('z'),up=getLocalAxis('y'),span=Math.max(size.x,size.z)*.44,hips=joint('Hips',null,mid.clone().addScaledVector(up,-size.y*.02)),chest=joint('Chest',hips,mid.clone().addScaledVector(up,size.y*.10));joint('Head',chest,mid.clone().addScaledVector(up,size.y*.22));
    for(const [label,axis,sign] of [['Left',x,1],['Right',x,-1],['Front',z,1],['Rear',z,-1]]){const cross=axis===x?z:x;for(let i=0;i<2;i++){const offset=(i===0?-.12:.12)*span,rp=mid.clone().addScaledVector(up,-size.y*.01).addScaledVector(axis,sign*span*.08).addScaledVector(cross,offset),root=joint(label+'Leg'+(i+1)+'Base',chest,rp),kp=rp.clone().addScaledVector(axis,sign*span*.30).addScaledVector(up,-size.y*.08),k=joint(label+'Leg'+(i+1)+'Knee',root,kp),ap=kp.clone().addScaledVector(axis,sign*span*.27).addScaledVector(up,-size.y*.13),a=joint(label+'Leg'+(i+1)+'Ankle',k,ap);joint(label+'Leg'+(i+1)+'Foot',a,ap.clone().addScaledVector(axis,sign*span*.10));}}
  }
  function serpent(){const alongX=size.x>=size.z,axis=alongX?getLocalAxis('x'):getLocalAxis('z'),side=alongX?getLocalAxis('z'):getLocalAxis('x'),up=getLocalAxis('y'),len=Math.max(size.x,size.z)*.46,base=mid.clone().addScaledVector(up,-size.y*.02);let p=null;for(let i=0;i<12;i++){const t=-1+i/11*2,curve=Math.sin(t*Math.PI)*Math.min(size.x,size.z)*.08;p=joint('Body'+(i+1),p,base.clone().addScaledVector(axis,t*len).addScaledVector(side,curve));}const n=joint('Neck',p,base.clone().addScaledVector(axis,len*1.04).addScaledVector(up,size.y*.04));joint('Head',n,base.clone().addScaledVector(axis,len*1.13).addScaledVector(up,size.y*.06));}
  function creature(){const x=getLocalAxis('x'),y=getLocalAxis('y'),z=getLocalAxis('z'),H=Math.max(size.y,.1),W=Math.max(size.x,.1),P=(a,b,c=0)=>mid.clone().addScaledVector(x,a*W*.42).addScaledVector(y,(b-.5)*H).addScaledVector(z,c*Math.max(size.z,.1)*.35),hips=joint('Hips',null,P(0,.46)),sp=joint('Spine',hips,P(0,.58)),ch=joint('Chest',sp,P(0,.68)),up=joint('UpperChest',ch,P(0,.75)),neck=joint('Neck',up,P(0,.84));joint('Head',neck,P(0,.94));const t=joint('Tail1',hips,P(0,.4,-.35));joint('Tail2',t,P(0,.34,-.49));for(const [n,s] of [['Left',1],['Right',-1]]){const sh=joint(n+'Shoulder',up,P(s*.14,.75)),a=joint(n+'UpperArm',sh,P(s*.29,.70)),e=joint(n+'LowerArm',a,P(s*.40,.66));joint(n+'Hand',e,P(s*.47,.64));const l=joint(n+'UpperLeg',hips,P(s*.09,.30)),k=joint(n+'LowerLeg',l,P(s*.10,.15)),f=joint(n+'Foot',k,P(s*.10,.06,.02));joint(n+'Toes',f,P(s*.10,.04,.12));}}
  const KINDS={human,animal,bird,spider,serpent,creature};
  const clean=n=>{n=n.replace(/[^A-Za-z0-9_-]/g,'')||'bone';let out=n,i=2;while(bones.some(b=>b.name===out))out=n+'_'+i++;return out;};
  const PART={tail:[[0,0,.12],[0,-.03,.24],[0,-.08,.36]],wing:[[.15,.08,.03],[.3,.1,.05],[.46,0,.05]],tentacle:[[.08,-.06,0],[.13,-.14,0],[.17,-.23,0],[.2,-.31,0],[.24,-.37,0]],head:[[0,.07,0],[0,.15,0]],leg:[[.08,-.04,0],[.11,-.2,0],[.13,-.36,0]],arm:[[.1,0,0],[.2,-.03,0],[.3,-.05,0]]};
  function addPart(kind){if(!sel||bound){say('Select a joint first, before Bind.');return;}const from=world(sel),H=Math.max(size.x,size.y),paired=['wing','leg','arm','tentacle'].includes(kind),sides=paired&&mirror&&Math.abs(from.x-mid.x)<.08*size.x?[1,-1]:[from.x<mid.x?-1:1],title=kind[0].toUpperCase()+kind.slice(1),x=getLocalAxis('x'),y=getLocalAxis('y'),z=getLocalAxis('z');for(const s of sides){let p=sel;PART[kind].forEach(([a,b,c],i)=>{const off=x.clone().multiplyScalar(s*a*H).add(y.clone().multiplyScalar(b*H)).add(z.clone().multiplyScalar(-c*H));if(kind==='tail'&&type==='animal')off.set(-c*H*(model.userData.faceLeft?-1:1),b*H,0);p=joint(clean((paired?(s>0?'Left':'Right'):'')+title+(i+1)),p,from.clone().add(off));});}part='all';say(title+' added. Position the new joints.');}
  function relist(){const l=[];if(bones[0])bones[0].traverse(b=>{if(b.isBone)l.push(b);});bones=l;history=[];}
  function reparent(child,parent){let inside=false;child.traverse(o=>{if(o===parent)inside=true;});if(inside||child===bones[0]){say('That bone cannot go there.');return;}parent.attach(child);relist();selectBone(child);say(child.name+' now follows '+parent.name+'.');}
  function place(list){bones.forEach((b,i)=>{if(!b.parent)return;b.parent.updateWorldMatrix(true,false);b.position.copy(b.parent.worldToLocal(list[i].clone()));b.updateWorldMatrix(false,true);});}
  const key=()=>'rig6-'+type;
  function store(){try{localStorage.setItem(key(),JSON.stringify(snap().map(v=>[(v.x-mid.x)/(size.x||1),(v.y-box.min.y)/(size.y||1),v.z-mid.z])));}catch{}}
  function clearMarkers(){landmarkGroup.clear();}
  function clear(){if(!bound&&armature)scene.remove(armature);if(!bound&&bones[0]&&!armature)scene.remove(bones[0]);if(helper)scene.remove(helper);dots.clear();boneShapes.clear();boneVisuals.clear();dotByBone.clear();clearMarkers();gizmo.detach();model=sel=helper=armature=null;bones=[];history=[];bound=false;proxyBone=null;armatureControl=false;marking=false;markPoints=[];handMarks.clear();depthOrigin=depthTwin=depthResetOrigin=depthTwinReset=depthBefore=null;onJointSelect(null,{bound:false});refreshFields();updateHandStatus();}
  function resetArmature(){if(!model||!armature||bound)return;armature.position.copy(mid);armature.quaternion.identity();armature.scale.set(1,1,1);armature.updateMatrixWorld(true);say('Armature aligned to the character centre.');}
  function start(kind,targetOverride=null){const selected=targetOverride||getPicked(),m=selected&&meshesOf(selected).length?selected:(model&&!bound?model:null);if(!m||!meshesOf(m).length){say('Tap a model to select it first.');return;}if(meshesOf(m).some(o=>o.isSkinnedMesh)){say('This model already has a rig. Use Inspect to see it.');return;}clear();model=m;type=KINDS[kind]?kind:'human';m.updateWorldMatrix(true,true);box=new THREE.Box3().setFromObject(m);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());armature=new THREE.Group();armature.name='Armature';armature.position.copy(mid);armature.userData.isArmature=true;scene.add(armature);KINDS[type]();try{const saved=JSON.parse(localStorage.getItem(key()));if(saved?.length===bones.length)place(saved.map(([x,y,z])=>at([x,y],z)));}catch{}helper=new THREE.SkeletonHelper(armature);scene.add(helper);refreshDisplay();say('Armature created inside the character. Fit and adjust it, then mark the hands before Bind.');}

  // Rebuild a bound character as editable, deformed mesh geometry without losing its visible pose/materials.
  function rebuildRigFromMesh(){
    const target=model||(getPicked()&&meshesOf(getPicked()).length?getPicked():null);
    if(!target){say('Select a character first.');return;}
    const allMeshes=meshesOf(target);
    if(!allMeshes.length){say('No mesh geometry was found on this character.');return;}
    if(!allMeshes.some(m=>m.isSkinnedMesh)){
      start(type||'human',target);pick(target);
      say('Fresh editable armature created on the existing mesh. Inspect it before Bind.');
      return;
    }
    if(!confirm('Rebuild this skeleton? The visible character mesh and materials will be kept, but the existing bones and skin weights will be replaced. Save a project backup first.'))return;
    target.updateWorldMatrix(true,true);
    const editable=new THREE.Group();editable.name='EditableCharacterMesh';
    const preservedAnimations=clips?.get?.(target)||target.animations||[];
    let converted=0;
    for(const old of allMeshes){
      if(!old.geometry?.attributes?.position)continue;
      old.updateWorldMatrix(true,false);
      const geometry=old.geometry.clone(),position=geometry.attributes.position;
      const baked=new Float32Array(position.count*3),vertex=new THREE.Vector3();
      if(old.isSkinnedMesh&&typeof old.getVertexPosition==='function'){
        old.skeleton?.update();
        for(let i=0;i<position.count;i++){
          old.getVertexPosition(i,vertex);vertex.applyMatrix4(old.matrixWorld);
          baked[i*3]=vertex.x;baked[i*3+1]=vertex.y;baked[i*3+2]=vertex.z;
        }
      }else{
        for(let i=0;i<position.count;i++){
          vertex.fromBufferAttribute(position,i).applyMatrix4(old.matrixWorld);
          baked[i*3]=vertex.x;baked[i*3+1]=vertex.y;baked[i*3+2]=vertex.z;
        }
      }
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(baked,3));
      geometry.deleteAttribute('skinIndex');geometry.deleteAttribute('skinWeight');
      geometry.morphAttributes={};geometry.morphTargetsRelative=false;
      geometry.computeBoundingBox();geometry.computeVertexNormals();
      const mesh=new THREE.Mesh(geometry,old.material);
      mesh.name=old.name||'Body';mesh.frustumCulled=false;
      mesh.castShadow=old.castShadow;mesh.receiveShadow=old.receiveShadow;
      mesh.renderOrder=old.renderOrder;mesh.visible=old.visible;
      editable.add(mesh);converted++;
    }
    if(!converted){say('No usable character mesh could be recovered.');return;}
    editable.animations=preservedAnimations;
    parts.remove(target);
    clear();
    parts.add(editable);parts.updateMatrixWorld(true);
    if(clips?.set)clips.set(editable,preservedAnimations);
    pick(editable);
    start(type||'human',editable);
    say('Character mesh recovered. A new editable skeleton is ready. Inspect it before Bind.');
  }

  // Stage 1 mobile Rigging Studio controls are injected into the existing Rig drawer.
  function buildStudioUI(){
    const drawer=document.querySelector('#tr');if(!drawer||document.querySelector('#rigStage1Tools'))return;
    const panel=document.createElement('div');panel.id='rigStage1Tools';panel.className='guide';const version=document.querySelector('header small');if(version)version.textContent='v24';
    panel.innerHTML=`
      <details open><summary>Armature workspace</summary>
        <div class="row" style="margin-top:8px"><button type="button" id="rigFrame">Frame character</button><button type="button" id="rigFit">Fit armature</button><button type="button" id="rigResetArm">Reset armature</button></div>
        <div class="row"><button type="button" data-arm-mode="translate">Move entire armature</button><button type="button" data-arm-mode="rotate">Rotate armature</button><button type="button" data-arm-mode="scale">Scale armature</button><button type="button" id="rigDoneArm">Finish armature edit</button></div>
        <p class="small-note">The skeleton is grouped as an editable armature. Use the gizmo to position or resize the whole skeleton inside the character before binding.</p>
      </details>
      <details><summary>Rebuild / edit an already-bound character</summary>
        <div class="row" style="margin-top:8px"><button type="button" id="rigRebuildMesh" class="on">Rebuild skeleton from mesh</button></div>
        <p class="small-note">Keeps the visible character mesh and materials, but replaces the old bones and weights. Save a project backup first. The recovered mesh is returned to an unbound editable state.</p>
      </details>
      <details open><summary>Hand isolation & landmark rigging</summary>
        <div class="row" style="margin-top:8px"><label>Side <select id="handRigSide"><option value="Left">Left hand</option><option value="Right">Right hand</option></select></label><label>Finger <select id="handRigFinger"><option>Thumb</option><option>Index</option><option>Middle</option><option>Ring</option><option>Little</option></select></label></div>
        <div class="row"><button type="button" id="handRigFocus">Focus hand</button><button type="button" id="handRigStart" class="on">Start landmarking</button><button type="button" id="handRigStop">Stop marking</button></div>
        <div id="handRigStatus" class="small-note">Choose a hand and finger, focus the hand, then mark MCP, PIP, DIP and fingertip on the mesh.</div>
        <div class="row"><button type="button" id="handRigUndo">Undo last mark</button><button type="button" id="handRigClearFinger">Clear this finger</button><button type="button" id="handRigClearAll">Clear all marks</button></div>
        <div class="row"><button type="button" id="handRigGenerate" class="on">Generate marked finger bones</button><button type="button" id="handRigAll">Generate all marked fingers</button></div>
        <p class="small-note">Mark four points in order: finger base (MCP), middle knuckle (PIP), last knuckle (DIP), then fingertip. Repeat for each finger. Points are placed on the selected mesh surface and used to fit the finger chain.</p>
      </details>
      <details><summary>Weight correction & rig checks</summary>
        <div class="row" style="margin-top:8px"><button type="button" id="rigNormalize">Normalize weights</button><button type="button" id="rigSmoothWeights">Smooth weights</button><button type="button" id="rigValidate">Validate rig</button></div>
        <div class="small-note" id="rigValidationStatus">Bind the rig first. Automatic weights are normalized during binding; these tools help correct and inspect them afterwards.</div>
      </details>`;
    const scan=document.querySelector('#scanAnatomy')?.closest('.guide');if(scan)scan.after(panel);else drawer.append(panel);
    panel.querySelectorAll('[data-arm-mode]').forEach(b=>b.addEventListener('click',()=>armatureGizmo(b.dataset.armMode)));
    panel.querySelector('#rigFrame').onclick=()=>frameModel();panel.querySelector('#rigFit').onclick=()=>fitArmature();panel.querySelector('#rigResetArm').onclick=()=>resetArmature();panel.querySelector('#rigDoneArm').onclick=()=>{armatureControl=false;syncProxy();say('Armature editing finished.');};
    panel.querySelector('#rigRebuildMesh').onclick=rebuildRigFromMesh;
    const side=panel.querySelector('#handRigSide'),finger=panel.querySelector('#handRigFinger');side.onchange=()=>{markSide=side.value;updateHandStatus();};finger.onchange=()=>{markFinger=finger.value;markPoints=[];marking=false;updateHandStatus();};
    panel.querySelector('#handRigFocus').onclick=()=>focusHand(side.value);panel.querySelector('#handRigStart').onclick=()=>startHandMarking(side.value,finger.value);panel.querySelector('#handRigStop').onclick=()=>{marking=false;updateHandStatus();say('Hand landmark mode stopped.');};
    panel.querySelector('#handRigUndo').onclick=undoHandMark;panel.querySelector('#handRigClearFinger').onclick=clearCurrentFinger;panel.querySelector('#handRigClearAll').onclick=clearAllMarks;
    panel.querySelector('#handRigGenerate').onclick=()=>generateFinger(side.value,finger.value);panel.querySelector('#handRigAll').onclick=()=>generateMarked(side.value);
    panel.querySelector('#rigNormalize').onclick=normalizeWeights;panel.querySelector('#rigSmoothWeights').onclick=()=>smoothWeights();panel.querySelector('#rigValidate').onclick=validateRig;
    updateHandStatus();
  }
  function updateHandStatus(){const status=document.querySelector('#handRigStatus');if(!status)return;const key=markSide+':'+markFinger,pts=handMarks.get(key)||markPoints;status.textContent=marking?`Mark ${STEPS[markPoints.length]||'Complete'} on the ${markSide} ${markFinger} finger (${markPoints.length}/4). Tap the character mesh.`:`${key}: ${pts.length}/4 landmarks saved. Select a finger, focus it, then start landmarking.`;}
  function startHandMarking(side,finger){if(!model||bound){say('Create an unbound rig before marking finger landmarks.');return;}markSide=side;markFinger=finger;const key=side+':'+finger;handMarks.delete(key);for(const d of [...landmarkGroup.children])if(d.userData.markKey===key)landmarkGroup.remove(d);markPoints=[];marking=true;armatureControl=false;gizmo.detach();updateHandStatus();say(`Hand landmarking: tap ${STEPS[0]} on the ${side} ${finger}.`);}
  function addLandmarkFromEvent(e){if(!marking||!model||bound||!e.isPrimary)return false;const r=view.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);model.updateWorldMatrix(true,true);const hits=ray.intersectObjects(meshesOf(model),false);if(!hits.length){say('Tap directly on the visible hand mesh to place this landmark.');return true;}const h=hits[0],p=h.point.clone();if(h.face){const n=h.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(h.object.matrixWorld));p.addScaledVector(n,-safeSize()*.0015);}markPoints.push(p);const dot=new THREE.Mesh(markGeo,markerMat);dot.position.copy(p);dot.userData.markKey=markSide+':'+markFinger;dot.renderOrder=20;landmarkGroup.add(dot);if(markPoints.length===4){handMarks.set(markSide+':'+markFinger,markPoints.map(v=>v.clone()));markPoints=[];marking=false;say(`${markSide} ${markFinger}: four landmarks saved. Generate the finger bones or mark another finger.`);}else say(`${markSide} ${markFinger}: ${STEPS[markPoints.length]} marked. Next: ${STEPS[markPoints.length]}.`);updateHandStatus();return true;}
  function undoHandMark(){const key=markSide+':'+markFinger,stored=handMarks.get(key);if(marking&&markPoints.length){markPoints.pop();}else if(stored?.length){stored.pop();markPoints=stored.map(p=>p.clone());if(!stored.length)handMarks.delete(key);marking=true;}const markers=landmarkGroup.children.filter(d=>d.userData.markKey===key);const last=markers.at(-1);if(last)landmarkGroup.remove(last);updateHandStatus();}
  function clearCurrentFinger(){const key=markSide+':'+markFinger;handMarks.delete(key);markPoints=[];marking=false;for(const d of [...landmarkGroup.children])if(d.userData.markKey===key)landmarkGroup.remove(d);updateHandStatus();}
  function clearAllMarks(){handMarks.clear();markPoints=[];marking=false;clearMarkers();updateHandStatus();say('All hand landmarks cleared. Existing bones were not changed.');}
  function focusHand(side){if(!model||!bones.length){say('Create a Human rig before focusing a hand.');return;}part=side==='Left'?'lhand':'rhand';const selected=bones.filter(b=>b.name.startsWith(side)&&/(Hand|Thumb|Index|Middle|Ring|Little)/.test(b.name));if(!selected.length){say('No '+side.toLowerCase()+' hand bones found. Start a Human rig first.');return;}const b=new THREE.Box3();selected.forEach(j=>b.expandByPoint(world(j)));const c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3()),radius=Math.max(s.x,s.y,s.z,.025)*2.5;const dir=camera.position.clone().sub(orbit.target).normalize();orbit.target.copy(c);camera.position.copy(c).add(dir.multiplyScalar(Math.max(radius,.12)));orbit.update();say(`${side} hand focused. Mark the finger joints on the mesh.`);}
  function ensureFingerBones(side,finger,points){const hand=bones.find(b=>b.name===side+'Hand')||bones.find(b=>b.name===side+'LowerArm');if(!hand)throw new Error(`${side} hand/wrist bone is missing. Create a Human rig first.`);const names=[1,2,3].map(n=>side+finger+n);let parent=hand;const out=[];for(let i=0;i<3;i++){let b=bones.find(x=>x.name===names[i]);if(!b){b=joint(names[i],parent,points[i]);}else{if(b.parent!==parent){if(parent)parent.add(b);}move(b,points[i]);}parent=b;out.push(b);}out[2].userData.rigEndLocal=out[2].worldToLocal(points[3].clone());return out;}
  function generateFinger(side,finger){const pts=handMarks.get(side+':'+finger);if(!pts||pts.length!==4){say(`Mark all four landmarks for ${side} ${finger} first.`);return false;}const existed=[1,2,3].every(n=>bones.some(b=>b.name===side+finger+n)),before=existed?snap():null;try{const chain=ensureFingerBones(side,finger,pts);pts.slice(0,3).forEach((p,i)=>move(chain[i],p));chain[2].userData.rigEndLocal=chain[2].worldToLocal(pts[3].clone());if(before)history.push(before);store();refreshDisplay();say(`${side} ${finger}: finger bones generated from your four landmarks.`);return true;}catch(e){say(e.message);return false;}}
  function generateMarked(side){const done=FINGERS.filter(f=>handMarks.get(side+':'+f)?.length===4);if(!done.length){say(`No complete ${side} hand landmarks yet.`);return;}for(const f of done)generateFinger(side,f);say(`${side} hand: generated ${done.length} marked finger chains. Inspect them before Bind.`);}
  function armatureGizmo(mode){if(!armature||bound){say('Create an unbound rig first.');return;}armatureControl=true;proxyBone=null;gizmo.detach();gizmo.setMode(mode);gizmo.setSpace('local');gizmo.setSize(1.05);gizmo.attach(armature);say(`Armature ${mode} controls active. Adjust the complete skeleton inside the character.`);}
  function frameModel(){if(!model){say('Select a character first.');return;}model.updateWorldMatrix(true,true);const b=new THREE.Box3().setFromObject(model),c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3()),radius=Math.max(s.x,s.y,s.z,.1)*.5,dir=camera.position.clone().sub(orbit.target).normalize();const distance=radius/Math.sin(THREE.MathUtils.degToRad(camera.fov*.5))*1.22;orbit.target.copy(c);camera.position.copy(c).add(dir.multiplyScalar(Math.max(distance,.25)));camera.near=Math.max(.005,distance/1000);camera.far=Math.max(200,distance*20);camera.updateProjectionMatrix();orbit.update();say('Character framed in the viewport.');}
  function fitArmature(){if(!armature||!bones.length||bound){say('Create an unbound armature first.');return;}armature.position.copy(mid);armature.quaternion.identity();armature.scale.set(1,1,1);armature.updateMatrixWorld(true);const b=new THREE.Box3();bones.forEach(j=>b.expandByPoint(world(j)));const h=b.getSize(new THREE.Vector3()).y;if(h<1e-5){say('Could not measure the skeleton.');return;}const factor=size.y/h;armature.scale.setScalar(THREE.MathUtils.clamp(factor,.25,4));armature.updateMatrixWorld(true);say(`Armature fitted to character height (${factor.toFixed(2)}×). Use Move/Rotate/Scale for final alignment.`);}

  // Existing anatomy scan remains available; it creates an editable starting armature.
  function installScan(){const button=document.querySelector('#scanAnatomy'),status=document.querySelector('#anatomyStatus');if(!button)return;button.addEventListener('click',()=>{const chosen=getPicked(),target=chosen&&meshesOf(chosen).length?chosen:(model&&!bound?model:null);if(!target){if(status)status.textContent='Select an unrigged 3D model first.';say('Select an unrigged 3D model first.');return;}button.disabled=true;try{const report=scanAnatomy(target),select=document.querySelector('#rig');if(select)select.value=report.type;start(report.type,target);if(model!==target||!bones.length)throw new Error('The detected rig could not be created.');if(status)status.textContent=`${report.label} suggested (${report.confidence}% shape-match score). ${report.reason} ${report.appendages}. ${report.warning}`;say(`Mesh scan complete: ${report.label} starting armature created. Inspect and adjust before Bind.`);}catch(e){if(status)status.textContent=e.message;say('Anatomy scan: '+e.message);}finally{button.disabled=false;}});}
  function shown(){const re=PARTS[part]||PARTS.all;return bones.filter(b=>re.test(b.name));}
  function look(side){const b=new THREE.Box3();if(bones.length)shown().forEach(j=>b.expandByPoint(world(j)));else if(getPicked())b.setFromObject(getPicked());if(b.isEmpty())return;const c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3()),r=Math.max(s.x*1.8,s.y*1.2,.25)*1.1+.2,dir=camera.position.clone().sub(orbit.target).normalize();orbit.target.copy(c);camera.position.copy(c).add(side?new THREE.Vector3(r,0,0):dir.multiplyScalar(r));orbit.update();}
  function reparent(child,parent){let inside=false;child.traverse(o=>{if(o===parent)inside=true;});if(inside||child===bones[0]){say('That bone cannot be parented there.');return;}parent.attach(child);relist();selectBone(child);say(child.name+' now follows '+parent.name+'.');}
  function near(e){const r=view.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);let surface=Infinity;if(!xray&&model){model.updateWorldMatrix(true,true);const h=ray.intersectObjects(meshesOf(model),false);if(h.length)surface=h[0].distance;}if(display==='octahedral'){const hits=ray.intersectObjects(boneShapes.children,false),h=hits.find(v=>xray||v.distance<=surface+Math.max(.02,safeSize()*.01));if(h)return h.object.userData.bone;}let best=null,screenBest=34,depthBest=Infinity;for(const b of shown()){const p=world(b),v=p.clone().project(camera);if(v.z< -1||v.z>1)continue;const d=Math.hypot((v.x+1)/2*r.width+r.left-e.clientX,(1-v.y)/2*r.height+r.top-e.clientY),along=p.clone().sub(ray.ray.origin).dot(ray.ray.direction);if(d>34||along<0||(!xray&&along>surface+Math.max(.02,safeSize()*.012)))continue;if(d<screenBest-.5||(Math.abs(d-screenBest)<=.5&&along<depthBest)){best=b;screenBest=d;depthBest=along;}}return best;}
  const aim=e=>{const r=view.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);return ray.ray.intersectPlane(plane,hit);};
  view.addEventListener('pointerdown',e=>{if(addLandmarkFromEvent(e)){e.preventDefault();e.stopImmediatePropagation();}},true);
  view.addEventListener('pointerdown',e=>{if(!model||bound||!e.isPrimary||armatureControl)return;const b=near(e);if(!b)return;if(pending){reparent(pending,b);pending=null;selectBone(b);return;}selectBone(b);orbit.enabled=false;const normal=camera.getWorldDirection(new THREE.Vector3()).normalize();plane.setFromNormalAndCoplanarPoint(normal,world(b));if(!gizmo.axis&&aim(e)){const t=twinOf(b);drag={b,off:world(b).sub(hit),before:snap(),start:world(b),twin:t,twinStart:t?world(t):null};}},true);
  addEventListener('pointermove',e=>{if(!drag||!e.isPrimary||!aim(e))return;const pos=hit.clone().add(drag.off);move(drag.b,pos);const other=drag.b.name.replace(/^(Left|Right)/,m=>m==='Left'?'Right':'Left'),twin=mirror&&type!=='animal'&&other!==drag.b.name&&bones.find(b=>b.name===other);if(twin){const x=getLocalAxis('x'),delta=pos.clone().sub(drag.start),dx=delta.dot(x),mirrorDelta=delta.clone().addScaledVector(x,-2*dx);move(twin,drag.twinStart.clone().add(mirrorDelta));}if(proxyBone===drag.b){proxy.position.copy(world(drag.b));proxy.updateMatrixWorld(true);}refreshFields();});
  for(const n of ['pointerup','pointercancel'])addEventListener(n,()=>{if(drag){history.push(drag.before);drag=null;store();if(sel){depthOrigin=world(sel);depthResetOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;depthTwinReset=t?{bone:t,pos:world(t)}:null;syncProxy();refreshFields();}}orbit.enabled=true;});
  gizmo.addEventListener('dragging-changed',e=>{if(gizmo.object===armature)return;if(gizmo.object!==proxy||!sel||bound)return;proxyDragging=!!e.value;if(proxyDragging){proxyBefore=snap();proxyStart=world(sel);const t=twinOf(sel);proxyTwinStart=t?{bone:t,pos:world(t)}:null;orbit.enabled=false;}else{orbit.enabled=true;if(proxyBefore){history.push(proxyBefore);if(history.length>50)history.shift();store();}proxyBefore=null;proxyStart=proxyTwinStart=null;if(sel){depthOrigin=world(sel);depthResetOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;depthTwinReset=t?{bone:t,pos:world(t)}:null;refreshFields();syncProxy();}}});
  gizmo.addEventListener('objectChange',()=>{if(gizmo.object!==proxy||!sel||bound||!proxyDragging)return;const target=proxy.getWorldPosition(new THREE.Vector3()),delta=target.clone().sub(proxyStart||world(sel));move(sel,target);if(proxyTwinStart&&mirror){const x=getLocalAxis('x'),dx=delta.dot(x),mirrorDelta=delta.clone().addScaledVector(x,-2*dx);move(proxyTwinStart.bone,proxyTwinStart.pos.clone().add(mirrorDelta));}proxy.position.copy(world(sel));proxy.updateMatrixWorld(true);refreshFields();});
  function setWorldPosition(pos){if(!sel||bound)return;record();const start=world(sel);move(sel,pos);const twin=twinOf(sel);if(twin&&mirror){const delta=pos.clone().sub(start),x=getLocalAxis('x'),dx=delta.dot(x),md=delta.clone().addScaledVector(x,-2*dx);move(twin,world(twin).add(md));}store();depthOrigin=world(sel);depthResetOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;depthTwinReset=t?{bone:t,pos:world(t)}:null;syncProxy();refreshFields();}
  for(const axis of ['x','y','z']){const input=document.querySelector('#joint'+axis.toUpperCase());if(input){input.addEventListener('change',()=>{if(!sel||bound||!Number.isFinite(Number(input.value)))return;const p=world(sel);p[axis]=Number(input.value);setWorldPosition(p);});input.addEventListener('keydown',e=>{if(e.key==='Enter')input.blur();});}}
  function beginDepth(){if(!sel||bound)return;depthBefore=snap();depthChanged=false;}
  function setDepth(value){if(!sel||bound||!depthOrigin)return;if(!depthBefore)beginDepth();const amount=(Number(value)||0)/100*safeSize()*.16,axis=getLocalAxis('z');move(sel,depthOrigin.clone().addScaledVector(axis,amount));if(depthTwin&&mirror)move(depthTwin.bone,depthTwin.pos.clone().addScaledVector(axis,amount));depthChanged=Math.abs(amount)>1e-8;proxy.position.copy(world(sel));proxy.updateMatrixWorld(true);refreshFields();}
  function finishDepth(){if(depthBefore&&depthChanged){history.push(depthBefore);store();}depthBefore=null;depthChanged=false;if(sel){depthOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;}}
  function resetDepth(){if(!sel||bound||!depthResetOrigin)return;record();move(sel,depthResetOrigin);if(depthTwinReset&&mirror)move(depthTwinReset.bone,depthTwinReset.pos);store();depthOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;proxy.position.copy(world(sel));proxy.updateMatrixWorld(true);const slider=document.querySelector('#jointDepth');if(slider)slider.value='0';refreshFields();}
  function toggleXray(){xray=!xray;for(const m of [plain,lit,bonePlain,boneLit]){m.depthTest=!xray;m.needsUpdate=true;}return xray;}
  const displaySelect=document.querySelector('#boneDisplay');if(displaySelect)displaySelect.addEventListener('change',()=>setDisplay(displaySelect.value));

  function normalizeWeights(){if(!bound||!model){say('Bind the rig before correcting weights.');return;}let count=0;model.traverse(o=>{if(!o.isSkinnedMesh)return;const ids=o.geometry.attributes.skinIndex,ws=o.geometry.attributes.skinWeight;if(!ids||!ws)return;const I=ids.array,W=ws.array;for(let i=0;i<ws.count;i++){let sum=0;for(let k=0;k<4;k++){const at=i*4+k;W[at]=Number.isFinite(W[at])?Math.max(0,W[at]):0;I[at]=Math.max(0,Math.min(bones.length-1,I[at]));sum+=W[at];}if(sum<1e-8){I[i*4]=0;W[i*4]=1;for(let k=1;k<4;k++)W[i*4+k]=0;}else for(let k=0;k<4;k++)W[i*4+k]/=sum;count++;}ws.needsUpdate=true;ids.needsUpdate=true;});say(`Normalized skin weights on ${count.toLocaleString()} vertices.`);}
  function smoothWeights(){if(!bound||!model){say('Bind the rig before smoothing weights.');return;}let total=0;model.traverse(m=>{if(!m.isSkinnedMesh)return;const g=m.geometry,P=g.attributes.position,ids=g.attributes.skinIndex,ws=g.attributes.skinWeight,I=g.index;if(!I||P.count>20000)return;const adj=Array.from({length:P.count},()=>new Set());for(let i=0;i<I.count;i+=3){const a=I.getX(i),b=I.getX(i+1),c=I.getX(i+2);adj[a].add(b);adj[a].add(c);adj[b].add(a);adj[b].add(c);adj[c].add(a);adj[c].add(b);}const old=ws.array.slice();for(let i=0;i<P.count;i++){const ns=[...adj[i]];if(!ns.length)continue;for(let k=0;k<4;k++){const v=old[i*4+k],avg=ns.reduce((s,j)=>s+old[j*4+k],0)/ns.length;ws.array[i*4+k]=v*.65+avg*.35;}}for(let i=0;i<P.count;i++){let sum=0;for(let k=0;k<4;k++)sum+=Math.max(0,ws.array[i*4+k]);for(let k=0;k<4;k++)ws.array[i*4+k]=sum>1e-8?Math.max(0,ws.array[i*4+k])/sum:(k===0?1:0);}ws.needsUpdate=true;total+=P.count;});say(total?`Smoothed and normalized weights on ${total.toLocaleString()} vertices.`:'No suitable indexed mesh found, or the mesh exceeds 20,000 vertices for safe mobile smoothing. Use the existing Weight Paint smooth brush.');}
  function validateRig(){if(!model){say('No model is active.');return;}const issues=[];if(!bones.length)issues.push('No bones found');if(bones.length&&!bones.some(b=>b.name==='Hips'||b.name==='Root'))issues.push('No Hips/Root bone');const names=new Set();for(const b of bones){if(names.has(b.name))issues.push('Duplicate bone: '+b.name);names.add(b.name);if(!b.parent)issues.push('Disconnected bone: '+b.name);}let verts=0,bad=0;model.traverse(m=>{if(!m.isSkinnedMesh)return;const w=m.geometry.attributes.skinWeight;if(!w)return;for(let i=0;i<w.count;i++){const s=w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i);if(!Number.isFinite(s)||Math.abs(s-1)>.01)bad++;verts++;}});if(bound&&bad)issues.push(`${bad} vertices have weights that do not sum to 1`);const status=document.querySelector('#rigValidationStatus');const message=issues.length?'Checks found: '+issues.join('; '):`Rig check passed: ${bones.length} bones${bound?`, ${verts.toLocaleString()} weighted vertices`:''}.`;if(status)status.textContent=message;say(message);return {ok:!issues.length,bones:bones.length,vertices:verts,badWeights:bad,issues};}
  function bind(){if(!model||bound||!bones.length||!armature){say('Create an armature before binding.');return;}model.updateWorldMatrix(true,true);bones[0].updateWorldMatrix(true,true);const segs=bones.flatMap((b,i)=>{const a=world(b),kids=b.children.filter(c=>c.isBone),ends=kids.length?kids.map(world):[worldEnd(b)||(b.parent?.isBone?a.clone().multiplyScalar(2).sub(world(b.parent)):a.clone().add(new THREE.Vector3(0,.06,0)))];return ends.map(e=>({i,line:new THREE.Line3(a,e)}));});
    const rigged=new THREE.Group();rigged.name='RiggedCharacter';rigged.userData.rigged=true;const skins=meshesOf(model).map(m=>{const g=m.geometry.clone().applyMatrix4(m.matrixWorld),A=g.attributes.position,v=new THREE.Vector3(),q=new THREE.Vector3(),ids=[],ws=[];for(let n=0;n<A.count;n++){v.fromBufferAttribute(A,n);const best=new Map();for(const s of segs){const d=s.line.closestPointToPoint(v,true,q).distanceToSquared(v);if(!(best.get(s.i)<=d))best.set(s.i,d);}const top=[...best].sort((a,b)=>a[1]-b[1]).slice(0,4),w=top.map(([,d])=>1/(d*d+1e-12)),sum=w.reduce((a,b)=>a+b,0);for(let k=0;k<4;k++){ids.push(top[k]?.[0]||0);ws.push(top[k]?w[k]/sum:0);}}g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ids,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(ws,4));const sk=new THREE.SkinnedMesh(g,m.material);sk.name=m.name||'Body';sk.frustumCulled=false;rigged.add(sk);return sk;});
    parts.remove(model);if(armature){scene.remove(armature);rigged.add(armature);}parts.add(rigged);rigged.updateMatrixWorld(true);const skeleton=new THREE.Skeleton(bones);skins.forEach(k=>k.bind(skeleton));model=rigged;bound=true;marking=false;armatureControl=false;clearMarkers();depthOrigin=depthTwin=depthResetOrigin=depthTwinReset=null;proxyBone=null;gizmo.detach();if(helper)helper.visible=display==='stick';onJointSelect(sel,{bound});refreshFields();refreshDisplay();pick(rigged);say('Rig bound. Automatic weights generated. Test deformation, then use Normalize/Smooth if needed.');}

  buildStudioUI();installScan();
  return {
    start,bind,clear,look,rebuild:rebuildRigFromMesh,owns:o=>o===model,frame:frameModel,frameModel,focus(p){part=p;look();},mirror(){mirror=!mirror;return mirror;},
    undo(){if(!bound&&history.length){place(history.pop());store();if(sel)selectBone(sel);}},
    reset(){if(bound)return;try{localStorage.removeItem(key());}catch{}if(model)start(type);},arms(){const c=bones.find(b=>b.name==='UpperChest');if(!c||bound){say('Start a Human rig first.');return;}const old=bones.filter(b=>/^(Left|Right)(Shoulder|UpperArm|LowerArm|Hand)/.test(b.name));for(const b of old){const copy=joint(b.name+'_extra',c,world(b).add(new THREE.Vector3(0,-.13*size.y,0)));}refreshDisplay();},
    add(){if(!sel||bound){say('Select a joint, then press + Joint.');return;}selectBone(joint('extra'+bones.length,sel,world(sel).add(new THREE.Vector3(.15,0,0))));part='all';refreshDisplay();},
    remove(){if(bound||!sel||sel===bones[0]){say('Select a joint (not the root) before Bind.');return;}const gone=new Set();sel.traverse(b=>gone.add(b));sel.removeFromParent();bones=bones.filter(b=>!gone.has(b));for(const d of [...dots.children])if(gone.has(d.userData.bone))dots.remove(d);for(const d of [...boneShapes.children])if(gone.has(d.userData.bone))boneShapes.remove(d);for(const b of gone){boneVisuals.delete(b);dotByBone.delete(b);}selectBone(null);history=[];},
    rest(){if(bound)bones.forEach(b=>b.quaternion.identity());},addPart,
    aiPlace(found){if(!model||bound){say('Start a Human rig first, before Bind.');return 0;}record();const list=snap(),P=box.getSize(new THREE.Vector3());let n=0;bones.forEach((b,i)=>{const f=found[b.name];if(f){list[i].x=box.min.x+f[0]*P.x;list[i].y=box.max.y-f[1]*P.y;n++;}});place(list);store();if(sel)selectBone(sel);return n;},
    finger(key){const [side,name]=key.split(':');markSide=side;markFinger=name==='All'?'Index':name;chosen=name==='All'?new RegExp('^'+side+'(Thumb|Index|Middle|Ring|Little)'):new RegExp('^'+side+name);part=side==='Left'?'lhand':'rhand';focusHand(side);const b=bones.find(x=>x.name===side+(name==='All'?'Index':name)+'1');if(b)selectBone(b);},
    curl(a){if(!bound){say('Press Bind first, then curl.');return;}for(const b of bones.filter(b=>chosen.test(b.name))){const s=b.name.startsWith('Left')?1:-1;if(/1$/.test(b.name))b.rotation.set(0,0,s*a*.55);if(/2$/.test(b.name))b.rotation.set(0,0,s*a*.8);if(/3$/.test(b.name))b.rotation.set(0,0,s*a*.45);}},
    setParent(){if(!sel||bound){say('Select a bone before Bind.');return;}pending=sel;say('Now select its new parent.');},rename(){if(!sel||bound){say('Select a bone before Bind.');return;}const n=prompt('Bone name',sel.name);if(n&&n!==sel.name){sel.name=clean(n);selectBone(sel);}},
    list(){const depth=b=>b.parent?.isBone?depth(b.parent)+1:0,all=[];if(bones[0])bones[0].traverse(b=>{if(b.isBone)all.push(['· '.repeat(depth(b))+b.name,b]);});return all;},
    choose(b){selectBone(b);part='all';if(bound){gizmo.setMode('rotate');gizmo.attach(b);}},info:()=>({bones,sel,model,bound}),
    state(){if(!model)return null;return {model,type,bound,joints:bound?null:bones.map(b=>[b.name,bones.indexOf(b.parent),world(b).toArray().map(n=>+n.toFixed(5)),worldEnd(b)?.toArray?.()||null])};},
    restore(st){clear();if(!st)return;model=st.model;type=st.type;bound=st.bound;model.updateWorldMatrix(true,true);box=new THREE.Box3().setFromObject(model);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());
      if(bound){let skeleton=null;model.traverse(o=>{if(o.isSkinnedMesh)skeleton??=o.skeleton;});if(!skeleton){model=null;bound=false;return;}bones=skeleton.bones.slice();for(const b of bones)addBoneVisual(b);let root=bones[0];while(root?.parent?.isBone)root=root.parent;armature=root?.parent?.name==='Armature'?root.parent:null;refreshFields();}
      else{armature=new THREE.Group();armature.name='Armature';armature.position.copy(mid);scene.add(armature);for(const [name,p,pos,end] of st.joints){const b=joint(name,bones[p]||null,new THREE.Vector3(...pos));if(end)b.userData.rigEndLocal=b.worldToLocal(new THREE.Vector3(...end));}}
      if(bones[0]){helper=new THREE.SkeletonHelper(armature||bones[0]);scene.add(helper);}refreshDisplay();},
    dotAt(e){const b=near(e);if(b)selectBone(b);return b;},tap(e){const b=near(e);if(bound&&b){selectBone(b);gizmo.setMode('rotate');gizmo.attach(b);return true;}return !!model&&!bound;},
    beginDepth,setDepth,finishDepth,resetDepth,toggleXray,normalizeWeights,smoothWeights,validateRig,
    update(){try{for(const d of dots.children){const b=d.userData.bone;if(!b?.isBone){d.visible=false;continue;}b.getWorldPosition(d.position);d.visible=display==='dots';d.material=b===sel?lit:plain;d.scale.setScalar(Math.min(1.8,camera.position.distanceTo(d.position)*.3));}const up=new THREE.Vector3(0,1,0),fallback=new THREE.Vector3(0,1,0);for(const m of boneShapes.children){const b=m.userData.bone;if(!b?.isBone){m.visible=false;continue;}const start=world(b),child=b.children.find(c=>c.isBone),end=child?world(child):(worldEnd(b)||(()=>{const parent=b.parent?.isBone?world(b.parent):null,dir=parent?start.clone().sub(parent):fallback.clone();return start.clone().add(dir.lengthSq()>.000001?dir.normalize().multiplyScalar(Math.max(size.y*.025,.035)):fallback.clone().multiplyScalar(Math.max(size.y*.025,.035)));})()),dir=end.clone().sub(start),length=Math.max(dir.length(),.005);m.position.copy(start);m.quaternion.setFromUnitVectors(up,dir.normalize());const width=Math.max(safeSize()*.004,Math.min(length*.30,safeSize()*.075));m.scale.set(width,length,width);m.visible=display==='octahedral';m.material=b===sel?boneLit:bonePlain;}if(helper)helper.visible=display==='stick';if(proxyBone&&sel&&proxyBone===sel&&!proxyDragging&&!bound&&!armatureControl){proxy.position.copy(world(sel));model?.getWorldQuaternion(proxy.quaternion);proxy.updateMatrixWorld(true);}}catch(error){console.error('Model Maker rig display update failed:',error);for(const d of dots.children)d.visible=false;for(const m of boneShapes.children)m.visible=false;if(helper)helper.visible=false;}}
  };
}
