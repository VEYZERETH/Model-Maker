import * as THREE from 'three';
const ALIAS={spine1:'chest',spine2:'upperchest',leftarm:'leftupperarm',rightarm:'rightupperarm',leftforearm:'leftlowerarm',rightforearm:'rightlowerarm',
  leftupleg:'leftupperleg',rightupleg:'rightupperleg',leftleg:'leftlowerleg',rightleg:'rightlowerleg',lefttoebase:'lefttoes',righttoebase:'righttoes',pelvis:'hips'};
// Makes names from different tools comparable (Mixamo and similar)
const norm=n=>{let s=n.toLowerCase().replace(/^.*mixamorig\d*/,'').replace(/[^a-z0-9]/g,'').replace('pinky','little').replace(/hand(thumb|index|middle|ring|little)/,'$1');return ALIAS[s]||s;};
const bonesOf=o=>{const l=[];o.traverse(b=>{if(b.isBone)l.push(b);});return l;};

// Copies a clip from one skeleton to ours. Our rest rotations are all zero, so we copy each bone's turn away from its own rest.
export function retarget(source,clip,target){
  const from=new Map(),to=bonesOf(target);source.updateMatrixWorld(true);
  for(const b of bonesOf(source)){const k=norm(b.name);if(!from.has(k))from.set(k,{b,rest:b.getWorldQuaternion(new THREE.Quaternion()).invert()});}
  const pairs=to.filter(b=>from.has(norm(b.name)));
  if(pairs.length<8)throw new Error('the bone names do not match');
  const hips=to.find(b=>b.name==='Hips'),src=from.get('hips')?.b,start=src?.getWorldPosition(new THREE.Vector3());
  const scale=hips&&start&&Math.abs(start.y)>1e-4?hips.position.y/start.y:0;
  const mixer=new THREE.AnimationMixer(source);mixer.clipAction(clip).play();
  const times=[],rot=new Map(pairs.map(b=>[b,[]])),move=[],p=new THREE.Vector3(),frames=Math.min(900,Math.ceil(clip.duration*30));
  for(let f=0;f<=frames;f++){
    const t=clip.duration*f/frames;mixer.setTime(Math.min(t,clip.duration-1e-4));source.updateMatrixWorld(true);times.push(t);
    const world=new Map();
    for(const b of to){ // parents come before children
      const above=world.get(b.parent)||new THREE.Quaternion(),m=from.get(norm(b.name));
      const want=m?m.b.getWorldQuaternion(new THREE.Quaternion()).multiply(m.rest):above.clone();
      world.set(b,want);if(rot.has(b))rot.get(b).push(...above.clone().invert().multiply(want).toArray());}
    if(scale){src.getWorldPosition(p).sub(start).multiplyScalar(scale).add(hips.position);move.push(p.x,p.y,p.z);}
  }
  mixer.stopAllAction();mixer.uncacheRoot(source);
  const tracks=pairs.map(b=>new THREE.QuaternionKeyframeTrack(b.name+'.quaternion',times,rot.get(b)));
  if(scale)tracks.push(new THREE.VectorKeyframeTrack('Hips.position',times,move));
  return new THREE.AnimationClip(clip.name||'Imported',clip.duration,tracks);
}

