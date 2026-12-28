import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {TransformControls} from 'three/addons/controls/TransformControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';

import {inflate,backTexture} from './inflate.js';
import {setupAnim} from './anim.js';
import {mannequin} from './mannequin.js';
import {aiDepth,aiJoints} from './ai.js';
import {setupProject} from './project.js';
import {setupPaint} from './paint.js';
import {setupSculpt} from './sculpt.js';
import {setupRig} from './rig.js';
import {generateTrellis2} from './trellis.js';
import {split,findViews,profile,panelTop,stripSheet,captionTop} from './views.js';
import {strip} from './strip.js';

const $=s=>document.querySelector(s), view=$('#view'), say=t=>$('#msg').textContent=t;
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2)); view.append(renderer.domElement);
const scene=new THREE.Scene(); scene.background=new THREE.Color('#1b212c');
const camera=new THREE.PerspectiveCamera(50,1,.1,200); camera.position.set(4,3,6);
const sun=new THREE.DirectionalLight(0xffffff,2); sun.position.set(3,6,4);
const parts=new THREE.Group();
scene.add(new THREE.HemisphereLight(0xffffff,0x445566,1.6),sun,new THREE.GridHelper(10,10,0x667788,0x667788),parts);
const orbit=new OrbitControls(camera,renderer.domElement);
const gizmo=new TransformControls(camera,renderer.domElement); scene.add(gizmo.getHelper());
gizmo.addEventListener('dragging-changed',e=>orbit.enabled=!e.value);
new ResizeObserver(()=>{const w=view.clientWidth,h=view.clientHeight;renderer.setSize(w,h,false);
  renderer.domElement.style.cssText='width:100%;height:100%';camera.aspect=w/h;camera.updateProjectionMatrix();}).observe(view);
renderer.setAnimationLoop(()=>{rig?.update();renderer.render(scene,camera);});

const clips=new Map();const photos=new WeakMap();let useAI=true,picked=null,rig,sample=null;
const pick=o=>{picked=o;o?gizmo.attach(o):gizmo.detach();};
const add=o=>{parts.add(o);pick(o);};
const mat=(extra={})=>new THREE.MeshStandardMaterial({color:$('#color').value,...extra});
const shapes={box:()=>new THREE.BoxGeometry(1,1,1),ball:()=>new THREE.SphereGeometry(.6,32,20),
  tube:()=>new THREE.CylinderGeometry(.4,.4,1.2,32),cone:()=>new THREE.ConeGeometry(.6,1.2,32),
  ring:()=>new THREE.TorusGeometry(.5,.18,16,40)};
document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{const m=new THREE.Mesh(shapes[b.dataset.add](),mat());m.position.y=.6;add(m);});
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{gizmo.setMode(b.dataset.mode);
  document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('on',x===b));});

let down;
renderer.domElement.addEventListener('pointerdown',e=>down=[e.clientX,e.clientY,!!gizmo.axis]);
renderer.domElement.addEventListener('pointerup',e=>{
  if(!down||down[2]||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;
  const r=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);
  if(paint.active||sculpt.active||rig.tap(e))return;
  let o=ray.intersectObjects(parts.children,true)[0]?.object;
  while(o&&o.parent!==parts)o=o.parent;
  pick(o||null);
});

$('#color').oninput=e=>picked?.traverse(o=>{if(o.material&&!Array.isArray(o.material)&&!o.material.map){o.material=o.material.clone();o.material.color.set(e.target.value);}});
$('#copy').onclick=()=>{if(!picked||picked.userData.rigged)return;const c=picked.clone();c.position.x+=.6;add(c);};
$('#del').onclick=()=>{if(picked){if(rig.owns(picked))rig.clear();parts.remove(picked);pick(null);}};

