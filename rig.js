import * as THREE from 'three';
import {fitHuman} from './fit.js';
import {scanAnatomy} from './anatomy.js';

const PARTS={
  all:/./,head:/Neck|Head/,body:/Hips|Spine|Chest|Neck|Shoulder|Arm|Hand$/,
  lhand:/^Left(Hand|Thumb|Index|Middle|Ring|Little)/,
  rhand:/^Right(Hand|Thumb|Index|Middle|Ring|Little)/,
  legs:/Hips|Leg|Foot/,feet:/Foot|Toes/
};
const meshesOf=o=>{const l=[];o?.traverse(m=>{if(m.isMesh)l.push(m);});return l;};
function pointsOf(o,maxPoints=32000){
  o.updateWorldMatrix(true,true);const out=[],v=new THREE.Vector3(),meshes=meshesOf(o);
  const total=meshes.reduce((n,m)=>n+(m.geometry.attributes.position?.count||0),0);
  const stride=Math.max(1,Math.ceil(total/maxPoints));
  for(const m of meshes){
    const A=m.geometry.attributes.position;if(!A)continue;
    for(let i=0;i<A.count;i+=stride){
      v.fromBufferAttribute(A,i).applyMatrix4(m.matrixWorld);out.push([v.x,v.y,v.z]);
      if(out.length>=maxPoints)break;
    }
    if(out.length>=maxPoints)break;
  }
  return out;
}
function octahedralGeometry(){
  const p=[
    0,0,0,
    .22,.5,0, 0,.5,.22, -.22,.5,0, 0,.5,-.22,
    0,1,0
  ];
  const idx=[0,1,2,0,2,3,0,3,4,0,4,1,5,2,1,5,3,2,5,4,3,5,1,4];
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setIndex(idx);g.computeVertexNormals();return g;
}

