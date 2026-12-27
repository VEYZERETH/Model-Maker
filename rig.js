import * as THREE from 'three';
import {fitHuman} from './fit.js';
const PARTS={all:/./,head:/Neck|Head/,body:/Hips|Spine|Chest|Neck|Shoulder|Arm|Hand$/,lhand:/^Left(Hand|Thumb|Index|Middle|Ring|Little)/,
  rhand:/^Right(Hand|Thumb|Index|Middle|Ring|Little)/,legs:/Hips|Leg|Foot/,feet:/Foot|Toes/};
const meshesOf=o=>{const l=[];o?.traverse(m=>{if(m.isMesh)l.push(m);});return l;};
function pointsOf(o){o.updateWorldMatrix(true,true);const out=[],v=new THREE.Vector3();
  for(const m of meshesOf(o)){const A=m.geometry.attributes.position;for(let i=0;i<A.count;i++){v.fromBufferAttribute(A,i).applyMatrix4(m.matrixWorld);out.push([v.x,v.y,v.z]);}}return out;}

export function setupRig({scene,parts,gizmo,say,getPicked,pick,camera,orbit,view}){
  let model=null,bones=[],helper=null,sel=null,bound=false,type='',part='all',mirror=true,history=[],box,size,mid,drag=null;
  const dots=new THREE.Group();scene.add(dots);
  const geo=new THREE.SphereGeometry(.018,10,8),plain=new THREE.MeshBasicMaterial({color:'#ffb43a',depthTest:false}),lit=new THREE.MeshBasicMaterial({color:'#fff',depthTest:false});
  const at=([x,y],z=0)=>new THREE.Vector3(mid.x+x*size.x,box.min.y+y*size.y,mid.z+z);
  const world=b=>b.getWorldPosition(new THREE.Vector3());
  function joint(name,parent,pos){
    const b=new THREE.Bone();b.name=name;
    if(parent){parent.updateWorldMatrix(true,false);b.position.copy(parent.worldToLocal(pos.clone()));parent.add(b);}
    else{b.position.copy(pos);scene.add(b);}
    const d=new THREE.Mesh(geo,plain);d.userData.bone=b;d.renderOrder=9;dots.add(d);bones.push(b);return b;
  }
  const chain=(names,parent,pts)=>pts.reduce((p,pt,i)=>joint(names[i]||names[0]+i,p,at(pt)),parent);
  function arms(chest){ // second pair, copied lower down
    const src=bones.filter(b=>/^(Left|Right)(Shoulder|UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)\d?$/.test(b.name)),made=new Map();
    for(const b of src)made.set(b,joint(b.name+'_2',made.get(b.parent)||chest,world(b).add(new THREE.Vector3(0,-.13*size.y,0))));
  }
  function human(){
    const by={};
    for(const j of fitHuman(pointsOf(model)))by[j.name]=joint(j.name,by[j.parent]||null,new THREE.Vector3(...j.p));
  }
  function animal(){
    const face=model.userData.faceLeft?-1:1;
    const F=([x,y])=>[x*face,y],hips=joint('hips',null,at(F([-.25,.6]))),chest=chain(['spine','chest'],hips,[[0,.62],[.2,.62]].map(F));
    chain(['neck','head','headTop'],chest,[[.3,.72],[.38,.82],[.48,.8]].map(F));chain(['tail'],hips,[[-.33,.65],[-.4,.6],[-.48,.52]].map(F));
    for(const [n,p,x] of [['backNear',hips,-.27],['backFar',hips,-.18],['frontNear',chest,.2],['frontFar',chest,.28]])
      chain([n+'Hip',n+'Knee',n+'Toe'],p,[[x,.45],[x,.25],[x+.02,.04]].map(F));
  }
  const snap=()=>bones.map(world);
  function place(list){bones.forEach((b,i)=>{b.parent.updateWorldMatrix(true,false);b.position.copy(b.parent.worldToLocal(list[i].clone()));b.updateWorldMatrix(false,false);});}
  const key=()=>'rig4-'+type;
  function store(){try{localStorage.setItem(key(),JSON.stringify(snap().map(v=>[(v.x-mid.x)/size.x,(v.y-box.min.y)/size.y,v.z-mid.z])));}catch{}}
  function clear(){
    if(!bound&&bones[0])scene.remove(bones[0]);
    if(helper)scene.remove(helper);dots.clear();gizmo.detach();model=sel=helper=null;bones=[];history=[];bound=false;
  }
  function start(kind){
    const m=model&&!bound?model:getPicked();
    if(!m||!meshesOf(m).length){say('Tap a model to select it first.');return;}
    if(meshesOf(m).some(o=>o.isSkinnedMesh)){say('This model already has a rig. Use Inspect to see it.');return;}
    clear();model=m;type=kind;m.updateWorldMatrix(true,false);
    box=new THREE.Box3().setFromObject(m);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());
    if(type==='human')human();else if(type==='animal')animal();else chain(['spine','chest'],joint('hips',null,at([0,.3])),[[0,.5],[0,.7]]);
    try{const s=JSON.parse(localStorage.getItem(key()));if(s?.length===bones.length)place(s.map(([x,y,z])=>at([x,y],z)));}catch{}
    helper=new THREE.SkeletonHelper(bones[0]);scene.add(helper);
    say('Rig ready. Tap a body part, drag dots into place, then Bind.');
  }
  function shown(){const re=PARTS[part];return bones.some(b=>re.test(b.name))?dots.children.filter(d=>re.test(d.userData.bone.name)):dots.children;}
  function look(side){
    const b=new THREE.Box3();
    if(bones.length)shown().forEach(d=>b.expandByPoint(world(d.userData.bone)));
    else if(getPicked())b.setFromObject(getPicked());
    if(b.isEmpty())return;
    const c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3()),r=Math.max(s.x*1.8,s.y*1.2,.25)*1.1+.2;
    orbit.target.copy(c);camera.position.copy(c).add(new THREE.Vector3(side?r:0,0,side?0:r));orbit.update();
  }
  function near(e){
    const r=view.getBoundingClientRect();let best=null,d0=32;
    for(const d of shown()){const v=d.position.clone().project(camera);
      const dist=Math.hypot((v.x+1)/2*r.width+r.left-e.clientX,(1-v.y)/2*r.height+r.top-e.clientY);
      if(v.z<1&&dist<d0){d0=dist;best=d;}}
    return best?.userData.bone;
  }
  const ray=new THREE.Raycaster(),plane=new THREE.Plane(),hit=new THREE.Vector3();
  const aim=e=>{const r=view.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);return ray.ray.intersectPlane(plane,hit);};
  view.addEventListener('pointerdown',e=>{if(!model||bound||!e.isPrimary)return;
    const b=near(e);if(!b)return;sel=b;orbit.enabled=false;
    const d=camera.getWorldDirection(new THREE.Vector3()),n=Math.abs(d.z)>=Math.abs(d.x)?new THREE.Vector3(0,0,1):new THREE.Vector3(1,0,0);
    plane.setFromNormalAndCoplanarPoint(n,world(b));
    if(aim(e))drag={b,off:world(b).sub(hit),before:snap()};},true);
  // Moves one joint only; the joints after it stay where you put them
  function move(b,pos){
    const kids=b.children.filter(c=>c.isBone),keep=kids.map(world);
    b.position.copy(b.parent.worldToLocal(pos.clone()));b.updateWorldMatrix(true,false);
    kids.forEach((c,i)=>{c.position.copy(b.worldToLocal(keep[i]));c.updateWorldMatrix(false,true);});
  }
  addEventListener('pointermove',e=>{if(!drag||!e.isPrimary||!aim(e))return;
    const pos=hit.clone().add(drag.off);move(drag.b,pos);
    const other=drag.b.name.replace(/^(Left|Right)/,m=>m==='Left'?'Right':'Left');
    const twin=mirror&&type==='human'&&other!==drag.b.name&&bones.find(b=>b.name===other);
    if(twin){pos.x=2*mid.x-pos.x;move(twin,pos);}
  });
  for(const n of ['pointerup','pointercancel'])addEventListener(n,()=>{if(drag){history.push(drag.before);drag=null;store();}orbit.enabled=true;});
  function bind(){
    if(!model||bound){say('Choose a rig first.');return;}
    model.updateWorldMatrix(true,true);bones[0].updateWorldMatrix(true,true);
    // each bone's segment runs to its children; end bones reach a little further
    const segs=bones.flatMap((b,i)=>{const a=world(b),kids=b.children.filter(c=>c.isBone);
      const ends=kids.length?kids.map(world):[b.parent.isBone?a.clone().multiplyScalar(2).sub(world(b.parent)):a];
      return ends.map(e=>({i,line:new THREE.Line3(a,e)}));});
    const rigged=new THREE.Group();rigged.name='Armature';rigged.userData.rigged=true;rigged.add(bones[0]);
    const skins=meshesOf(model).map(m=>{
      const g=m.geometry.clone().applyMatrix4(m.matrixWorld),A=g.attributes.position,v=new THREE.Vector3(),q=new THREE.Vector3(),ids=[],ws=[];
      for(let n=0;n<A.count;n++){
        v.fromBufferAttribute(A,n);const best=new Map();
        for(const s of segs){const d=s.line.closestPointToPoint(v,true,q).distanceToSquared(v);if(!(best.get(s.i)<=d))best.set(s.i,d);}
        const top=[...best].sort((a,b)=>a[1]-b[1]).slice(0,4),w=top.map(([,d])=>1/(d*d*d+1e-18)),sum=w.reduce((a,b)=>a+b,0);
        for(let k=0;k<4;k++){ids.push(top[k]?.[0]||0);ws.push(top[k]?w[k]/sum:0);}
      }
      g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ids,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(ws,4));
      const skin=new THREE.SkinnedMesh(g,m.material);skin.name=m.name||'Body';skin.frustumCulled=false;rigged.add(skin);return skin;});
    parts.remove(model);parts.add(rigged);rigged.updateMatrixWorld(true);
    const skeleton=new THREE.Skeleton(bones);skins.forEach(k=>k.bind(skeleton));
    model=rigged;bound=true;pick(rigged);say('Rigged. Tap a dot and turn it to test the movement.');
  }
  return {
    start,bind,clear,look,owns:o=>o===model,
    focus(p){part=p;look();},
    mirror(){mirror=!mirror;return mirror;},
    undo(){if(!bound&&history.length){place(history.pop());store();}},
    reset(){if(bound)return;try{localStorage.removeItem(key());}catch{}if(model)start(type);},
    arms(){const c=bones.find(b=>b.name==='UpperChest');if(!c||bound){say('Start a Human rig first.');return;}arms(c);},
    add(){if(!sel||bound){say('Tap a dot, then press + Joint.');return;}sel=joint('extra'+bones.length,sel,world(sel).add(new THREE.Vector3(.15,0,0)));part='all';},
    remove(){if(bound||!sel||sel===bones[0]){say('Tap a dot (not the hips) before binding.');return;}
      const gone=new Set();sel.traverse(b=>gone.add(b));sel.removeFromParent();bones=bones.filter(b=>!gone.has(b));
      [...dots.children].filter(d=>gone.has(d.userData.bone)).forEach(d=>dots.remove(d));sel=null;history=[];},
    rest(){if(bound)bones.forEach(b=>b.quaternion.identity());},
    info:()=>({bones,sel,model,bound}),
    state(){if(!model)return null;return {model,type,bound,joints:bound?null:bones.map(b=>[b.name,bones.indexOf(b.parent),world(b).toArray().map(n=>+n.toFixed(5))])};},
    restore(st){clear();if(!st)return;model=st.model;type=st.type;bound=st.bound;model.updateWorldMatrix(true,true);
      box=new THREE.Box3().setFromObject(model);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());
      if(bound){let k=null;model.traverse(o=>{if(o.isSkinnedMesh)k??=o.skeleton;});if(!k){model=null;bound=false;return;}
        bones=k.bones.slice();for(const b of bones){const d=new THREE.Mesh(geo,plain);d.userData.bone=b;d.renderOrder=9;dots.add(d);}}
      else for(const [name,p,pos] of st.joints)joint(name,bones[p]||null,new THREE.Vector3(...pos));
      helper=new THREE.SkeletonHelper(bones[0]);scene.add(helper);},
    dotAt(e){const b=near(e);if(b)sel=b;return b;},
    tap(e){const b=near(e);if(bound&&b){sel=b;gizmo.setMode('rotate');gizmo.attach(b);return true;}return !!model&&!bound;},
    update(){const on=new Set(shown());for(const d of dots.children){d.userData.bone.getWorldPosition(d.position);d.visible=on.has(d);
      d.material=d.userData.bone===sel?lit:plain;d.scale.setScalar(Math.min(1.5,camera.position.distanceTo(d.position)*.3));}}
  };
}
