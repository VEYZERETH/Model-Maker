import * as THREE from 'three';
import {fitHuman} from './fit.js';
const PARTS={all:/./,head:/Neck|Head/,body:/Hips|Spine|Chest|Neck|Shoulder|Arm|Hand$/,lhand:/^Left(Hand|Thumb|Index|Middle|Ring|Little)/,
  rhand:/^Right(Hand|Thumb|Index|Middle|Ring|Little)/,legs:/Hips|Leg|Foot/,feet:/Foot|Toes/};
const meshesOf=o=>{const l=[];o?.traverse(m=>{if(m.isMesh)l.push(m);});return l;};
function pointsOf(o){o.updateWorldMatrix(true,true);const out=[],v=new THREE.Vector3();
  for(const m of meshesOf(o)){const A=m.geometry.attributes.position;for(let i=0;i<A.count;i++){v.fromBufferAttribute(A,i).applyMatrix4(m.matrixWorld);out.push([v.x,v.y,v.z]);}}return out;}

export function setupRig({scene,parts,gizmo,say,getPicked,pick,camera,orbit,view,onJointSelect=()=>{}}){
  let model=null,bones=[],helper=null,sel=null,bound=false,type='',part='all',mirror=true,history=[],box,size,mid,drag=null;
  let xray=true,depthBase=null,depthTwin=null,depthBefore=null,depthChanged=false;
  const dots=new THREE.Group();scene.add(dots);
  const geo=new THREE.SphereGeometry(.018,10,8),plain=new THREE.MeshBasicMaterial({color:'#ffb43a',depthTest:false,depthWrite:false}),lit=new THREE.MeshBasicMaterial({color:'#fff',depthTest:false,depthWrite:false});
  const at=([x,y],z=0)=>new THREE.Vector3(mid.x+x*size.x,box.min.y+y*size.y,mid.z+z);
  const world=b=>b.getWorldPosition(new THREE.Vector3());
  const twinOf=b=>{if(!b||!mirror)return null;const n=b.name.replace(/^(Left|Right)/,m=>m==='Left'?'Right':'Left');return n!==b.name?bones.find(q=>q!==b&&q.name===n)||null:null;};
  function selectBone(b){sel=b;depthBase=b?world(b):null;const t=twinOf(b);depthTwin=t?{bone:t,pos:world(t)}:null;depthBefore=null;depthChanged=false;onJointSelect(b,{bound});return b;}
  function joint(name,parent,pos){
    const b=new THREE.Bone();b.name=name;
    if(parent){parent.updateWorldMatrix(true,false);b.position.copy(parent.worldToLocal(pos.clone()));parent.add(b);}
    else{b.position.copy(pos);scene.add(b);}
    const d=new THREE.Mesh(geo,plain);d.userData.bone=b;d.renderOrder=9;dots.add(d);bones.push(b);return b;
  }
  const chain=(names,parent,pts)=>pts.reduce((p,pt,i)=>joint(names[i]||names[0]+i,p,at(pt)),parent);
  function arms(chest){
    const src=bones.filter(b=>/^(Left|Right)(Shoulder|UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)\d?$/.test(b.name)),made=new Map();
    for(const b of src)made.set(b,joint(b.name+'_2',made.get(b.parent)||chest,world(b).add(new THREE.Vector3(0,-.13*size.y,0))));
  }
  function human(){const by={};for(const j of fitHuman(pointsOf(model)))by[j.name]=joint(j.name,by[j.parent]||null,new THREE.Vector3(...j.p));}
  function animal(){
    const face=model.userData.faceLeft?-1:1;const F=([x,y])=>[x*face,y],hips=joint('hips',null,at(F([-.25,.6]))),chest=chain(['spine','chest'],hips,[[0,.62],[.2,.62]].map(F));
    chain(['neck','head','headTop'],chest,[[.3,.72],[.38,.82],[.48,.8]].map(F));chain(['tail'],hips,[[-.33,.65],[-.4,.6],[-.48,.52]].map(F));
    for(const [n,p,x] of [['backNear',hips,-.27],['backFar',hips,-.18],['frontNear',chest,.2],['frontFar',chest,.28]])chain([n+'Hip',n+'Knee',n+'Toe'],p,[[x,.45],[x,.25],[x+.02,.04]].map(F));
  }
  const snap=()=>bones.map(world);
  function bird(){const hips=joint('hips',null,at([0,.4])),chest=chain(['spine','chest'],hips,[[0,.5],[0,.6]]);chain(['neck','head'],chest,[[0,.75],[0,.9]]);chain(['tail1','tail2'],hips,[[0,.3],[0,.2]]);
    for(const [n,s] of [['Left',1],['Right',-1]]){chain([1,2,3].map(i=>n+'Wing'+i),chest,[.12,.28,.46].map(x=>[s*x,.62]));chain([n+'Leg',n+'Foot'],hips,[[s*.08,.25],[s*.09,.04]]);}}
  function spider(){const hips=joint('hips',null,at([0,.5]));chain(['chest','head'],hips,[[0,.65],[0,.8]]);for(const [n,s] of [['Left',1],['Right',-1]])[.85,.65,.4,.2].forEach((y,i)=>chain([1,2,3].map(j=>n+'Leg'+(i+1)+'_'+j),hips,[[s*.15,y],[s*.32,y],[s*.46,y-.15]]));}
  function serpent(){const x=[...Array(10).keys()].map(i=>-.46+i*.1);chain(x.map((_,i)=>'body'+(i+1)).slice(1),joint('body1',null,at([x[0],.4])),x.slice(1).map(v=>[v,.4]));}
  const KINDS={human,animal,bird,spider,serpent,creature:()=>chain(['spine','chest'],joint('hips',null,at([0,.3])),[[0,.5],[0,.7]])};
  const relist=()=>{const l=[];bones[0]?.traverse(b=>{if(b.isBone)l.push(b);});bones=l;history=[];};
  const clean=n=>{n=n.replace(/[^A-Za-z0-9_-]/g,'')||'bone';let out=n,i=2;while(bones.some(b=>b.name===out))out=n+'_'+i++;return out;};
  const PART={tail:[[0,0,.12],[0,-.03,.24],[0,-.08,.36]],wing:[[.15,.08,.03],[.3,.1,.05],[.46,0,.05]],tentacle:[[.08,-.06,0],[.13,-.14,0],[.17,-.23,0],[.2,-.31,0],[.24,-.37,0]],head:[[0,.07,0],[0,.15,0]],leg:[[.08,-.04,0],[.11,-.2,0],[.13,-.36,0]],arm:[[.1,0,0],[.2,-.03,0],[.3,-.05,0]]};
  function addPart(kind){
    if(!sel||bound){say('Tap the dot to grow it from, before Bind.');return;}
    const from=world(sel),H=Math.max(size.x,size.y),paired=['wing','leg','arm','tentacle'].includes(kind);
    const sides=paired&&mirror&&Math.abs(from.x-mid.x)<.08*size.x?[1,-1]:[from.x<mid.x?-1:1],Title=kind[0].toUpperCase()+kind.slice(1);
    for(const s of sides){let p=sel;const name=(paired?(s>0?'Left':'Right'):'')+Title;PART[kind].forEach(([x,y,z],i)=>{const off=new THREE.Vector3(s*x*H,y*H,-z*H);if(kind==='tail'&&type==='animal')off.set(-z*H*(model.userData.faceLeft?-1:1),y*H,0);p=joint(clean(name+(i+1)),p,from.clone().add(off));});}
    part='all';say(Title+' added. Drag its dots into place.');
  }
  let pending=null,chosen=null;
  function reparent(child,parent){let inside=false;child.traverse(o=>{if(o===parent)inside=true;});if(inside||child===bones[0]){say('That bone cannot go there.');return;}parent.attach(child);relist();selectBone(child);say(child.name+' now follows '+parent.name+'.');}
  function place(list){bones.forEach((b,i)=>{b.parent.updateWorldMatrix(true,false);b.position.copy(b.parent.worldToLocal(list[i].clone()));b.updateWorldMatrix(false,false);});}
  const key=()=>'rig4-'+type;
  function store(){try{localStorage.setItem(key(),JSON.stringify(snap().map(v=>[(v.x-mid.x)/size.x,(v.y-box.min.y)/size.y,v.z-mid.z])));}catch{}}
  function clear(){if(!bound&&bones[0])scene.remove(bones[0]);if(helper)scene.remove(helper);dots.clear();gizmo.detach();model=sel=helper=null;bones=[];history=[];bound=false;depthBase=depthTwin=depthBefore=null;onJointSelect(null,{bound:false});}
  function start(kind){
    const m=model&&!bound?model:getPicked();if(!m||!meshesOf(m).length){say('Tap a model to select it first.');return;}if(meshesOf(m).some(o=>o.isSkinnedMesh)){say('This model already has a rig. Use Inspect to see it.');return;}
    clear();model=m;type=kind;m.updateWorldMatrix(true,false);box=new THREE.Box3().setFromObject(m);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());KINDS[type]();
    try{const s=JSON.parse(localStorage.getItem(key()));if(s?.length===bones.length)place(s.map(([x,y,z])=>at([x,y],z)));}catch{}
    helper=new THREE.SkeletonHelper(bones[0]);scene.add(helper);say('Rig ready. Select joints, adjust depth if needed, then Bind.');
  }
  function shown(){const re=PARTS[part];return bones.some(b=>re.test(b.name))?dots.children.filter(d=>re.test(d.userData.bone.name)):dots.children;}
  function look(side){const b=new THREE.Box3();if(bones.length)shown().forEach(d=>b.expandByPoint(world(d.userData.bone)));else if(getPicked())b.setFromObject(getPicked());if(b.isEmpty())return;
    const c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3()),r=Math.max(s.x*1.8,s.y*1.2,.25)*1.1+.2;orbit.target.copy(c);camera.position.copy(c).add(new THREE.Vector3(side?r:0,0,side?0:r));orbit.update();}
  const ray=new THREE.Raycaster(),plane=new THREE.Plane(),hit=new THREE.Vector3();
  function near(e){
    const r=view.getBoundingClientRect(),pointer=new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(pointer,camera);
    let surfaceDistance=Infinity;
    if(!xray&&model){model.updateMatrixWorld(true);const surfaces=ray.intersectObjects(meshesOf(model),true);if(surfaces.length)surfaceDistance=surfaces[0].distance;}
    let best=null,bestScreen=32,bestDepth=Infinity;const tolerance=Math.max(.025,(size?.y||1)*.012);
    for(const d of shown()){
      const b=d.userData.bone,p=world(b),v=p.clone().project(camera);if(v.z < -1 || v.z > 1)continue;
      const screen=Math.hypot((v.x+1)/2*r.width+r.left-e.clientX,(1-v.y)/2*r.height+r.top-e.clientY);if(screen>32)continue;
      const along=p.clone().sub(ray.ray.origin).dot(ray.ray.direction);if(along<0)continue;
      if(!xray&&along>surfaceDistance+tolerance)continue;
      if(screen<bestScreen-.5||(Math.abs(screen-bestScreen)<=.5&&along<bestDepth)){best=b;bestScreen=screen;bestDepth=along;}
    }
    return best;
  }
  const aim=e=>{const r=view.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);return ray.ray.intersectPlane(plane,hit);};
  view.addEventListener('pointerdown',e=>{
    if(!model||bound||!e.isPrimary)return;const b=near(e);if(!b)return;
    if(pending){reparent(pending,b);pending=null;selectBone(b);return;}
    selectBone(b);orbit.enabled=false;
    // Lock the drag to the true camera-facing plane, including angled camera views.
    const normal=camera.getWorldDirection(new THREE.Vector3()).normalize();plane.setFromNormalAndCoplanarPoint(normal,world(b));
    if(aim(e))drag={b,off:world(b).sub(hit),before:snap()};
  },true);
  function move(b,pos){const kids=b.children.filter(c=>c.isBone),keep=kids.map(world);b.position.copy(b.parent.worldToLocal(pos.clone()));b.updateWorldMatrix(true,false);kids.forEach((c,i)=>{c.position.copy(b.worldToLocal(keep[i]));c.updateWorldMatrix(false,true);});}
  addEventListener('pointermove',e=>{if(!drag||!e.isPrimary||!aim(e))return;const pos=hit.clone().add(drag.off);move(drag.b,pos);
    const other=drag.b.name.replace(/^(Left|Right)/,m=>m==='Left'?'Right':'Left'),twin=mirror&&type!=='animal'&&other!==drag.b.name&&bones.find(b=>b.name===other);
    if(twin){pos.x=2*mid.x-pos.x;move(twin,pos);}
  });
  for(const n of ['pointerup','pointercancel'])addEventListener(n,()=>{if(drag){history.push(drag.before);drag=null;store();if(sel){depthBase=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;onJointSelect(sel,{bound});}}orbit.enabled=true;});
  function beginDepth(){if(!sel||bound)return;depthBefore=snap();depthChanged=false;}
  function setDepth(value){
    if(!sel||bound||!depthBase)return;if(!depthBefore)beginDepth();
    const extent=Math.max(size.x,size.y,size.z)*.12,amount=(Number(value)||0)/100*extent,dir=camera.getWorldDirection(new THREE.Vector3()).normalize(),delta=dir.multiplyScalar(amount);
    move(sel,depthBase.clone().add(delta));
    if(depthTwin&&mirror){const twinDelta=delta.clone();twinDelta.x*=-1;move(depthTwin.bone,depthTwin.pos.clone().add(twinDelta));}
    depthChanged=Math.abs(amount)>1e-8;
  }
  function finishDepth(){if(depthBefore&&depthChanged){history.push(depthBefore);if(history.length>40)history.shift();store();}depthBefore=null;depthChanged=false;
    if(sel){depthBase=world(sel);const t=twinOf(sel);depthTwin=t?{bone:t,pos:world(t)}:null;}}
  function resetDepth(){if(!sel||bound||!depthBase)return;beginDepth();move(sel,depthBase);if(depthTwin&&mirror)move(depthTwin.bone,depthTwin.pos);depthChanged=true;finishDepth();}
  function bind(){
    if(!model||bound){say('Choose a rig first.');return;}model.updateWorldMatrix(true,true);bones[0].updateWorldMatrix(true,true);
    const segs=bones.flatMap((b,i)=>{const a=world(b),kids=b.children.filter(c=>c.isBone);const ends=kids.length?kids.map(world):[b.parent.isBone?a.clone().multiplyScalar(2).sub(world(b.parent)):a];return ends.map(e=>({i,line:new THREE.Line3(a,e)}));});
    const rigged=new THREE.Group();rigged.name='Armature';rigged.userData.rigged=true;rigged.add(bones[0]);
    const skins=meshesOf(model).map(m=>{const g=m.geometry.clone().applyMatrix4(m.matrixWorld),A=g.attributes.position,v=new THREE.Vector3(),q=new THREE.Vector3(),ids=[],ws=[];
      for(let n=0;n<A.count;n++){v.fromBufferAttribute(A,n);const best=new Map();for(const s of segs){const d=s.line.closestPointToPoint(v,true,q).distanceToSquared(v);if(!(best.get(s.i)<=d))best.set(s.i,d);}
        const top=[...best].sort((a,b)=>a[1]-b[1]).slice(0,4),w=top.map(([,d])=>1/(d*d+1e-12)),sum=w.reduce((a,b)=>a+b,0);for(let k=0;k<4;k++){ids.push(top[k]?.[0]||0);ws.push(top[k]?w[k]/sum:0);}}
      g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ids,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(ws,4));const skin=new THREE.SkinnedMesh(g,m.material);skin.name=m.name||'Body';skin.frustumCulled=false;rigged.add(skin);return skin;});
    parts.remove(model);parts.add(rigged);rigged.updateMatrixWorld(true);const skeleton=new THREE.Skeleton(bones);skins.forEach(k=>k.bind(skeleton));model=rigged;bound=true;depthBase=depthTwin=null;onJointSelect(sel,{bound});pick(rigged);say('Rigged. Tap a bone dot and turn it to test movement.');
  }
  return {
    start,bind,clear,look,owns:o=>o===model,
    focus(p){part=p;look();},mirror(){mirror=!mirror;return mirror;},undo(){if(!bound&&history.length){place(history.pop());store();if(sel){depthBase=world(sel);onJointSelect(sel,{bound});}}},
    reset(){if(bound)return;try{localStorage.removeItem(key());}catch{}if(model)start(type);},
    arms(){const c=bones.find(b=>b.name==='UpperChest');if(!c||bound){say('Start a Human rig first.');return;}arms(c);},
    add(){if(!sel||bound){say('Tap a dot, then press + Joint.');return;}selectBone(joint('extra'+bones.length,sel,world(sel).add(new THREE.Vector3(.15,0,0))));part='all';},
    remove(){if(bound||!sel||sel===bones[0]){say('Tap a dot (not the hips) before binding.');return;}const gone=new Set();sel.traverse(b=>gone.add(b));sel.removeFromParent();bones=bones.filter(b=>!gone.has(b));[...dots.children].filter(d=>gone.has(d.userData.bone)).forEach(d=>dots.remove(d));selectBone(null);history=[];},
    rest(){if(bound)bones.forEach(b=>b.quaternion.identity());},addPart,
    aiPlace(found){if(!model||bound){say('Start a Human rig first, before Bind.');return 0;}history.push(snap());const list=snap(),P=box.getSize(new THREE.Vector3());let n=0;
      bones.forEach((b,i)=>{const f=found[b.name];if(f){list[i].x=box.min.x+f[0]*P.x;list[i].y=box.max.y-f[1]*P.y;n++;}});place(list);store();if(sel){depthBase=world(sel);onJointSelect(sel,{bound});}return n;},
    finger(key){const [side,name]=key.split(':');chosen=new RegExp('^'+side+(name==='All'?'(Thumb|Index|Middle|Ring|Little)':name));if(!bones.some(b=>chosen.test(b.name))){say('Start a Human rig first.');return;}
      PARTS.finger=name==='All'?new RegExp('^'+side+'(Hand|Thumb|Index|Middle|Ring|Little)'):chosen;part='finger';look();},
    curl(a){if(!bound){say('Press Bind first, then curl.');return;}for(const b of bones.filter(b=>chosen?.test(b.name))){const s=b.name.startsWith('Left')?1:-1;const roots=bones.filter(r=>r.name.startsWith(s>0?'Left':'Right')&&/(Index|Little)1$/.test(r.name)).map(world);const flat=roots.length>1&&Math.abs(roots[0].z-roots[1].z)>Math.abs(roots[0].y-roots[1].y);b.rotation.set(0,flat?0:-s*a,flat?-s*a:0);}},
    setParent(){if(!sel||bound){say('Tap the bone to move first, before Bind.');return;}pending=sel;say('Now tap the new parent for '+sel.name+'.');},
    rename(){if(!sel||bound){say('Tap a dot first, before Bind.');return;}const n=prompt('Bone name',sel.name);if(n&&n!==sel.name){sel.name=clean(n);say('Renamed to '+sel.name+'.');}},
    list(){const depth=b=>b.parent?.isBone?depth(b.parent)+1:0,all=[];bones[0]?.traverse(b=>{if(b.isBone)all.push(['· '.repeat(depth(b))+b.name,b]);});return all;},
    choose(b){selectBone(b);part='all';if(bound){gizmo.setMode('rotate');gizmo.attach(b);}},
    info:()=>({bones,sel,model,bound}),state(){if(!model)return null;return {model,type,bound,joints:bound?null:bones.map(b=>[b.name,bones.indexOf(b.parent),world(b).toArray().map(n=>+n.toFixed(5))])};},
    restore(st){clear();if(!st)return;model=st.model;type=st.type;bound=st.bound;model.updateWorldMatrix(true,true);box=new THREE.Box3().setFromObject(model);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());
      if(bound){let k=null;model.traverse(o=>{if(o.isSkinnedMesh)k??=o.skeleton;});if(!k){model=null;bound=false;return;}bones=k.bones.slice();for(const b of bones){const d=new THREE.Mesh(geo,plain);d.userData.bone=b;d.renderOrder=9;dots.add(d);}}
      else for(const [name,p,pos] of st.joints)joint(name,bones[p]||null,new THREE.Vector3(...pos));helper=new THREE.SkeletonHelper(bones[0]);scene.add(helper);},
    dotAt(e){const b=near(e);if(b)selectBone(b);return b;},tap(e){const b=near(e);if(bound&&b){selectBone(b);gizmo.setMode('rotate');gizmo.attach(b);return true;}return !!model&&!bound;},
    beginDepth,setDepth,finishDepth,resetDepth,toggleXray(){xray=!xray;plain.depthTest=!xray;lit.depthTest=!xray;return xray;},
    update(){const on=new Set(shown());for(const d of dots.children){d.userData.bone.getWorldPosition(d.position);d.visible=on.has(d);d.material=d.userData.bone===sel?lit:plain;d.scale.setScalar(Math.min(1.5,camera.position.distanceTo(d.position)*.3));}}
  };
}
