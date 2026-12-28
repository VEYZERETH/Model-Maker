import * as THREE from 'three';
const ALIAS={spine1:'chest',spine2:'upperchest',leftarm:'leftupperarm',rightarm:'rightupperarm',leftforearm:'leftlowerarm',rightforearm:'rightlowerarm',
  leftupleg:'leftupperleg',rightupleg:'rightupperleg',leftleg:'leftlowerleg',rightleg:'rightlowerleg',lefttoebase:'lefttoes',righttoebase:'righttoes',pelvis:'hips'};
const norm=n=>{let s=n.toLowerCase().replace(/^.*mixamorig\d*/,'').replace(/[^a-z0-9]/g,'').replace('pinky','little').replace(/hand(thumb|index|middle|ring|little)/,'$1');return ALIAS[s]||s;};
const bonesOf=o=>{const l=[];o.traverse(b=>{if(b.isBone)l.push(b);});return l;};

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
    for(const b of to){
      const above=world.get(b.parent)||new THREE.Quaternion(),m=from.get(norm(b.name));
      const want=m?m.b.getWorldQuaternion(new THREE.Quaternion()).multiply(m.rest):above.clone();
      world.set(b,want);if(rot.has(b))rot.get(b).push(...above.clone().invert().multiply(want).toArray());
    }
    if(scale){src.getWorldPosition(p).sub(start).multiplyScalar(scale).add(hips.position);move.push(p.x,p.y,p.z);}
  }
  mixer.stopAllAction();mixer.uncacheRoot(source);
  const tracks=pairs.map(b=>new THREE.QuaternionKeyframeTrack(b.name+'.quaternion',times,rot.get(b)));
  if(scale)tracks.push(new THREE.VectorKeyframeTrack('Hips.position',times,move));
  return new THREE.AnimationClip(clip.name||'Imported',clip.duration,tracks);
}

// Stage 3 walk: shoulder pivot is responsible for forward/back arm swing.
// Same local-Y rotation on mirrored shoulder positions moves the arms in opposite directions.
export function preset(kind){
  const N=30,dur=kind==='Walk'?1.1:kind==='Wave'?1.6:3,times=[...Array(N+1).keys()].map(i=>dur*i/N),sin=Math.sin;
  const pose=a=>{
    const r={Spine:[0,0,0],Head:[0,0,0]};
    if(kind==='Walk'){
      for(const n of ['Left','Right'])r[n+'Shoulder']=[0,0,.72*sin(a)];
      for(const [n,s] of [['Left',1],['Right',-1]]){
        r[n+'UpperLeg']=[0,-.50*s*sin(a),0];
        r[n+'LowerLeg']=[0,.80*Math.max(0,s*Math.cos(a)),0];
      }
      r.Spine=[0,.045*sin(a),0];
    }
    if(kind==='Idle'){r.Spine=[0,.018*sin(a),0];r.Head=[0,-.014*sin(a),0];}
    if(kind==='Wave'){
      r.RightShoulder=[0,0,-.72];
      r.RightUpperArm=[-.28,0,0];
      r.RightLowerArm=[-1.15-.38*sin(2*a),0,0];
    }
    return r;
  };
  const keys=times.map((t,i)=>pose(i/N*Math.PI*2)),X=new THREE.Vector3(1,0,0),Y=new THREE.Vector3(0,1,0),Z=new THREE.Vector3(0,0,1);
  return new THREE.AnimationClip(kind,dur,Object.keys(keys[0]).map(name=>new THREE.QuaternionKeyframeTrack(name+'.quaternion',times,
    keys.flatMap(k=>{
      const v=k[name]||[0,0,0];
      return new THREE.Quaternion().setFromAxisAngle(X,v[1]||0)
        .multiply(new THREE.Quaternion().setFromAxisAngle(Z,v[0]||0))
        .multiply(new THREE.Quaternion().setFromAxisAngle(Y,v[2]||0)).toArray();
    }))));
}