// Built-in loops for the named humanoid skeleton:
// [front-plane roll around Z, forward/back tilt around X, fore-aft arm swing around Y]
export function preset(kind){
  const N=24,dur=kind==='Walk'?1.1:kind==='Wave'?1.6:3,times=[...Array(N+1).keys()].map(i=>dur*i/N),sin=Math.sin;
  const pose=a=>{const r={LeftUpperArm:[-1.3,0],RightUpperArm:[1.3,0],Spine:[0,0],Head:[0,0]};
    if(kind==='Walk')for(const [n,s] of [['Left',1],['Right',-1]]){
      // Shoulder is the actual arm pivot. Rotate it around Y for fore/aft swing;
      // the opposite arm direction makes the two arms swing in opposition.
      // A small Z adduction brings the A-pose arms closer to a natural walking pose.
      r[n+'Shoulder']=[-.38*s,0,.34*sin(a)];
      r[n+'UpperArm']=[0,0,0];
      r[n+'LowerArm']=[0,0,0];
      r[n+'UpperLeg']=[0,-.5*s*sin(a)];r[n+'LowerLeg']=[0,.8*Math.max(0,s*Math.cos(a))];
      r.Spine=[0,.06];}
    if(kind==='Idle'){r.Spine=[0,.025*sin(a)];r.Head=[0,-.02*sin(a)];r.LeftUpperArm=[-1.3+.03*sin(a),0];r.RightUpperArm=[1.3-.03*sin(a),0];}
    if(kind==='Wave'){r.RightUpperArm=[-.35,0];r.RightLowerArm=[-1.3-.4*sin(2*a),0];}
    return r;};
  const keys=times.map((t,i)=>pose(i/N*Math.PI*2)),X=new THREE.Vector3(1,0,0),Y=new THREE.Vector3(0,1,0),Z=new THREE.Vector3(0,0,1);
  return new THREE.AnimationClip(kind,dur,Object.keys(keys[0]).map(name=>new THREE.QuaternionKeyframeTrack(name+'.quaternion',times,
    keys.flatMap(k=>{
      const v=k[name];
      return new THREE.Quaternion().setFromAxisAngle(X,v[1]||0)
        .multiply(new THREE.Quaternion().setFromAxisAngle(Z,v[0]||0))
        .multiply(new THREE.Quaternion().setFromAxisAngle(Y,v[2]||0)).toArray();
    }))));
}

export function setupAnim({parts,clips,getPicked,say,list}){
  let mixer=null,action=null,model=null,rest=[];
  const rigged=()=>{const p=getPicked();if(p&&bonesOf(p).length)return p;return parts.children.find(o=>bonesOf(o).length);};
  const refresh=()=>{const m=rigged();list.replaceChildren(...(clips.get(m)||[]).map((c,i)=>new Option(c.name,i)));};
  function stop(){
    if(!mixer)return;mixer.stopAllAction();mixer=action=null;
    for(const [b,p,q] of rest){b.position.copy(p);b.quaternion.copy(q);}
  }
  function play(clip){
    const m=rigged();if(!m){say('Rig a character and press Bind first.');return;}
    if(m!==model)stop();
    if(!mixer){model=m;rest=bonesOf(m).map(b=>[b,b.position.clone(),b.quaternion.clone()]);mixer=new THREE.AnimationMixer(m);}
    const next=mixer.clipAction(clip);next.reset().play();
    if(action&&action!==next)action.crossFadeTo(next,.3,false);
    action=next;say('Playing '+clip.name+'.');
  }
  function keep(m,clip){const l=(clips.get(m)||[]).filter(c=>c.name!==clip.name);clips.set(m,[...l,clip]);refresh();list.value=l.length;}
  let last=0;(function tick(t=0){mixer?.update(Math.min(.1,(t-last)/1000));last=t;requestAnimationFrame(tick);})();
  return {
    stop,refresh,get active(){return !!mixer;},
    add(kind){const m=rigged();if(!m){say('Rig a character and press Bind first.');return;}const c=preset(kind);keep(m,c);play(c);},
    playSelected(){const c=clips.get(rigged())?.[+list.value];if(c)play(c);else say('Add or import an animation first.');},
    bring(source,found){const m=rigged();if(!m){say('Rig a character and press Bind first.');return;}
      if(!found.length){say('That file has no animation.');return;}
      stop();const made=found.map(c=>retarget(source,c,m));made.forEach(c=>keep(m,c));play(made[made.length-1]);},
    remove(){const m=rigged(),l=clips.get(m);if(!l?.length)return;stop();l.splice(+list.value,1);refresh();say('Animation removed.');}
  };
}
