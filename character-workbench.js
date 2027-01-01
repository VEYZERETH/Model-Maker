import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Model Maker R15-style character workbench.
 * The uploaded reference is used for proportions only. New geometry is created
 * procedurally; no Roblox meshes or third-party avatar assets are bundled.
 */
const PALETTES = {
  male: { skin:'#b9825d', hair:'#38271f', shirt:'#b9c5d0', pants:'#4b5662', boots:'#292f38', trim:'#718293', gold:'#c99a45', face:'#151a20', eye:'#f5f1e9' },
  female: { skin:'#d5a080', hair:'#30211d', shirt:'#b78aa5', pants:'#3e3f4c', boots:'#292d39', trim:'#8b6b83', gold:'#d0a96b', face:'#251b20', eye:'#f7f1ed' },
  armour: { skin:'#b9825d', hair:'#e5e8ed', shirt:'#172741', pants:'#17243a', boots:'#202734', trim:'#8797a8', plate:'#d7dfe8', gold:'#d2a14c', face:'#101820', eye:'#f3f1e9' }
};

function material(color, metalness=0.035, roughness=0.66) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}
function makeBone(parent, name, position, shapeRegion='') {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.set(position[0],position[1],position[2]);
  bone.userData.rigBone = true;
  bone.userData.r15BasePosition = [...position];
  bone.userData.r15ShapeRegion = shapeRegion;
  parent.add(bone);
  return bone;
}
function addRounded(parent, name, size, position, mat, region, bevel=.035, rotation=[0,0,0]) {
  const geometry = new RoundedBoxGeometry(size[0],size[1],size[2],4,Math.min(bevel,size[0]*.22,size[1]*.22,size[2]*.22));
  const mesh = new THREE.Mesh(geometry,mat);
  mesh.name = name;
  mesh.position.set(position[0],position[1],position[2]);
  mesh.rotation.set(rotation[0],rotation[1],rotation[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.modelMakerBodyPart = true;
  mesh.userData.characterRegion = region;
  mesh.userData.r15BaseScale = [1,1,1];
  parent.add(mesh);
  return mesh;
}
function addSphere(parent,name,size,position,mat,region) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1,16,12),mat);
  mesh.name=name;
  mesh.scale.set(size[0],size[1],size[2]);
  mesh.position.set(position[0],position[1],position[2]);
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  mesh.userData.modelMakerBodyPart=true;
  mesh.userData.characterRegion=region;
  mesh.userData.r15BaseScale=[...mesh.scale.toArray()];
  parent.add(mesh);
  return mesh;
}
function regionMaterial(palette, region, armour=false) {
  const color = region==='skin' ? palette.skin
    : region==='hair' ? palette.hair
    : region==='pants' ? palette.pants
    : region==='boots' ? palette.boots
    : region==='trim' ? palette.trim
    : region==='gold' ? palette.gold
    : region==='plate' ? (palette.plate||palette.trim)
    : region==='face' ? palette.face
    : region==='eye' ? palette.eye
    : palette.shirt;
  return material(color, armour && (region==='plate'||region==='gold') ? .42 : .035, armour ? .42 : .68);
}
function markBoneRest(model) {
  model.updateMatrixWorld(true);
  model.traverse(obj=>{
    if(obj.isBone) obj.userData.rigRest={
      position:obj.position.toArray(), quaternion:obj.quaternion.toArray(), scale:obj.scale.toArray()
    };
  });
}
function fingerChain(hand, side, finger, start, length, mat, thumb=false) {
  const sign=side==='Left'?-1:1;
  let parent=hand;
  const bones=[];
  for(let i=1;i<=3;i++){
    // Use incremental offsets so each finger joint remains connected to the previous joint.
    const pos=i===1
      ? [...start]
      : thumb ? [sign*.018,-.024,.014] : [0,-length/3,.012];
    const name=`${side}_${finger}_${i}`;
    const bone=makeBone(parent,name,pos);
    bones.push(bone);
    const segmentLength=thumb ? .066 : length/3+.018;
    const fingerWidth=thumb ? .072 : .05;
    addRounded(bone,name+'_Segment',[fingerWidth,segmentLength,thumb ? .072 : .066],[0,-segmentLength*.43,0],mat,'hand',.024,thumb?[0,0,sign*.25]:[0,0,sign*.04]);
    parent=bone;
  }
  return bones;
}