export function setupAnim({parts,clips,getPicked,say,list}){
  let mixer=null,action=null,model=null,rest=[];
  let timelineName='Custom',timelineDuration=2,timelineFrame=0,timelineKeys=new Map(),timelineBase=null,timelineClip=null;
  const fps=30;
  const rigged=()=>{const p=getPicked();if(p&&bonesOf(p).length)return p;return parts.children.find(o=>bonesOf(o).length);};
  const refresh=()=>{const m=rigged();list.replaceChildren(...(clips.get(m)||[]).map((c,i)=>new Option(c.name,i)));};
  const capturePose=m=>bonesOf(m).map(b=>({name:b.name,p:b.position.toArray(),q:b.quaternion.toArray()}));

  function restoreRest(){
    for(const [b,p,q] of rest){b.position.copy(p);b.quaternion.copy(q);}
  }
  function stop(){
    if(mixer)mixer.stopAllAction();
    action=null;restoreRest();
  }
  function ensureMixer(m){
    if(m!==model){
      stop();model=m;rest=bonesOf(m).map(b=>[b,b.position.clone(),b.quaternion.clone()]);
      mixer=new THREE.AnimationMixer(m);
    }else if(!mixer){
      rest=bonesOf(m).map(b=>[b,b.position.clone(),b.quaternion.clone()]);
      mixer=new THREE.AnimationMixer(m);
    }
  }
  function play(clip){
    const m=rigged();if(!m){say('Rig a character and press Bind first.');return;}
    ensureMixer(m);mixer.stopAllAction();restoreRest();
    action=mixer.clipAction(clip);action.reset().play();action.paused=false;
    say('Playing '+clip.name+'.');
  }
  function keep(m,clip){
    const old=clips.get(m)||[],next=old.filter(c=>c.name!==clip.name);
    next.push(clip);clips.set(m,next);m.animations=next;refresh();list.value=next.length-1;
  }
  function updateTimelineStatus(message=''){
    const status=document.querySelector('#animTimelineStatus');
    if(status)status.textContent=message||timelineKeys.size+' keyframe(s) · Frame '+timelineFrame+' · '+(timelineFrame/fps).toFixed(2)+'s / '+timelineDuration.toFixed(2)+'s';
    const range=document.querySelector('#animTimelineRange');
    if(range){range.max=String(Math.max(1,Math.round(timelineDuration*fps)));range.value=String(timelineFrame);}
    const frame=document.querySelector('#animTimelineFrame');if(frame)frame.value=String(timelineFrame);
    const duration=document.querySelector('#animTimelineDuration');if(duration)duration.value=String(timelineDuration);
  }
  function makeTimelineClip(){
    const m=rigged();if(!m)throw new Error('Bind a character before creating animation keyframes.');
    const sorted=[...timelineKeys.keys()].sort((a,b)=>a-b);
    if(sorted.length<2)throw new Error('Capture at least two poses at different frames.');
    const base=new Map((timelineBase||capturePose(m)).map(p=>[p.name,p]));
    const times=sorted.map(f=>f/fps),tracks=[];
    for(const bone of bonesOf(m)){
      const samples=sorted.map(frame=>timelineKeys.get(frame)?.get(bone.name)||base.get(bone.name)||{p:bone.position.toArray(),q:bone.quaternion.toArray()});
      tracks.push(new THREE.QuaternionKeyframeTrack(bone.name+'.quaternion',times,samples.flatMap(p=>p.q)));
      tracks.push(new THREE.VectorKeyframeTrack(bone.name+'.position',times,samples.flatMap(p=>p.p)));
    }
    const duration=Math.max(timelineDuration,sorted[sorted.length-1]/fps);
    timelineClip=new THREE.AnimationClip(timelineName,duration,tracks);keep(m,timelineClip);return timelineClip;
  }
  function newTimeline(){
    const m=rigged();if(!m){say('Rig and bind a character first.');return;}
    stop();timelineKeys.clear();timelineFrame=0;timelineBase=capturePose(m);timelineClip=null;
    const name=document.querySelector('#animTimelineName');timelineName=name?.value.trim()||'Custom';
    updateTimelineStatus('New animation ready. Pose the character, choose a frame, then capture a keyframe.');
  }
  function recordKeyframe(){
    const m=rigged();if(!m){say('Bind a character first.');return;}
    if(!timelineBase)timelineBase=capturePose(m);
    const name=document.querySelector('#animTimelineName');if(name?.value.trim())timelineName=name.value.trim();
    timelineKeys.set(timelineFrame,new Map(capturePose(m).map(p=>[p.name,p])));
    timelineClip=null;updateTimelineStatus();
  }
  function setTimelineFrame(frame){
    timelineFrame=Math.max(0,Math.min(Math.round(timelineDuration*fps),Math.round(Number(frame)||0)));
    if(timelineClip&&mixer&&action){
      action.paused=true;action.time=timelineFrame/fps;action.enabled=true;mixer.update(0);
    }
    updateTimelineStatus();
  }
  function setTimelineDuration(v){
    timelineDuration=Math.max(.25,Math.min(30,Number(v)||2));
    timelineFrame=Math.min(timelineFrame,Math.round(timelineDuration*fps));timelineClip=null;updateTimelineStatus();
  }
  function exportClip(){
    const m=rigged(),clip=clips.get(m)?.[+list.value];if(!clip){say('Select an animation to export.');return;}
    const data=JSON.stringify(THREE.AnimationClip.toJSON(clip),null,2);
    const blob=new Blob([data],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=(clip.name||'animation').replace(/[^a-z0-9_-]/gi,'_')+'.animation.json';a.click();URL.revokeObjectURL(url);
    say('Animation JSON exported.');
  }
  function buildTimelineUI(){
    const panel=document.querySelector('#ta');if(!panel||document.querySelector('#animTimelineTools'))return;
    const box=document.createElement('details');box.id='animTimelineTools';box.open=true;box.className='guide';
    box.innerHTML=[
      '<summary>Stage 3 · Animation timeline & keyframes</summary>',
      '<div class="row" style="margin-top:8px"><label>Clip name <input id="animTimelineName" value="Custom" maxlength="32"></label><label>Duration (sec) <input id="animTimelineDuration" type="number" min="0.25" max="30" step="0.25" value="2" style="width:82px"></label></div>',
      '<div class="row"><button type="button" id="animTimelineNew">New animation</button><button type="button" id="animTimelineKey" class="on">Capture keyframe</button><button type="button" id="animTimelineBuild">Build / update clip</button></div>',
      '<label class="small-note">Timeline frame <input id="animTimelineRange" type="range" min="0" max="60" step="1" value="0"></label>',
      '<div class="row"><label>Frame <input id="animTimelineFrame" type="number" min="0" value="0" style="width:76px"></label><button type="button" id="animTimelinePlay">Play timeline</button><button type="button" id="animTimelineStop">Stop</button><button type="button" id="animTimelineExport">Export JSON</button></div>',
      '<p class="small-note" id="animTimelineStatus">Create an animation, pose the character, and capture keyframes at different frames. Build the clip to add it to the animation list.</p>'
    ].join('');
    panel.append(box);
    box.querySelector('#animTimelineNew').onclick=newTimeline;
    box.querySelector('#animTimelineKey').onclick=recordKeyframe;
    box.querySelector('#animTimelineBuild').onclick=()=>{try{const c=makeTimelineClip();play(c);updateTimelineStatus('Clip built and added to your project.');}catch(e){say(e.message);updateTimelineStatus(e.message);}};
    box.querySelector('#animTimelineRange').oninput=e=>setTimelineFrame(e.target.value);
    box.querySelector('#animTimelineFrame').onchange=e=>setTimelineFrame(e.target.value);
    box.querySelector('#animTimelineDuration').onchange=e=>setTimelineDuration(e.target.value);
    box.querySelector('#animTimelinePlay').onclick=()=>{try{play(timelineClip||makeTimelineClip());}catch(e){say(e.message);}};
    box.querySelector('#animTimelineStop').onclick=()=>{stop();updateTimelineStatus('Playback stopped; character returned to its captured rest pose.');};
    box.querySelector('#animTimelineExport').onclick=exportClip;
  }
  let last=0;(function tick(t=0){mixer?.update(Math.min(.1,(t-last)/1000));last=t;requestAnimationFrame(tick);})();
  buildTimelineUI();
  return {
    stop,refresh,get active(){return !!mixer;},
    add(kind){const m=rigged();if(!m){say('Rig a character and press Bind first.');return;}ensureMixer(m);const c=preset(kind);keep(m,c);play(c);},
    playSelected(){const c=clips.get(rigged())?.[+list.value];if(c)play(c);else say('Add or import an animation first.');},
    bring(source,found){const m=rigged();if(!m){say('Rig a character and press Bind first.');return;}if(!found.length){say('That file has no animation.');return;}ensureMixer(m);const made=found.map(c=>retarget(source,c,m));made.forEach(c=>keep(m,c));play(made[made.length-1]);},
    remove(){const m=rigged(),l=clips.get(m);if(!l?.length)return;stop();l.splice(+list.value,1);m.animations=l;refresh();say('Animation removed.');},
    newTimeline,recordKeyframe,setTimelineFrame,buildTimelineClip
  };
}