async function isolate(file){
  say('Removing the background. The first time downloads the AI model, so it can take a while.');
  const {removeBackground}=await import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm');
  return removeBackground(file);
}
function crop(src){
  const {width:w,height:h}=src,d=src.getContext('2d').getImageData(0,0,w,h).data;
  let x0=w,y0=h,x1=-1,y1=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(d[(y*w+x)*4+3]>127){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
  if(x1<0)throw new Error('empty');
  const c=document.createElement('canvas');c.width=x1-x0+1;c.height=y1-y0+1;c.getContext('2d').drawImage(src,-x0,-y0);return c;
}
async function toCanvas(blob,max=1536){
  const img=await createImageBitmap(blob),k=Math.min(1,max/Math.max(img.width,img.height));
  const c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c;
}
function finish(src,w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');
  for(const r of [8,4,2])for(const [x,y] of [[-r,0],[r,0],[0,-r],[0,r]])g.drawImage(src,x,y,w,h);
  g.globalCompositeOperation='destination-over';const under=document.createElement('canvas');under.width=w;under.height=h;under.getContext('2d').drawImage(c,0,0);
  g.clearRect(0,0,w,h);g.globalCompositeOperation='source-over';g.drawImage(under,0,0);g.drawImage(src,0,0,w,h);return c;
}
function deshadow(c){
  const g=c.getContext('2d'),{width:w,height:h}=c,img=g.getImageData(0,0,w,h),d=img.data,min=h*.014;
  for(let x=0;x<w;x++){let run=0;for(let y=Math.floor(h*.92);y<=h;y++){
    if(y<h&&d[(y*w+x)*4+3]>127)run++;else{if(run&&run<min)for(let k=y-run;k<y;k++)d[(k*w+x)*4+3]=0;run=0;}}}
  g.putImageData(img,0,0);return crop(c);
}
async function readPicture(file){
  let c=await toCanvas(file);const data=c.getContext('2d').getImageData(0,0,c.width,c.height);
  const panels=panelTop(data.data,c.width,c.height),top=captionTop(data.data,c.width,panels),upper=data.data.slice(0,c.width*top*4);stripSheet(upper,c.width,top);
  let sheet=findViews(upper,c.width,top);if(sheet)c.height=top;else if(strip(data.data,c.width,c.height))c.getContext('2d').putImageData(data,0,0);else c=await toCanvas(await isolate(file));
  const now=c.getContext('2d').getImageData(0,0,c.width,c.height),two=sheet?null:split(now.data,c.width,c.height);let backView=null,side=null;
  const cut=px=>{const v=document.createElement('canvas');v.width=c.width;v.height=c.height;v.getContext('2d').putImageData(new ImageData(px,c.width,c.height),0,0);return deshadow(crop(v));};
  if(sheet){const s=cut(sheet.side);side=profile(s.getContext('2d').getImageData(0,0,s.width,s.height).data,s.width,s.height);if(sheet.back)backView=cut(sheet.back);c=cut(sheet.front);}
  else if(two){const [f,b]=two.map(px=>{const v=document.createElement('canvas');v.width=c.width;v.height=c.height;v.getContext('2d').putImageData(new ImageData(px,c.width,c.height),0,0);return crop(v);});c=deshadow(f);backView=deshadow(b);}else c=crop(c);
  const k=Math.min(1,1024/Math.max(c.width,c.height)),w=Math.round(c.width*k),h=Math.round(c.height*k),small=document.createElement('canvas');small.width=w;small.height=h;small.getContext('2d').drawImage(c,0,0,w,h);
  const d=small.getContext('2d').getImageData(0,0,w,h).data;c=small;const mask=(x,y)=>x>=0&&y>=0&&x<c.width&&y<c.height&&d[(y*c.width+x)*4+3]>127;
  return {c:finish(c,w,h),mask,w,h,back:backView&&finish(backView,w,h),side};
}
function spin({mask,w,h}){
  const pts=[];for(let y=h-1;y>=0;y-=3){let a=-1,b=-1;for(let x=0;x<w;x++)if(mask(x,y)){if(a<0)a=x;b=x;}if(a>=0)pts.push(new THREE.Vector2((b-a+1)/2,h-y));}
  if(pts.length<2)throw 0;pts.unshift(new THREE.Vector2(0,pts[0].y));pts.push(new THREE.Vector2(0,pts.at(-1).y));const geo=new THREE.LatheGeometry(pts,48);geo.center();const s=2/Math.max(w,h);geo.scale(s,s,s);return new THREE.Mesh(geo,mat({side:THREE.DoubleSide}));
}
for(const [id,make] of [['#cut',inflate],['#spin',spin]])$(id).onchange=async e=>{
  const f=e.target.files[0];if(!f)return;try{const pic=await readPicture(f);
    if(useAI&&id==='#cut'){say('AI is studying the picture. The first time downloads the model, so please wait.');try{pic.depth=await aiDepth(pic.c);}catch(err){console.error(err);say('AI depth unavailable; building without it.');}}
    const m=make(pic);photos.set(m,pic.c);if(pic.back&&Array.isArray(m.material))m.material[1].map=backTexture(pic.back);rig.clear();if(sample){parts.remove(sample);sample=null;pick(null);}
    if(pic.back||pic.side)clearCharacters();m.position.y=1;add(m);
    if(id==='#cut'&&pic.back){const tall=pic.h>pic.w*.9,top=(a,b)=>{for(let y=0;y<pic.h;y++)for(let x=Math.floor(pic.w*a);x<pic.w*b;x++)if(pic.mask(x,y))return y;return pic.h;};m.userData.faceLeft=!tall&&top(0,.3)<top(.7,1);rig.start(tall?'human':'animal');rig.look(false);}
    say(pic.depth?'Built with AI depth. (version 20)':pic.side?'Front, back and side views joined. (version 20)':pic.back?'Two views joined into one model. (version 20)':'Made from your picture. (version 20)');
  }catch(err){console.error(err);say('Could not cut out the subject: '+(err?.message||'no clear outline')+'. Check your connection or try a clearer picture.');}e.target.value='';
};

$('#imp').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const g=await new GLTFLoader().parseAsync(await f.arrayBuffer(),'');const box=new THREE.Box3().setFromObject(g.scene),size=box.getSize(new THREE.Vector3()),mid=box.getCenter(new THREE.Vector3());
    const s=2/Math.max(size.x,size.y,size.z),wrap=new THREE.Group();clips.set(wrap,g.animations);g.scene.scale.multiplyScalar(s);g.scene.position.sub(mid).multiplyScalar(s);wrap.add(g.scene);wrap.position.y=1;add(wrap);}
  catch{say('That file could not be opened. Use a .glb file.');}e.target.value='';};