/** Create a complete, already-articulated classic block Human. */
export function buildR15Character({style='male',outfit='casual',headType='human'}={}) {
  const female=style==='female',armour=outfit==='armour';
  const palette=armour?PALETTES.armour:(female?PALETTES.female:PALETTES.male);
  const m={};
  for(const key of ['skin','hair','shirt','pants','boots','trim','gold','face','eye','plate']) {
    if(palette[key]) m[key]=material(palette[key],armour && (key==='plate'||key==='gold')?.42:.035,armour?.44:.68);
  }
  const model=new THREE.Group();
  model.scale.y=1.012;
  model.name=armour?'GYLPH Vanguard · R15 Block':female?'GYLPH Human Female · R15':'GYLPH Human Male · R15';
  model.userData.modelMakerObject=true;
  model.userData.gylphBlockStarter=true;
  model.userData.modelMakerCharacter=true;
  model.userData.modelMakerRigidRig=true;
  model.userData.modelMakerCharacterVersion=3;
  model.userData.modelMakerRigPreset='gylphBlock';
  model.userData.rigPreferredPreset='gylphBlock';
  model.userData.modelMakerBodyStyle='r15-modular';
  model.userData.modelMakerCharacterStyle=style;
  model.userData.modelMakerOutfit=outfit;
  model.userData.modelMakerHeadType=headType;
  model.userData.modelMakerProportions={height:1,build:female?.94:1,head:female?.98:1,arms:female?.96:1,legs:female?.98:1};
  model.userData.modelMakerBodyReference='User supplied R15 proportions reference; original procedural geometry, not a bundled reference mesh.';

  // Root and the shared humanoid trunk.
  const root=makeBone(model,'Root',[0,0,0]);
  const hips=makeBone(root,'Hips',[0,1.02,0]);
  const spine=makeBone(hips,'Spine',[0,.13,0]);
  const chest=makeBone(spine,'Chest',[0,.20,0]);
  const upperChest=makeBone(chest,'UpperChest',[0,.12,0]);
  const neck=makeBone(upperChest,'Neck',[0,.12,0]);
  const head=makeBone(neck,'Head',[0,.13,0]);

  addRounded(hips,'Pelvis_Block',[.59,.24,.36],[0,-.045,0],m.pants,'pelvis',.045);
  addRounded(hips,'Waist_Seam',[.605,.055,.37],[0,.095,0],armour?m.gold:m.trim,'trim',.016);
  addRounded(spine,'Lower_Torso',[.63,.31,.39],[0,.015,0],m.shirt,'torso',.045);
  addRounded(chest,'Upper_Torso',[.78,.36,.405],[0,.035,0],m.shirt,'torso',.05);
  addRounded(upperChest,'Chest_Top_Seam',[.755,.075,.412],[0,.025,.003],armour?m.plate:m.trim,'trim',.018);
  addRounded(neck,'Neck_Block',[.20,.16,.20],[0,.005,0],m.skin,'skin',.03);

  // Head and face keep the human-like expression that was working in the previous version.
  function addHumanFace(parent) {
    addRounded(parent,'Human_Head',[.55,.55,.48],[0,.02,0],m.skin,'head',.085);
    addSphere(parent,'Ear_Left',[.055,.09,.055],[-.278,.02,0],m.skin,'head');
    addSphere(parent,'Ear_Right',[.055,.09,.055],[.278,.02,0],m.skin,'head');
    addRounded(parent,'Nose',[.06,.075,.06],[0,-.025,.255],m.skin,'face',.018);
    for(const side of [-1,1]){
      addSphere(parent,side<0?'Eye_White_Left':'Eye_White_Right',[.052,.047,.018],[side*.112,.09,.245],m.eye,'face');
      addSphere(parent,side<0?'Eye_Pupil_Left':'Eye_Pupil_Right',[.018,.029,.012],[side*.112,.088,.263],m.face,'face');
      addRounded(parent,side<0?'Eyebrow_Left':'Eyebrow_Right',[.10,.018,.018],[side*.112,.15,.246],m.hair,'face',.008,[0,0,side*-.06]);
    }
    // Gentle smile; curve is positioned on the front of the head.
    const curve=new THREE.CatmullRomCurve3([
      new THREE.Vector3(-.085,-.105,.249),new THREE.Vector3(-.04,-.125,.26),
      new THREE.Vector3(0,-.128,.263),new THREE.Vector3(.04,-.125,.26),
      new THREE.Vector3(.085,-.105,.249)
    ]);
    const smile=new THREE.Mesh(new THREE.TubeGeometry(curve,16,.007,6,false),m.face);
    smile.name='Smile';smile.userData.modelMakerBodyPart=true;smile.userData.characterRegion='face';smile.castShadow=true;parent.add(smile);
  }
  function addHair(parent) {
    addSphere(parent,'Hair_Cap',[.285,.105,.245],[0,.30,-.005],m.hair,'hair');
    if(female){
      addSphere(parent,'Hair_Back',[.25,.27,.19],[0,-.03,-.16],m.hair,'hair');
      for(const side of [-1,1]){
        addRounded(parent,side<0?'Hair_Side_Left':'Hair_Side_Right',[.095,.39,.15],[side*.235,-.035,-.005],m.hair,'hair',.045, [0,0,side*-.04]);
        addRounded(parent,side<0?'Hair_Front_Left':'Hair_Front_Right',[.16,.12,.06],[side*.085,.225,.21],m.hair,'hair',.03,[0,0,side*-.12]);
      }
      addRounded(parent,'Hair_Braid_Base',[.105,.18,.10],[0,-.20,-.245],m.hair,'hair',.035);
      for(let i=0;i<4;i++)addSphere(parent,'Hair_Braid_Link_'+(i+1),[.052,.055,.055],[0,-.29-i*.075,-.25],m.hair,'hair');
    }else{
      addRounded(parent,'Hair_Swept_Front',[.38,.11,.12],[0,.245,.16],m.hair,'hair',.04,[-.12,0,0]);
      for(let i=0;i<7;i++){
        const x=(i-3)*.064;
        addRounded(parent,'Hair_Lock_'+(i+1),[.095,.14+(i%2)*.025,.105],[x,.30,.07-Math.abs(i-3)*.012],m.hair,'hair',.035,[0,0,(i-3)*-.08]);
      }
      for(const side of [-1,1])addRounded(parent,side<0?'Hair_Sideburn_Left':'Hair_Sideburn_Right',[.06,.14,.10],[side*.255,.12,.015],m.hair,'hair',.025);
    }
  }
  if(headType==='wolf'){
    addWolfHeadGeometry(head,m);
  }else addHumanFace(head);
  addHair(head);

  // Arms have real shoulder, elbow, wrist and palm pivots. Adjacent parts overlap
  // on purpose so the silhouette never separates at the joint during rotation.
  for(const side of ['Left','Right']){
    const sign=side==='Left'?-1:1;
    const shoulder=makeBone(upperChest,side+'Shoulder',[sign*.425,.015,0],'build');
    const upperArm=makeBone(shoulder,side+'UpperArm',[sign*.025,-.20,0],'arms');
    const lowerArm=makeBone(upperArm,side+'LowerArm',[sign*.02,-.30,0],'arms');
    const hand=makeBone(lowerArm,side+'Hand',[0,-.255,0],'arms');

    addRounded(shoulder,side+'_Shoulder_Cap',[.29,.235,.32],[0,0,0],armour?m.plate:m.shirt,'arm',.045);
    addRounded(upperArm,side+'_UpperArm',[.245,.40,.30],[sign*.005,-.115,0],m.shirt,'arm',.035);
    addSphere(upperArm,side+'_Elbow_Joint',[.135,.13,.14],[sign*.02,-.295,0],m.skin,'arm');
    addRounded(lowerArm,side+'_LowerArm',[.225,.35,.28],[0,-.135,0],armour?m.shirt:m.skin,'arm',.035);
    addRounded(lowerArm,side+'_Wrist_Cuff',[.232,.065,.29],[0,-.255,0],armour?m.gold:m.trim,'trim',.018);
    addRounded(hand,side+'_Palm',[.235,.18,.23],[0,-.015,.02],m.skin,'hand',.045);
    // Thumb curves around the palm; fingers overlap their bases to keep a connected C-grip.
    fingerChain(hand,side,'Thumb',[-sign*.095,-.015,.085],.12,m.skin,true);
    const fingers=[
      ['Index',-.075,.115],['Middle',-.022,.12],['Ring',.032,.115],['Little',.082,.10]
    ];
    for(const [finger,x,len] of fingers)fingerChain(hand,side,finger,[x,-.065,.11],len,m.skin,false);

    const upperLeg=makeBone(hips,side+'UpperLeg',[sign*.165,-.09,0],'legs');
    const lowerLeg=makeBone(upperLeg,side+'LowerLeg',[0,-.37,0],'legs');
    const foot=makeBone(lowerLeg,side+'Foot',[0,-.36,0],'legs');
    const toes=makeBone(foot,side+'Toes',[0,-.01,.13]);
    addRounded(upperLeg,side+'_UpperLeg',[.285,.405,.32],[0,-.17,0],m.pants,'leg',.035);
    addSphere(upperLeg,side+'_Knee_Joint',[.135,.12,.14],[0,-.36,0],m.pants,'leg');
    addRounded(lowerLeg,side+'_LowerLeg',[.27,.405,.30],[0,-.18,0],m.pants,'leg',.035);
    addRounded(lowerLeg,side+'_Ankle_Cuff',[.275,.055,.31],[0,-.345,0],armour?m.plate:m.trim,'trim',.015);
    addRounded(foot,side+'_Foot',[.325,.18,.43],[0,-.09,.075],m.boots,'foot',.04);
    addRounded(toes,side+'_Toe_Cap',[.29,.075,.20],[0,-.015,.055],armour?m.plate:m.boots,'foot',.025);
  }

  if(female&&!armour){
    // A subtle fitted silhouette that still follows the supplied block-avatar style.
    addRounded(chest,'Female_Fitted_Chest',[.79,.20,.415],[0,.06,.008],m.shirt,'torso',.06);
    addRounded(spine,'Female_Waist_Fit',[.60,.16,.365],[0,-.01,0],m.shirt,'torso',.05);
  }
  if(armour){
    addRounded(chest,'Chest_Armour_Plate',[.80,.38,.07],[0,.04,.222],m.plate,'plate',.055);
    addRounded(chest,'Chest_Crest',[.12,.17,.035],[0,.04,.27],m.gold,'plate',.02);
    addRounded(upperChest,'Collar_Armour',[.30,.12,.28],[0,.03,.02],m.trim,'plate',.035);
    addRounded(hips,'Armour_Belt',[.62,.10,.39],[0,.09,.015],m.gold,'plate',.02);
    for(const side of ['Left','Right']){
      const sign=side==='Left'?-1:1;
      addRounded(upperLeg,side+'_Thigh_Plate',[.30,.18,.345],[0,-.15,.035],m.trim,'plate',.035);
      addRounded(lowerLeg,side+'_Shin_Plate',[.285,.24,.32],[0,-.18,.02],m.plate,'plate',.035);
      addRounded(shoulder,side+'_Shoulder_Plate',[.31,.23,.35],[sign*.012,.01,0],m.plate,'plate',.045);
      addRounded(lowerArm,side+'_Forearm_Guard',[.25,.22,.31],[0,-.12,.025],m.plate,'plate',.035);
    }
  }
  model.userData.modelMakerBaseScale=[...model.scale.toArray()];
  model.traverse(obj=>{
    if(obj.isBone)obj.userData.r15BasePosition=[...obj.position.toArray()];
  });
  markBoneRest(model);
  return model;
}

