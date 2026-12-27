import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
// A smooth T-pose practice body, 2 units tall, built to the same proportions the rig expects
export function mannequin(female){
  const parts=[],V=(x,y)=>new THREE.Vector3(x*2,y*2-1,0),Y=new THREE.Vector3(0,1,0);
  const ball=(p,r,sz=1)=>parts.push(new THREE.SphereGeometry(r*2,20,14).scale(1,1,sz).translate(p.x,p.y,p.z));
  const limb=(a,b,r1,r2,sz=1)=>{const d=b.clone().sub(a),g=new THREE.CylinderGeometry(r2*2,r1*2,d.length(),24,8,true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y,d.clone().normalize()));const m=a.clone().add(b).multiplyScalar(.5);
    parts.push(g.scale(1,1,sz).translate(m.x,m.y,m.z));ball(a,r1,sz);ball(b,r2,sz);};
  const sh=female?.092:.108,hip=female?.07:.06;
  limb(V(0,.52),V(0,.62),female?.075:.07,female?.052:.063,.7);limb(V(0,.62),V(0,.75),female?.052:.063,female?.074:.09,.65);
  limb(V(0,.79),V(0,.86),.028,.026);limb(V(0,.9),V(0,.94),.05,.052,1.05);
  for(const s of [-1,1]){
    limb(V(s*sh,.77),V(s*.24,.77),.034,.024);limb(V(s*.24,.77),V(s*.385,.77),.025,.017);
    limb(V(s*.385,.77),V(s*.43,.77),.018,.022,.5);
    [.028,.014,0,-.014,-.028].forEach((o,i)=>limb(V(s*(i?.43:.4),.77+o*(i?1:.9)),V(s*(i?.49:.45),.77+o*1.5),.0062,.0048));
    limb(V(s*hip,.51),V(s*.075,.29),female?.052:.048,.032);limb(V(s*.075,.29),V(s*.08,.065),.033,.02);
    limb(V(s*.08,.028),V(s*.08,.028).add(new THREE.Vector3(0,-.01,.19)),.027,.02);
  }
  const g=mergeGeometries(parts),m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:'#aeb6c2',roughness:.6}));
  m.name=female?'FemaleDummy':'MaleDummy';m.userData.dummy=true;return m;
}