function save(data,name){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:name.endsWith('.glb')?'model/gltf-binary':'model/stl'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}
$('#glb').onclick=async()=>save(await new GLTFExporter().parseAsync(parts,{binary:true,animations:parts.children.flatMap(o=>clips.get(o)||[])}),'model.glb');
$('#stl').onclick=()=>{parts.updateMatrixWorld(true);save(new STLExporter().parse(parts,{binary:true}),'model.stl');};
addEventListener('beforeunload',e=>{if(parts.children.length)e.preventDefault();});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');

rig=setupRig({scene,parts,gizmo,say,pick,camera,orbit,view,getPicked:()=>picked,onJointSelect:(b,state={})=>{
  const label=$('#jointSelectedName'),depth=$('#jointDepth'),reset=$('#resetJointDepth');
  if(label)label.textContent=b?b.name:'No joint selected';
  if(depth){depth.value='0';depth.disabled=!b||!!state.bound;}
  if(reset)reset.disabled=!b||!!state.bound;
}});
$('#rig').onchange=e=>{rig.start(e.target.value);e.target.value='';};
$('#bind').onclick=rig.bind;$('#arms').onclick=rig.arms;$('#joint').onclick=rig.add;
$('#jointDepth').addEventListener('pointerdown',()=>rig.beginDepth());
$('#jointDepth').addEventListener('input',e=>rig.setDepth(+e.target.value));
$('#jointDepth').addEventListener('change',()=>{rig.finishDepth();$('#jointDepth').value='0';});
$('#resetJointDepth').onclick=()=>{rig.resetDepth();$('#jointDepth').value='0';};
$('#jointXray').onclick=e=>{const on=rig.toggleXray();e.target.textContent='X-ray: '+(on?'ON':'OFF');e.target.classList.toggle('on',on);};
$('#thick').oninput=e=>{if(picked&&!picked.userData.rigged)picked.scale.z=+e.target.value;};
$('#back').onchange=async e=>{const f=e.target.files[0],m=picked;e.target.value='';if(!f)return;if(!Array.isArray(m?.material)){say('Select a picture model first.');return;}
  try{m.material[1].map=backTexture((await readPicture(f)).c);say('Back picture added.');}catch{say('Could not read that back picture.');}};

