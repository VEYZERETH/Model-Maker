import * as THREE from 'three';

// Lightweight, on-device geometry analysis. No mesh data leaves the browser.
const LABELS={human:'Humanoid',animal:'Quadruped',bird:'Bird / winged',spider:'Multi-limbed',serpent:'Serpentine',creature:'Custom creature'};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));

function symmetryScore(points,min,max,axis){
  const nx=18,ny=22,nz=14,dx=Math.max(max.x-min.x,1e-6),dy=Math.max(max.y-min.y,1e-6),dz=Math.max(max.z-min.z,1e-6);
  const vox=new Set();
  for(const p of points){
    const x=clamp(Math.floor((p.x-min.x)/dx*nx),0,nx-1);
    const y=clamp(Math.floor((p.y-min.y)/dy*ny),0,ny-1);
    const z=clamp(Math.floor((p.z-min.z)/dz*nz),0,nz-1);
    vox.add(`${x},${y},${z}`);
  }
  let hit=0;
  for(const key of vox){
    const [x,y,z]=key.split(',').map(Number),rx=axis==='x'?nx-1-x:x,rz=axis==='z'?nz-1-z:z;
    let found=false;
    for(let oy=-1;oy<=1&&!found;oy++)for(let oz=-1;oz<=1&&!found;oz++){
      const yy=y+oy,zz=rz+oz;if(yy<0||yy>=ny||zz<0||zz>=nz)continue;
      for(let ox=-1;ox<=1;ox++){
        const xx=rx+ox;if(xx<0||xx>=nx)continue;
        if(vox.has(`${xx},${yy},${zz}`)){found=true;break;}
      }
    }
    if(found)hit++;
  }
  return vox.size?hit/vox.size:0;
}

function sampleModel(model){
  if(!model?.traverse)throw new Error('Select a 3D model before scanning.');
  model.updateWorldMatrix(true,true);
  let skinned=false;model.traverse(o=>{if(o.isSkinnedMesh)skinned=true;});
  if(skinned)throw new Error('This model already has a skeleton. Remove or select an unrigged mesh to scan it.');
  const points=[],v=new THREE.Vector3();let sourceVertices=0;
  model.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.geometry?.attributes?.position||mesh.visible===false)return;
    const a=mesh.geometry.attributes.position;sourceVertices+=a.count;
    const stride=Math.max(1,Math.ceil(a.count/9000));
    for(let i=0;i<a.count;i+=stride){v.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld);points.push(v.clone());}
  });
  if(points.length<24)throw new Error('Not enough mesh geometry to identify a body shape.');
  const min=new THREE.Vector3(Infinity,Infinity,Infinity),max=new THREE.Vector3(-Infinity,-Infinity,-Infinity);
  for(const p of points){min.min(p);max.max(p);}
  return {points,min,max,sourceVertices};
}

export function scanAnatomy(model){
  const {points,min,max,sourceVertices}=sampleModel(model);
  const dimensions={x:max.x-min.x,y:max.y-min.y,z:max.z-min.z};
  const {x:width,y:height,z:depth}=dimensions;
  if(![width,height,depth].every(Number.isFinite)||Math.max(width,height,depth)<1e-5)throw new Error('The model has no usable dimensions.');
  const horizontal=Math.max(width,depth),shortHorizontal=Math.min(width,depth);
  const verticality=height/Math.max(horizontal,1e-6),elongation=horizontal/Math.max(height,1e-6);
  const symX=symmetryScore(points,min,max,'x'),symZ=symmetryScore(points,min,max,'z');
  const lateralSym=width>=depth?symX:symZ;
  const roundPlan=shortHorizontal/Math.max(horizontal,1e-6);
  let type='creature',reason='The silhouette does not strongly match a standard body layout.';

  const birdCandidate=width>=height*1.05&&width>=depth*1.35&&height>=depth*.7&&width/Math.max(height,1e-6)<3.3&&symX>=.28;
  if(verticality>=.82&&symX>=.26){
    type='human';reason='Upright proportions and left/right structure suggest a humanoid.';
  }else if(birdCandidate){
    type='bird';reason='A broad, balanced side-to-side span with a substantial body depth suggests wings.';
  }else if(elongation>=2.35&&roundPlan<.64){
    type='serpent';reason='The mesh is strongly elongated along one horizontal axis.';
  }else if(elongation>=1.12&&lateralSym>=.25){
    if(roundPlan>=.62&&symX>=.22&&symZ>=.22){
      type='spider';reason='The plan view is broad in two directions, suggesting radial or multi-limb anatomy.';
    }else{
      type='animal';reason='A horizontal, roughly bilateral body suggests a quadruped.';
    }
  }else if(verticality>=.58&&symX>=.18){
    type='human';reason='The model is mostly upright; a humanoid rig is the closest starting point.';
  }

  let confidence=.48;
  if(type==='human')confidence=.53+clamp((verticality-.7)*.28)+clamp((symX-.25)*.18);
  else if(type==='serpent')confidence=.56+clamp((elongation-2.1)*.12)+clamp((1-roundPlan)*.12);
  else if(type==='animal')confidence=.52+clamp((elongation-1)*.14)+clamp((lateralSym-.2)*.16);
  else if(type==='bird')confidence=.53+clamp((width/Math.max(height,1e-6)-1)*.15)+clamp((symX-.2)*.15);
  else if(type==='spider')confidence=.5+clamp((roundPlan-.5)*.25)+clamp((symX+symZ-.4)*.12);
  confidence=clamp(confidence,.35,.91);

  const appendages=type==='human'?'Likely 2 arms and 2 legs':type==='animal'?'Starting rig: 4 legs, spine, neck, head and tail':type==='bird'?'Starting rig: 2 wings, 2 legs, neck, head and tail':type==='spider'?'Starting rig: 8 legs around a central body':type==='serpent'?'Starting rig: segmented spine and tail':'Starting rig: central spine; add or reposition extra limbs manually';
  const needsOrientation=height<Math.max(width,depth)*.65&&type==='human';
  return {
    type,label:LABELS[type],confidence:Math.round(confidence*100),reason,appendages,
    dimensions:{x:+width.toFixed(3),y:+height.toFixed(3),z:+depth.toFixed(3)},
    symmetry:{x:Math.round(symX*100),z:Math.round(symZ*100)},
    analysedPoints:points.length,sourceVertices,
    warning:needsOrientation?'The model may be lying down. Rotate it upright before binding.':'This is a geometric estimate, not a semantic AI guarantee. Inspect and adjust the joints before Bind.'
  };
}
