import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {TransformControls} from 'three/addons/controls/TransformControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {OBJExporter} from 'three/addons/exporters/OBJExporter.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {RigStudio} from './rig.js';
import {generateTrellis2} from './trellis.js';
import {scanAnatomy} from './anatomy.js';

const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const host=$('#canvasHost'),viewport=$('#viewport'),toastEl=$('#toast');
let toastTimer;
function toast(message){toastEl.textContent=message;toastEl.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove('show'),3000);}
function setStatus(message,saving=false){$('#statusText').textContent=message;$('#saveState').classList.toggle('saving',saving);}

// --- Three.js studio ---
const scene=new THREE.Scene();scene.background=new THREE.Color('#101a25');
const camera=new THREE.PerspectiveCamera(48,1,.01,500);camera.position.set(3.4,2.8,4.8);
const compactViewport=matchMedia('(max-width: 800px)').matches;
const renderer=new THREE.WebGLRenderer({antialias:!compactViewport,alpha:false,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,compactViewport?1.25:1.65));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.shadowMap.enabled=!compactViewport;renderer.shadowMap.type=THREE.PCFSoftShadowMap;host.appendChild(renderer.domElement);
const orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;orbit.dampingFactor=.075;orbit.target.set(0,.8,0);orbit.minDistance=.12;orbit.maxDistance=80;orbit.zoomToCursor=true;
const transform=new TransformControls(camera,renderer.domElement);transform.setSize(.78);scene.add(transform.getHelper());
const world=new THREE.Group();world.name='Scene Objects';scene.add(world);
const grid=new THREE.GridHelper(20,40,0x41566a,0x27394a);grid.position.y=-.012;scene.add(grid);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({opacity:.18}));floor.rotation.x=-Math.PI/2;floor.position.y=-.02;floor.receiveShadow=true;scene.add(floor);
const ambient=new THREE.HemisphereLight(0xc9e0f5,0x384353,1.35);scene.add(ambient);
const keyLight=new THREE.DirectionalLight(0xffe2bd,2.35);keyLight.position.set(4,7,5);keyLight.castShadow=!compactViewport;keyLight.shadow.mapSize.set(compactViewport?512:1024,compactViewport?512:1024);keyLight.shadow.camera.left=-8;keyLight.shadow.camera.right=8;keyLight.shadow.camera.top=8;keyLight.shadow.camera.bottom=-8;scene.add(keyLight);
const fillLight=new THREE.DirectionalLight(0x9acbff,.8);fillLight.position.set(-5,3,-4);scene.add(fillLight);
let selected=null,transformMode='translate',sculptMode='off',sculptPointer=null,sculptLastAt=0,weightPaintMode='off',weightPaintPointer=null,lastWeightPaintAt=0,gridOn=true,wireOn=false;
const sculptAdjacency=new WeakMap();
const importedClips=new WeakMap();let activeMixer=null,activeAnimationRoot=null;const animationClock=new THREE.Clock();
let history=[],historyIndex=-1,saveTimer=null,sceneDirty=false;
const rig=new RigStudio({THREE,scene,root:world,camera,renderer,controls:orbit,transform,onStatus:s=>{$('#rigStatus').textContent=s;setStatus(s);},onModelChanged:m=>selectObject(m),onBoneChanged:b=>updateBoneFields(b)});

function fitRenderer(){const r=viewport.getBoundingClientRect();renderer.setSize(Math.max(1,r.width),Math.max(1,r.height),false);camera.aspect=Math.max(1,r.width)/Math.max(1,r.height);camera.updateProjectionMatrix();}
new ResizeObserver(fitRenderer).observe(viewport);fitRenderer();

function material(color='#90a8bc',roughness=.55,metalness=.05){return new THREE.MeshStandardMaterial({color,roughness,metalness});}
function mesh(geometry,color='#90a8bc',name='Mesh'){const m=new THREE.Mesh(geometry,material(color));m.name=name;m.castShadow=true;m.receiveShadow=true;return m;}
function setMaterialForObject(object,callback){object.traverse(o=>{if(!o.isMesh)return;const mats=Array.isArray(o.material)?o.material:[o.material];o.material=mats.map(m=>{const c=m.clone();callback(c);return c;});if(!Array.isArray(o.material))o.material=o.material[0];});}
function normalizeGroup(group){group.updateWorldMatrix(true,true);const box=new THREE.Box3().setFromObject(group),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),largest=Math.max(size.x,size.y,size.z)||1;const scale=2/largest;group.scale.multiplyScalar(scale);group.position.sub(center.multiplyScalar(scale));group.position.y+=.05;}
function registerObject(object,label){object.name=object.name||label||'Object';object.userData.modelMakerObject=true;world.add(object);selectObject(object);hideEmpty();pushHistory();queueAutosave();toast(`${object.name} added.`);return object;}
function hideEmpty(){if(world.children.length>0)$('#emptyHint').classList.add('hidden');else $('#emptyHint').classList.remove('hidden');}

// --- Geometry and prop construction ---
function makeGear(){const teeth=12,r1=.48,r2=.62,shape=new THREE.Shape();for(let i=0;i<teeth*4;i++){const a=i/(teeth*4)*Math.PI*2;const r=[r1,r2,r2,r1][i%4];const x=Math.cos(a)*r,y=Math.sin(a)*r;if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);}shape.closePath();const hole=new THREE.Path();hole.absarc(0,0,.17,0,Math.PI*2,true);shape.holes.push(hole);return new THREE.ExtrudeGeometry(shape,{depth:.18,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.025,bevelThickness:.025});}
function makePipe(){const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,-.55,0),new THREE.Vector3(0,-.15,0),new THREE.Vector3(.22,.15,0),new THREE.Vector3(.22,.55,0)]);return new THREE.TubeGeometry(curve,36,.12,12,false);}
function makeRock(){const g=new THREE.DodecahedronGeometry(.56,2),p=g.attributes.position;for(let i=0;i<p.count;i++){const n=1+Math.sin(i*12.9898)*.08+Math.cos(i*4.17)*.07;p.setXYZ(i,p.getX(i)*n,p.getY(i)*n,p.getZ(i)*n);}g.computeVertexNormals();return g;}
function addPrimitive(type){let g,c='#94afc4',name=type[0].toUpperCase()+type.slice(1);switch(type){case'box':g=new THREE.BoxGeometry(1,1,1);c='#8ea9bf';break;case'sphere':g=new THREE.SphereGeometry(.55,48,32);c='#80b9b2';break;case'cylinder':g=new THREE.CylinderGeometry(.48,.48,1,48);c='#b39a7d';break;case'cone':g=new THREE.ConeGeometry(.55,1.1,40);c='#bca0d1';break;case'torus':g=new THREE.TorusGeometry(.42,.14,18,64);c='#d2a66c';break;case'capsule':g=new THREE.CapsuleGeometry(.32,.58,8,20);c='#88a9cf';break;case'plane':g=new THREE.PlaneGeometry(1.5,1.5,20,20);c='#91a5b9';break;case'rounded':g=new RoundedBoxGeometry(1,1,1,5,.09);c='#8aa7b7';break;case'gear':g=makeGear();c='#c4a16d';break;case'pipe':g=makePipe();c='#9ab2c8';break;case'rock':g=makeRock();c='#988d83';break;case'icosphere':g=new THREE.IcosahedronGeometry(.55,3);c='#79b3a2';break;case'knot':g=new THREE.TorusKnotGeometry(.42,.13,160,20,2,3);c='#c69c71';break;case'stairs':return registerObject(buildStairs(),'Stairs');default:g=new THREE.BoxGeometry(1,1,1);}
  const m=mesh(g,c,name);if(type==='plane')m.rotation.x=-Math.PI/2;const group=new THREE.Group();group.name=name;group.add(m);group.position.y=type==='plane'?0:.55;return registerObject(group,name);}
function addPart(group,geometry,color,position,rotation){const m=mesh(geometry,color);m.position.set(...position);if(rotation)m.rotation.set(...rotation);group.add(m);return m;}
function buildStairs(){const g=new THREE.Group();g.name='Stairs';for(let i=0;i<7;i++)addPart(g,new THREE.BoxGeometry(1.25,.18,.32),i%2?'#927d6b':'#a28b75',[0,.09+i*.18,-.78+i*.25]);return g;}
function subdivideGeometry(source,maxVertices=350000){
  if(source.morphAttributes&&Object.values(source.morphAttributes).some(a=>a.length))throw new Error('Subdivide morph-target meshes in a dedicated modelling tool first.');
  const position=source.getAttribute('position');if(!position)throw new Error('This mesh has no position data.');
  const indices=source.index?Array.from(source.index.array):Array.from({length:position.count},(_,i)=>i);
  if(indices.length%3)throw new Error('The mesh triangle index data is incomplete.');
  const groups=source.groups.length?source.groups:[{start:0,count:indices.length,materialIndex:0}];
  const names=Object.keys(source.attributes).filter(n=>n!=='skinIndex'&&n!=='skinWeight');
  const values=Object.fromEntries(names.map(n=>[n,[]])),lookup=new Map(),outIndex=[],outGroups=[];
  const vertex=(a,b,t,key)=>{
    if(lookup.has(key))return lookup.get(key);
    const id=lookup.size;if(id>=maxVertices)throw new Error('Subdivide stopped before exceeding the 350,000-vertex mobile safety limit. Reduce the source mesh first.');
    for(const name of names){const attr=source.getAttribute(name),arr=values[name];for(let c=0;c<attr.itemSize;c++){const va=attr.getComponent(a,c),vb=attr.getComponent(b,c);arr.push(a===b?va:va+(vb-va)*t);}}
    lookup.set(key,id);return id;
  };
  for(const group of groups){const start=outIndex.length,end=Math.min(indices.length,group.start+group.count);for(let i=group.start;i+2<end;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2],A=vertex(a,a,0,`v${a}`),B=vertex(b,b,0,`v${b}`),C=vertex(c,c,0,`v${c}`),AB=vertex(a,b,.5,`e${Math.min(a,b)}_${Math.max(a,b)}`),BC=vertex(b,c,.5,`e${Math.min(b,c)}_${Math.max(b,c)}`),CA=vertex(c,a,.5,`e${Math.min(c,a)}_${Math.max(c,a)}`);outIndex.push(A,AB,CA,AB,B,BC,CA,BC,C,AB,BC,CA);}outGroups.push({start,count:outIndex.length-start,materialIndex:group.materialIndex||0});}
  const geometry=new THREE.BufferGeometry();for(const name of names){const sourceAttribute=source.getAttribute(name),attribute=new THREE.Float32BufferAttribute(values[name],sourceAttribute.itemSize,sourceAttribute.normalized);geometry.setAttribute(name,attribute);}
  geometry.setIndex(lookup.size>65535?new THREE.Uint32BufferAttribute(outIndex,1):new THREE.Uint16BufferAttribute(outIndex,1));for(const g of outGroups)if(g.count)geometry.addGroup(g.start,g.count,g.materialIndex);
  geometry.name=source.name;geometry.userData={...source.userData};if(geometry.getAttribute('normal'))geometry.computeVertexNormals();else geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