orbit.zoomToCursor=true;orbit.minDistance=.15;camera.near=.02;camera.updateProjectionMatrix();
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>document.querySelectorAll('[data-tab]').forEach(x=>{x.classList.toggle('on',x===b);$('#'+x.dataset.tab).hidden=x!==b;}));
document.querySelectorAll('[data-part]').forEach(el=>el.onclick=()=>{document.querySelectorAll('[data-part]').forEach(x=>x.classList.toggle('sel',x.dataset.part===el.dataset.part));rig.focus(el.dataset.part);});
$('#front').onclick=()=>rig.look(false);$('#side').onclick=()=>rig.look(true);$('#mirror').onclick=e=>e.target.classList.toggle('on',rig.mirror());
$('#undo').onclick=rig.undo;$('#reset').onclick=rig.reset;$('#stop').onclick=rig.clear;
(async()=>{try{await new Promise(r=>setTimeout(r));if(await project.resume())return;const pic=await readPicture(await (await fetch('sample.png')).blob()),m=inflate(pic);
  if(pic.back)m.material[1].map=backTexture(pic.back);sample=m;photos.set(m,pic.c);m.position.y=1;add(m);rig.start('human');rig.look(false);say('Version 20. Your character is ready to rig.');}
catch(e){console.error(e);say('Could not load the starting character: '+e.message+'. Check that sample.png is on GitHub.');}finally{project.ready();}})();

const sculpt=setupSculpt({view,camera,orbit,say,getPicked:()=>picked});
document.querySelectorAll('[data-brush]').forEach(b=>b.onclick=()=>{const m=b.classList.contains('on')?null:b.dataset.brush;sculpt.set(m);document.querySelectorAll('[data-brush]').forEach(x=>x.classList.toggle('on',x.dataset.brush===m));if(m){rig.clear();gizmo.detach();say('Drag on the selected model to sculpt. Drag empty space to turn.');}else pick(picked);});
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.tab!=='ts'){sculpt.set(null);document.querySelectorAll('[data-brush]').forEach(x=>x.classList.remove('on'));}}));
$('#brush').oninput=e=>sculpt.radius(+e.target.value);$('#sundo').onclick=sculpt.undo;
let wire=false;$('#wire').onclick=e=>{wire=!wire;e.target.classList.toggle('on',wire);parts.traverse(o=>[o.material].flat().forEach(m=>{if(m)m.wireframe=wire;}));};
$('#flip').onclick=()=>{if(!picked||picked.userData.rigged)return;const c=picked.clone();c.position.x=-picked.position.x||.8;c.scale.x*=-1;add(c);};
$('#cutj').onclick=rig.remove;$('#rest').onclick=rig.rest;

// Asset inspector
$('#info').onclick=()=>{if(!picked){say('Tap a model first, then Inspect.');return;}const lines=[],mats=new Set(),bones=new Set();let tris=0,verts=0,bad=0,noUv=0;
  picked.traverse(o=>{if(o.isBone)bones.add(o.name);if(!o.isMesh)return;const g=o.geometry,A=g.attributes;verts+=A.position.count;tris+=(g.index?g.index.count:A.position.count)/3;[o.material].flat().forEach(m=>mats.add(m));if(!A.uv)noUv++;
    if(A.skinWeight)for(let i=0;i<A.skinWeight.count;i++){const w=A.skinWeight;if(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)>.01)bad++;}lines.push('Mesh: '+(o.name||'unnamed')+(o.isSkinnedMesh?' (skinned)':''));});
  const fingers=[...bones].filter(n=>/(Thumb|Index|Middle|Ring|Little)/i.test(n)).length;$('#report').textContent=[...lines,'Vertices: '+verts,'Triangles: '+Math.round(tris),'Materials: '+mats.size,'Meshes without UVs: '+noUv,'Bones: '+bones.size+' (finger bones: '+fingers+')','Vertices with bad weights: '+bad,'Animations: '+(clips.get(picked)?.length||0),'',[...bones].join(', ')].join('\n');$('#panel').hidden=false;};
$('#panel').onclick=()=>$('#panel').hidden=true;