function addWolfHeadGeometry(head,m) {
  addRounded(head,'Wolf_Head_Cranium',[.53,.47,.53],[0,.025,0],m.skin,'head',.085);
  addSphere(head,'Wolf_Cheek_Left',[.22,.20,.21],[-.16,-.08,.17],m.skin,'head');
  addSphere(head,'Wolf_Cheek_Right',[.22,.20,.21],[.16,-.08,.17],m.skin,'head');
  const muzzle=material('#c8b7a6',.01,.78),nose=material('#211b1b',.04,.45);
  addSphere(head,'Wolf_Muzzle_Left',[.13,.115,.17],[-.075,-.08,.29],muzzle,'face');
  addSphere(head,'Wolf_Muzzle_Right',[.13,.115,.17],[.075,-.08,.29],muzzle,'face');
  addSphere(head,'Wolf_Nose',[.07,.055,.055],[0,-.03,.445],nose,'face');
  for(const side of [-1,1]){
    addSphere(head,side<0?'Wolf_Eye_Left':'Wolf_Eye_Right',[.055,.045,.02],[side*.12,.10,.265],m.eye,'face');
    const ear=addRounded(head,side<0?'Wolf_Ear_Left':'Wolf_Ear_Right',[.16,.29,.15],[side*.19,.32,-.035],m.skin,'head',.035,[0,0,side*-.18]);
    ear.rotation.z+=side*-.08;
    addSphere(head,side<0?'Wolf_Ear_Inner_Left':'Wolf_Ear_Inner_Right',[.075,.15,.02],[side*.19,.32,.055],material('#5a3434'), 'face');
  }
  addSphere(head,'Wolf_Jaw',[.25,.09,.22],[0,-.22,.20],m.skin,'head');
}