function buildTable(){const g=new THREE.Group();g.name='Wooden Table';const wood='#96714e',dark='#5c4432';addPart(g,new RoundedBoxGeometry(1.8,.14,1.15,3,.035),wood,[0,1.05,0]);for(const x of [-.76,.76])for(const z of [-.43,.43])addPart(g,new RoundedBoxGeometry(.13,1,.13,2,.025),dark,[x,.51,z]);addPart(g,new BoxGeometry(1.55,.09,.08),dark,[0,.63,0]);return g;}
function buildChair(){const g=new THREE.Group();g.name='Wooden Chair';const wood='#8c6748';addPart(g,new RoundedBoxGeometry(.95,.13,.9,3,.04),wood,[0,.62,0]);addPart(g,new RoundedBoxGeometry(.95,1,.13,3,.04),wood,[0,1.15,-.38]);for(const x of [-.38,.38])for(const z of [-.34,.34])addPart(g,new BoxGeometry(.12,.62,.12),'#5b4636',[x,.31,z]);return g;}
function buildCrate(){const g=new THREE.Group();g.name='Supply Crate';const wood='#a7784d',dark='#64472f';addPart(g,new BoxGeometry(1.15,1.05,1.15),wood,[0,.53,0]);for(const y of [.12,.94]){addPart(g,new BoxGeometry(1.2,.07,1.2),dark,[0,y,0]);}for(const x of [-.53,.53])for(const z of [-.53,.53])addPart(g,new BoxGeometry(.08,1.12,.08),dark,[x,.53,z]);addPart(g,new BoxGeometry(.04,.6,1.1),'#d2ad78',[0,.53,0]);return g;}
function buildBarrel(){const g=new THREE.Group();g.name='Barrel';addPart(g,new THREE.CylinderGeometry(.5,.43,1.35,32,1), '#946943',[0,.68,0]);for(const y of [.2,.6,1.12]){const band=mesh(new THREE.TorusGeometry(.48,.035,10,48),'#4d555e','Metal band');band.rotation.x=Math.PI/2;band.scale.set(1,.9,1);band.position.y=y;g.add(band);}return g;}
function buildSword(){const g=new THREE.Group();g.name='Sword Prop';const steel='#b8cad8',gold='#caa261',grip='#593d31';addPart(g,new THREE.BoxGeometry(.12,1.3,.045),steel,[0,1.05,0]);addPart(g,new THREE.ConeGeometry(.085,.22,4),steel,[0,1.81,0]);const guard=addPart(g,new THREE.BoxGeometry(.62,.09,.12),gold,[0,.37,0]);guard.rotation.z=-.04;addPart(g,new RoundedBoxGeometry(.12,.52,.13,3,.035),grip,[0,.05,0]);const pom=mesh(new THREE.SphereGeometry(.12,20,14),gold,'Pommel');pom.position.y=-.25;g.add(pom);return g;}
function buildMannequin(){const g=new THREE.Group();g.name='Practice Mannequin';const skin='#c5a17d',cloth='#617d98',dark='#34485d';
  const part=(geo,col,pos,rot)=>addPart(g,geo,col,pos,rot);
  part(new THREE.SphereGeometry(.17,24,16),skin,[0,1.83,0]);part(new RoundedBoxGeometry(.42,.58,.24,5,.09),cloth,[0,1.32,0]);part(new CapsuleGeometry(.09,.16,6,14),skin,[0,1.68,0]);part(new SphereGeometry(.18,20,12),cloth,[0,1.05,0]);
  for(const s of [-1,1]){part(new CapsuleGeometry(.075,.3,6,12),cloth,[s*.27,1.42,0],[0,0,s*.2]);part(new CapsuleGeometry(.065,.28,6,12),skin,[s*.47,1.17,.01],[0,0,s*.32]);part(new SphereGeometry(.085,14,10),skin,[s*.59,1.02,.03]);for(let f=0;f<5;f++){const x=s*(.54+(f-2)*.035);part(new CapsuleGeometry(.018,.09,4,8),skin,[x,.92,.04+Math.abs(f-2)*.008],[0,0,s*.04]);}
    part(new CapsuleGeometry(.09,.42,6,12),cloth,[s*.13,.72,0]);part(new CapsuleGeometry(.075,.38,6,12),dark,[s*.13,.32,0]);part(new BoxGeometry(.18,.1,.32),dark,[s*.13,.07,.07]);}
  return g;}
function buildClassicBlockHuman(style='male',outfit='casual'){
  const female=style==='female',armour=outfit==='armour';
  const g=new THREE.Group();
  g.name=armour?'GYLPH Vanguard · Armoured Human':female?'GYLPH Classic Human · Female':'GYLPH Classic Human · Male';
  const palette=armour?{
    skin:'#b9825d',hair:'#e5e8ed',shirt:'#172741',pants:'#17243a',boots:'#202734',
    plate:'#d7dfe8',plateShade:'#8494a7',gold:'#d2a14c',face:'#101820',eye:'#f3f1e9',cloth:'#203653'
  }:female?{
    skin:'#d9a17f',hair:'#30211d',shirt:'#b78aa5',pants:'#373847',boots:'#292d39',
    plate:'#d7b6ca',plateShade:'#916e88',gold:'#d0a96b',face:'#251b20',eye:'#f7f1ed',cloth:'#8b6b83'
  }:{
    skin:'#bd8866',hair:'#38271f',shirt:'#c2cbd4',pants:'#4b5662',boots:'#2a3038',
    plate:'#d7dfe8',plateShade:'#8594a4',gold:'#c99a45',face:'#17191c',eye:'#f6f2eb',cloth:'#8997a7'
  };
  const mats=new Map();
  const getMat=(color)=>{
    if(!mats.has(color))mats.set(color,new THREE.MeshStandardMaterial({
      color,roughness:armour?.38:.67,
      metalness:armour&&[palette.plate,palette.plateShade,palette.gold].includes(color)?.42:.035
    }));
    return mats.get(color);
  };
  const add=(name,geometry,color,pos,rot=[0,0,0],scale=[1,1,1])=>{
    const m=new THREE.Mesh(geometry,getMat(color));
    m.name=name;m.position.set(pos[0],pos[1],pos[2]);m.rotation.set(rot[0],rot[1],rot[2]);m.scale.set(...scale);
    m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
  };
  const soft=(name,size,pos,color,bevel=.045,segments=4,rot=[0,0,0])=>
    add(name,new RoundedBoxGeometry(size[0],size[1],size[2],segments,bevel),color,pos,rot);
  const sphere=(name,size,pos,color,segments=16)=>
    add(name,new THREE.SphereGeometry(1,segments,12),color,pos,[0,0,0],size);
  const tube=(name,points,radius,color)=>
    add(name,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),20,radius,8,false),color,[0,0,0]);

  // R6-inspired silhouette: large head, broad connected torso, straight limbs and block feet.
  const torsoW=female?.68:.75,hipW=female?.60:.59,armW=female?.235:.25,legW=female?.265:.29;
  soft('Pelvis',[hipW,.24,.36],[0,1.00,0],palette.pants,.045);
  soft('Waistband',[hipW+.025,.07,.375],[0,1.105,0],armour?palette.gold:palette.cloth,.018);
  soft('Torso_Shirt',[torsoW,.62,.405],[0,1.43,0],palette.shirt,.055,5);
  soft('Upper_Chest_Shirt',[torsoW*.99,.22,.416],[0,1.60,.002],palette.shirt,.045,5);
  soft('Neck',[.19,.16,.19],[0,1.80,0],palette.skin,.035);

  if(female&&!armour){
    // Subtle fitted chest and narrower waist, keeping the classic block-avatar aesthetic.
    sphere('Chest_Form_Left',[.17,.13,.075],[-.16,1.51,.185],palette.shirt,18);
    sphere('Chest_Form_Right',[.17,.13,.075],[.16,1.51,.185],palette.shirt,18);
    soft('Waist_Fit',[.60,.15,.365],[0,1.25,.012],palette.shirt,.045,5);
  }

  for(const side of [-1,1]){
    const tag=side<0?'Left':'Right',x=side*(female?.155:.15);
    soft(tag+'_UpperLeg',[legW,.43,.32],[x,.79,0],palette.pants,.04);
    soft(tag+'_Knee_Seam',[legW*.98,.035,.325],[x,.565,.002],palette.cloth,.012);
    soft(tag+'_LowerLeg',[legW*.97,.43,.31],[x,.345,0],palette.pants,.04);
    soft(tag+'_Sock_Cuff',[legW*.99,.065,.325],[x,.17,.006],armour?palette.plateShade:palette.cloth,.018);
    soft(tag+'_Foot',[.33,.17,.46],[x,.085,.075],palette.boots,.05);
    soft(tag+'_Toe_Cap',[.30,.07,.22],[x,.08,.245],armour?palette.plate:palette.boots,.03);

    const shoulderX=side*(torsoW*.5+.105);
    soft(tag+'_Shoulder',[armW*1.22,.23,.34],[shoulderX,1.61,0],armour?palette.plateShade:palette.shirt,.045);
    soft(tag+'_UpperArm',[armW,.39,.31],[shoulderX,1.30,0],palette.shirt,.04);
    soft(tag+'_Elbow_Seam',[armW*1.01,.035,.315],[shoulderX,.99,0],palette.cloth,.012);
    soft(tag+'_LowerArm',[armW*.97,.37,.30],[shoulderX,.80,0],armour?palette.shirt:palette.skin,.04);
    soft(tag+'_Wrist_Cuff',[armW*1.08,.075,.315],[shoulderX,.605,0],armour?palette.gold:palette.cloth,.018);

    // Open C-grip block hand: palm, curved thumb, and three short finger links.
    soft(tag+'_Hand_Palm',[.235,.205,.255],[shoulderX,.475,.015],palette.skin,.055);
    soft(tag+'_Thumb_Base',[.105,.135,.11],[shoulderX-side*.105,.49,.09],palette.skin,.035,4,[0,0,side*.24]);
    soft(tag+'_Thumb_Tip',[.085,.105,.095],[shoulderX-side*.135,.43,.10],palette.skin,.032,4,[0,0,side*.48]);
    for(let finger=0;finger<3;finger++){
      const fy=.55-finger*.055,fx=shoulderX+side*(.105+finger*.006);
      soft(tag+'_Finger_'+(finger+1)+'_Base',[.075,.105,.085],[fx,fy,.105],palette.skin,.028,4,[0,0,side*.08]);
      soft(tag+'_Finger_'+(finger+1)+'_Curl',[.075,.085,.085],[fx-side*.025,fy-.07,.11],palette.skin,.026,4,[0,0,side*.48]);
    }
  }

  // Oversized rounded head with readable eyes, brows, nose and a curved smile.
  soft('Head',[.56,.56,.49],[0,2.075,0],palette.skin,.105,6);
  sphere('Ear_Left',[.065,.105,.07],[-.285,2.065,0],palette.skin,14);
  sphere('Ear_Right',[.065,.105,.07],[.285,2.065,0],palette.skin,14);
  soft('Nose',[.065,.085,.055],[0,2.015,.267],palette.skin,.022,4);
  for(const side of [-1,1]){
    sphere(side<0?'Eye_White_Left':'Eye_White_Right',[.057,.051,.022],[side*.112,2.105,.248],palette.eye,16);
    sphere(side<0?'Eye_Pupil_Left':'Eye_Pupil_Right',[.021,.034,.013],[side*.112,2.103,.269],palette.face,12);
    soft(side<0?'Brow_Left':'Brow_Right',[.105,.021,.025],[side*.112,2.17,.25],palette.hair,.01,3,[0,0,side*-.055]);
  }
  tube('Smile_Mouth',[[-.09,1.97,.247],[-.05,1.949,.26],[0,1.945,.262],[.05,1.949,.26],[.09,1.97,.247]],.009,palette.face);

  // Hair is built as separate sculptable pieces, not a flat cap.
  sphere('Hair_Cap',[.285,.145,.245],[0,2.345,-.012],palette.hair,18);
  if(female){
    sphere('Hair_Back',[.255,.34,.205],[0,2.10,-.16],palette.hair,16);
    for(const side of [-1,1]){
      soft(side<0?'Hair_Side_Left':'Hair_Side_Right',[.115,.43,.17],[side*.235,2.08,-.005],palette.hair,.055,5,[0,0,side*-.045]);
      soft(side<0?'Hair_Front_Left':'Hair_Front_Right',[.17,.13,.07],[side*.10,2.255,.215],palette.hair,.035,4,[0,0,side*-.13]);
    }
    soft('Hair_Braid_Base',[.12,.21,.12],[0,1.94,-.255],palette.hair,.045);
    for(let i=0;i<4;i++)sphere('Hair_Braid_Link_'+(i+1),[.065,.07,.07],[0,1.83-i*.105,-.26],palette.hair,12);
  }else{
    soft('Hair_Swept_Front',[.39,.12,.115],[0,2.285,.16],palette.hair,.045,5,[-.16,0,0]);
    for(let i=0;i<7;i++){
      const x=(i-3)*.065;
      soft('Hair_Lock_'+(i+1),[.105,.17+(i%2)*.035,.115],[x,2.345,.075-Math.abs(i-3)*.013],palette.hair,.04,4,[0,0,(i-3)*-.11]);
    }
    soft('Hair_Sideburn_Left',[.07,.17,.13],[-.255,2.15,.025],palette.hair,.03);
    soft('Hair_Sideburn_Right',[.07,.17,.13],[.255,2.15,.025],palette.hair,.03);
  }

  if(!armour){
    soft('Collar',[.24,.075,.035],[0,1.755,.208],palette.cloth,.02);
    soft('Shirt_Hem',[torsoW+.015,.04,.415],[0,1.125,.002],palette.cloth,.014);
    soft('Belt_Buckle',[.105,.085,.035],[0,1.105,.198],palette.gold,.014);
    soft('Trouser_Seam',[.018,.49,.012],[0,.76,.165],palette.cloth,.006);
  }else{
    soft('Chest_Armour_Base',[.62,.40,.065],[0,1.46,.225],palette.plate,.07,5);
    soft('Chest_Armour_Centre',[.23,.31,.045],[0,1.48,.272],palette.plateShade,.045,5);
    soft('Chest_Crest',[.12,.17,.035],[0,1.49,.306],palette.gold,.025);
    soft('Shoulder_Plate_Left',[.30,.23,.35],[-.46,1.64,0],palette.plate,.065);
    soft('Shoulder_Plate_Right',[.30,.23,.35],[.46,1.64,0],palette.plate,.065);
    soft('Arm_Guard_Left',[.255,.22,.34],[-.50,.80,.04],palette.plate,.05);
    soft('Arm_Guard_Right',[.255,.22,.34],[.50,.80,.04],palette.plate,.05);
    soft('Belt_Gold',[.61,.10,.395],[0,1.105,.012],palette.gold,.02);
    soft('Front_Tabard',[.35,.37,.045],[0,.79,.205],palette.cloth,.03);
    soft('Back_Tabard',[.36,.36,.045],[0,.79,-.205],palette.cloth,.03);
    soft('Thigh_Plate_Left',[.30,.18,.35],[-.155,.80,.035],palette.plateShade,.04);
    soft('Thigh_Plate_Right',[.30,.18,.35],[.155,.80,.035],palette.plateShade,.04);
    soft('Knee_Guard_Left',[.28,.15,.34],[-.155,.56,.12],palette.plate,.04);
    soft('Knee_Guard_Right',[.28,.15,.34],[.155,.56,.12],palette.plate,.04);
    soft('Shin_Guard_Left',[.27,.24,.34],[-.155,.34,.06],palette.plateShade,.04);
    soft('Shin_Guard_Right',[.27,.24,.34],[.155,.34,.06],palette.plateShade,.04);
    soft('Boot_Trim_Left',[.33,.055,.47],[-.155,.16,.075],palette.gold,.016);
    soft('Boot_Trim_Right',[.33,.055,.47],[.155,.16,.075],palette.gold,.016);
    soft('Neck_Guard',[.25,.12,.24],[0,1.77,.005],palette.plateShade,.03);
    soft('Hair_Ponytail',[.14,.34,.15],[0,2.02,-.25],palette.hair,.055);
    for(let i=0;i<4;i++)sphere('Ponytail_Bead_'+(i+1),[.055,.045,.052],[0,2.16-i*.08,-.245],palette.gold,10);
  }

  g.userData.modelMakerObject=true;
  g.userData.gylphBlockStarter=true;
  g.userData.gylphCharacterStyle=style;
  g.userData.gylphOutfit=outfit;
  g.userData.rigPreferredPreset='gylphBlock';
  g.userData.modelMakerBodyStyle='classic-r6-block';
  g.userData.modelMakerCharacterVersion=2;
  return g;
}
function buildGylphBlockCharacter(){return buildClassicBlockHuman('male','casual');}
function buildGylphBlockFemale(){return buildClassicBlockHuman('female','casual');}
function buildGylphVanguardArmour(){return buildClassicBlockHuman('male','armour');}
function buildKit(name){switch(name){case'table':return buildTable();case'chair':return buildChair();case'crate':return buildCrate();case'barrel':return buildBarrel();case'sword':return buildSword();case'mannequin':return buildMannequin();case'gylphBlock':case'gylphBlockMale':return buildGylphBlockCharacter();case'gylphBlockFemale':return buildGylphBlockFemale();case'gylphVanguard':return buildGylphVanguardArmour();default:return buildCrate();}}