// Weight painting
const paint=setupPaint({view,camera,orbit,gizmo,rig,say});
const paintOff=()=>{paint.set(null);document.querySelectorAll('[data-paint]').forEach(x=>x.classList.remove('on'));};
document.querySelectorAll('[data-paint]').forEach(b=>b.onclick=()=>{if(b.classList.contains('on')){paintOff();return;}if(paint.set(b.dataset.paint))document.querySelectorAll('[data-paint]').forEach(x=>x.classList.toggle('on',x===b));});
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.tab!=='tw')paintOff();}));
for(const id of ['#glb','#stop','#del','#rig'])$(id).addEventListener(id==='#rig'?'change':'click',paintOff,true);
$('#wsize').oninput=e=>paint.radius(+e.target.value);$('#wmirror').onclick=e=>e.target.classList.toggle('on',paint.mirror());$('#bend').onclick=paint.bend;$('#wundo').onclick=paint.undo;

// Projects, autosave, undo and redo
let anim=null;
const project=setupProject({parts,rig,clips,pick,say,busy:()=>paint.active||!!anim?.active,download:save});
$('#pundo').onclick=project.undo;$('#predo').onclick=project.redo;$('#psave').onclick=project.save;$('#popen').onclick=project.open;$('#pback').onclick=project.backup;$('#pnew').onclick=project.fresh;
$('#pfile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)project.load(f);};

// Animation
anim=setupAnim({parts,clips,say,getPicked:()=>picked,list:$('#clips')});
document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>anim.add(b.dataset.preset));$('#aplay').onclick=anim.playSelected;$('#astop').onclick=anim.stop;$('#adel').onclick=anim.remove;$('#clips').onchange=anim.playSelected;
$('#afile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const g=await new GLTFLoader().parseAsync(await f.arrayBuffer(),'');anim.bring(g.scene,g.animations);}catch(err){console.error(err);say('Could not use that animation: '+err.message+'.');}};
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.tab==='ta')anim.refresh();else anim.stop();}));
for(const id of ['#glb','#stl','#psave','#pback','#popen','#pnew','#pundo','#predo'])$(id).addEventListener('click',anim.stop,true);

// Bone tree, body parts and prop tools
$('#addpart').onchange=e=>{rig.addPart(e.target.value);e.target.value='';};$('#rename').onclick=rig.rename;$('#parent').onclick=rig.setParent;
let treeItems=[];const fill=()=>{treeItems=rig.list();$('#tree').replaceChildren(new Option('Bone list…',''),...treeItems.map(([t],i)=>new Option(t,i)));};
$('#tree').onpointerdown=fill;$('#tree').onfocus=fill;$('#tree').onchange=e=>{const b=treeItems[e.target.value]?.[1];if(b){rig.choose(b);say('Selected '+b.name+'.');}};
let grips=0;$('#grip').onclick=()=>{const bone=rig.info().sel,host=bone&&picked?.userData.rigged?bone:picked;if(!host){say('Select a model or a bone first.');return;}const g=new THREE.Object3D();g.name='Grip_'+(++grips);host.add(g);pick(g);say(g.name+' added. Drag the arrows to place it.');};
const pivot=base=>{if(!picked?.isMesh||picked.userData.rigged){say('Select an unrigged model first.');return;}const geo=picked.geometry.clone();geo.computeBoundingBox();const c=geo.boundingBox.getCenter(new THREE.Vector3());if(base)c.y=geo.boundingBox.min.y;geo.translate(-c.x,-c.y,-c.z);const move=c.clone().multiply(picked.scale).applyQuaternion(picked.quaternion);picked.geometry=geo;picked.position.add(move);say('Pivot moved.');};
$('#pbase').onclick=()=>pivot(true);$('#pmid').onclick=()=>pivot(false);