function createModularGroup(name) {
  const group=new THREE.Group();
  group.name=name;
  group.userData.modelMakerObject=true;
  group.userData.modelMakerAccessory=true;
  return group;
}
function buildHorns() {
  const group=createModularGroup('Part · Horn Pair');
  const hornMat=material('#e3d5b9',.12,.48);
  for(const side of [-1,1]){
    const horn=new THREE.Mesh(new THREE.ConeGeometry(.075,.36,7),hornMat);
    horn.name=side<0?'Horn_Left':'Horn_Right';
    horn.position.set(side*.15,.15,-.015);
    horn.rotation.z=side*-.28;
    horn.castShadow=true;horn.userData.modelMakerBodyPart=true;
    group.add(horn);
  }
  return group;
}
function buildWingPair() {
  const group=createModularGroup('Part · Articulated Wing Pair');
  const featherMat=material('#dce5ef',.02,.74),shadowMat=material('#9bacc0',.03,.76);
  for(const side of ['Left','Right']){
    const sign=side==='Left'?-1:1;
    const root=makeBone(group,side+'WingRoot',[0,0,0]);
    const mid=makeBone(root,side+'WingMid',[sign*.34,.07,0]);
    const tip=makeBone(mid,side+'WingTip',[sign*.36,.04,0]);
    addRounded(root,side+'_Wing_Blade',[.42,.16,.11],[sign*.18,.015,0],shadowMat,'wing',.055,[0,0,sign*-.12]);
    for(let i=0;i<5;i++){
      const t=i/4;
      addRounded(mid,side+'_Feather_'+(i+1),[.35,.095,.055],[sign*(.08+t*.18),-.04-t*.07,.018],i%2?featherMat:shadowMat,'wing',.035,[0,0,sign*-.38]);
    }
    for(let i=0;i<4;i++){
      const t=i/3;
      addRounded(tip,side+'_WingTip_Feather_'+(i+1),[.27,.08,.05],[sign*(.12+t*.08),-.04-t*.035,.02],featherMat,'wing',.028,[0,0,sign*-.48]);
    }
  }
  group.userData.modelMakerRigidRig=true;
  return group;
}
function buildSegmentedTail() {
  const group=createModularGroup('Part · Five Segment Tail');
  const scaleMat=material('#596a7b',.08,.52);
  let parent=group;
  for(let i=1;i<=5;i++){
    const bone=makeBone(parent,'Tail_'+String(i).padStart(2,'0'),[0,i===1?0:-.16,-.03]);
    addSphere(bone,'Tail_Segment_'+i,[.115-i*.009,.12,.13-i*.008],[0,-.075,-.025],scaleMat,'tail');
    parent=bone;
  }
  group.userData.modelMakerRigidRig=true;
  return group;
}
function buildExtraArm() {
  const group=createModularGroup('Part · Extra Arm');
  const skin=material(PALETTES.male.skin),cloth=material(PALETTES.male.shirt);
  const root=makeBone(group,'ExtraArmRoot',[0,0,0]);
  const upper=makeBone(root,'ExtraArmUpper',[0,-.18,0]);
  const lower=makeBone(upper,'ExtraArmLower',[0,-.29,0]);
  const hand=makeBone(lower,'ExtraArmHand',[0,-.25,0]);
  addRounded(upper,'ExtraArm_Bicep',[.23,.35,.28],[0,-.13,0],cloth,'arm',.035);
  addSphere(upper,'ExtraArm_Elbow',[.13,.13,.13],[0,-.29,0],skin,'arm');
  addRounded(lower,'ExtraArm_Forearm',[.22,.34,.27],[0,-.13,0],skin,'arm',.035);
  addRounded(hand,'ExtraArm_Palm',[.23,.18,.22],[0,0,.02],skin,'hand',.04);
  group.userData.modelMakerRigidRig=true;
  return group;
}
function buildBodyPart(type) {
  const skin=material(PALETTES.male.skin),shirt=material(PALETTES.male.shirt),pants=material(PALETTES.male.pants),boots=material(PALETTES.male.boots);
  const group=createModularGroup('Part · '+type);
  const shapes={
    torso:{size:[.72,.48,.39],color:shirt,region:'torso'},
    pelvis:{size:[.58,.24,.36],color:pants,region:'pelvis'},
    upperArm:{size:[.245,.36,.30],color:shirt,region:'arm'},
    forearm:{size:[.225,.35,.28],color:skin,region:'arm'},
    hand:{size:[.235,.18,.23],color:skin,region:'hand'},
    thigh:{size:[.285,.405,.32],color:pants,region:'leg'},
    shin:{size:[.27,.405,.30],color:pants,region:'leg'},
    foot:{size:[.325,.145,.43],color:boots,region:'foot'}
  };
  const spec=shapes[type];
  if(!spec)throw new Error('Unknown character part: '+type);
  addRounded(group,type[0].toUpperCase()+type.slice(1),spec.size,[0,0,0],spec.color,spec.region,.035);
  return group;
}

