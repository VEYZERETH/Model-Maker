import * as THREE from 'three';
// Fitted to sample.png: pixel positions on the front view
const P=([x,y])=>[(x-411.5)/772,(919-y)/894];
const MID={hips:[412,430],spine:[412,340],chest:[412,235],neck:[412,163],head:[412,108],headTop:[412,35]};
const ARM={Shoulder:[488,213],Elbow:[598,222],Wrist:[714,219]};
const FINGERS={Thumb:[[724,206],[736,195],[746,181]],Index:[[744,208],[765,204],[787,201]],Middle:[[747,218],[770,219],[793,221]],Ring:[[743,227],[763,232],[784,237]],Little:[[736,234],[752,240],[769,248]]};
const LEG={Hip:[451,462],Knee:[490,640],Ankle:[522,826],Toe:[540,897]};
const PARTS={all:/./,head:/neck|head/,body:/hips|spine|chest|neck|Shoulder|Elbow|Wrist/,lhand:/^left(Wrist|Thumb|Index|Middle|Ring|Little)/,
  rhand:/^right(Wrist|Thumb|Index|Middle|Ring|Little)/,legs:/hips|Hip$|Knee|Ankle/,feet:/Ankle|Toe/};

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
  function arms(chest,drop=0,tag=''){
    for(const s of [-1,1]){
      const n=(s<0?'left':'right'),q=pt=>{const [x,y]=P(pt);return [s*x,y-drop];};
      const wrist=chain(Object.keys(ARM).map(k=>n+k+tag),chest,Object.values(ARM).map(q));
      for(const [f,pts] of Object.entries(FINGERS))chain([1,2,3].map(i=>n+f+i+tag),wrist,pts.map(q));
    }
  }
  function human(){
    const hips=joint('hips',null,at(P(MID.hips)));
    const chest=chain(['spine','chest'],hips,[P(MID.spine),P(MID.chest)]);
    chain(['neck','head','headTop'],chest,[MID.neck,MID.head,MID.headTop].map(P));arms(chest);
    for(const s of [-1,1]){const n=s<0?'left':'right';
      Object.entries(LEG).reduce((p,[k,pt])=>{const [x,y]=P(pt);return joint(n+k,p,at([s*x,y],k==='Toe'?.16:0));},hips);}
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
  const key=()=>'rig3-'+type;
  function store(){try{localStorage.setItem(key(),JSON.stringify(snap().map(v=>[(v.x-mid.x)/size.x,(v.y-box.min.y)/size.y,v.z-mid.z])));}catch{}}
  function clear(){
    if(!bound&&bones[0])scene.remove(bones[0]);
    if(helper)scene.remove(helper);dots.clear();gizmo.detach();model=sel=helper=null;bones=[];history=[];bound=false;
  }
  function start(kind){
    const m=model&&!bound?model:getPicked();
    if(!m?.isMesh||m.isSkinnedMesh){say('Select an unrigged model first.');return;}
    clear();model=m;type=kind;m.updateWorldMatrix(true,false);
    box=new THREE.Box3().setFromObject(m);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());mid.z=world(m).z;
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
    const other=drag.b.name.replace(/^(left|right)/,m=>m==='left'?'right':'left');
    const twin=mirror&&type==='human'&&other!==drag.b.name&&bones.find(b=>b.name===other);
    if(twin){pos.x=2*mid.x-pos.x;move(twin,pos);}
  });
  for(const n of ['pointerup','pointercancel'])addEventListener(n,()=>{if(drag){history.push(drag.before);drag=null;store();}orbit.enabled=true;});
  function bind(){
    if(!model||bound){say('Choose a rig first.');return;}
    model.updateWorldMatrix(true,false);bones[0].updateWorldMatrix(true,true);
    const g=model.geometry.clone().applyMatrix4(model.matrixWorld);
    const segs=bones.flatMap((b,i)=>b.children.filter(c=>c.isBone).map(c=>({i,line:new THREE.Line3(world(b),world(c))})));
    const A=g.attributes.position,v=new THREE.Vector3(),q=new THREE.Vector3(),ids=[],ws=[];
    for(let n=0;n<A.count;n++){
      v.fromBufferAttribute(A,n);let i=0,j=0,a=1e9,b=1e9;
      for(const s of segs){const d=s.line.closestPointToPoint(v,true,q).distanceToSquared(v);
        if(d<a){j=i;b=a;i=s.i;a=d;}else if(d<b){j=s.i;b=d;}}
      const wa=1/(a*a+1e-12),wb=1/(b*b+1e-12);ids.push(i,j,0,0);ws.push(wa/(wa+wb),wb/(wa+wb),0,0);
    }
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ids,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(ws,4));
    const skin=new THREE.SkinnedMesh(g,model.material);skin.frustumCulled=false;
    parts.remove(model);parts.add(skin);skin.add(bones[0]);skin.updateMatrixWorld(true);skin.bind(new THREE.Skeleton(bones));
    model=skin;bound=true;pick(skin);say('Rigged. Tap a dot and turn it to pose.');
  }
  return {
    start,bind,clear,look,owns:o=>o===model,
    focus(p){part=p;look();},
    mirror(){mirror=!mirror;return mirror;},
    undo(){if(!bound&&history.length){place(history.pop());store();}},
    reset(){if(bound)return;try{localStorage.removeItem(key());}catch{}if(model)start(type);},
    arms(){const c=bones.find(b=>b.name==='chest');if(!c||bound){say('Start a Human rig first.');return;}arms(c,.13,'2');},
    add(){if(!sel||bound){say('Tap a dot, then press + Joint.');return;}sel=joint('extra'+bones.length,sel,world(sel).add(new THREE.Vector3(.15,0,0)));part='all';},
    remove(){if(bound||!sel||sel===bones[0]){say('Tap a dot (not the hips) before binding.');return;}
      const gone=new Set();sel.traverse(b=>gone.add(b));sel.removeFromParent();bones=bones.filter(b=>!gone.has(b));
      [...dots.children].filter(d=>gone.has(d.userData.bone)).forEach(d=>dots.remove(d));sel=null;history=[];},
    rest(){if(bound)bones.forEach(b=>b.quaternion.identity());},
    tap(e){const b=near(e);if(bound&&b){sel=b;gizmo.setMode('rotate');gizmo.attach(b);return true;}return !!model&&!bound;},
    update(){const on=new Set(shown());for(const d of dots.children){d.userData.bone.getWorldPosition(d.position);d.visible=on.has(d);
      d.material=d.userData.bone===sel?lit:plain;d.scale.setScalar(Math.min(1.5,camera.position.distanceTo(d.position)*.3));}}
  };
}