// The selected-bone callout is a lightweight DOM label projected over the 3D viewport.
let boneLabelsEnabled=true;
const boneLabelWorld=new THREE.Vector3();
function updateBoneLabelPosition(){
  const tag=$('#boneNameTag'),bone=rig.selectedBone;
  if(!boneLabelsEnabled||!bone){tag.classList.add('hidden');return;}
  bone.getWorldPosition(boneLabelWorld);boneLabelWorld.project(camera);
  if(boneLabelWorld.z < -1 || boneLabelWorld.z > 1){tag.classList.add('hidden');return;}
  const rect=viewport.getBoundingClientRect(),w=tag.offsetWidth||176,h=tag.offsetHeight||58;
  const px=(boneLabelWorld.x+1)*.5*rect.width,py=(1-boneLabelWorld.y)*.5*rect.height;
  let left=px+13,top=py-h*.58;
  if(left+w>rect.width-8)left=px-w-13;
  left=Math.max(8,Math.min(rect.width-w-8,left));top=Math.max(42,Math.min(rect.height-h-52,top));
  tag.style.left=`${left}px`;tag.style.top=`${top}px`;tag.classList.remove('hidden');
}

// --- Selection, transform and scene tree ---
function topLevelOf(object){let o=object;while(o&&o.parent&&o.parent!==world)o=o.parent;return o?.parent===world?o:null;}
function stopAnimation(resetRigPose=false){if(activeMixer){activeMixer.stopAllAction();if(activeAnimationRoot)activeMixer.uncacheRoot(activeAnimationRoot);}activeMixer=null;activeAnimationRoot=null;if(resetRigPose&&rig.bound)rig.restPose();}
function selectObject(object){if(object&&object.userData.rigMarker)return;const top=object?topLevelOf(object):null;if(selected!==top)stopAnimation(false);selected=top||null;if(rig.model!==selected){rig.setModel(selected);}else rig.deselectBone();transform.detach();if(selected){transform.attach(selected);orbit.target.copy(new THREE.Box3().setFromObject(selected).getCenter(new THREE.Vector3()));$('#selectedName').textContent=selected.name||'Object';$('#selectedType').textContent=`${selected.children?.length||1} part(s) · selected`;$('#objectName').value=selected.name||'';updateTransformFields();}else{$('#selectedName').textContent='Nothing selected';$('#selectedType').textContent='Tap an object in the viewport';$('#objectName').value='';}
  refreshSceneTree();updateViewportMode();refreshGuidedSurfaceOptions();updateGuidedProgress();refreshImportedAnimations();refreshAnimationDraftUI();if(selected?.userData?.modelMakerAnimationDraft?.keys?.length>=2){try{buildAnimationDraftClip({quiet:true});}catch(error){console.warn('Could not rebuild saved animation draft:',error);}}}
function updateViewportMode(){const isBone=!!rig.selectedBone;$('#viewportMode').textContent=rig.guidedPlacementMode?'Place landmark':rig.guidedTracing?'Body trace':rig.tracing?'Finger trace':isBone?'Bone edit':sculptMode!=='off'?'Sculpt mode':selected?'Object mode':'Create mode';}
function updateTransformFields(){if(!selected)return;$('#posX').value=selected.position.x.toFixed(3);$('#posY').value=selected.position.y.toFixed(3);$('#posZ').value=selected.position.z.toFixed(3);const box=new THREE.Box3().setFromObject(selected),size=box.getSize(new THREE.Vector3());$('#sizeX').value=size.x.toFixed(3);$('#sizeY').value=size.y.toFixed(3);$('#sizeZ').value=size.z.toFixed(3);}
function boneAnatomyInfo(name){
  const raw=String(name||'Bone');
  const finger=raw.match(/^(Left|Right)_(Thumb|Index|Middle|Ring|Little)_(1|2|3)$/);
  if(finger){const side=finger[1],digit=finger[2],segment=Number(finger[3]);const part=['base-side segment','middle segment','tip-side segment'][segment-1];return {title:`${side} ${digit} finger`,detail:`Finger chain ${segment} of 3 · ${part}`};}
  const fixed={
    Root:['Root control','Main character control · centred near the feet'],
    Hips:['Pelvis centre','Central pelvis joint · connects torso and legs'],
    Spine:['Spine','Lower torso · connects pelvis to chest'],
    Chest:['Chest','Upper torso · shoulder and neck connection'],
    Neck:['Neck','Base of the head'],
    Head:['Head','Head control · centre of the skull']
  };
  if(fixed[raw])return {title:fixed[raw][0],detail:fixed[raw][1]};
  const wing=raw.match(/^(Left|Right)Wing(Root|Mid|Tip)$/);
  if(wing){const stage={Root:'wing socket',Mid:'middle wing joint',Tip:'wing tip'}[wing[2]];return {title:`${wing[1]} ${stage}`,detail:'Wing extension bone · adjust to the shoulder-blade and wing-mesh line'};}
  if(raw==='TailRoot')return {title:'Tail root',detail:'Tail base · connects to the pelvis / lower torso'};
  const tailMatch=raw.match(/^Tail_(\d{2})$/);
  if(tailMatch)return {title:`Tail segment ${Number(tailMatch[1])}`,detail:'Tail extension bone · follows the lower-body or tail centreline'};
  const side=raw.startsWith('Left')?'Left':raw.startsWith('Right')?'Right':'';
  const sideWord=side?`${side} `:'';
  const tail=side?raw.slice(side.length):raw;
  const body={
    Shoulder:['shoulder joint','Shoulder socket · upper arm begins here'],
    UpperArm:['elbow joint','End of upper arm · elbow bend'],
    Forearm:['wrist joint','End of forearm · wrist bend'],
    Hand:['hand base','Hand connection · between wrist and palm'],
    Palm:['palm / finger roots','Palm centre · starting point for the fingers'],
    Hip:['hip joint','Hip socket · upper leg begins here'],
    Thigh:['thigh marker','Upper leg segment · between hip and knee'],
    Knee:['knee joint','Knee bend · between thigh and shin'],
    Shin:['lower-leg marker','Shin segment · between knee and ankle'],
    Foot:['ankle / foot joint','Foot connection · lower leg meets foot'],
    Toe:['toe joint','Front of the foot · toe direction']
  };
  if(body[tail])return {title:`${sideWord}${body[tail][0]}`,detail:body[tail][1]};
  const readable=raw.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ').replace(/\s+/g,' ').trim();
  return {title:readable,detail:'Rig bone · select and move with the transform gizmo'};
}
function updateBoneFields(b){
  const tag=$('#boneNameTag');
  if(!b){$('#boneX').value='';$('#boneY').value='';$('#boneZ').value='';$('#boneList').value='';tag.classList.add('hidden');updateViewportMode();return;}
  $('#boneX').value=b.position.x.toFixed(4);$('#boneY').value=b.position.y.toFixed(4);$('#boneZ').value=b.position.z.toFixed(4);$('#boneList').value=b.name;
  const info=boneAnatomyInfo(b.name);$('#boneNameTitle').textContent=info.title;$('#boneNameDetail').textContent=info.detail;$('#boneNameCode').textContent=`Rig bone: ${b.name}`;
  tag.classList.toggle('hidden',!boneLabelsEnabled);updateViewportMode();
}
function refreshSceneTree(){const tree=$('#sceneTree');tree.replaceChildren();if(!world.children.length){tree.innerHTML='<span class="small-muted">No objects yet.</span>';return;}for(const obj of world.children.filter(o=>!o.userData.rigBone)){const b=document.createElement('button');b.textContent=(obj===selected?'◆ ':'◇ ')+(obj.name||'Object');b.classList.toggle('selected',obj===selected);b.onclick=()=>selectObject(obj);tree.appendChild(b);}}
transform.addEventListener('dragging-changed',e=>{orbit.enabled=!e.value;if(!e.value){updateTransformFields();pushHistory();queueAutosave();}});
transform.addEventListener('change',()=>{rig.updateVisuals();if(rig.selectedBone)updateBoneFields(rig.selectedBone);else updateTransformFields();});
$$('#transformModes button').forEach(b=>b.onclick=()=>{$$('[data-mode]').forEach(x=>x.classList.toggle('selected',x===b));transformMode=b.dataset.mode;transform.setMode(transformMode);});

function pushHistory(){try{const snap=world.toJSON();history=history.slice(0,historyIndex+1);history.push(snap);if(history.length>8)history.shift();historyIndex=history.length-1;updateUndoButtons();}catch(e){console.warn('History snapshot skipped',e);}}
function updateUndoButtons(){$('#undoBtn').disabled=historyIndex<=0;$('#redoBtn').disabled=historyIndex<0||historyIndex>=history.length-1;}
function restoreHistory(index){if(index<0||index>=history.length)return;try{const json=history[index],loaded=new THREE.ObjectLoader().parse(json);rig.remove();world.clear();for(const child of [...loaded.children])world.add(child);selected=null;transform.detach();historyIndex=index;hideEmpty();selectObject(null);updateUndoButtons();queueAutosave();toast('Scene history restored.');}catch(e){console.error(e);toast('Could not restore that history step.');}}
$('#undoBtn').onclick=()=>restoreHistory(historyIndex-1);$('#redoBtn').onclick=()=>restoreHistory(historyIndex+1);