/** Create an attachable part; the app parents it to a suitable selected rig bone. */
export function createCharacterPart(type) {
  if(type==='wolfHead'){
    const group=createModularGroup('Part · Wolf Head');
    const m={skin:material('#9a9da3'),eye:material('#efc96f'),face:material('#25272b')};
    addWolfHeadGeometry(group,m);
    group.userData.modelMakerReplaceHead=true;
    group.userData.characterTargetBone='Head';
    return group;
  }
  if(type==='humanHead'){
    const group=createModularGroup('Part · Human Head');
    const skin=material(PALETTES.male.skin),hair=material(PALETTES.male.hair),face=material(PALETTES.male.face),eye=material(PALETTES.male.eye);
    addRounded(group,'Human_Head',[.55,.55,.48],[0,0,0],skin,'head',.085);
    addRounded(group,'Human_Hair',[.45,.15,.35],[0,.30,-.02],hair,'hair',.05);
    for(const side of [-1,1]){
      addSphere(group,'Eye',[.052,.047,.018],[side*.11,.07,.245],eye,'face');
      addSphere(group,'Pupil',[.018,.029,.012],[side*.11,.07,.263],face,'face');
    }
    group.userData.characterTargetBone='Head';
    group.userData.modelMakerReplaceHead=true;
    return group;
  }
  if(type==='horns'){
    const group=buildHorns();group.userData.characterTargetBone='Head';return group;
  }
  if(type==='wings'){
    const group=buildWingPair();group.userData.characterTargetBone='UpperChest';return group;
  }
  if(type==='tail'){
    const group=buildSegmentedTail();group.userData.characterTargetBone='Hips';return group;
  }
  if(type==='extraArm'){
    const group=buildExtraArm();group.userData.characterTargetBone='UpperChest';return group;
  }
  if(type==='ears'){
    const group=createModularGroup('Part · Ear Pair');
    const skin=material('#b9825d');
    addRounded(group,'Ear_Left',[.12,.24,.10],[-.16,.06,0],skin,'head',.035,[0,0,-.18]);
    addRounded(group,'Ear_Right',[.12,.24,.10],[.16,.06,0],skin,'head',.035,[0,0,.18]);
    group.userData.characterTargetBone='Head';return group;
  }
  const group=buildBodyPart(type);
  group.userData.characterTargetBone=({
    torso:'Spine',pelvis:'Hips',upperArm:'LeftUpperArm',forearm:'LeftLowerArm',
    hand:'LeftHand',thigh:'LeftUpperLeg',shin:'LeftLowerLeg',foot:'LeftFoot'
  })[type]||'Hips';
  return group;
}

