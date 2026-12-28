import * as THREE from 'three';

// Phase 2 geometric anatomy scan. This is a shape-based estimate, not semantic AI.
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
      for(let ox=-1;ox<=1;ox++){const xx=rx+ox;if(xx<0||xx>=nx)continue;if(vox.has(`${xx},${yy},${zz}`)){found=true;break;}}
    }
    if(found)hit++;
  }
  return vox.size?hit/vox.size:0;
}

function sampleModel(model){
  if(!model?.traverse)throw new Error('Select a 3D model before scanning.');
  model.updateWorldMatrix(true,true);
  let skinned=false;model.traverse(o=>{if(o.isSkinnedMesh)skinned=true;});
  if(skinned)throw new Error('This model already has a skeleton. Rebuild it as an editable mesh before scanning again.');
  const points=[],v=new THREE.Vector3();let sourceVertices=0;
  model.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.geometry?.attributes?.position||mesh.visible===false)return;
    const a=mesh.geometry.attributes.position;sourceVertices+=a.count;
    const stride=Math.max(1,Math.ceil(a.count/12000));
    for(let i=0;i<a.count;i+=stride){v.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld);points.push(v.clone());}
  });
  if(points.length<24)throw new Error('Not enough mesh geometry to identify a body shape.');
  const min=new THREE.Vector3(Infinity,Infinity,Infinity),max=new THREE.Vector3(-Infinity,-Infinity,-Infinity);
  for(const p of points){min.min(p);max.max(p);}
  return {points,min,max,sourceVertices};
}

function anatomyProfile(points,min,max){
  const h=Math.max(max.y-min.y,1e-6),w=Math.max(max.x-min.x,1e-6),d=Math.max(max.z-min.z,1e-6);
  const bandCount=18,bands=[];
  for(let i=0;i<bandCount;i++){
    const low=min.y+h*i/bandCount,high=min.y+h*(i+1)/bandCount;
    const p=points.filter(v=>v.y>=low&&(i===bandCount-1?v.y<=high:v.y<high));
    if(!p.length){bands.push({band:i,count:0,spanX:0,spanZ:0});continue;}
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
    for(const v of p){x0=Math.min(x0,v.x);x1=Math.max(x1,v.x);z0=Math.min(z0,v.z);z1=Math.max(z1,v.z);}
    bands.push({band:i,count:p.length,spanX:+((x1-x0)/w).toFixed(3),spanZ:+((z1-z0)/d).toFixed(3)});
  }
  const cx=(min.x+max.x)/2,cy=min.y;
  const upper=points.filter(v=>(v.y-cy)/h>.56&&(v.y-cy)/h<.88);
  const lower=points.filter(v=>(v.y-cy)/h>.04&&(v.y-cy)/h<.48);
  const sideThreshold=w*.17;
  const upperSides=[
    upper.filter(v=>v.x>cx+sideThreshold).length,
    upper.filter(v=>v.x<cx-sideThreshold).length
  ];
  const lowerSides=[
    lower.filter(v=>v.x>cx+w*.035&&v.x<cx+w*.40).length,
    lower.filter(v=>v.x<cx-w*.035&&v.x>cx-w*.40).length
  ];
  const enough=(n,total)=>n>=Math.max(8,total*.025);
  const armCandidates=upperSides.filter(n=>enough(n,upper.length)).length;
  const legCandidates=lowerSides.filter(n=>enough(n,lower.length)).length;
  const upperDepth=upper.length?Math.max(...upper.map(v=>v.z))-Math.min(...upper.map(v=>v.z)):0;
  const lowerDepth=lower.length?Math.max(...lower.map(v=>v.z))-Math.min(...lower.map(v=>v.z)):0;
  return {
    verticalBands:bands,
    candidateAppendages:{upperLateralSides:armCandidates,lowerLateralSides:legCandidates,
      upperDepthSpan:+(upperDepth/d).toFixed(3),lowerDepthSpan:+(lowerDepth/d).toFixed(3)},
    note:'Appendage counts are geometric candidates. Overlapping limbs, clothing, wings and separated mesh pieces can affect the estimate.'
  };
}