// Pointer interactions. OrbitControls gets normal gestures; trace/sculpt modes intercept them.
let pointerStart=null,raycaster=new THREE.Raycaster();
renderer.domElement.addEventListener('pointerdown',e=>{
  if(rig.guidedPlacementMode){e.preventDefault();e.stopImmediatePropagation();if(e.isPrimary&&e.button===0){try{const placed=rig.placeGuidedLandmarkFromScreen(e.clientX,e.clientY);const next=rig.nextMissingGuidedLandmark();if(rig.guidedProgress().missing.length)$('#guidedLandmark').value=next;updateGuidedProgress();pushHistory();queueAutosave();toast(`Placed ${placed.id}. ${placed.progress.placed}/${placed.progress.total} required landmarks complete.`);}catch(err){toast(err.message||'Landmark placement failed.');}}return;}
  if(rig.capturingStroke){e.preventDefault();e.stopImmediatePropagation();rig.pointerDown(e);return;}
  if(weightPaintMode!=='off'&&selected){e.preventDefault();e.stopImmediatePropagation();weightPaintPointer=e.pointerId;try{renderer.domElement.setPointerCapture(e.pointerId);}catch{}weightPaintAt(e);return;}
  if(sculptMode!=='off'&&selected){e.preventDefault();e.stopImmediatePropagation();sculptPointer=e.pointerId;sculptLastAt=0;try{renderer.domElement.setPointerCapture(e.pointerId);}catch{}sculptAt(e);return;}
  pointerStart={id:e.pointerId,x:e.clientX,y:e.clientY};
},true);
renderer.domElement.addEventListener('pointermove',e=>{
  if(rig.capturingStroke){e.preventDefault();e.stopImmediatePropagation();rig.pointerMove(e);return;}
  if(weightPaintPointer===e.pointerId){e.preventDefault();e.stopImmediatePropagation();weightPaintAt(e);return;}
  if(sculptPointer===e.pointerId){e.preventDefault();e.stopImmediatePropagation();sculptAt(e);return;}
},true);
renderer.domElement.addEventListener('pointerup',async e=>{
  if(rig.capturingStroke){e.preventDefault();e.stopImmediatePropagation();await rig.pointerUp(e);if(rig.guidedProgress().missing.length)$('#guidedLandmark').value=rig.nextMissingGuidedLandmark();updateViewportMode();updateGuidedProgress();pushHistory();queueAutosave();return;}
  if(weightPaintPointer===e.pointerId){e.preventDefault();e.stopImmediatePropagation();weightPaintPointer=null;orbit.enabled=true;lastWeightPaintAt=0;pushHistory();queueAutosave();return;}
  if(sculptPointer===e.pointerId){sculptPointer=null;sculptLastAt=0;pushHistory();queueAutosave();return;}
  if(!pointerStart||pointerStart.id!==e.pointerId)return;const moved=Math.hypot(e.clientX-pointerStart.x,e.clientY-pointerStart.y);pointerStart=null;if(moved>6||transform.dragging)return;
  const r=renderer.domElement.getBoundingClientRect(),ndc=new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);raycaster.setFromCamera(ndc,camera);
  if(rig.pickMarker(raycaster)){updateBoneFields(rig.selectedBone);updateViewportMode();return;}
  const hits=raycaster.intersectObjects(world.children,true);if(hits.length){const obj=topLevelOf(hits[0].object);selectObject(obj);}else selectObject(null);
},true);
renderer.domElement.addEventListener('pointercancel',e=>{if(rig.capturingStroke||rig.guidedPlacementMode){rig.cancelTrace();rig.cancelGuidedPlacement();updateViewportMode();}if(weightPaintPointer===e.pointerId){weightPaintPointer=null;orbit.enabled=true;}if(sculptPointer===e.pointerId){sculptPointer=null;sculptLastAt=0;}pointerStart=null;},true);

// --- Object numeric fields and edits ---
$('#objectName').addEventListener('change',e=>{if(selected){selected.name=e.target.value.trim()||'Object';refreshSceneTree();pushHistory();queueAutosave();}});
for(const [id,axis] of [['posX','x'],['posY','y'],['posZ','z']])$('#'+id).addEventListener('change',e=>{if(selected){selected.position[axis]=Number(e.target.value)||0;updateTransformFields();pushHistory();queueAutosave();}});
for(const [id,axis] of [['sizeX','x'],['sizeY','y'],['sizeZ','z']])$('#'+id).addEventListener('change',e=>{if(!selected)return;const target=Math.max(.001,Number(e.target.value)||.001),box=new THREE.Box3().setFromObject(selected),size=box.getSize(new THREE.Vector3()),current=size[axis]||1;selected.scale[axis]*=target/current;updateTransformFields();pushHistory();queueAutosave();});
$('#duplicateBtn').onclick=()=>{if(!selected)return toast('Select an object first.');let skinned=false;selected.traverse(o=>{if(o.isSkinnedMesh)skinned=true;});if(skinned)return toast('Duplicate this rigged character by exporting and re-importing its GLB to preserve the skin safely.');const clone=selected.clone(true);clone.name=selected.name+'_Copy';clone.position.x+=.25;clone.position.z+=.15;registerObject(clone);};
$('#mirrorBtn').onclick=()=>{if(!selected)return toast('Select an object first.');let skinned=false;selected.traverse(o=>{if(o.isSkinnedMesh)skinned=true;});if(skinned)return toast('Mirror-copy a rigged character from its exported GLB to preserve skin data safely.');const clone=selected.clone(true);clone.name=selected.name+'_Mirror';clone.position.x=-selected.position.x;clone.scale.x*=-1;registerObject(clone);};
function deleteSelected(){if(!selected)return toast('Select an object first.');if(rig.model===selected)rig.remove();world.remove(selected);selected=null;transform.detach();selectObject(null);hideEmpty();pushHistory();queueAutosave();toast('Object deleted.');}
$('#deleteBtn').onclick=deleteSelected;
$('#separateBtn').onclick=()=>{if(!selected)return toast('Select a grouped object first.');if(rig.model===selected&&(rig.bound||rig.bones.length))return toast('Reset the rig before separating model parts.');const children=[...selected.children];if(!children.length)return toast('This object has no separate child parts.');const group=selected;group.updateWorldMatrix(true,true);for(const child of children)world.attach(child);world.remove(group);selected=null;transform.detach();hideEmpty();refreshSceneTree();selectObject(children[0]||null);pushHistory();queueAutosave();toast(`Separated ${children.length} part(s) into individual scene objects.`);};

$('#smoothBtn').onclick=()=>{if(!selected)return toast('Select an object first.');selected.traverse(o=>{if(o.isMesh){o.geometry.computeVertexNormals();for(const m of [o.material].flat())if(m)m.flatShading=false;}});queueAutosave();toast('Smooth shading applied.');};
$('#subdivideBtn').onclick=()=>{try{if(!selected)throw new Error('Select an object first.');if(rig.model===selected&&(rig.bound||rig.bones.length))throw new Error('Reset the rig before subdividing. Subdivide the mesh before creating or binding its skeleton.');const targets=[];selected.traverse(o=>{if(o.isMesh){if(o.isSkinnedMesh)throw new Error('Subdivide only unrigged meshes.');targets.push([o,subdivideGeometry(o.geometry)]);}});if(!targets.length)throw new Error('No editable mesh was found.');for(const [o,g] of targets)o.geometry=g;pushHistory();queueAutosave();toast(`Subdivided ${targets.length} mesh part(s). The model now has more vertices for sculpting and bending.`);}catch(e){toast(e.message||'Subdivision failed.');}};
$('#wireBtn').onclick=()=>{if(!selected)return toast('Select an object first.');wireOn=!wireOn;selected.traverse(o=>[o.material].flat().forEach(m=>{if(m)m.wireframe=wireOn;}));$('#wireBtn').classList.toggle('active',wireOn);pushHistory();queueAutosave();};
function frameObject(o){if(!o)return;const box=new THREE.Box3().setFromObject(o),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),radius=Math.max(size.x,size.y,size.z,.25);orbit.target.copy(center);const dir=camera.position.clone().sub(orbit.target).normalize();camera.position.copy(center).add(dir.multiplyScalar(radius*2.5+1));camera.near=Math.max(.005,radius/100);camera.far=Math.max(150,radius*80);camera.updateProjectionMatrix();orbit.update();}
$('#focusBtn').onclick=()=>selected?frameObject(selected):(orbit.target.set(0,.8,0),orbit.update());$('#focusObjectBtn').onclick=()=>frameObject(selected);

// --- Sculpt tools ---
function setSculptMode(mode){sculptMode=mode;$$('[data-sculpt]').forEach(b=>b.classList.toggle('selected',b.dataset.sculpt===mode));updateViewportMode();if(mode!=='off'){if(!selected){sculptMode='off';toast('Select an editable mesh first.');return;}if(rig.bound){sculptMode='off';toast('Reset or export the rigged character before sculpting. Sculpting a bound mesh is disabled to protect its skin weights.');return;}if(rig.bones.length){const restored=rig.resetRig();if(restored)selectObject(restored);}transform.detach();toast(`${mode[0].toUpperCase()+mode.slice(1)} brush active. Drag over the model.`);}else if(selected){transform.attach(selected);}}
$$('[data-sculpt]').forEach(b=>b.onclick=()=>setSculptMode(b.dataset.sculpt));
function buildVertexAdjacency(geometry){const cached=sculptAdjacency.get(geometry);if(cached)return cached;const count=geometry.attributes.position.count,sets=Array.from({length:count},()=>new Set()),idx=geometry.index?.array;if(idx){for(let i=0;i<idx.length;i+=3){const a=idx[i],b=idx[i+1],c=idx[i+2];sets[a].add(b);sets[a].add(c);sets[b].add(a);sets[b].add(c);sets[c].add(a);sets[c].add(b);}}else{for(let i=0;i+2<count;i+=3){sets[i].add(i+1);sets[i].add(i+2);sets[i+1].add(i);sets[i+1].add(i+2);sets[i+2].add(i);sets[i+2].add(i+1);}}const result=sets.map(x=>[...x]);sculptAdjacency.set(geometry,result);return result;}
function sculptAt(e){if(!selected)return;const now=performance.now();if(now-sculptLastAt<24)return;sculptLastAt=now;const rect=renderer.domElement.getBoundingClientRect(),ndc=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);raycaster.setFromCamera(ndc,camera);const hits=raycaster.intersectObject(selected,true);if(!hits.length)return;const hit=hits[0],obj=hit.object;if(!obj.isMesh||obj.isSkinnedMesh)return;const geo=obj.geometry;if(!geo.attributes.position)return;if(!obj.userData.sculptReady){obj.geometry=geo.clone();obj.userData.sculptReady=true;}const g=obj.geometry,pos=g.attributes.position,center=obj.worldToLocal(hit.point.clone()),radius=Number($('#sculptRadius').value)||.18,strength=.035,normalLocal=hit.face.normal.clone();if(normalLocal)normalLocal.normalize();const source=pos.array.slice();const adjacency=sculptMode==='smooth'?buildVertexAdjacency(g):null;const p=new THREE.Vector3();for(let i=0;i<pos.count;i++){p.fromArray(source,i*3);const d=p.distanceTo(center);if(d>radius)continue;const influence=(1-d/radius)**2;if(sculptMode==='smooth'){const neighbors=adjacency[i];if(neighbors.length){const target=new THREE.Vector3();for(const j of neighbors)target.fromArray(source,j*3);target.multiplyScalar(1/neighbors.length);p.lerp(target,influence*.18);}}else{const sign=sculptMode==='push'?1:-1;p.addScaledVector(normalLocal,sign*strength*influence);}pos.setXYZ(i,p.x,p.y,p.z);}pos.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();}
$('#sculptRadius').oninput=()=>{};

// --- Bone weight painting ---
function setWeightPaintMode(mode){if(mode!=='off'){if(!selected)return toast('Select a bound character first.');if(!rig.bound)return toast('Bind the skin first.');if(!rig.selectedBone)return toast('Select a bone from the viewport or Bone list first.');}weightPaintMode=mode;if(mode!=='off'){transform.detach();orbit.enabled=false;toast(`Weight paint ${mode}: brush the selected bone influence onto the mesh.`);}else{orbit.enabled=true;if(rig.selectedBone)transform.attach(rig.selectedBone);else if(selected)transform.attach(selected);}$('#weightAddBtn').classList.toggle('active',mode==='add');$('#weightEraseBtn').classList.toggle('active',mode==='erase');updateViewportMode();}
function weightPaintAt(e){const rect=renderer.domElement.getBoundingClientRect(),ndc=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);raycaster.setFromCamera(ndc,camera);const hits=raycaster.intersectObjects(rig.boundMeshes,true);if(!hits.length)return;const now=performance.now();if(now-lastWeightPaintAt<32)return;lastWeightPaintAt=now;try{rig.paintWeights(hits[0].point,weightPaintMode,+$('#weightRadius').value,.22);}catch(err){toast(err.message);setWeightPaintMode('off');}}
$('#weightAddBtn').onclick=()=>setWeightPaintMode('add');$('#weightEraseBtn').onclick=()=>setWeightPaintMode('erase');$('#weightOffBtn').onclick=()=>setWeightPaintMode('off');$('#weightRadius').oninput=e=>$('#weightRadiusOut').value=Number(e.target.value).toFixed(2);