/** Apply proportional changes without destroying the character's named rig. */
export function updateR15CharacterShape(model, values={}) {
  if(!model?.userData?.modelMakerCharacter)throw new Error('Select a Model Maker R15 character first.');
  const old={...(model.userData.modelMakerProportions||{})};
  const next={
    height:THREE.MathUtils.clamp(Number(values.height??old.height??1),.78,1.25),
    build:THREE.MathUtils.clamp(Number(values.build??old.build??1),.68,1.42),
    head:THREE.MathUtils.clamp(Number(values.head??old.head??1),.82,1.24),
    arms:THREE.MathUtils.clamp(Number(values.arms??old.arms??1),.72,1.35),
    legs:THREE.MathUtils.clamp(Number(values.legs??old.legs??1),.72,1.35)
  };
  model.userData.modelMakerProportions=next;
  const base=model.userData.modelMakerBaseScale||[1,1,1];
  model.scale.set(base[0],base[1]*next.height,base[2]);
  model.traverse(obj=>{
    if(obj.isBone&&obj.userData.r15BasePosition){
      const p=obj.userData.r15BasePosition;
      const region=obj.userData.r15ShapeRegion;
      const xScale=region==='build'?next.build:region==='legs'?next.legs:region==='arms'?next.build:1;
      obj.position.set(p[0]*xScale,p[1],p[2]);
      if(obj.userData.rigRest)obj.userData.rigRest.position=obj.position.toArray();
    }
    if(obj.isMesh&&obj.userData.r15BaseScale){
      const region=obj.userData.characterRegion;
      const sx=region==='torso'||region==='pelvis'?next.build
        :region==='arm'?next.arms
        :region==='leg'?next.legs
        :region==='head'||region==='hair'||region==='face'?next.head:1;
      const sz=region==='torso'||region==='pelvis'?1+(next.build-1)*.55
        :region==='arm'?next.arms
        :region==='leg'?next.legs
        :region==='head'||region==='hair'||region==='face'?next.head:1;
      const baseScale=obj.userData.r15BaseScale;
      obj.scale.set(baseScale[0]*sx,baseScale[1]*(region==='head'||region==='hair'||region==='face'?next.head:1),baseScale[2]*sz);
    }
  });
  model.updateMatrixWorld(true);
  return next;
}
