import * as THREE from 'three';
export function setupSculpt({view,camera,orbit,getPicked,say}){
  let mode=null,mesh=null,groups,group,links,radius=.18,down=false;const history=[],ray=new THREE.Raycaster();
  function prepare(m){ // weld matching points so seams never split
    if(m===mesh)return;mesh=m;m.geometry=m.geometry.clone();
    const P=m.geometry.attributes.position,map=new Map();groups=[];group=[];
    for(let i=0;i<P.count;i++){const k=[P.getX(i),P.getY(i),P.getZ(i)].map(n=>n.toFixed(4)).join();
      if(!map.has(k)){map.set(k,groups.length);groups.push([]);}group[i]=map.get(k);groups[group[i]].push(i);}
    links=groups.map(()=>new Set());const I=m.geometry.index;
    for(let i=0;i<I.count;i+=3){const t=[0,1,2].map(j=>group[I.getX(i+j)]);for(const a of t)for(const b of t)if(a!==b)links[a].add(b);}
  }
  function stroke(e,first){
    const m=getPicked();if(!m?.isMesh||m.isSkinnedMesh){say('Select an unrigged model to sculpt.');return false;}
    const r=view.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);
    const hit=ray.intersectObject(m)[0];if(!hit)return false;
    prepare(m);const g=m.geometry,P=g.attributes.position,N=g.attributes.normal,at=m.worldToLocal(hit.point.clone());
    if(first){history.push({g,data:P.array.slice()});if(history.length>15)history.shift();}
    const pos=i=>new THREE.Vector3().fromBufferAttribute(P,i),moves=[];
    groups.forEach((ids,n)=>{const p=pos(ids[0]),d=p.distanceTo(at);if(d>radius)return;
      const f=(1-d/radius)**2,to=p.clone();
      if(mode==='smooth'){const avg=new THREE.Vector3();links[n].forEach(k=>avg.add(pos(groups[k][0])));
        if(links[n].size)to.lerp(avg.divideScalar(links[n].size),f);}
      else{const nrm=new THREE.Vector3();ids.forEach(i=>nrm.add(new THREE.Vector3().fromBufferAttribute(N,i)));
        to.addScaledVector(nrm.normalize(),(mode==='puff'?1:-1)*f*radius*.07);}
      moves.push([ids,to]);});
    for(const [ids,to] of moves)for(const i of ids)P.setXYZ(i,to.x,to.y,to.z);
    P.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();g.computeBoundingBox();return true;
  }
  view.addEventListener('pointerdown',e=>{if(!mode||!e.isPrimary)return;if(stroke(e,true)){down=true;orbit.enabled=false;}},true);
  addEventListener('pointermove',e=>{if(down&&e.isPrimary)stroke(e);});
  for(const n of ['pointerup','pointercancel'])addEventListener(n,()=>{if(down){down=false;orbit.enabled=true;}});
  return {get active(){return !!mode;},set(m){mode=m;},radius(v){radius=v;},
    undo(){const h=history.pop();if(!h)return;h.g.attributes.position.array.set(h.data);h.g.attributes.position.needsUpdate=true;h.g.computeVertexNormals();}};
}