// --- Material controls ---
let materialState={color:'#9bb7c9',roughness:.55,metalness:.05};
function applyMaterial(){if(!selected)return toast('Select an object first.');selected.traverse(o=>{if(!o.isMesh)return;const arr=Array.isArray(o.material)?o.material:[o.material];const next=arr.map(m=>{const c=m.clone();c.color.set(materialState.color);c.roughness=materialState.roughness;c.metalness=materialState.metalness;c.needsUpdate=true;return c;});o.material=Array.isArray(o.material)?next:next[0];});pushHistory();queueAutosave();toast('Material applied to selected object.');}
$('#matColor').oninput=e=>materialState.color=e.target.value;$('#roughness').oninput=e=>{materialState.roughness=+e.target.value;$('#roughOut').value=e.target.value;};$('#metalness').oninput=e=>{materialState.metalness=+e.target.value;$('#metalOut').value=e.target.value;};$('#applyMaterialBtn').onclick=applyMaterial;
$('#randomMaterialBtn').onclick=()=>{$('#matColor').value='#'+Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0');materialState.color=$('#matColor').value;applyMaterial();};

$('#inspectBtn').onclick=()=>{if(!selected)return toast('Select an object first.');let vertices=0,triangles=0,meshes=0,skinned=0,uvMissing=0,materials=0;const mats=new Set(),bones=new Set();selected.traverse(o=>{if(o.isBone)bones.add(o.name);if(!o.isMesh)return;meshes++;if(o.isSkinnedMesh)skinned++;const g=o.geometry,p=g?.getAttribute('position');if(p){vertices+=p.count;triangles+=(g.index?g.index.count:p.count)/3;if(!g.getAttribute('uv'))uvMissing++;}[o.material].flat().forEach(m=>{if(m)mats.add(m);});});materials=mats.size;$('#meshStats').textContent=`${meshes} mesh parts · ${vertices.toLocaleString()} vertices · ${Math.round(triangles).toLocaleString()} triangles · ${materials} materials · ${uvMissing} parts without UVs · ${bones.size} bones${skinned?' · skinned':''}`;};
$('#textureBtn').onclick=()=>{if(!selected)return toast('Select an object first.');$('#textureFile').click();};
$('#textureFile').onchange=async e=>{const file=e.target.files[0],target=selected;e.target.value='';if(!file||!target)return;try{const bitmap=await createImageBitmap(file),scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.needsUpdate=true;let applied=0,noUv=0;target.traverse(o=>{if(!o.isMesh)return;if(!o.geometry?.getAttribute('uv')){noUv++;return;}const mats=[o.material].flat().map(m=>{const c=m.clone();c.map=texture;c.needsUpdate=true;return c;});o.material=Array.isArray(o.material)?mats:mats[0];applied++;});if(!applied)throw new Error('This model has no UV-mapped mesh. Unwrap or use a model with UV coordinates first.');pushHistory();queueAutosave();toast(`Image texture applied to ${applied} mesh part(s).${noUv?` ${noUv} part(s) skipped because they have no UVs.`:''}`);}catch(err){console.error(err);toast('Texture failed: '+err.message);}};

$$('[data-light]').forEach(b=>b.onclick=()=>{const v=b.dataset.light;switch(v){case'soft':ambient.intensity=1.35;keyLight.intensity=2.2;fillLight.intensity=.8;scene.background.set('#101a25');break;case'dramatic':ambient.intensity=.75;keyLight.intensity=3.1;fillLight.intensity=.25;scene.background.set('#0b1119');break;case'bright':ambient.intensity=1.8;keyLight.intensity=2.7;fillLight.intensity=1.2;scene.background.set('#263748');break;default:ambient.intensity=1.25;keyLight.intensity=2.0;fillLight.intensity=.65;scene.background.set('#101a25');}toast(`${v} lighting selected.`);});

// --- Camera, panels and viewport controls ---
$('#gridBtn').onclick=()=>{gridOn=!gridOn;grid.visible=gridOn;$('#gridBtn').classList.toggle('active',gridOn);};
$('#cameraMenuBtn').onclick=()=>$('#cameraMenu').classList.toggle('hidden');
let currentCameraView='perspective';
function setCameraView(view){const c=orbit.target.clone(),distance=Math.max(3,camera.position.distanceTo(c));currentCameraView=view;switch(view){case'front':camera.position.set(c.x,c.y,c.z+distance);rig.setGuidedPlane('front');break;case'side':camera.position.set(c.x+distance,c.y,c.z);rig.setGuidedPlane('side');break;case'top':camera.position.set(c.x,c.y+distance,c.z+.001);break;default:camera.position.set(c.x+distance*.65,c.y+distance*.48,c.z+distance*.75);rig.setGuidedPlane('perspective');}camera.lookAt(c);orbit.update();$('#cameraMenu').classList.add('hidden');if(typeof updateGuidedProgress==='function')updateGuidedProgress();}
$$('[data-view]').forEach(b=>b.onclick=()=>setCameraView(b.dataset.view));
function openPanel(name){if(weightPaintMode!=='off')setWeightPaintMode('off');$$('[data-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!==name));$$('[data-open-panel]').forEach(b=>b.classList.toggle('active',b.dataset.openPanel===name));const titles={create:['Create','Build something from the ground up'],object:['Object','Transform, sculpt and inspect'],rig:['Rigging studio','Skeletons, fingers and skin weights'],animation:['Animation studio','Keyframes, motion presets and editable effects'],material:['Materials','Surface and studio lighting'],ai:['AI 3D generation','Turn a reference image into a mesh'],project:['Project & export','Save, recover and export your work']};const title=titles[name]||titles.create;$('#panelTitle').textContent=title[0];$('#panelSubtitle').textContent=title[1];$('#inspector').classList.add('open');}
function collapsePanelForViewportGesture(){if(matchMedia('(max-width:800px)').matches)$('#inspector').classList.remove('open');}
$$('[data-open-panel]').forEach(b=>b.onclick=()=>openPanel(b.dataset.openPanel));$('#closePanelBtn').onclick=()=>$('#inspector').classList.remove('open');$('#emptyCreateBtn').onclick=()=>openPanel('create');
$('#helpBtn').onclick=()=>$('#helpDialog').showModal();$('#closeHelpBtn').onclick=()=>$('#helpDialog').close();

// --- Model import and exports ---
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
async function import3D(file){
  const ext=file.name.split('.').pop().toLowerCase();let object,importedAnimations=[];
  if(ext==='obj'){
    object=new OBJLoader().parse(await file.text());
  }else if(ext==='stl'){
    const geo=new STLLoader().parse(await file.arrayBuffer());object=new THREE.Group();object.add(mesh(geo,'#9aabbc',file.name.replace(/\\.[^.]+$/,'')));
  }else if(ext==='fbx'){
    object=new FBXLoader().parse(await file.arrayBuffer(),'');importedAnimations=object.animations||[];
  }else{
    const gltf=await new GLTFLoader().parseAsync(await file.arrayBuffer(),'');object=gltf.scene;importedAnimations=gltf.animations||[];
  }
  object.name=file.name.replace(/\\.[^.]+$/,'')||'Imported Model';object.userData.modelMakerImportedFormat=ext;
  normalizeGroup(object);registerObject(object,'Imported Model');
  if(importedAnimations.length)importedClips.set(object,importedAnimations);
  refreshImportedAnimations();frameObject(object);
  toast(importedAnimations.length?'Model imported with '+importedAnimations.length+' animation clip(s).':'Model imported. Inspect before rigging.');
}
$('#importModel').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{toast('Importing model…');await import3D(f);}catch(err){console.error(err);toast(`Import failed: ${err.message||'unsupported file'}`);}};
$('#exportGlbBtn').onclick=async()=>{try{setStatus('Exporting GLB…',true);const exporter=new GLTFExporter();const clips=world.children.flatMap(o=>importedClips.get(o)||[]);const data=await exporter.parseAsync(world,{binary:true,onlyVisible:true,trs:false,animations:clips});downloadBlob(new Blob([data],{type:'model/gltf-binary'}),'model-maker-scene.glb');setStatus('GLB exported');toast('GLB export complete.');}catch(e){console.error(e);toast(`GLB export failed: ${e.message}`);setStatus('Export failed');}};
$('#exportSelectedGlbBtn').onclick=async()=>{
  if(!selected)return toast('Select a character or effect object first.');
  try{
    setStatus('Exporting selected GLB…',true);
    if(selected.userData.modelMakerAnimationDraft?.keys?.length>=2)buildAnimationDraftClip({quiet:true});
    selected.updateWorldMatrix(true,true);
    const clips=importedClips.get(selected)||[];
    const data=await new GLTFExporter().parseAsync(selected,{binary:true,onlyVisible:true,trs:false,animations:clips});
    const safeName=(selected.name||'character').replace(/[^a-z0-9_-]+/gi,'-').toLowerCase();
    downloadBlob(new Blob([data],{type:'model/gltf-binary'}),safeName+'.glb');
    setStatus('Selected GLB exported');toast('Exported '+(selected.name||'selected object')+' with '+clips.length+' animation clip(s).');
  }catch(error){console.error(error);setStatus('Selected export failed');toast('Selected GLB export failed: '+error.message);}
};
$('#exportStlBtn').onclick=()=>{try{world.updateMatrixWorld(true);const data=new STLExporter().parse(world,{binary:true});downloadBlob(new Blob([data],{type:'model/stl'}),'model-maker-scene.stl');toast('STL export complete.');}catch(e){console.error(e);toast('STL export failed.');}};
$('#exportObjBtn').onclick=()=>{try{world.updateMatrixWorld(true);const data=new OBJExporter().parse(world);downloadBlob(new Blob([data],{type:'text/plain'}),'model-maker-scene.obj');toast('OBJ export complete. Materials and rigging are not included in OBJ.');}catch(e){console.error(e);toast('OBJ export failed.');}};

// Reference image plane
$('#addReference').onclick=()=>{const input=document.createElement('input');input.type='file';input.accept='image/*';input.onchange=async()=>{const f=input.files[0];if(!f)return;const bitmap=await createImageBitmap(f),ratio=bitmap.width/bitmap.height,canvas=document.createElement('canvas');const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;const plane=mesh(new THREE.PlaneGeometry(1.6*ratio,1.6),'#ffffff','Reference Image');plane.material=new THREE.MeshBasicMaterial({map:texture,transparent:true,opacity:.85,side:THREE.DoubleSide,depthWrite:false});plane.position.set(0,.9,-1.4);plane.userData.reference=true;registerObject(plane,'Reference Image');};input.click();};

// --- IndexedDB project save, autosave and backups ---
const DB_NAME='model-maker-studio',DB_STORE='projects';
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(DB_STORE))db.createObjectStore(DB_STORE);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function writeLocalProject(){const db=await openDB();const payload={version:1,updatedAt:new Date().toISOString(),scene:world.toJSON()};await new Promise((resolve,reject)=>{const tx=db.transaction(DB_STORE,'readwrite');tx.objectStore(DB_STORE).put(payload,'autosave');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();$('#autosaveInfo').textContent='Saved locally at '+new Date().toLocaleTimeString();setStatus('Saved locally');}
async function readLocalProject(){const db=await openDB();const value=await new Promise((resolve,reject)=>{const tx=db.transaction(DB_STORE,'readonly'),req=tx.objectStore(DB_STORE).get('autosave');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});db.close();return value;}
function queueAutosave(){sceneDirty=true;setStatus('Unsaved changes',true);clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{try{await writeLocalProject();sceneDirty=false;}catch(e){console.warn(e);setStatus('Local save unavailable');}},1200);}
$('#saveProjectBtn').onclick=async()=>{try{await writeLocalProject();sceneDirty=false;toast('Project saved on this device.');}catch(e){toast('Local save failed: '+e.message);}};
$('#backupBtn').onclick=()=>{try{const data={format:'ModelMakerProject',version:1,createdAt:new Date().toISOString(),scene:world.toJSON()};downloadBlob(new Blob([JSON.stringify(data)],{type:'application/json'}),'model-maker-project.mmproj');toast('Project backup downloaded.');}catch(e){toast('Backup could not be created: '+e.message);}};
$('#openBackupBtn').onclick=()=>$('#backupFile').click();
$('#backupFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const data=JSON.parse(await f.text());const json=data.scene||data;const loaded=new THREE.ObjectLoader().parse(json);rig.remove();world.clear();for(const child of loaded.children)world.add(child);selected=null;transform.detach();selectObject(null);hideEmpty();pushHistory();queueAutosave();toast('Project backup opened.');}catch(err){console.error(err);toast('This backup could not be opened: '+err.message);}};
$('#newProjectBtn').onclick=async()=>{if(!confirm('Start a new project? Download a backup first if you need this scene.'))return;rig.remove();world.clear();selected=null;transform.detach();selectObject(null);history=[];historyIndex=-1;pushHistory();hideEmpty();queueAutosave();toast('New project created.');};

// --- AI 3D generation ---
let aiFile=null;
$('#aiImage').onchange=e=>{aiFile=e.target.files[0]||null;$('#aiFileName').textContent=aiFile?.name||'No image selected';};
$('#clearTokenBtn').onclick=()=>{$('#hfToken').value='';toast('Token cleared from the page.');};
$('#generateAiBtn').onclick=async()=>{const token=$('#hfToken').value.trim();if(!aiFile)return toast('Choose a reference image first.');if(!token)return toast('Paste a Hugging Face read token first.');const btn=$('#generateAiBtn'),status=$('#aiProgress');btn.disabled=true;try{const file=await generateTrellis2({file:aiFile,token,resolution:$('#aiResolution').value,decimationTarget:+$('#aiFaces').value,textureSize:+$('#aiTexture').value,onProgress:m=>{status.textContent=m;setStatus(m);}});status.textContent='Loading generated GLB…';await import3D(file);status.textContent='Generated model added. Inspect topology and scale before editing or rigging.';aiFile=null;$('#aiImage').value='';$('#aiFileName').textContent='No image selected';}catch(e){console.error(e);status.textContent=e.message||'Generation failed.';toast('TRELLIS.2: '+(e.message||'generation failed'));}finally{btn.disabled=false;}};

// --- Low-poly animated FX asset presets ---
function makeFxPreset(kind){
  const config={
    bladeSlash:{name:'FX_BladeSlash',duration:.62},
    impactBurst:{name:'FX_ImpactBurst',duration:.82},
    groundSlam:{name:'FX_GroundSlam',duration:.9},
    beamAttack:{name:'FX_BeamAttack',duration:.72},
    energyOrb:{name:'FX_EnergyOrb',duration:1.05},
    novaExplosion:{name:'FX_NovaExplosion',duration:.95}
  }[kind];
  if(!config)throw new Error('Choose a supported effect preset.');
  const main=$('#fxPrimaryColor')?.value||'#8d5cff';
  const accent=$('#fxAccentColor')?.value||'#ffbd5a';
  const glow=new THREE.Color(main).lerp(new THREE.Color('#ffffff'),.42).getStyle();
  const group=new THREE.Group();group.name=config.name;
  const tracks=[];
  const addPart=(name,geometry,color,position,rotation=[0,0,0],scale=[1,1,1],delta=[0,0,0,0,0,0])=>{
    const part=mesh(geometry,color,name);
    const mat=part.material;mat.emissive=new THREE.Color(color);mat.emissiveIntensity=.68;mat.roughness=.28;
    part.position.set(...position);part.rotation.set(...rotation);part.scale.set(...scale);group.add(part);
    const end=[position[0]+delta[0],position[1]+delta[1],position[2]+delta[2]];
    const q0=part.quaternion.clone();
    const q1=new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation[0]+delta[3],rotation[1]+delta[4],rotation[2]+delta[5]));
    const times=[0,config.duration*.42,config.duration];
    tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`,times,[...position,...position.map((v,i)=>v+(end[i]-v)*.55),...end]));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`,times,[q0.x,q0.y,q0.z,q0.w,q1.x,q1.y,q1.z,q1.w,q1.x,q1.y,q1.z,q1.w]));
    tracks.push(new THREE.VectorKeyframeTrack(`${name}.scale`,[0,config.duration*.72,config.duration],[...scale,scale[0]*.58,scale[1]*.58,scale[2]*.58,.001,.001,.001]));
    return part;
  };

  if(kind==='bladeSlash'){
    for(let i=0;i<6;i++){
      const t=i/5;
      addPart(`SlashTrail_${i+1}`,new RoundedBoxGeometry(.66-t*.12,.045,.07,2,.018),i%2?accent:main,
        [(t-.5)*.78,.08+Math.sin(t*Math.PI)*.18,.08],[0,0,(t-.5)*.68],[1,1,1],[(t-.5)*.34,.13,0,0,0,(t-.5)*.55]);
    }
    addPart('SlashFlash',new THREE.SphereGeometry(.13,12,10),glow,[0,.08,.04],[0,0,0],[1,1,1],[0,.15,0,0,0,0]);
  }else if(kind==='impactBurst'||kind==='novaExplosion'){
    const count=kind==='novaExplosion'?18:10;
    addPart('ImpactCore',new THREE.IcosahedronGeometry(kind==='novaExplosion'?.24:.17,1),glow,[0,0,0],[0,0,0],[1,1,1],[0,.2,0,0,0,0]);
    for(let i=0;i<count;i++){
      const a=i/count*Math.PI*2,spread=(kind==='novaExplosion'?1.05:.72)+(i%3)*.16;
      addPart(`ImpactShard_${i+1}`,new THREE.ConeGeometry(.08,.36+(i%2)*.14,5),i%2?accent:main,
        [Math.cos(a)*.12,Math.sin(a)*.12,.02],[Math.PI/2,0,a],[1,1,1],
        [Math.cos(a)*spread,Math.sin(a)*spread,.12,Math.cos(a)*.3,Math.sin(a)*.3,1.3]);
    }
    const ring=addPart('ImpactRing',new THREE.TorusGeometry(.34,.035,6,28),accent,[0,0,0],[0,0,0],[.3,.3,.3],[0,0,0,0,0,0]);
    ring.rotation.x=Math.PI/2;
  }else if(kind==='groundSlam'){
    const ring=addPart('ShockwaveRing',new THREE.TorusGeometry(.42,.04,7,36),main,[0,.02,0],[Math.PI/2,0,0],[.25,.25,.25],[0,0,0,0,0,0]);
    for(let i=0;i<10;i++){
      const a=i/10*Math.PI*2;
      addPart(`GroundShard_${i+1}`,new THREE.ConeGeometry(.1,.4+(i%2)*.12,5),i%2?accent:main,
        [Math.cos(a)*.34,.08,Math.sin(a)*.34],[0,0,-a],[1,1,1],
        [Math.cos(a)*.7,.48,Math.sin(a)*.7,0,0,(i%2?1:-1)*1.2]);
    }
  }else if(kind==='beamAttack'){
    addPart('BeamOuter',new THREE.CylinderGeometry(.13,.22,2.7,10,1,true),main,[0,0,-1.35],[Math.PI/2,0,0],[1,1,1],[0,0,-1.0,0,0,0]);
    addPart('BeamCore',new THREE.CylinderGeometry(.055,.10,2.62,8,1,true),glow,[0,0,-1.32],[Math.PI/2,0,0],[1,1,1],[0,0,-1.0,0,0,0]);
    addPart('BeamMuzzle',new THREE.TorusGeometry(.27,.04,7,24),accent,[0,0,-.12],[Math.PI/2,0,0],[.45,.45,.45],[0,0,-.2,0,0,0]);
    addPart('BeamEnd',new THREE.SphereGeometry(.2,12,10),glow,[0,0,-2.65],[0,0,0],[1,1,1],[0,0,-.7,0,0,0]);
  }else if(kind==='energyOrb'){
    addPart('OrbCore',new THREE.IcosahedronGeometry(.28,2),main,[0,0,0],[0,0,0],[.15,.15,.15],[0,0,0,0,Math.PI*2,0]);
    addPart('OrbGlow',new THREE.SphereGeometry(.34,16,12),glow,[0,0,0],[0,0,0],[.1,.1,.1],[0,0,0,0,Math.PI,0]);
    for(let i=0;i<3;i++){
      const ring=addPart(`OrbRing_${i+1}`,new THREE.TorusGeometry(.43+i*.08,.025,6,28),i%2?accent:main,[0,0,0],[Math.PI/2+i*.45,0,i*.7],[.35,.35,.35],[0,0,0,Math.PI*.5,Math.PI,Math.PI]);
      ring.material.emissiveIntensity=.9;
    }
  }

  const clip=new THREE.AnimationClip(config.name,config.duration,tracks);
  registerObject(group,config.name);
  importedClips.set(group,[clip]);
  refreshImportedAnimations();
  toast(`${config.name} created. Use Object/Material to adjust its parts and colours, then export GLB.`);
  playAnimationClip(group,clip);
  return group;
}

