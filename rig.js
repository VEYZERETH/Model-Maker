import * as THREE from 'three';
export function setupRig({scene,parts,gizmo,say,getPicked,pick}){
  let model=null,bones=[],helper=null,sel=null,bound=false;
  const dots=new THREE.Group();scene.add(dots);
  const dotGeo=new THREE.SphereGeometry(.025,8,6),dotMat=new THREE.MeshBasicMaterial({color:'#ffb43a',depthTest:false});
  let box,size,mid;
  const at=(x,y)=>new THREE.Vector3(mid.x+x*size.x,box.min.y+y*size.y,mid.z);
  function joint(name,parent,world){
    const b=new THREE.Bone();b.name=name;
    if(parent){parent.updateWorldMatrix(true,false);b.position.copy(parent.worldToLocal(world.clone()));parent.add(b);}
    else{b.position.copy(world);scene.add(b);}
    const d=new THREE.Mesh(dotGeo,dotMat);d.userData.bone=b;d.renderOrder=9;dots.add(d);bones.push(b);return b;
  }
  const chain=(name,parent,pts)=>pts.reduce((p,[x,y],i)=>joint(name+i+'_'+bones.length,p,at(x,y)),parent);
  function arms(chest,y){
    for(const s of [-1,1]){
      const n=s<0?'left':'right';
      const hand=chain(n+'Arm',chest,[[s*.12,y],[s*.25,y-.02],[s*.37,y-.04]]);
      ['thumb','index','middle','ring','little'].forEach((f,i)=>{
        const dy=y-.02-i*.012;chain(n+f,hand,[[s*.41,dy],[s*.44,dy],[s*.47,dy]]);});
    }
  }
  function human(){
    const hips=joint('hips',null,at(0,.5)),chest=chain('spine',hips,[[0,.6],[0,.72]]);
    chain('head',chest,[[0,.82],[0,.9],[0,.99]]);arms(chest,.76);
    for(const s of [-1,1])chain(s<0?'leftLeg':'rightLeg',hips,[[s*.08,.47],[s*.09,.26],[s*.1,.05],[s*.13,.01]]);
  }
  function animal(){ // side view, head on the right
    const hips=joint('hips',null,at(-.25,.6)),chest=chain('spine',hips,[[0,.62],[.2,.62]]);
    chain('neck',chest,[[.3,.72],[.38,.82],[.48,.8]]);chain('tail',hips,[[-.33,.65],[-.4,.6],[-.48,.52]]);
    for(const [n,p,x] of [['back',hips,-.27],['backFar',hips,-.18],['front',chest,.2],['frontFar',chest,.28]])
      chain(n+'Leg',p,[[x,.45],[x,.25],[x+.02,.04]]);
  }
  function clear(){
    if(!bound&&bones[0])scene.remove(bones[0]);
    if(helper)scene.remove(helper);dots.clear();gizmo.detach();model=sel=helper=null;bones=[];bound=false;
  }
  function start(type){
    const m=getPicked();
    if(!m?.isMesh||m.isSkinnedMesh){say('Select an unrigged picture model or shape first.');return;}
    clear();model=m;box=new THREE.Box3().setFromObject(m);size=box.getSize(new THREE.Vector3());mid=box.getCenter(new THREE.Vector3());
    if(type==='human')human();else if(type==='animal')animal();else chain('spine',joint('root',null,at(0,.3)),[[0,.5],[0,.7]]);
    helper=new THREE.SkeletonHelper(bones[0]);scene.add(helper);gizmo.setMode('translate');
    say('Tap a dot and drag it into place, starting from the hips. Then press Bind.');
  }
  function bind(){
    if(!model||bound){say('Choose a rig type first.');return;}
    model.updateWorldMatrix(true,false);bones[0].updateWorldMatrix(true,true);
    const g=model.geometry.clone().applyMatrix4(model.matrixWorld);
    const segs=bones.flatMap((b,i)=>b.children.filter(c=>c.isBone).map(c=>({i,line:new THREE.Line3(b.getWorldPosition(new THREE.Vector3()),c.getWorldPosition(new THREE.Vector3()))})));
    const P=g.attributes.position,v=new THREE.Vector3(),q=new THREE.Vector3(),ids=[],ws=[];
    for(let n=0;n<P.count;n++){
      v.fromBufferAttribute(P,n);
      const [a,b=a]=segs.map(s=>({i:s.i,d:s.line.closestPointToPoint(v,true,q).distanceTo(v)})).sort((x,y)=>x.d-y.d);
      const wa=1/(a.d**4+1e-9),wb=1/(b.d**4+1e-9);
      ids.push(a.i,b.i,0,0);ws.push(wa/(wa+wb),wb/(wa+wb),0,0);
    }
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ids,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(ws,4));
    const skin=new THREE.SkinnedMesh(g,model.material);skin.frustumCulled=false;
    parts.remove(model);parts.add(skin);skin.add(bones[0]);skin.updateMatrixWorld(true);skin.bind(new THREE.Skeleton(bones));
    model=skin;bound=true;pick(skin);say('Rigged. Tap a dot and turn it to pose.');
  }
  return {
    start,bind,clear,
    owns:o=>o===model,
    arms(){const c=bones.find(b=>b.name.startsWith('spine1'));if(!c||bound){say('Start a Human rig first.');return;}arms(c,.66);},
    add(){if(!sel||bound){say('Tap a dot first, before binding.');return;}
      sel=joint('extra'+bones.length,sel,sel.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(.2,0,0)));gizmo.attach(sel);},
    tap(ray){const hit=ray.intersectObjects(dots.children)[0];if(!hit)return false;
      sel=hit.object.userData.bone;gizmo.setMode(bound?'rotate':'translate');gizmo.attach(sel);return true;},
    update(){for(const d of dots.children)d.userData.bone.getWorldPosition(d.position);}
  };
}
