import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {TransformControls} from 'three/addons/controls/TransformControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';

import {strip} from './strip.js';

const $=s=>document.querySelector(s), view=$('#view'), say=t=>$('#msg').textContent=t;
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2)); view.append(renderer.domElement);
const scene=new THREE.Scene(); scene.background=new THREE.Color('#2d3b4e');
const camera=new THREE.PerspectiveCamera(50,1,.1,200); camera.position.set(4,3,6);
const sun=new THREE.DirectionalLight(0xffffff,2); sun.position.set(3,6,4);
const parts=new THREE.Group();
scene.add(new THREE.HemisphereLight(0xffffff,0x445566,1.6),sun,new THREE.GridHelper(10,10),parts);
const orbit=new OrbitControls(camera,renderer.domElement);
const gizmo=new TransformControls(camera,renderer.domElement); scene.add(gizmo.getHelper());
gizmo.addEventListener('dragging-changed',e=>orbit.enabled=!e.value);
new ResizeObserver(()=>{const w=view.clientWidth,h=view.clientHeight;renderer.setSize(w,h,false);
  renderer.domElement.style.cssText='width:100%;height:100%';camera.aspect=w/h;camera.updateProjectionMatrix();}).observe(view);
renderer.setAnimationLoop(()=>renderer.render(scene,camera));

let picked=null;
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
  let o=ray.intersectObjects(parts.children,true)[0]?.object;
  while(o&&o.parent!==parts)o=o.parent;
  pick(o||null);
});

$('#color').oninput=e=>picked?.traverse(o=>{if(o.material&&!Array.isArray(o.material)&&!o.material.map){o.material=o.material.clone();o.material.color.set(e.target.value);}});
$('#copy').onclick=()=>{if(!picked)return;const c=picked.clone();c.position.x+=.6;add(c);};
$('#del').onclick=()=>{if(picked){parts.remove(picked);pick(null);}};

// Picture tools: find the subject, then build a mesh from its outline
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
  const c=document.createElement('canvas');c.width=x1-x0+1;c.height=y1-y0+1;
  c.getContext('2d').drawImage(src,-x0,-y0);return c;
}
async function toCanvas(blob){
  const img=await createImageBitmap(blob),k=Math.min(1,512/Math.max(img.width,img.height));
  const c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c;
}
async function readPicture(file){
  let c=await toCanvas(file);
  const data=c.getContext('2d').getImageData(0,0,c.width,c.height);
  if(strip(data.data,c.width,c.height))c.getContext('2d').putImageData(data,0,0);
  else c=await toCanvas(await isolate(file));
  c=crop(c);
  const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  const mask=(x,y)=>x>=0&&y>=0&&x<c.width&&y<c.height&&d[(y*c.width+x)*4+3]>127;
  return {c,mask,w:c.width,h:c.height};
}
function outline({mask,w,h}){
  const next=new Map(),edge=(a,b,c,d)=>{const k=a+','+b;(next.get(k)||next.set(k,[]).get(k)).push([c,d]);};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask(x,y)){
    if(!mask(x,y-1))edge(x,y,x+1,y); if(!mask(x+1,y))edge(x+1,y,x+1,y+1);
    if(!mask(x,y+1))edge(x+1,y+1,x,y+1); if(!mask(x-1,y))edge(x,y+1,x,y);}
  let best=[],size=0;
  for(const start of next.keys()){
    const loop=[];let k=start,p;
    while((p=next.get(k)?.pop())){loop.push(p);k=p+'';}
    const area=Math.abs(loop.reduce((s,[x,y],i)=>{const [a,b]=loop[(i+1)%loop.length];return s+x*b-a*y;},0));
    if(area>size){size=area;best=loop;}
  }
  return best.filter((_,i)=>i%3===0).map(([x,y])=>new THREE.Vector2(x,h-y));
}
function cutout(pic){
  const pts=outline(pic);if(pts.length<3)throw 0;
  const geo=new THREE.ExtrudeGeometry(new THREE.Shape(pts),{depth:Math.max(pic.w,pic.h)*.12,bevelEnabled:false});
  const tex=new THREE.CanvasTexture(pic.c);tex.colorSpace=THREE.SRGBColorSpace;tex.repeat.set(1/pic.w,1/pic.h);
  geo.center();const s=2/Math.max(pic.w,pic.h);geo.scale(s,s,s);
  return new THREE.Mesh(geo,[new THREE.MeshStandardMaterial({map:tex}),mat()]);
}
function spin({mask,w,h}){
  const pts=[];
  for(let y=h-1;y>=0;y-=3){let a=-1,b=-1;for(let x=0;x<w;x++)if(mask(x,y)){if(a<0)a=x;b=x;}
    if(a>=0)pts.push(new THREE.Vector2((b-a+1)/2,h-y));}
  if(pts.length<2)throw 0;
  pts.unshift(new THREE.Vector2(0,pts[0].y));pts.push(new THREE.Vector2(0,pts.at(-1).y));
  const geo=new THREE.LatheGeometry(pts,48);geo.center();const s=2/Math.max(w,h);geo.scale(s,s,s);
  return new THREE.Mesh(geo,mat({side:THREE.DoubleSide}));
}
for(const [id,make] of [['#cut',cutout],['#spin',spin]])$(id).onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{const m=make(await readPicture(f));m.position.y=1;add(m);say('Made from your picture. (version 3)');}
  catch(err){console.error(err);say('Could not cut out the subject: '+(err?.message||'no clear outline')+'. Check your connection or try a clearer picture.');}
  e.target.value='';
};

$('#imp').onchange=async e=>{const f=e.target.files[0];if(!f)return;
  try{const g=await new GLTFLoader().parseAsync(await f.arrayBuffer(),'');
    const box=new THREE.Box3().setFromObject(g.scene),size=box.getSize(new THREE.Vector3()),mid=box.getCenter(new THREE.Vector3());
    const s=2/Math.max(size.x,size.y,size.z),wrap=new THREE.Group();
    g.scene.scale.multiplyScalar(s);g.scene.position.sub(mid).multiplyScalar(s);wrap.add(g.scene);wrap.position.y=1;add(wrap);}
  catch{say('That file could not be opened. Use a .glb file.');}
  e.target.value='';};
function save(data,name){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}
$('#glb').onclick=async()=>save(await new GLTFExporter().parseAsync(parts,{binary:true}),'model.glb');
$('#stl').onclick=()=>{parts.updateMatrixWorld(true);save(new STLExporter().parse(parts,{binary:true}),'model.stl');};
addEventListener('beforeunload',e=>{if(parts.children.length)e.preventDefault();});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