export function scanAnatomy(model){
  const {points,min,max,sourceVertices}=sampleModel(model);
  const dimensions={x:max.x-min.x,y:max.y-min.y,z:max.z-min.z};
  const {x:width,y:height,z:depth}=dimensions;
  if(![width,height,depth].every(Number.isFinite)||Math.max(width,height,depth)<1e-5)throw new Error('The model has no usable dimensions.');
  const horizontal=Math.max(width,depth),shortHorizontal=Math.min(width,depth);
  const verticality=height/Math.max(horizontal,1e-6),elongation=horizontal/Math.max(height,1e-6);
  const symX=symmetryScore(points,min,max,'x'),symZ=symmetryScore(points,min,max,'z');
  const lateralSym=width>=depth?symX:symZ,roundPlan=shortHorizontal/Math.max(horizontal,1e-6);
  const profile=anatomyProfile(points,min,max);
  let type='creature',reason='The silhouette does not strongly match a standard body layout.';
  const birdCandidate=width>=height*1.05&&width>=depth*1.35&&height>=depth*.7&&width/Math.max(height,1e-6)<3.3&&symX>=.28;
  if(verticality>=.82&&symX>=.26){type='human';reason='Upright proportions and left/right structure suggest a humanoid.';}
  else if(birdCandidate){type='bird';reason='A broad, balanced side-to-side span with a substantial body depth suggests wings.';}
  else if(elongation>=2.35&&roundPlan<.64){type='serpent';reason='The mesh is strongly elongated along one horizontal axis.';}
  else if(elongation>=1.12&&lateralSym>=.25){
    if(roundPlan>=.62&&symX>=.22&&symZ>=.22){type='spider';reason='The plan view is broad in two directions, suggesting radial or multi-limb anatomy.';}
    else{type='animal';reason='A horizontal, roughly bilateral body suggests a quadruped.';}
  }else if(verticality>=.58&&symX>=.18){type='human';reason='The model is mostly upright; a humanoid rig is the closest starting point.';}

  let confidence=.48;
  if(type==='human')confidence=.53+clamp((verticality-.7)*.28)+clamp((symX-.25)*.18);
  else if(type==='serpent')confidence=.56+clamp((elongation-2.1)*.12)+clamp((1-roundPlan)*.12);
  else if(type==='animal')confidence=.52+clamp((elongation-1)*.14)+clamp((lateralSym-.2)*.16);
  else if(type==='bird')confidence=.53+clamp((width/Math.max(height,1e-6)-1)*.15)+clamp((symX-.2)*.15);
  else if(type==='spider')confidence=.5+clamp((roundPlan-.5)*.25)+clamp((symX+symZ-.4)*.12);
  confidence=clamp(confidence,.35,.91);

  const base=type==='human'?'Starting rig: spine, head, two arms and two legs':
    type==='animal'?'Starting rig: spine, neck, head, four legs and tail':
    type==='bird'?'Starting rig: wings, legs, neck, head and tail':
    type==='spider'?'Starting rig: eight legs around a central body':
    type==='serpent'?'Starting rig: segmented body, neck and head':
    'Starting rig: central spine; add and reposition custom appendages';
  const c=profile.candidateAppendages;
  const hint=`Profile hints: ${c.upperLateralSides} upper lateral side(s), ${c.lowerLateralSides} lower lateral side(s) detected.`;
  const needsOrientation=height<Math.max(width,depth)*.65&&type==='human';
  return {
    type,label:LABELS[type],confidence:Math.round(confidence*100),reason,appendages:base+'; '+hint,
    dimensions:{x:+width.toFixed(3),y:+height.toFixed(3),z:+depth.toFixed(3)},
    symmetry:{x:Math.round(symX*100),z:Math.round(symZ*100)},
    analysedPoints:points.length,sourceVertices,
    profile,
    warning:(needsOrientation?'The model may be lying down. Rotate it upright before binding. ':'')+
      'Geometric candidates are suggestions, not guaranteed semantic limb recognition. Inspect and adjust the joints before Bind. '+profile.note
  };
}
