import * as THREE from 'three';
export function setupProject({parts,rig,clips,pick,say,busy,download}){
  const past=[],future=[],copies=new WeakMap();let now=null,ready=false,saved='';
  // unchanged mesh data is shared between undo steps to save phone memory
  const copy=a=>{let c=copies.get(a);if(!c||c.v!==a.version){c={v:a.version,d:a.array.slice()};copies.set(a,c);}return c.d;};
  function snap(){
    const nodes=[],sig=[];
    for(const root of parts.children)root.traverse(o=>{
      const g=o.geometry,attrs=g?Object.values(g.attributes).map(a=>[a,copy(a)]):[],mats=o.material?[o.material].flat():[];
      nodes.push({o,parent:o.parent,p:o.position.clone(),q:o.quaternion.clone(),s:o.scale.clone(),g,attrs,m:o.material,looks:mats.map(m=>[m,m.color?.getHex(),m.map])});
      sig.push(o.uuid,o.parent?.uuid,...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray(),g?.uuid,...attrs.map(([a])=>a.version),...mats.map(m=>m.uuid+m.color?.getHex()+m.map?.uuid));
    });
    const r=rig.state();
    if(r)sig.push(r.model.uuid,r.bound,JSON.stringify(r.joints));
    return {nodes,rig:r,sig:sig.join()};
  }
  function record(){
    if(!ready||busy())return;const s=snap();
    if(now&&s.sig!==now.sig){past.push(now);if(past.length>30)past.shift();future.length=0;}
    now=s;
  }
  function apply(s){
    rig.clear();pick(null);[...parts.children].forEach(o=>parts.remove(o));
    const keep=new Set(s.nodes.map(n=>n.o));for(const n of s.nodes)[...n.o.children].forEach(c=>keep.has(c)||n.o.remove(c));
    for(const n of s.nodes){
      if(n.o.parent!==n.parent)n.parent.add(n.o);
      n.o.position.copy(n.p);n.o.quaternion.copy(n.q);n.o.scale.copy(n.s);
      if(n.g){n.o.geometry=n.g;for(const [a,d] of n.attrs){a.array.set(d);a.needsUpdate=true;copies.set(a,{v:a.version,d});}n.g.computeBoundingSphere();}
      if(n.m){n.o.material=n.m;for(const [m,c,map] of n.looks){if(c!==undefined)m.color.setHex(c);if(m.map!==undefined)m.map=map;m.needsUpdate=true;}}
    }
    rig.restore(s.rig);now=snap();
  }
  const step=(from,to)=>{record();if(busy()){say('Turn off painting or playback first.');return;}if(!from.length){say('Nothing more to step through.');return;}to.push(now);apply(from.pop());};
  // Project = the whole scene (meshes, textures, rig, animations) kept in the phone's database
  function pack(){
    parts.children.forEach(o=>o.animations=clips.get(o)||[]);
    const r=rig.state();
    return {app:'modelforge',scene:parts.toJSON(),rig:r&&{...r,model:parts.children.indexOf(r.model)}};
  }
  async function unpack(data){
    if(data?.app!=='modelforge')throw new Error('not a ModelForge project');
    const root=await new THREE.ObjectLoader().parseAsync(data.scene);
    rig.clear();pick(null);[...parts.children].forEach(o=>parts.remove(o));
    for(const o of [...root.children]){parts.add(o);if(o.animations.length)clips.set(o,o.animations);o.traverse(m=>{if(m.isSkinnedMesh)m.frustumCulled=false;});}
    parts.updateMatrixWorld(true);
    if(data.rig&&parts.children[data.rig.model])rig.restore({...data.rig,model:parts.children[data.rig.model]});
  }
  const db=()=>new Promise((ok,no)=>{const r=indexedDB.open('modelforge',1);r.onupgradeneeded=()=>r.result.createObjectStore('projects');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
  const io=async(mode,run)=>{const d=await db();return new Promise((ok,no)=>{const t=d.transaction('projects',mode),q=run(t.objectStore('projects'));t.oncomplete=()=>{d.close();ok(q.result);};t.onerror=t.onabort=()=>no(t.error);});};
  const put=(key,v)=>io('readwrite',s=>s.put(v,key)),get=key=>io('readonly',s=>s.get(key));
  async function autosave(){
    record();if(!ready||busy()||!now||now.sig===saved)return;
    try{await put('auto',pack());saved=now.sig;}catch(e){console.error(e);say('Autosave failed: phone storage may be full.');}
  }
  let held=false;
  addEventListener('pointerdown',()=>held=true,true);for(const n of ['pointerup','pointercancel'])addEventListener(n,()=>held=false,true);
  setInterval(()=>{if(!held)record();},600);setInterval(()=>{if(!held)autosave();},15000);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)autosave();});
  const tryTo=(what,run)=>async()=>{try{await run();}catch(e){console.error(e);say(what+' failed: '+(e?.message||'unknown error'));}};
  return {
    ready(){ready=true;record();},
    async resume(){try{const d=await get('auto');if(!d?.scene?.object?.children?.length)return false;await unpack(d);say('Your last work is back.');return true;}catch(e){console.error(e);return false;}},
    undo:()=>step(past,future),redo:()=>step(future,past),
    save:tryTo('Save',async()=>{await put('saved',pack());say('Project saved on this phone.');}),
    open:tryTo('Open',async()=>{const d=await get('saved');if(!d){say('No saved project yet.');return;}record();await unpack(d);say('Saved project opened.');}),
    backup:tryTo('Backup',async()=>{download(JSON.stringify(pack()),'project.modelforge');say('Backup file downloaded.');}),
    load:file=>tryTo('Open file',async()=>{record();await unpack(JSON.parse(await file.text()));say('Project file opened.');})(),
    fresh(){record();rig.clear();pick(null);[...parts.children].forEach(o=>parts.remove(o));say('New project. Undo brings the old one back.');}
  };
}