// --- Animation preview and imported animation clips ---
function refreshImportedAnimations(){const sel=$('#importedAnimation');if(sel){const clips=selected?(importedClips.get(selected)||[]):[];sel.replaceChildren(new Option(clips.length?'Choose an animation…':'No imported clips',''),...clips.map((c,i)=>new Option(c.name||`Animation ${i+1}`,String(i))));}refreshAnimationDraftUI();}
function playAnimationClip(root,clip){if(!root||!clip)return null;stopAnimation(false);activeMixer=new THREE.AnimationMixer(root);activeAnimationRoot=root;const action=activeMixer.clipAction(clip);action.reset();const looping=['Idle','Walk','Sprint'].includes(clip.name)||!!clip.userData?.modelMakerLoop;action.setLoop(looping?THREE.LoopRepeat:THREE.LoopOnce,looping?Infinity:1);action.clampWhenFinished=!looping;action.play();toast(`Playing ${clip.name||'animation'}${looping?' (loop)':' (one-shot)'}.`);return action;}
let animationDraftObjectUuid=null;
function getAnimationDraft(){
  if(!selected)throw new Error('Select a character or object first.');
  let draft=selected.userData.modelMakerAnimationDraft;
  if(!draft||draft.version!==1){
    draft={version:1,name:'My_Animation',duration:2,keys:[]};
    selected.userData.modelMakerAnimationDraft=draft;
  }
  animationDraftObjectUuid=selected.uuid;
  return draft;
}
function refreshAnimationDraftUI(){
  const status=$('#animationDraftStatus'),list=$('#animationKeyList');
  if(!status||!list)return;
  if(!selected){status.textContent='Select an object or character. Move, rotate or scale it, then add a keyframe at the current time.';list.innerHTML='<span class="small-muted">No keyframes yet.</span>';return;}
  const draft=selected.userData.modelMakerAnimationDraft||{version:1,name:'My_Animation',duration:2,keys:[]};
  if($('#animationClipName')&&document.activeElement!==$('#animationClipName'))$('#animationClipName').value=draft.name||'My_Animation';
  if($('#animationDuration')&&document.activeElement!==$('#animationDuration'))$('#animationDuration').value=Number(draft.duration||2).toFixed(1);
  const duration=Math.max(.1,Number(draft.duration)||2);
  const slider=$('#animationPlayhead');slider.max=String(duration);
  const time=Math.min(duration,Number(slider.value)||0);slider.value=String(time);
  $('#animationTimeLabel').value=time.toFixed(2)+' s';
  status.textContent=`${selected.name||'Selected object'} · ${draft.keys?.length||0} keyframe(s) · ${duration.toFixed(1)} seconds`;
  list.replaceChildren();
  const keys=[...(draft.keys||[])].sort((a,b)=>a.time-b.time);
  if(!keys.length){list.innerHTML='<span class="small-muted">No keyframes yet. Add a key at 0s, transform the object, then add another later.</span>';return;}
  keys.forEach((key,index)=>{
    const row=document.createElement('div');row.className='animation-key-row';
    const time=document.createElement('strong');time.textContent=key.time.toFixed(2)+' s';
    const detail=document.createElement('span');detail.textContent=`Key ${index+1} · ${key.position.map(v=>v.toFixed(2)).join(', ')}`;
    const jump=document.createElement('button');jump.textContent='Go';jump.onclick=()=>{$('#animationPlayhead').value=String(key.time);scrubAnimationDraft(key.time);};
    row.append(time,detail,jump);list.append(row);
  });
}
function scrubAnimationDraft(time){
  if(!selected)return;
  const draft=selected.userData.modelMakerAnimationDraft;
  if(!draft?.keys?.length)return;
  stopAnimation(false);
  const keys=[...draft.keys].sort((a,b)=>a.time-b.time);
  let a=keys[0],b=keys[keys.length-1];
  for(let i=0;i<keys.length-1;i++)if(time>=keys[i].time&&time<=keys[i+1].time){a=keys[i];b=keys[i+1];break;}
  const span=Math.max(0.0001,b.time-a.time),t=THREE.MathUtils.clamp((time-a.time)/span,0,1);
  const mix=(left,right)=>left.map((v,i)=>THREE.MathUtils.lerp(v,right[i],t));
  selected.position.fromArray(mix(a.position,b.position));
  selected.quaternion.fromArray(a.quaternion).slerp(new THREE.Quaternion().fromArray(b.quaternion),t);
  selected.scale.fromArray(mix(a.scale,b.scale));
  selected.updateMatrixWorld(true);updateTransformFields();
  $('#animationTimeLabel').value=time.toFixed(2)+' s';
}
function addAnimationKeyframe(){
  const draft=getAnimationDraft(),time=THREE.MathUtils.clamp(Number($('#animationPlayhead').value)||0,0,Math.max(.1,Number($('#animationDuration').value)||2));
  const key={time,position:selected.position.toArray(),quaternion:selected.quaternion.toArray(),scale:selected.scale.toArray()};
  const existing=draft.keys.findIndex(k=>Math.abs(k.time-time)<.015);
  if(existing>=0)draft.keys[existing]=key;else draft.keys.push(key);
  draft.keys.sort((a,b)=>a.time-b.time);draft.name=$('#animationClipName').value.trim()||'My_Animation';draft.duration=Math.max(.1,Number($('#animationDuration').value)||2);
  selected.userData.modelMakerAnimationDraft=draft;pushHistory();queueAutosave();refreshAnimationDraftUI();
  toast(existing>=0?'Keyframe updated.':'Keyframe added.');
}
function buildAnimationDraftClip({quiet=false}={}){
  const draft=getAnimationDraft(),keys=[...draft.keys].sort((a,b)=>a.time-b.time);
  if(keys.length<2)throw new Error('Add at least two keyframes at different times first.');
  const duration=Math.max(Number(draft.duration)||2,keys[keys.length-1].time,.1);
  const times=keys.map(k=>k.time);
  const trackPrefix=selected.name||'Object';
  const tracks=[
    new THREE.VectorKeyframeTrack(`${trackPrefix}.position`,times,keys.flatMap(k=>k.position)),
    new THREE.QuaternionKeyframeTrack(`${trackPrefix}.quaternion`,times,keys.flatMap(k=>k.quaternion)),
    new THREE.VectorKeyframeTrack(`${trackPrefix}.scale`,times,keys.flatMap(k=>k.scale))
  ];
  const clipName=(draft.name||'My_Animation').replace(/[^a-zA-Z0-9 _-]/g,'_').replace(/\s+/g,'_').slice(0,48)||'My_Animation';
  const clip=new THREE.AnimationClip(clipName,duration,tracks);
  clip.userData={...(clip.userData||{}),modelMakerWorldRoot:true};
  const existing=importedClips.get(selected)||[];
  importedClips.set(selected,[...existing.filter(item=>item.name!==clipName),clip]);
  refreshImportedAnimations();$('#importedAnimation').value=String((importedClips.get(selected)||[]).findIndex(item=>item.name===clipName));
  draft.name=clipName;draft.duration=duration;selected.userData.modelMakerAnimationDraft=draft;
  pushHistory();queueAutosave();if(!quiet)toast(`${clipName} saved with ${keys.length} keyframes. Export GLB to keep it.`);
  return clip;
}
function playAnimationDraft(){
  const clip=buildAnimationDraftClip();
  playAnimationClip(world,clip);
}
function quatAt(base,axis,angle){const e=new THREE.Euler().setFromQuaternion(base);if(axis==='x')e.x=angle;if(axis==='y')e.y=angle;if(axis==='z')e.z=angle;return new THREE.Quaternion().setFromEuler(e);}
function makeRigClip(name){
  if(!selected||!rig.bound)throw new Error('Create and bind a rig first.');
  rig.restPose();
  const tracks=[];
  const findBone=(...names)=>names.map(n=>rig.boneByName.get(n)).find(Boolean);
  const qTrack=(names,axis,angles,times)=>{
    const b=findBone(...names);if(!b)return false;
    const base=b.quaternion.clone(),values=[];
    for(const angle of angles){const q=quatAt(base,axis,angle);values.push(q.x,q.y,q.z,q.w);}
    tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`,times,values));
    return true;
  };
  const pTrack=(names,times,offsets)=>{
    const b=findBone(...names);if(!b)return false;
    const p=b.position.clone(),values=[];
    for(const offset of offsets)values.push(p.x+offset[0],p.y+offset[1],p.z+offset[2]);
    tracks.push(new THREE.VectorKeyframeTrack(`${b.name}.position`,times,values));
    return true;
  };
  const L=(name)=>[`Left${name}`,name==='UpperLeg'?'LeftThigh':name==='LowerLeg'?'LeftKnee':name==='LowerArm'?'LeftForearm':`Left${name}`];
  const R=(name)=>[`Right${name}`,name==='UpperLeg'?'RightThigh':name==='LowerLeg'?'RightKnee':name==='LowerArm'?'RightForearm':`Right${name}`];

  if(name==='Idle'){
    const t=[0,.5,1,1.5,2];
    qTrack(['Spine'],'x',[0,.012,0,-.012,0],t);
    qTrack(['Head'],'z',[0,.012,0,-.012,0],t);
  }else if(name==='Walk'||name==='Sprint'){
    const sprint=name==='Sprint',stride=sprint ? .52 : .34,arm=sprint ? .42 : .27;
    const t=sprint?[0,.32,.64]:[0,.55,1.1];
    qTrack(L('UpperLeg'),'x',[stride,-stride,stride],t);
    qTrack(R('UpperLeg'),'x',[-stride,stride,-stride],t);
    qTrack(L('LowerLeg'),'x',[0,sprint ? .66 : .46,0],t);
    qTrack(R('LowerLeg'),'x',[sprint?.66:.46,0,sprint?.66:.46],t);
    qTrack(['LeftShoulder'],'x',[-arm,arm,-arm],t);
    qTrack(['RightShoulder'],'x',[arm,-arm,arm],t);
    qTrack(['Spine'],'x',sprint?[-.12,-.12,-.12]:[-.045,-.045,-.045],t);
  }else if(name==='Wave'){
    const t=[0,.35,.75,1.15,1.6];
    qTrack(['RightShoulder'],'z',[0,-.72,-.72,-.72,0],t);
    qTrack(R('UpperArm'),'x',[0,-.3,-.3,-.3,0],t);
    qTrack(R('LowerArm'),'x',[0,-1.1,-.65,-1.1,0],t);
  }else if(name==='Jump'){
    const t=[0,.18,.45,.75];
    qTrack(['LeftShoulder'],'z',[0,.65,.65,0],t);
    qTrack(['RightShoulder'],'z',[0,-.65,-.65,0],t);
    qTrack(L('UpperLeg'),'x',[0,.42,.42,0],t);
    qTrack(R('UpperLeg'),'x',[0,.42,.42,0],t);
    qTrack(L('LowerLeg'),'x',[0,.72,.72,0],t);
    qTrack(R('LowerLeg'),'x',[0,.72,.72,0],t);
    pTrack(['Hips'],t,[[0,0,0],[0,.055,0],[0,.06,0],[0,0,0]]);
  }else if(name==='Fall'){
    const t=[0,.45,.95,1.4];
    qTrack(['LeftShoulder'],'z',[0,.78,.78,.62],t);
    qTrack(['RightShoulder'],'z',[0,-.78,-.78,-.62],t);
    qTrack(L('UpperLeg'),'x',[0,.22,.32,.22],t);
    qTrack(R('UpperLeg'),'x',[0,.22,.32,.22],t);
    qTrack(['Spine'],'x',[0,-.18,-.2,-.18],t);
  }else if(name==='Land'||name==='Landing'){
    const t=[0,.15,.5,.9];
    qTrack(L('UpperLeg'),'x',[0,.52,.3,0],t);
    qTrack(R('UpperLeg'),'x',[0,.52,.3,0],t);
    qTrack(L('LowerLeg'),'x',[0,.72,.38,0],t);
    qTrack(R('LowerLeg'),'x',[0,.72,.38,0],t);
    qTrack(['Spine'],'x',[0,.16,.08,0],t);
    pTrack(['Hips'],t,[[0,0,0],[0,-.075,0],[0,-.035,0],[0,0,0]]);
  }else if(name==='Slash'){
    const t=[0,.12,.27,.43,.65];
    qTrack(['Spine','Chest'],'y',[0,.18,-.42,.22,0],t);
    qTrack(['UpperChest','Chest'],'y',[0,.22,-.28,.12,0],t);
    qTrack(['RightShoulder'],'z',[0,-.3,-.95,-.22,0],t);
    qTrack(R('UpperArm'),'x',[0,-.28,-.68,-.22,0],t);
    qTrack(R('LowerArm'),'x',[0,-.2,-1.05,-.3,0],t);
  }else if(name==='Dash'){
    const t=[0,.12,.32,.5];
    qTrack(['Spine','Chest'],'x',[0,.3,.3,0],t);
    qTrack(['LeftShoulder'],'x',[0,-.42,-.42,0],t);
    qTrack(['RightShoulder'],'x',[0,-.42,-.42,0],t);
    qTrack(L('UpperLeg'),'x',[0,-.22,-.22,0],t);
    qTrack(R('UpperLeg'),'x',[0,.22,.22,0],t);
  }else if(name==='Hit'){
    const t=[0,.08,.2,.4];
    qTrack(['Spine','Chest'],'x',[0,-.32,-.2,0],t);
    qTrack(['Head'],'x',[0,.18,.1,0],t);
    qTrack(['LeftShoulder'],'z',[0,.22,.12,0],t);
    qTrack(['RightShoulder'],'z',[0,-.22,-.12,0],t);
  }else if(name==='Cast'){
    const t=[0,.2,.55,.9];
    qTrack(['Spine','Chest'],'x',[0,-.08,-.08,0],t);
    qTrack(['RightShoulder'],'z',[0,-.78,-.78,0],t);
    qTrack(R('UpperArm'),'x',[0,-.42,-.42,0],t);
    qTrack(R('LowerArm'),'x',[0,-.6,-.6,0],t);
  }

  if(!tracks.length)throw new Error(`The ${name} preview does not match this rig preset.`);
  const durations={Idle:2,Walk:1.1,Sprint:.64,Wave:1.6,Jump:.75,Fall:1.4,Land:.9,Landing:.9,Slash:.65,Dash:.5,Hit:.4,Cast:.9};
  const clip=new THREE.AnimationClip(name,durations[name]||1,tracks);
  // Keep generated clips in the same collection consumed by GLB export.
  const existing=importedClips.get(selected)||[];
  const next=[...existing.filter(item=>item.name!==name),clip];
  importedClips.set(selected,next);
  refreshImportedAnimations();
  const clipIndex=next.findIndex(item=>item.name===name);
  if(clipIndex>=0)$('#importedAnimation').value=String(clipIndex);
  toast(`${name} animation added to the character. Export GLB to keep it.`);
  return clip;
}
$$('[data-pose]').forEach(b=>b.onclick=()=>{try{const clip=makeRigClip(b.dataset.pose);playAnimationClip(selected,clip);}catch(e){toast(e.message);}});
$('#addAnimationKeyBtn').onclick=()=>{try{addAnimationKeyframe();}catch(e){toast(e.message);}};
$('#removeAnimationKeyBtn').onclick=()=>{try{const draft=getAnimationDraft(),time=Number($('#animationPlayhead').value)||0;if(!draft.keys.length)throw new Error('There are no keyframes to remove.');let index=0;for(let i=1;i<draft.keys.length;i++)if(Math.abs(draft.keys[i].time-time)<Math.abs(draft.keys[index].time-time))index=i;draft.keys.splice(index,1);selected.userData.modelMakerAnimationDraft=draft;pushHistory();queueAutosave();refreshAnimationDraftUI();toast('Nearest keyframe removed.');}catch(e){toast(e.message);}};
$('#clearAnimationKeysBtn').onclick=()=>{try{const draft=getAnimationDraft();draft.keys=[];selected.userData.modelMakerAnimationDraft=draft;stopAnimation(false);pushHistory();queueAutosave();refreshAnimationDraftUI();toast('Animation keyframes cleared.');}catch(e){toast(e.message);}};
$('#buildAnimationClipBtn').onclick=()=>{try{buildAnimationDraftClip();}catch(e){toast(e.message);}};
$('#playTimelineBtn').onclick=()=>{try{playAnimationDraft();}catch(e){toast(e.message);}};
$('#animationClipName').onchange=()=>{if(!selected)return;const draft=getAnimationDraft();draft.name=$('#animationClipName').value.trim()||'My_Animation';selected.userData.modelMakerAnimationDraft=draft;queueAutosave();refreshAnimationDraftUI();};
$('#animationDuration').onchange=()=>{if(!selected)return;const draft=getAnimationDraft();draft.duration=Math.max(.1,Math.min(30,Number($('#animationDuration').value)||2));$('#animationPlayhead').max=String(draft.duration);if(Number($('#animationPlayhead').value)>draft.duration)$('#animationPlayhead').value=String(draft.duration);selected.userData.modelMakerAnimationDraft=draft;queueAutosave();refreshAnimationDraftUI();};
$('#animationPlayhead').oninput=e=>{const time=Number(e.target.value)||0;scrubAnimationDraft(time);$('#animationTimeLabel').value=time.toFixed(2)+' s';};
$('#applyFxPaletteBtn').onclick=()=>applyFxColour($('#fxPrimaryColor').value);
$('#applyFxAccentBtn').onclick=()=>applyFxColour($('#fxAccentColor').value);

$('#stopAnimationBtn').onclick=()=>{stopAnimation(true);const keys=selected?.userData?.modelMakerAnimationDraft?.keys||[];if(keys.length){const first=[...keys].sort((a,b)=>a.time-b.time)[0];selected.position.fromArray(first.position);selected.quaternion.fromArray(first.quaternion);selected.scale.fromArray(first.scale);selected.updateMatrixWorld(true);updateTransformFields();}toast('Animation stopped and the first saved pose restored.');};
$('#playImportedAnimationBtn').onclick=()=>{const clips=selected?(importedClips.get(selected)||[]):[],clip=clips[Number($('#importedAnimation').value)];if(!clip)return toast('Choose an animation clip first.');playAnimationClip(clip.userData?.modelMakerWorldRoot?world:selected,clip);};

function applyFxColour(color){
  if(!selected)return toast('Select an effect or object first.');
  let count=0;
  selected.traverse(object=>{
    if(!object.isMesh)return;
    const materials=Array.isArray(object.material)?object.material:[object.material];
    const next=materials.map(source=>{
      const mat=source.clone();if(mat.color)mat.color.set(color);if(mat.emissive){mat.emissive.set(color);mat.emissiveIntensity=.42;}mat.needsUpdate=true;return mat;
    });
    object.material=Array.isArray(object.material)?next:next[0];count++;
  });
  if(!count)return toast('The selected object has no editable mesh materials.');
  pushHistory();queueAutosave();toast(`Applied ${color} to ${count} mesh part(s).`);
}
// --- Guided whole-body rigging UI ---
function updateGuidedProgress(){if(!$('#guidedProgress'))return;$('#guidedProgress').textContent=rig.guidedStatus();$('#guidedPlaceBtn').classList.toggle('active',rig.guidedPlacementMode);$('#guidedFrontBtn').classList.toggle('active',rig.guidedPlane==='front');$('#guidedSideBtn').classList.toggle('active',rig.guidedPlane==='side');}
function refreshGuidedSurfaceOptions(){const sel=$('#guidedSurface');if(!sel)return;const previous=rig.guidedSurfaceUuid||'*';sel.replaceChildren(new Option('All visible mesh surfaces','*'),...rig.listGuidedSurfaces().map((m,i)=>new Option(`${m.name} · mesh ${i+1}`,m.uuid)));sel.value=[...sel.options].some(o=>o.value===previous)?previous:'*';}
$('#guidedSurface').onchange=e=>{try{rig.setGuidedSurfaceTarget(e.target.value);}catch(err){toast(err.message);refreshGuidedSurfaceOptions();}};
$('#guidedLandmark').onchange=e=>{try{rig.setGuidedLandmark(e.target.value);}catch(err){toast(err.message);}};
$('#guidedFrontBtn').onclick=()=>{setCameraView('front');rig.setGuidedPlane('front');updateGuidedProgress();};
$('#guidedSideBtn').onclick=()=>{setCameraView('side');rig.setGuidedPlane('side');updateGuidedProgress();};
$('#guidedPlaceBtn').onclick=()=>{try{setWeightPaintMode('off');rig.beginGuidedPlacement($('#guidedLandmark').value);updateViewportMode();updateGuidedProgress();toast(`Tap the model to place ${$('#guidedLandmark').selectedOptions[0].text}.`);collapsePanelForViewportGesture();}catch(e){toast(e.message);}};
$('#guidedCancelPlaceBtn').onclick=()=>{rig.cancelGuidedPlacement();updateViewportMode();updateGuidedProgress();};
$('#guidedTraceFrontBtn').onclick=()=>{try{setWeightPaintMode('off');setCameraView('front');rig.beginGuidedTrace({chain:$('#guidedTraceChain').value,plane:'front'});updateViewportMode();toast('Draw one continuous stroke along the selected body chain.');collapsePanelForViewportGesture();}catch(e){toast(e.message);}};
$('#guidedTraceSideBtn').onclick=()=>{try{setWeightPaintMode('off');setCameraView('side');rig.beginGuidedTrace({chain:$('#guidedTraceChain').value,plane:'side'});updateViewportMode();toast('Trace the same body chain from the side to refine its depth.');collapsePanelForViewportGesture();}catch(e){toast(e.message);}};
$('#guidedMirrorBtn').onclick=()=>{try{const n=rig.mirrorGuidedLandmarks();updateGuidedProgress();pushHistory();queueAutosave();toast(`Mirrored ${n} landmarks. You can correct right-side landmarks individually.`);}catch(e){toast(e.message);}};
$('#guidedBuildBtn').onclick=()=>{try{const count=rig.buildFromGuided({mirror:$('#guidedMirrorToggle').checked,preset:$('#guidedRigTarget').value});rig.cancelGuidedPlacement();updateViewportMode();updateGuidedProgress();pushHistory();queueAutosave();toast(`Guided skeleton built: ${count} bones. Select entire skeleton to reposition it.`);}catch(e){toast(e.message);}};
$('#guidedValidateBtn').onclick=()=>{try{const result=rig.validateRigPreview();const el=$('#guidedValidation');el.textContent=result.ok?`PASS · ${result.checks.join(' · ')}. Inspect front and side views before binding.`:`REVIEW REQUIRED · ${result.issues.join(' · ')}. Correct these items, then check again.`;el.classList.toggle('validation-ok',result.ok);el.classList.toggle('validation-warn',!result.ok);toast(result.ok?'Rig check passed. Still inspect the mesh deformation after binding.':'Rig check found items to inspect.');}catch(e){toast(e.message);}};
$('#guidedUndoBtn').onclick=()=>{try{rig.undoGuidedLandmark();updateGuidedProgress();pushHistory();queueAutosave();}catch(e){toast(e.message);}};
$('#guidedClearOneBtn').onclick=()=>{try{rig.clearGuidedLandmark($('#guidedLandmark').value);updateGuidedProgress();pushHistory();queueAutosave();}catch(e){toast(e.message);}};
$('#guidedClearAllBtn').onclick=()=>{if(!confirm('Clear all saved guided landmarks for this character?'))return;try{rig.clearAllGuidedLandmarks();updateGuidedProgress();pushHistory();queueAutosave();}catch(e){toast(e.message);}};
$('#selectSkeletonBtn').onclick=()=>{try{const root=rig.selectWholeSkeleton();transform.setMode('translate');$$('[data-mode]').forEach(x=>x.classList.toggle('selected',x.dataset.mode==='translate'));transformMode='translate';updateBoneFields(root);toast(rig.bound?'Whole character root selected. Move it to move the skinned character.':'Whole skeleton selected. Move it to position all bones together.');}catch(e){toast(e.message);}};
$('#centerRigBtn').onclick=()=>{try{const root=rig.centerSkeletonRoot();transform.setMode('translate');$$('[data-mode]').forEach(x=>x.classList.toggle('selected',x.dataset.mode==='translate'));transformMode='translate';updateBoneFields(root);pushHistory();queueAutosave();toast('Root centred near the feet; all bones moved with it.');}catch(e){toast(e.message);}};
refreshGuidedSurfaceOptions();updateGuidedProgress();

// --- Rig UI ---

$('#scanAnatomyBtn').onclick=()=>{try{if(!selected)throw new Error('Select a model first.');const result=scanAnatomy(selected),preset={human:'human',animal:'quadruped',bird:'bird',spider:'spider',serpent:'serpent',creature:'simple'}[result.type]||'simple';$('#rigPreset').value=preset;$('#anatomyStatus').textContent=`${result.label} suggestion · ${result.confidence}% geometric confidence. ${result.reason} Dimensions: ${result.dimensions.x} × ${result.dimensions.y} × ${result.dimensions.z}. ${result.warning}`;toast(`Suggested ${result.label} rig. Review the preset, then create it.`);}catch(e){$('#anatomyStatus').textContent=e.message;toast(e.message);}};
$('#autoRigBtn').onclick=()=>{try{if(!selected)throw new Error('Select a character model first.');rig.setModel(selected);const count=rig.create($('#rigPreset').value);$('#boneList').value='';updateGuidedProgress();toast(`Starting rig created: ${count} bones.`);openPanel('rig');pushHistory();queueAutosave();}catch(e){toast(e.message);}};
$('#bindBtn').onclick=()=>{try{rig.bind();updateGuidedProgress();pushHistory();queueAutosave();}catch(e){toast(e.message);}};
$('#resetRigBtn').onclick=()=>{stopAnimation(true);const restored=rig.resetRig();if(restored){selectObject(restored);pushHistory();queueAutosave();}};
$('#restPoseBtn').onclick=()=>{try{rig.restPose();pushHistory();queueAutosave();}catch(e){toast(e.message);}};
$('#rigXrayBtn').onclick=e=>{rig.setXray(!rig.xray);e.target.classList.toggle('active',rig.xray);};
$('#handSide').onchange=e=>rig.pendingSide=e.target.value;$('#fingerName').onchange=e=>rig.pendingFinger=e.target.value;
$('#fingerWidth').oninput=e=>{$('#fingerWidthOut').value=e.target.value+' px';rig.strokeWidth=+e.target.value;};
$('#traceFingerBtn').onclick=()=>{try{setWeightPaintMode('off');rig.beginTrace({side:$('#handSide').value,finger:$('#fingerName').value,width:+$('#fingerWidth').value});updateViewportMode();toast('Drag from the finger base toward the fingertip.');collapsePanelForViewportGesture();}catch(e){toast(e.message);}};
$('#cancelTraceBtn').onclick=()=>{rig.cancelTrace();updateViewportMode();};
$('#autoHandsBtn').onclick=()=>{if(!rig.bones.length)return toast('Create a humanoid rig first.');const left=rig.boneByName.get('LeftPalm'),right=rig.boneByName.get('RightPalm');if(left)rig.selectBone(left);else if(right)rig.selectBone(right);toast('Both palm bones and the five starter finger chains are included in the humanoid preset. Trace any finger to refine it.');};
$('#selectBoneBtn').onclick=()=>{const first=rig.bones.find(b=>/Palm|Hand/i.test(b.name))||rig.bones[0];if(first){rig.selectBone(first);updateBoneFields(first);$('#boneList').value=first.name;}else toast('Create a rig first.');};
$('#boneLabelsBtn').onclick=e=>{boneLabelsEnabled=!boneLabelsEnabled;e.currentTarget.classList.toggle('active',boneLabelsEnabled);e.currentTarget.textContent=`Bone labels: ${boneLabelsEnabled?'On':'Off'}`;updateBoneFields(rig.selectedBone);};
$('#boneList').onchange=e=>{const b=rig.selectByName(e.target.value);if(b)updateBoneFields(b);};
$('#renameBoneBtn').onclick=()=>{try{rig.renameSelected();}catch(e){toast(e.message);}};
$('#deleteBoneBtn').onclick=()=>{try{rig.deleteSelected();pushHistory();queueAutosave();}catch(e){toast(e.message);}};
$('#applyBonePosBtn').onclick=()=>{try{rig.setBonePosition(+$('#boneX').value||0,+$('#boneY').value||0,+$('#boneZ').value||0);pushHistory();queueAutosave();}catch(e){toast(e.message);}};
$('#frameBoneBtn').onclick=()=>rig.frameBone();$('#normalizeWeightsBtn').onclick=()=>{try{rig.normalizeWeights();pushHistory();queueAutosave();}catch(e){toast(e.message);}};
$('#testBendBtn').onclick=()=>{try{rig.testBend();pushHistory();queueAutosave();}catch(e){toast(e.message);}};

// Keep the rig's display aligned with the model every frame.
let lastTime=performance.now(),frameCount=0,fpsAt=lastTime;
function animate(now){requestAnimationFrame(animate);const delta=Math.min(animationClock.getDelta(),.05);activeMixer?.update(delta);orbit.update();rig.updateVisuals();updateBoneLabelPosition();renderer.render(scene,camera);frameCount++;if(now-fpsAt>1000){$('#fpsLabel').textContent=Math.round(frameCount*1000/(now-fpsAt))+' FPS';frameCount=0;fpsAt=now;}}
requestAnimationFrame(animate);

// --- Add buttons and initial project recovery ---
$$('[data-primitive]').forEach(b=>b.onclick=()=>addPrimitive(b.dataset.primitive));
$$('[data-fx-preset]').forEach(b=>b.onclick=()=>{try{makeFxPreset(b.dataset.fxPreset);}catch(e){toast(e.message);}});
function createKitFromButton(name){
  try{
    const object=buildKit(name);
    if(!object||!object.isObject3D)throw new Error('The character builder returned no 3D object.');
    object.visible=true;
    object.position.set(0,0,0);
    if(object.userData.rigPreferredPreset){
      $('#rigPreset').value=object.userData.rigPreferredPreset;
      $('#guidedRigTarget').value=object.userData.rigPreferredPreset;
    }
    registerObject(object);
    world.updateMatrixWorld(true);
    frameObject(object);
    openPanel('object');
    if(matchMedia('(max-width:800px)').matches)$('#inspector').classList.remove('open');
    setStatus(`${object.name} created`);
    toast(`${object.name} created and framed in the viewport. Open Rig to add its skeleton.`);
    return object;
  }catch(error){
    console.error('Model Maker create-kit error:',error);
    toast(`Could not create ${name}: ${error?.message||'unknown error'}`);
    setStatus('Character creation failed');
    return null;
  }
}
document.addEventListener('click',event=>{
  const button=event.target?.closest?.('[data-kit]');
  if(!button)return;
  event.preventDefault();
  createKitFromButton(button.dataset.kit);
});
$('#emptyCreateBtn').onclick=()=>openPanel('create');
$('#closePanelBtn').onclick=()=>$('#inspector').classList.remove('open');

// Initial blank-state snapshot and local recovery.
(async()=>{try{const saved=await readLocalProject();if(saved?.scene){const loaded=new THREE.ObjectLoader().parse(saved.scene);world.clear();for(const child of loaded.children)world.add(child);hideEmpty();selectObject(null);toast('Recovered your last local autosave.');}else hideEmpty();}catch(e){console.warn('Local recovery unavailable',e);hideEmpty();}pushHistory();})().catch(console.error);
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
window.addEventListener('beforeunload',e=>{if(sceneDirty){e.preventDefault();e.returnValue='';}});
window.addEventListener('keydown',e=>{if(e.target.matches('input,select,textarea'))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();restoreHistory(historyIndex-1);}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();restoreHistory(historyIndex+1);}if(e.key==='Delete'&&selected)deleteSelected();if(e.key==='Escape'&&rig.tracing)rig.cancelTrace();});

// Default panel and app state.
openPanel('create');setStatus('Ready');updateUndoButtons();