export function setupRig({scene,parts,gizmo,say,getPicked,pick,camera,orbit,view,onJointSelect=()=>{}}){
  let model=null,bones=[],helper=null,sel=null,bound=false,type='',part='all',mirror=true,history=[],box,size,mid,drag=null;
  let xray=true,display='octahedral',depthOrigin=null,depthTwin=null,depthResetOrigin=null,depthTwinReset=null,depthBefore=null,depthChanged=false;
  let proxyDragging=false,proxyBefore=null,proxyStart=null,proxyTwinStart=null,proxyBone=null;
  const dots=new THREE.Group(),boneShapes=new THREE.Group(),proxy=new THREE.Object3D();
  dots.name='RigJointPickTargets';boneShapes.name='OctahedralBones';proxy.name='JointMoveProxy';
  scene.add(dots,boneShapes,proxy);
  const geo=new THREE.SphereGeometry(.018,10,8),octGeo=octahedralGeometry();
  const plain=new THREE.MeshBasicMaterial({color:'#ffb43a',depthTest:false,depthWrite:false});
  const lit=new THREE.MeshBasicMaterial({color:'#fff4dc',depthTest:false,depthWrite:false});
  const bonePlain=new THREE.MeshStandardMaterial({color:'#d69a43',roughness:.48,metalness:.12,side:THREE.DoubleSide,depthTest:false,depthWrite:false});
  const boneLit=new THREE.MeshStandardMaterial({color:'#fff0c7',emissive:'#9b5915',emissiveIntensity:.35,roughness:.38,side:THREE.DoubleSide,depthTest:false,depthWrite:false});
  const boneVisuals=new Map(),dotByBone=new Map();
  const at=([x,y],z=0)=>new THREE.Vector3(mid.x+x*size.x,box.min.y+y*size.y,mid.z+z);
  const world=b=>b.getWorldPosition(new THREE.Vector3());
  const safeSize=()=>Math.max(size?.x||0,size?.y||0,size?.z||0,.001);
  const twinOf=b=>{
    if(!b||!mirror)return null;
    const n=b.name.replace(/^(Left|Right)/,m=>m==='Left'?'Right':'Left');
    return n!==b.name?bones.find(q=>q!==b&&q.name===n)||null:null;
  };
  function syncPositionFields(){
    const name=document.querySelector('#jointSelectedName');
    const fields={x:document.querySelector('#jointX'),y:document.querySelector('#jointY'),z:document.querySelector('#jointZ')};
    if(name)name.textContent=sel?sel.name:'None';
    if(sel){
      const p=world(sel);
      for(const axis of ['x','y','z'])if(fields[axis])fields[axis].value=p[axis].toFixed(4);
    }else for(const input of Object.values(fields))if(input)input.value='';
    const disabled=!sel||bound;
    for(const input of Object.values(fields))if(input)input.disabled=disabled;
    const slider=document.querySelector('#jointDepth'),reset=document.querySelector('#resetJointDepth');
    if(slider)slider.disabled=disabled;
    if(reset)reset.disabled=disabled;
  }
  function getLocalAxis(axis){
    const q=new THREE.Quaternion();
    if(model)model.getWorldQuaternion(q);
    else q.identity();
    const v=axis==='x'?new THREE.Vector3(1,0,0):axis==='y'?new THREE.Vector3(0,1,0):new THREE.Vector3(0,0,1);
    return v.applyQuaternion(q).normalize();
  }
  function move(b,pos){
    if(!b?.parent)return;
    const kids=b.children.filter(c=>c.isBone),keep=kids.map(world);
    b.parent.updateWorldMatrix(true,false);
    b.position.copy(b.parent.worldToLocal(pos.clone()));b.updateWorldMatrix(true,false);
    kids.forEach((c,i)=>{c.position.copy(b.worldToLocal(keep[i]));c.updateWorldMatrix(false,true);});
  }
  function syncProxy(){
    if(!sel||bound){gizmo.detach();proxyBone=null;return;}
    proxyBone=sel;proxy.position.copy(world(sel));
    model?.getWorldQuaternion(proxy.quaternion);
    proxy.scale.set(1,1,1);proxy.updateMatrixWorld(true);
    gizmo.setMode('translate');gizmo.setSpace('local');gizmo.setSize(.9);gizmo.attach(proxy);
  }
  function selectBone(b){
    sel=b;
    depthOrigin=b?world(b):null;depthResetOrigin=b?world(b):null;
    const t=twinOf(b);depthTwin=t?{bone:t,pos:world(t)}:null;depthTwinReset=t?{bone:t,pos:world(t)}:null;
    depthBefore=null;depthChanged=false;
    if(!b){depthOrigin=depthTwin=depthResetOrigin=depthTwinReset=null;}
    if(b&&!bound)syncProxy();
    else if(b&&bound){proxyBone=null;gizmo.setMode('rotate');gizmo.attach(b);}
    else{proxyBone=null;gizmo.detach();}
    onJointSelect(b,{bound});syncPositionFields();
    return b;
  }
  function addBoneVisual(b){
    const dot=new THREE.Mesh(geo,plain);dot.userData.bone=b;dot.renderOrder=10;dots.add(dot);dotByBone.set(b,dot);
    const shape=new THREE.Mesh(octGeo,bonePlain);shape.userData.bone=b;shape.renderOrder=8;boneShapes.add(shape);boneVisuals.set(b,shape);
  }
  function joint(name,parent,pos){
    const b=new THREE.Bone();b.name=name;
    if(parent){parent.updateWorldMatrix(true,false);b.position.copy(parent.worldToLocal(pos.clone()));parent.add(b);}
    else{b.position.copy(pos);scene.add(b);}
    bones.push(b);addBoneVisual(b);return b;
  }
  const chain=(names,parent,pts)=>pts.reduce((p,pt,i)=>joint(names[i]||names[0]+i,p,at(pt)),parent);
  function arms(chest){
    const src=bones.filter(b=>/^(Left|Right)(Shoulder|UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)\d?$/.test(b.name)),made=new Map();
    for(const b of src)made.set(b,joint(b.name+'_2',made.get(b.parent)||chest,world(b).add(new THREE.Vector3(0,-.13*size.y,0))));
  }
  function human(){
    const by={};for(const j of fitHuman(pointsOf(model)))by[j.name]=joint(j.name,by[j.parent]||null,new THREE.Vector3(...j.p));
  }
  function animal(){
    // Fit a four-legged body along its longest horizontal axis instead of assuming X is forward.
    const alongX=size.x>=size.z,longAxis=alongX?getLocalAxis('x'):getLocalAxis('z');
    const sideAxis=alongX?getLocalAxis('z'):getLocalAxis('x'),up=getLocalAxis('y');
    if(model.userData.faceLeft)longAxis.negate();
    const length=Math.max(size.x,size.z)*.46,wide=Math.max(.08,Math.min(size.x,size.z)*.34);
    const P=(l,y,w=0)=>mid.clone().addScaledVector(longAxis,l*length).addScaledVector(up,(y-.5)*size.y).addScaledVector(sideAxis,w*wide);
    const hips=joint('Hips',null,P(-.13,.49)),spine=joint('Spine',hips,P(-.02,.52)),chest=joint('Chest',spine,P(.14,.54));
    const neck=joint('Neck',chest,P(.31,.59)),head=joint('Head',neck,P(.43,.62));
    const tail1=joint('Tail1',hips,P(-.31,.51)),tail2=joint('Tail2',tail1,P(-.48,.47));
    for(const [front,t] of [[false,-.25],[true,.20]])for(const [side,label] of [[-1,'Right'],[1,'Left']]){
      const root=joint((front?'Front':'Rear')+label+'Hip',front?chest:hips,P(t,.47,side*.2));
      const knee=joint((front?'Front':'Rear')+label+'Knee',root,P(t+(front?-.015:.055),.25,side*.28));
      const ankle=joint((front?'Front':'Rear')+label+'Ankle',knee,P(t+(front?-.015:.055),.075,side*.29));
      joint((front?'Front':'Rear')+label+'Paw',ankle,P(t+(front?.045:.105),.045,side*.30));
    }
  }
  function bird(){
    // Wings extend along the wider horizontal axis; the body follows the other axis.
    const wingsX=size.x>=size.z,wingAxis=wingsX?getLocalAxis('x'):getLocalAxis('z');
    const bodyAxis=wingsX?getLocalAxis('z'):getLocalAxis('x'),up=getLocalAxis('y');
    const span=Math.max(size.x,size.z)*.47,body=Math.max(.08,Math.min(size.x,size.z)*.36);
    const P=(b,y,w=0)=>mid.clone().addScaledVector(bodyAxis,b*body).addScaledVector(up,(y-.5)*size.y).addScaledVector(wingAxis,w*span);
    const hips=joint('Hips',null,P(-.12,.43)),spine=joint('Spine',hips,P(0,.52)),chest=joint('Chest',spine,P(.16,.58));
    const neck=joint('Neck',chest,P(.34,.72)),head=joint('Head',neck,P(.43,.89));
    const tail1=joint('Tail1',hips,P(-.28,.38)),tail2=joint('Tail2',tail1,P(-.45,.34));
    for(const [name,sign] of [['Left',1],['Right',-1]]){
      let parent=chest;
      [.14,.30,.43,.49].forEach((w,i)=>{parent=joint(name+'Wing'+(i+1),parent,P(.10+i*.025,.60,sign*w));});
      const leg=joint(name+'Leg',hips,P(0,.24,sign*.10));
      const foot=joint(name+'Foot',leg,P(.03,.055,sign*.12));joint(name+'Talons',foot,P(.08,.025,sign*.12));
    }
  }
  function spider(){
    const x=getLocalAxis('x'),z=getLocalAxis('z'),up=getLocalAxis('y'),span=Math.max(size.x,size.z)*.44;
    const hips=joint('Hips',null,mid.clone().addScaledVector(up,-size.y*.02));
    const chest=joint('Chest',hips,mid.clone().addScaledVector(up,size.y*.10));
    joint('Head',chest,mid.clone().addScaledVector(up,size.y*.22));
    const dirs=[['Left',x,1],['Right',x,-1],['Front',z,1],['Rear',z,-1]];
    dirs.forEach(([label,axis,sign])=>{
      const crossAxis=axis===x?z:x;
      for(let i=0;i<2;i++){
        const offset=(i===0?-.12:.12)*span,rootPos=mid.clone().addScaledVector(up,-size.y*.01).addScaledVector(axis,sign*span*.08).addScaledVector(crossAxis,offset);
        const root=joint(label+'Leg'+(i+1)+'Base',chest,rootPos);
        const kneePos=rootPos.clone().addScaledVector(axis,sign*span*.30).addScaledVector(up,-size.y*.08);
        const knee=joint(label+'Leg'+(i+1)+'Knee',root,kneePos);
        const anklePos=kneePos.clone().addScaledVector(axis,sign*span*.27).addScaledVector(up,-size.y*.13);
        const ankle=joint(label+'Leg'+(i+1)+'Ankle',knee,anklePos);
        joint(label+'Leg'+(i+1)+'Foot',ankle,anklePos.clone().addScaledVector(axis,sign*span*.10));
      }
    });
  }
  function serpent(){
    const alongX=size.x>=size.z,axis=alongX?getLocalAxis('x'):getLocalAxis('z'),side=alongX?getLocalAxis('z'):getLocalAxis('x'),up=getLocalAxis('y');
    const length=Math.max(size.x,size.z)*.46,base=mid.clone().addScaledVector(up,-size.y*.02);
    let parent=null;
    for(let i=0;i<12;i++){
      const t=-1+i/11*2,curve=Math.sin(t*Math.PI)*Math.min(size.x,size.z)*.08;
      const p=base.clone().addScaledVector(axis,t*length).addScaledVector(side,curve);
      parent=joint('Body'+(i+1),parent,p);
    }
    const neck=joint('Neck',parent,base.clone().addScaledVector(axis,length*1.04).addScaledVector(up,size.y*.04));
    joint('Head',neck,base.clone().addScaledVector(axis,length*1.13).addScaledVector(up,size.y*.06));
  }
  function creature(){
    // Conservative fallback with a full editable body, paired limbs and a tail.
    const x=getLocalAxis('x'),y=getLocalAxis('y'),z=getLocalAxis('z'),H=Math.max(size.y,.1),W=Math.max(size.x,.1);
    const P=(a,b,c=0)=>mid.clone().addScaledVector(x,a*W*.42).addScaledVector(y,(b-.5)*H).addScaledVector(z,c*Math.max(size.z,.1)*.35);
    const hips=joint('Hips',null,P(0,.46)),spine=joint('Spine',hips,P(0,.58)),chest=joint('Chest',spine,P(0,.68));
    const upper=joint('UpperChest',chest,P(0,.75)),neck=joint('Neck',upper,P(0,.84)),head=joint('Head',neck,P(0,.94));
    const tail=joint('Tail1',hips,P(0,.4,-.35));joint('Tail2',tail,P(0,.34,-.49));
    for(const [name,side] of [['Left',1],['Right',-1]]){
      const shoulder=joint(name+'Shoulder',upper,P(side*.14,.75,0));
      const arm=joint(name+'UpperArm',shoulder,P(side*.29,.70,0));
      const elbow=joint(name+'LowerArm',arm,P(side*.40,.66,0));joint(name+'Hand',elbow,P(side*.47,.64,0));
      const leg=joint(name+'UpperLeg',hips,P(side*.09,.30,0));
      const knee=joint(name+'LowerLeg',leg,P(side*.10,.15,0));
      const foot=joint(name+'Foot',knee,P(side*.10,.06,.02));joint(name+'Toes',foot,P(side*.10,.04,.12));
    }
  }
  const KINDS={human,animal,bird,spider,serpent,creature};
  const snap=()=>bones.map(world);
  const relist=()=>{const l=[];bones[0]?.traverse(b=>{if(b.isBone)l.push(b);});bones=l;history=[];};
  const clean=n=>{n=n.replace(/[^A-Za-z0-9_-]/g,'')||'bone';let out=n,i=2;while(bones.some(b=>b.name===out))out=n+'_'+i++;return out;};
  const PART={
    tail:[[0,0,.12],[0,-.03,.24],[0,-.08,.36]],
    wing:[[.15,.08,.03],[.3,.1,.05],[.46,0,.05]],
    tentacle:[[.08,-.06,0],[.13,-.14,0],[.17,-.23,0],[.2,-.31,0],[.24,-.37,0]],
    head:[[0,.07,0],[0,.15,0]],leg:[[.08,-.04,0],[.11,-.2,0],[.13,-.36,0]],arm:[[.1,0,0],[.2,-.03,0],[.3,-.05,0]]
  };
  function addPart(kind){
    if(!sel||bound){say('Select a joint first, before Bind.');return;}
    const from=world(sel),H=Math.max(size.x,size.y),paired=['wing','leg','arm','tentacle'].includes(kind);
    const sides=paired&&mirror&&Math.abs(from.x-mid.x)<.08*size.x?[1,-1]:[from.x<mid.x?-1:1],Title=kind[0].toUpperCase()+kind.slice(1);
    const xAxis=getLocalAxis('x'),yAxis=getLocalAxis('y'),zAxis=getLocalAxis('z');
    for(const s of sides){
      let p=sel;const name=(paired?(s>0?'Left':'Right'):'')+Title;
      PART[kind].forEach(([x,y,z],i)=>{
        const off=xAxis.multiplyScalar?xAxis.clone().multiplyScalar(s*x*H).add(yAxis.clone().multiplyScalar(y*H)).add(zAxis.clone().multiplyScalar(-z*H)):new THREE.Vector3(s*x*H,y*H,-z*H);
        if(kind==='tail'&&type==='animal')off.set(-z*H*(model.userData.faceLeft?-1:1),y*H,0);
        p=joint(clean(name+(i+1)),p,from.clone().add(off));
      });
    }
    part='all';say(Title+' added. Position the new joints.');
  }
  let pending=null,chosen=null;
  function reparent(child,parent){
    let inside=false;child.traverse(o=>{if(o===parent)inside=true;});
    if(inside||child===bones[0]){say('That bone cannot go there.');return;}
    parent.attach(child);relist();selectBone(child);say(child.name+' now follows '+parent.name+'.');
  }
  function place(list){
    bones.forEach((b,i)=>{
      b.parent.updateWorldMatrix(true,false);b.position.copy(b.parent.worldToLocal(list[i].clone()));b.updateWorldMatrix(false,false);
    });
  }
  const key=()=>'rig5-'+type;
  function store(){
    try{const sx=size.x||1,sy=size.y||1;localStorage.setItem(key(),JSON.stringify(snap().map(v=>[(v.x-mid.x)/sx,(v.y-box.min.y)/sy,v.z-mid.z])));}catch{}
  }
  function clear(){
    if(!bound&&bones[0])scene.remove(bones[0]);
    if(helper)scene.remove(helper);
    dots.clear();boneShapes.clear();boneVisuals.clear();dotByBone.clear();
    gizmo.detach();model=sel=helper=null;bones=[];history=[];bound=false;proxyBone=null;
    depthOrigin=depthTwin=depthResetOrigin=depthTwinReset=depthBefore=null;onJointSelect(null,{bound:false});syncPositionFields();
  }
  function start(kind,targetOverride=null){
    const selected=targetOverride||getPicked();
    const m=selected&&meshesOf(selected).length?selected:(model&&!bound?model:null);
    if(!m||!meshesOf(m).length){say('Tap a model to select it first.');return;}
    if(meshesOf(m).some(o=>o.isSkinnedMesh)){say('This model already has a rig. Use Inspect to see it.');return;}
    clear();model=m;type=kind;m.updateWorldMatrix(true,false);
    box=new THREE.Box3().setFromObject(m);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());
    KINDS[type]();
    try{
      const saved=JSON.parse(localStorage.getItem(key()));
      if(saved?.length===bones.length)place(saved.map(([x,y,z])=>at([x,y],z)));
    }catch{}
    helper=new THREE.SkeletonHelper(bones[0]);scene.add(helper);
    refreshDisplay();say('Rig ready. Select a bone, use XYZ arrows or numeric fields, then Bind.');
  }
  const scanButton=document.querySelector('#scanAnatomy'),scanStatus=document.querySelector('#anatomyStatus');
  if(scanButton)scanButton.addEventListener('click',()=>{
    const selected=getPicked(),target=selected&&meshesOf(selected).length?selected:(model&&!bound?model:null);
    if(!target){const message='Select an unrigged 3D model first.';if(scanStatus)scanStatus.textContent=message;say(message);return;}
    scanButton.disabled=true;if(scanStatus)scanStatus.textContent='Sampling mesh vertices and checking body proportions…';
    try{
      const report=scanAnatomy(target),selector=document.querySelector('#rig');
      if(selector)selector.value=report.type;
      start(report.type,target);
      if(model!==target||!bones.length)throw new Error('The detected rig could not be created for this model.');
      const sizeText=`X ${report.dimensions.x} · Y ${report.dimensions.y} · Z ${report.dimensions.z}`;
      const summary=`${report.label} suggested (${report.confidence}% shape-match score). ${report.reason} ${report.appendages}.`;
      if(scanStatus)scanStatus.textContent=`${summary} Size: ${sizeText}. ${report.warning}`;
      say(`Mesh scan complete: ${report.label} starting rig created. Inspect the joints before Bind.`);
      console.info('Model Maker anatomy scan',report);
    }catch(error){
      const message=error?.message||'The mesh scan failed.';
      if(scanStatus)scanStatus.textContent=message;say('Anatomy scan: '+message);
    }finally{scanButton.disabled=false;}
  });
  function shown(){
    const re=PARTS[part]||PARTS.all;
    return bones.filter(b=>re.test(b.name));
  }
  function look(side){
    const b=new THREE.Box3();
    if(bones.length)shown().forEach(j=>b.expandByPoint(world(j)));
    else if(getPicked())b.setFromObject(getPicked());
    if(b.isEmpty())return;
    const c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3()),r=Math.max(s.x*1.8,s.y*1.2,.25)*1.1+.2;
    orbit.target.copy(c);camera.position.copy(c).add(new THREE.Vector3(side?r:0,0,side?0:r));orbit.update();
  }
  const ray=new THREE.Raycaster(),plane=new THREE.Plane(),hit=new THREE.Vector3();
  function near(e){
    const r=view.getBoundingClientRect(),pointer=new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);
    ray.setFromCamera(pointer,camera);
    let surfaceDistance=Infinity;
    if(!xray&&model){
      model.updateMatrixWorld(true);
      const surfaces=ray.intersectObjects(meshesOf(model),true);
      if(surfaces.length)surfaceDistance=surfaces[0].distance;
    }
    if(display==='octahedral'){
      const hits=ray.intersectObjects(boneShapes.children,false);
      if(hits.length){
        const h=hits.find(v=>xray||v.distance<=surfaceDistance+Math.max(.02,safeSize()*.01));
        if(h)return h.object.userData.bone;
      }
    }
    let best=null,bestScreen=34,bestDepth=Infinity,tolerance=Math.max(.02,safeSize()*.012);
    for(const b of shown()){
      const p=world(b),v=p.clone().project(camera);
      if(v.z < -1 || v.z > 1)continue;
      const screen=Math.hypot((v.x+1)/2*r.width+r.left-e.clientX,(1-v.y)/2*r.height+r.top-e.clientY);
      if(screen>34)continue;
      const along=p.clone().sub(ray.ray.origin).dot(ray.ray.direction);
      if(along<0||(!xray&&along>surfaceDistance+tolerance))continue;
      if(screen<bestScreen-.5||(Math.abs(screen-bestScreen)<=.5&&along<bestDepth)){
        best=b;bestScreen=screen;bestDepth=along;
      }
    }
    return best;
  }
  const aim=e=>{
    const r=view.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);
    return ray.ray.intersectPlane(plane,hit);
  };
  view.addEventListener('pointerdown',e=>{
    if(!model||bound||!e.isPrimary)return;
    const b=near(e);if(!b)return;
    if(pending){reparent(pending,b);pending=null;selectBone(b);return;}
    selectBone(b);orbit.enabled=false;
    const normal=camera.getWorldDirection(new THREE.Vector3()).normalize();
    plane.setFromNormalAndCoplanarPoint(normal,world(b));
    if(!gizmo.axis&&aim(e)){const t=twinOf(b);drag={b,off:world(b).sub(hit),before:snap(),start:world(b),twin:t,twinStart:t?world(t):null};}
  },true);
  addEventListener('pointermove',e=>{
    if(!drag||!e.isPrimary||!aim(e))return;
    const pos=hit.clone().add(drag.off);move(drag.b,pos);
    const other=drag.b.name.replace(/^(Left|Right)/,m=>m==='Left'?'Right':'Left');
    const twin=mirror&&type!=='animal'&&other!==drag.b.name&&bones.find(b=>b.name===other);
    if(twin){const x=getLocalAxis('x'),delta=pos.clone().sub(drag.start),dx=delta.dot(x);const mirrored=delta.clone().addScaledVector(x,-2*dx);move(twin,drag.twinStart.clone().add(mirrored));}
    if(proxyBone===drag.b){proxy.position.copy(world(drag.b));proxy.updateMatrixWorld(true);}
    syncPositionFields();
  });
  for(const n of ['pointerup','pointercancel']){
    addEventListener(n,()=>{
      if(drag){history.push(drag.before);drag=null;store();if(sel){depthOrigin=world(sel);depthResetOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;depthTwinReset=t?{bone:t,pos:world(t)}:null;syncProxy();syncPositionFields();}}
      orbit.enabled=true;
    });
  }

  // TransformControls manipulates a proxy, then we transfer its world position to one joint.
  // This keeps child joints where the user placed them instead of dragging the whole chain.
  gizmo.addEventListener('dragging-changed',e=>{
    if(gizmo.object!==proxy||!sel||bound)return;
    proxyDragging=!!e.value;
    if(proxyDragging){proxyBefore=snap();proxyStart=world(sel);const t=twinOf(sel);proxyTwinStart=t?{bone:t,pos:world(t)}:null;orbit.enabled=false;}
    else{
      orbit.enabled=true;
      if(proxyBefore){history.push(proxyBefore);if(history.length>40)history.shift();store();}
      proxyBefore=null;proxyStart=proxyTwinStart=null;
      if(sel){depthOrigin=world(sel);depthResetOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;depthTwinReset=t?{bone:t,pos:world(t)}:null;syncPositionFields();syncProxy();}
    }
  });
  gizmo.addEventListener('objectChange',()=>{
    if(gizmo.object!==proxy||!sel||bound||!proxyDragging)return;
    const target=proxy.getWorldPosition(new THREE.Vector3()),delta=target.clone().sub(proxyStart||world(sel));
    move(sel,target);
    if(proxyTwinStart&&mirror){
      const x=getLocalAxis('x'),dx=delta.dot(x),mirrored=delta.clone().addScaledVector(x,-2*dx);
      move(proxyTwinStart.bone,proxyTwinStart.pos.clone().add(mirrored));
    }
    proxy.position.copy(world(sel));proxy.updateMatrixWorld(true);syncPositionFields();
  });

  function setWorldPosition(pos){
    if(!sel||bound)return;
    const before=snap(),start=world(sel);move(sel,pos);
    const twin=twinOf(sel);
    if(twin&&mirror){
      const delta=pos.clone().sub(start);
      const x=getLocalAxis('x'),dx=delta.dot(x),mirrored=delta.clone().addScaledVector(x,-2*dx);
      move(twin,world(twin).add(mirrored));
    }
    history.push(before);store();depthOrigin=world(sel);depthResetOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;depthTwinReset=t?{bone:t,pos:world(t)}:null;
    syncProxy();syncPositionFields();
  }
  function setCoordinate(axis,value){
    if(!sel||bound||!Number.isFinite(Number(value)))return;
    const p=world(sel);p[axis]=Number(value);setWorldPosition(p);
  }
  for(const axis of ['x','y','z']){
    const input=document.querySelector('#joint'+axis.toUpperCase());
    if(input)input.addEventListener('change',()=>setCoordinate(axis,input.value));
    if(input)input.addEventListener('keydown',e=>{if(e.key==='Enter'){input.blur();}});
  }

  function beginDepth(){if(!sel||bound)return;depthBefore=snap();depthChanged=false;}
  function setDepth(value){
    if(!sel||bound||!depthOrigin)return;
    if(!depthBefore)beginDepth();
    const amount=(Number(value)||0)/100*safeSize()*.16;
    const axis=getLocalAxis('z'),target=depthOrigin.clone().addScaledVector(axis,amount);
    move(sel,target);
    if(depthTwin&&mirror)move(depthTwin.bone,depthTwin.pos.clone().addScaledVector(axis,amount));
    depthChanged=Math.abs(amount)>1e-8;proxy.position.copy(world(sel));proxy.updateMatrixWorld(true);syncPositionFields();
  }
  function finishDepth(){
    if(depthBefore&&depthChanged){history.push(depthBefore);if(history.length>40)history.shift();store();}
    depthBefore=null;depthChanged=false;
    if(sel){depthOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;}
    // Keep depthResetOrigin separate so Reset returns to the position at selection time.
  }
  function resetDepth(){
    if(!sel||bound||!depthResetOrigin)return;
    const before=snap();move(sel,depthResetOrigin);
    if(depthTwinReset&&mirror)move(depthTwinReset.bone,depthTwinReset.pos);
    history.push(before);store();depthOrigin=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;proxy.position.copy(world(sel));proxy.updateMatrixWorld(true);
    depthChanged=false;const slider=document.querySelector('#jointDepth');if(slider)slider.value='0';
    syncPositionFields();
  }
  function toggleXray(){
    xray=!xray;plain.depthTest=!xray;lit.depthTest=!xray;bonePlain.depthTest=!xray;boneLit.depthTest=!xray;
    plain.needsUpdate=true;lit.needsUpdate=true;bonePlain.needsUpdate=true;boneLit.needsUpdate=true;
    return xray;
  }
  function setDisplay(mode){
    display=['octahedral','stick','dots'].includes(mode)?mode:'octahedral';
    refreshDisplay();
  }
  function refreshDisplay(){
    const picker=document.querySelector('#boneDisplay');if(picker&&picker.value!==display)picker.value=display;
    for(const d of dots.children)d.visible=display==='dots';
    for(const m of boneShapes.children)m.visible=display==='octahedral';
    if(helper)helper.visible=display==='stick';
  }
  const displaySelect=document.querySelector('#boneDisplay');
  if(displaySelect)displaySelect.addEventListener('change',()=>setDisplay(displaySelect.value));

  function bind(){
    if(!model||bound){say('Choose an unrigged model and create a rig first.');return;}
    model.updateWorldMatrix(true,true);bones[0].updateWorldMatrix(true,true);
    const segs=bones.flatMap((b,i)=>{
      const a=world(b),kids=b.children.filter(c=>c.isBone);
      const ends=kids.length?kids.map(world):[b.parent.isBone?a.clone().multiplyScalar(2).sub(world(b.parent)):a.clone().add(new THREE.Vector3(0,.06,0))];
      return ends.map(e=>({i,line:new THREE.Line3(a,e)}));
    });
    const rigged=new THREE.Group();rigged.name='Armature';rigged.userData.rigged=true;rigged.add(bones[0]);
    const skins=meshesOf(model).map(m=>{
      const g=m.geometry.clone().applyMatrix4(m.matrixWorld),A=g.attributes.position,v=new THREE.Vector3(),q=new THREE.Vector3(),ids=[],ws=[];
      for(let n=0;n<A.count;n++){
        v.fromBufferAttribute(A,n);const best=new Map();
        for(const s of segs){const d=s.line.closestPointToPoint(v,true,q).distanceToSquared(v);if(!(best.get(s.i)<=d))best.set(s.i,d);}
        const top=[...best].sort((a,b)=>a[1]-b[1]).slice(0,4),w=top.map(([,d])=>1/(d*d+1e-12)),sum=w.reduce((a,b)=>a+b,0);
        for(let k=0;k<4;k++){ids.push(top[k]?.[0]||0);ws.push(top[k]?w[k]/sum:0);}
      }
      g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ids,4));
      g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(ws,4));
      const skin=new THREE.SkinnedMesh(g,m.material);skin.name=m.name||'Body';skin.frustumCulled=false;rigged.add(skin);return skin;
    });
    parts.remove(model);parts.add(rigged);rigged.updateMatrixWorld(true);
    const skeleton=new THREE.Skeleton(bones);skins.forEach(k=>k.bind(skeleton));
    model=rigged;bound=true;depthOrigin=depthTwin=depthResetOrigin=depthTwinReset=null;proxyBone=null;gizmo.detach();
    onJointSelect(sel,{bound});syncPositionFields();refreshDisplay();pick(rigged);
    say('Rig bound. Select a bone to rotate it and test the deformation.');
  }
  return {
    start,bind,clear,look,owns:o=>o===model,
    focus(p){part=p;look();},
    mirror(){mirror=!mirror;return mirror;},
    undo(){
      if(!bound&&history.length){place(history.pop());store();if(sel)selectBone(sel);}
    },
    reset(){if(bound)return;try{localStorage.removeItem(key());}catch{}if(model)start(type);},
    arms(){const c=bones.find(b=>b.name==='UpperChest');if(!c||bound){say('Start a Human rig first.');return;}arms(c);refreshDisplay();},
    add(){
      if(!sel||bound){say('Select a joint, then press + Joint.');return;}
      selectBone(joint('extra'+bones.length,sel,world(sel).add(new THREE.Vector3(.15,0,0))));part='all';refreshDisplay();
    },
    remove(){
      if(bound||!sel||sel===bones[0]){say('Select a joint (not the root) before Bind.');return;}
      const gone=new Set();sel.traverse(b=>gone.add(b));sel.removeFromParent();bones=bones.filter(b=>!gone.has(b));
      [...dots.children].filter(d=>gone.has(d.userData.bone)).forEach(d=>dots.remove(d));
      [...boneShapes.children].filter(d=>gone.has(d.userData.bone)).forEach(d=>boneShapes.remove(d));
      for(const b of gone){boneVisuals.delete(b);dotByBone.delete(b);}
      selectBone(null);history=[];
    },
    rest(){if(bound)bones.forEach(b=>b.quaternion.identity());},
    addPart,
    aiPlace(found){
      if(!model||bound){say('Start a Human rig first, before Bind.');return 0;}
      history.push(snap());const list=snap(),P=box.getSize(new THREE.Vector3());let n=0;
      bones.forEach((b,i)=>{const f=found[b.name];if(f){list[i].x=box.min.x+f[0]*P.x;list[i].y=box.max.y-f[1]*P.y;n++;}});
      place(list);store();if(sel)selectBone(sel);return n;
    },
    finger(key){
      const [side,name]=key.split(':');
      chosen=new RegExp('^'+side+(name==='All'?'(Thumb|Index|Middle|Ring|Little)':name));
      if(!bones.some(b=>chosen.test(b.name))){say('Start a Human rig first.');return;}
      PARTS.finger=name==='All'?new RegExp('^'+side+'(Hand|Thumb|Index|Middle|Ring|Little)'):chosen;
      part='finger';look();
    },
    curl(a){
      if(!bound){say('Press Bind first, then curl.');return;}
      for(const b of bones.filter(b=>chosen?.test(b.name))){
        const s=b.name.startsWith('Left')?1:-1;
        const roots=bones.filter(r=>r.name.startsWith(s>0?'Left':'Right')&&/(Index|Little)1$/.test(r.name)).map(world);
        const flat=roots.length>1&&Math.abs(roots[0].z-roots[1].z)>Math.abs(roots[0].y-roots[1].y);
        b.rotation.set(0,flat?0:-s*a,flat?-s*a:0);
      }
    },
    setParent(){if(!sel||bound){say('Select a bone before Bind.');return;}pending=sel;say('Now select its new parent.');},
    rename(){if(!sel||bound){say('Select a bone before Bind.');return;}const n=prompt('Bone name',sel.name);if(n&&n!==sel.name){sel.name=clean(n);selectBone(sel);}},
    list(){
      const depth=b=>b.parent?.isBone?depth(b.parent)+1:0,all=[];
      bones[0]?.traverse(b=>{if(b.isBone)all.push(['· '.repeat(depth(b))+b.name,b]);});return all;
    },
    choose(b){selectBone(b);part='all';if(bound){gizmo.setMode('rotate');gizmo.attach(b);}},
    info:()=>({bones,sel,model,bound}),
    state(){
      if(!model)return null;
      return {model,type,bound,joints:bound?null:bones.map(b=>[b.name,bones.indexOf(b.parent),world(b).toArray().map(n=>+n.toFixed(5))])};
    },
    restore(st){
      clear();if(!st)return;model=st.model;type=st.type;bound=st.bound;model.updateWorldMatrix(true,true);
      box=new THREE.Box3().setFromObject(model);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());
      if(bound){
        let skeleton=null;model.traverse(o=>{if(o.isSkinnedMesh)skeleton??=o.skeleton;});
        if(!skeleton){model=null;bound=false;return;}
        bones=skeleton.bones.slice();for(const b of bones)addBoneVisual(b);syncPositionFields();
      }else{
        for(const [name,p,pos] of st.joints)joint(name,bones[p]||null,new THREE.Vector3(...pos));
      }
      helper=new THREE.SkeletonHelper(bones[0]);scene.add(helper);refreshDisplay();
    },
    dotAt(e){const b=near(e);if(b)selectBone(b);return b;},
    tap(e){
      const b=near(e);
      if(bound&&b){selectBone(b);gizmo.setMode('rotate');gizmo.attach(b);return true;}
      return !!model&&!bound;
    },
    beginDepth,setDepth,finishDepth,resetDepth,toggleXray,
    update(){
      for(const d of dots.children){
        const b=d.userData.bone;b.getWorldPosition(d.position);
        d.visible=display==='dots';d.material=b===sel?lit:plain;
        d.scale.setScalar(Math.min(1.8,camera.position.distanceTo(d.position)*.3));
      }
      const yAxis=new THREE.Vector3(0,1,0),fallback=new THREE.Vector3(0,1,0);
      for(const mesh of boneShapes.children){
        const b=mesh.userData.bone,start=world(b),child=b.children.find(c=>c.isBone);
        let end;
        if(child)end=world(child);
        else{
          const parent=b.parent?.isBone?world(b.parent):null;
          const dir=parent?start.clone().sub(parent):fallback;
          end=start.clone().add(dir.lengthSq()>.000001?dir.normalize().multiplyScalar(Math.max(size.y*.025,.035)):fallback.clone().multiplyScalar(Math.max(size.y*.025,.035)));
        }
        const dir=end.clone().sub(start),length=Math.max(dir.length(),.005);
        mesh.position.copy(start);mesh.quaternion.setFromUnitVectors(yAxis,dir.normalize());
        const width=Math.max(safeSize()*.004,Math.min(length*.22,safeSize()*.04));
        mesh.scale.set(width,length,width);mesh.visible=display==='octahedral';
        mesh.material=b===sel?boneLit:bonePlain;
      }
      if(helper)helper.visible=display==='stick';
      if(proxyBone&&proxyBone===sel&&!proxyDragging&&!bound){
        proxy.position.copy(world(sel));model?.getWorldQuaternion(proxy.quaternion);proxy.updateMatrixWorld(true);
      }
    }
  };
}
