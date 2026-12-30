import * as THREE from 'three';
// Geometry-only anatomy classifier. It samples the mesh locally and never uploads it.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function symmetry(points,min,max,axis){
  const dims=[18,22,14],span=[max.x-min.x,max.y-min.y,max.z-min.z].map(v=>Math.max(v,1e-6)),vox=new Set();
  for(const p of points){const q=[p.x-min.x,p.y-min.y,p.z-min.z].map((v,i)=>clamp(Math.floor(v/span[i]*dims[i]),0,dims[i]-1));vox.add(q.join(','));}
  let matched=0;
  for(const key of vox){const q=key.split(',').map(Number),r=[...q];r[axis==='x'?0:2]=dims[axis==='x'?0:2]-1-r[axis==='x'?0:2];let found=false;
    for(let x=-1;x<=1&&!found;x++)for(let y=-1;y<=1&&!found;y++)for(let z=-1;z<=1&&!found;z++)if(vox.has(`${r[0]+x},${r[1]+y},${r[2]+z}`))found=true;
    if(found)matched++;
  }
  return vox.size?matched/vox.size:0;
}
export function scanAnatomy(model){
  if(!model?.traverse)throw new Error('Select a 3D model before scanning.');model.updateWorldMatrix(true,true);
  let skinned=false;model.traverse(o=>{if(o.isSkinnedMesh)skinned=true;});if(skinned)throw new Error('This model already has a skin. Reset its rig before scanning again.');
  const points=[],v=new (model.position.constructor)(0,0,0);let sourceVertices=0;
  model.traverse(o=>{if(!o.isMesh||!o.visible||!o.geometry?.attributes?.position)return;const p=o.geometry.attributes.position;sourceVertices+=p.count;const stride=Math.max(1,Math.ceil(p.count/10000));for(let i=0;i<p.count;i+=stride)points.push(v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).clone());});
  if(points.length<24)throw new Error('There is not enough mesh geometry for a useful shape scan.');
  const min={x:Infinity,y:Infinity,z:Infinity},max={x:-Infinity,y:-Infinity,z:-Infinity};for(const p of points){for(const k of ['x','y','z']){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}}
  const width=max.x-min.x,height=max.y-min.y,depth=max.z-min.z,horizontal=Math.max(width,depth),short=Math.min(width,depth),verticality=height/Math.max(horizontal,1e-6),elongation=horizontal/Math.max(height,1e-6),symX=symmetry(points,min,max,'x'),symZ=symmetry(points,min,max,'z'),lateral=width>=depth?symX:symZ,roundPlan=short/Math.max(horizontal,1e-6);
  let type='creature',reason='The silhouette does not strongly match a standard body layout.';
  if(verticality>=.82&&symX>=.23){type='human';reason='Upright proportions and bilateral structure suggest a humanoid.';}
  else if(width>=height*1.05&&width>=depth*1.35&&symX>=.26){type='bird';reason='A broad balanced span suggests a winged body.';}
  else if(elongation>=2.35&&roundPlan<.64){type='serpent';reason='The mesh is strongly elongated along one horizontal axis.';}
  else if(elongation>=1.12&&lateral>=.25){if(roundPlan>=.62&&symX>=.2&&symZ>=.2){type='spider';reason='The plan view is broad in two directions, suggesting radial or multi-limb anatomy.';}else{type='animal';reason='A horizontal, roughly bilateral shape suggests a quadruped.';}}
  else if(verticality>=.58&&symX>=.18){type='human';reason='The model is mostly upright; a humanoid rig is the closest starting point.';}
  const confidence=type==='human'?clamp(.52+(verticality-.7)*.26+(symX-.25)*.16,.35,.91):type==='serpent'?clamp(.55+(elongation-2.1)*.12+(1-roundPlan)*.12,.35,.91):type==='bird'?clamp(.53+(width/Math.max(height,1e-6)-1)*.15+(symX-.2)*.15,.35,.91):type==='spider'?clamp(.5+(roundPlan-.5)*.25+(symX+symZ-.4)*.12,.35,.91):type==='animal'?clamp(.52+(elongation-1)*.14+(lateral-.2)*.16,.35,.91):.48;
  const presets={human:'Humanoid',animal:'Quadruped',bird:'Bird / winged',spider:'Multi-limbed',serpent:'Serpentine',creature:'Custom creature'};
  return {type,label:presets[type],confidence:Math.round(confidence*100),reason,dimensions:{x:+width.toFixed(3),y:+height.toFixed(3),z:+depth.toFixed(3)},symmetry:{x:Math.round(symX*100),z:Math.round(symZ*100)},analysedPoints:points.length,sourceVertices,warning:'This is a geometry-based suggestion, not semantic AI. Clothing, overlapping parts, pose and unusual silhouettes can affect the result. Inspect and adjust every joint before binding.'};
}
