import * as THREE from 'three';
// Change one bone's share of a vertex; the other (up to 3) shares rescale so the total stays 1
export function setWeight(ids,ws,o,bone,value,fallback){
  let k=[0,1,2,3].find(j=>ids[o+j]===bone&&ws[o+j]>0);
  if(k===undefined){if(value<=0)return;k=0;for(let j=1;j<4;j++)if(ws[o+j]<ws[o+k])k=j;ids[o+k]=bone;ws[o+k]=0;}
  let rest=0;for(let j=0;j<4;j++)if(j!==k)rest+=ws[o+j];
  value=Math.max(0,Math.min(1,value));
  if(rest<1e-6){const j=(k+1)%4;ids[o+j]=fallback;ws[o+j]=1-value;}
  else for(let j=0;j<4;j++)if(j!==k)ws[o+j]*=(1-value)/rest;
  ws[o+k]=value;
}
export function setupPaint({view,camera,orbit,gizmo,rig,say}){
  let mode=null,radius=.16,mirror=true,down=false,saved=[],bent=null;const history=[],ray=new THREE.Raycaster(),links=new WeakMap();
  const skins=()=>{const l=[];rig.info().model?.traverse(o=>{if(o.isSkinnedMesh)l.push(o);});return l;};
  const share=(g,i,b)=>{let t=0;for(let k=0;k<4;k++)if(g.attributes.skinIndex.array[i*4+k]===b)t+=g.attributes.skinWeight.array[i*4+k];return t;};
  function heat(){ // blue = no pull, green = half, red = full
    const {bones,sel}=rig.info(),b=bones.indexOf(sel),c=new THREE.Color();
    for(const m of skins()){const g=m.geometry,n=g.attributes.position.count,col=g.attributes.color||new THREE.BufferAttribute(new Float32Array(n*3),3);
      for(let i=0;i<n;i++){c.setHSL(.66*(1-(b<0?0:share(g,i,b))),1,.5);col.setXYZ(i,c.r,c.g,c.b);}
      col.needsUpdate=true;g.setAttribute('color',col);}
  }
  function show(on){
    for(const [m,mat,col] of saved){m.material=mat;if(col)m.geometry.setAttribute('color',col);else m.geometry.deleteAttribute('color');}saved=[];
    if(!on)return;const flat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
    for(const m of skins()){saved.push([m,m.material,m.geometry.attributes.color]);m.geometry.deleteAttribute('color');m.material=flat;}heat();
  }
  function neighbours(g){
    if(!links.has(g)){const l=Array.from({length:g.attributes.position.count},()=>new Set()),I=g.index;
      for(let i=0;I&&i<I.count;i+=3)for(let a=0;a<3;a++)for(let b=0;b<3;b++)if(a!==b)l[I.getX(i+a)].add(I.getX(i+b));links.set(g,l);}
    return links.get(g);
  }
  function brush(m,centre,bone){
    const {bones}=rig.info(),g=m.geometry,P=g.attributes.position,ids=g.attributes.skinIndex.array,ws=g.attributes.skinWeight.array,v=new THREE.Vector3();
    const up=Math.max(0,bones.indexOf(bones[bone].parent)),todo=[];
    for(let i=0;i<P.count;i++){const d=v.fromBufferAttribute(P,i).distanceTo(centre);if(d>radius)continue;
      const f=1-(d/radius)**2,now=share(g,i,bone);let to=now+(mode==='add'?.2:-.2)*f;
      if(mode==='smooth'){const n=[...neighbours(g)[i]];if(!n.length)continue;to=now+(n.reduce((a,j)=>a+share(g,j,bone),0)/n.length-now)*f;}
      todo.push([i,to]);}
    for(const [i,to] of todo)setWeight(ids,ws,i*4,bone,to,up);
    g.attributes.skinIndex.needsUpdate=true;g.attributes.skinWeight.needsUpdate=true;
  }
  function stroke(e,first){
    const {bones,sel}=rig.info(),b=bones.indexOf(sel);if(b<0){say('Tap a dot first to choose the bone to paint.');return false;}
    const r=view.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);
    const list=skins();list.forEach(m=>{m.computeBoundingSphere();m.boundingBox=null;});
    const hit=ray.intersectObjects(list)[0];if(!hit)return false;
    if(first){history.push(list.map(m=>[m.geometry,m.geometry.attributes.skinIndex.array.slice(),m.geometry.attributes.skinWeight.array.slice()]));if(history.length>10)history.shift();}
    const at=new THREE.Vector3().fromBufferAttribute(hit.object.geometry.attributes.position,hit.face.a);
    const other=sel.name.replace(/^(Left|Right)/,s=>s==='Left'?'Right':'Left'),twin=bones.findIndex(x=>x.name===other);
    const hips=new THREE.Vector3().setFromMatrixPosition(skins()[0].skeleton.boneInverses[0].clone().invert());
    for(const m of list){brush(m,at,b);if(mirror&&twin>=0&&other!==sel.name)brush(m,new THREE.Vector3(2*hips.x-at.x,at.y,at.z),twin);}
    heat();return true;
  }
  view.addEventListener('pointerdown',e=>{if(!mode||!e.isPrimary)return;
    if(rig.dotAt(e)){heat();say('Painting '+rig.info().sel.name+'. Red moves fully with this bone, blue not at all.');return;}
    if(stroke(e,true)){down=true;orbit.enabled=false;}},true);
  addEventListener('pointermove',e=>{if(down&&e.isPrimary)stroke(e);});
  for(const n of ['pointerup','pointercancel'])addEventListener(n,()=>{if(down){down=false;orbit.enabled=true;}});
  return {
    get active(){return !!mode;},
    set(m){if(m&&!rig.info().bound){say('Rig the model and press Bind first.');return false;}
      mode=m;gizmo.detach();show(!!m);if(m)say('Tap a dot to choose a bone, then drag on the body.');return true;},
    radius(v){radius=v;},mirror(){mirror=!mirror;return mirror;},
    bend(){const {sel}=rig.info();if(bent){bent.rotation.z=0;bent=null;return;}if(!sel){say('Tap a dot first.');return;}bent=sel;sel.rotation.z=.8;},
    undo(){for(const [g,i,w] of history.pop()||[]){g.attributes.skinIndex.array.set(i);g.attributes.skinWeight.array.set(w);g.attributes.skinIndex.needsUpdate=g.attributes.skinWeight.needsUpdate=true;}if(mode)heat();}
  };
}