document.querySelectorAll('[data-finger]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-finger]').forEach(x=>x.classList.toggle('on',x===b));rig.finger(b.dataset.finger);$('#curl').value=0;});$('#curl').oninput=e=>rig.curl(+e.target.value);
function clearCharacters(){rig.clear();pick(null);for(const o of [...parts.children])if(o.userData.dummy||o.userData.rigged||Array.isArray(o.material))parts.remove(o);}
$('#trash').onclick=()=>{let o=picked;if(o&&o.name.startsWith('Grip_')){o.removeFromParent();pick(null);return;}while(o&&o.parent&&o.parent!==parts)o=o.parent;o=o?.parent===parts?o:rig.info().model||parts.children.at(-1);if(!o){say('There is nothing to delete.');return;}if(rig.info().model===o)rig.clear();parts.remove(o);pick(null);say('Deleted. Tap ↶ to bring it back.');};
document.querySelectorAll('[data-dummy]').forEach(b=>b.onclick=()=>{clearCharacters();const m=mannequin(b.dataset.dummy==='female');m.position.y=1;add(m);rig.start('human');rig.look(false);say('Practice body added with rig dots. Press Bind to try it.');});

$('#aid').onclick=e=>{useAI=!useAI;e.target.classList.toggle('on',useAI);e.target.textContent='AI depth: '+(useAI?'on':'off');};
$('#aij').onclick=async()=>{const m=rig.info().model,pic=photos.get(m);if(!m||rig.info().bound){say('Start a Human rig first, before Bind.');return;}if(!pic){say('AI joints needs the picture: add it again with + Add picture.');return;}say('AI is finding the joints. The first time takes longer.');
  try{const r=await aiJoints(pic),n=rig.aiPlace(r.joints);say('AI placed '+n+' joints ('+r.hands+' of 2 hands). Check them and drag any that are off.');}catch(e){console.error(e);say('AI joints failed: '+e.message+'.');}};

// TRELLIS.2 image-to-3D generation. Token remains in this page's memory only.
const hfTokenInput=$('#hfToken'),trellisImage=$('#trellisImage'),trellisButton=$('#generate3d'),trellisStatus=$('#trellisStatus');
$('#trellisImage').onchange=e=>{$('#trellisFileName').textContent=e.target.files[0]?.name||'No image selected';};
$('#clearHFToken').onclick=()=>{hfTokenInput.value='';say('Hugging Face token cleared from this page.');};
trellisButton.onclick=async()=>{
  const imageFile=trellisImage.files[0],token=hfTokenInput.value.trim();
  if(!imageFile){trellisStatus.textContent='Choose a reference image first.';say('Choose a reference image first.');return;}
  if(!token){trellisStatus.textContent='Paste your Hugging Face read token.';say('Paste your Hugging Face read token.');return;}
  trellisButton.disabled=true;
  try{
    const generated=await generateTrellis2({file:imageFile,token,resolution:$('#trellisResolution').value,decimationTarget:+$('#trellisFaces').value,textureSize:+$('#trellisTexture').value,
      onProgress:message=>{trellisStatus.textContent=message;say(message);}});
    trellisStatus.textContent='Loading the generated GLB into the workspace…';
    const gltf=await new GLTFLoader().parseAsync(await generated.arrayBuffer(),'');
    const bounds=new THREE.Box3().setFromObject(gltf.scene),dimensions=bounds.getSize(new THREE.Vector3()),centre=bounds.getCenter(new THREE.Vector3()),largest=Math.max(dimensions.x,dimensions.y,dimensions.z);
    if(!Number.isFinite(largest)||largest<=0)throw new Error('The generated GLB has no usable geometry.');
    if(sample){parts.remove(sample);sample=null;}
    rig.clear();const wrap=new THREE.Group();wrap.name='TRELLIS2_Generated_Model';const scale=2/largest;gltf.scene.scale.multiplyScalar(scale);gltf.scene.position.sub(centre).multiplyScalar(scale);wrap.add(gltf.scene);wrap.position.y=1;
    if(parts.children.length){wrap.position.x=2.2;camera.position.x+=2.2;orbit.target.x+=2.2;orbit.update();}
    clips.set(wrap,gltf.animations||[]);add(wrap);trellisImage.value='';$('#trellisFileName').textContent='No image selected';
    trellisStatus.textContent='Model imported. Select Rig → Human when ready. Inspect the hands and mesh before binding.';say('TRELLIS.2 model imported. Inspect geometry before rigging.');
  }catch(error){console.error(error);trellisStatus.textContent=error.message||'3D generation failed.';say('TRELLIS.2 failed: '+(error.message||'unknown error'));}
  finally{trellisButton.disabled=false;}
};
