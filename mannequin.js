import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Smooth, neutral A-pose practice mannequins with clearer torso, limb and finger shapes.
// Geometry stays deliberately light for mobile browsers and is suitable for the fitHuman rig.
export function mannequin(female=false){
  const pieces=[];
  const add=g=>{pieces.push(g);return g;};
  const sphere=(p,r,stretch=[1,1,1],segments=20)=>{
    const g=new THREE.SphereGeometry(1,segments,14);
    g.scale(r[0]*stretch[0],r[1]*stretch[1],r[2]*stretch[2]);
    g.translate(p[0],p[1],p[2]);add(g);
  };
  const segment=(a,b,r1,r2,depth=1)=>{
    const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=B.clone().sub(A),len=d.length();
    if(len<1e-5)return;
    const g=new THREE.CylinderGeometry(r2,r1,len,16,3,false);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()));
    g.translate(...A.add(B).multiplyScalar(.5).toArray());add(g);
    sphere(a,[r1,r1*depth,r1]);sphere(b,[r2,r2*depth,r2]);
  };
  const V=(x,y,z=0)=>[x*2,y*2-1,z*2];

  // Pelvis and torso: subtly different waist/hip/chest proportions for the two references.
  sphere(V(0,.50),[female?.142:.126,.105,.083]);
  const torsoProfile=female
    ?[[.055,-.16],[.108,-.10],[.116,.00],[.135,.13],[.176,.29],[.158,.40],[.105,.48],[.074,.52]]
    :[[.055,-.16],[.112,-.10],[.105,.01],[.132,.15],[.178,.31],[.187,.42],[.122,.49],[.078,.53]];
  const lathe=new THREE.LatheGeometry(torsoProfile.map(([r,y])=>new THREE.Vector2(r,y)),24);
  lathe.translate(0,V(0,.58)[1],0);add(lathe);
  sphere(V(0,.705),[female?.164:.183,.118,.092]);
  sphere(V(0,.60),[female?.109:.116,.12,.078]);
  segment(V(0,.78),V(0,.84),.045,.042,.9);
  sphere(V(0,.925),[.084,.112,.076]); // simple featureless head
  sphere(V(0,.855),[.054,.035,.054]); // jaw/neck transition

  for(const s of [-1,1]){
    // Shoulder cap, upper arm, elbow, forearm, wrist and palm in a relaxed A-pose.
    sphere(V(s*.165,.755),[.066,.072,.068]);
    segment(V(s*.16,.755),V(s*.285,.705),.052,.041,.82);
    sphere(V(s*.285,.705),[.043,.047,.042]);
    segment(V(s*.285,.705),V(s*.405,.665),.039,.027,.82);
    sphere(V(s*.405,.665),[.03,.032,.027]);
    segment(V(s*.405,.665),V(s*.445,.655),.026,.022,.9);
    sphere(V(s*.475,.652),[.042,.057,.022]); // palm

    // Five articulated fingers with three visible segments each; thumb angles away from palm.
    const fingerRows=[.681,.666,.651,.636];
    const lengths=[.070,.083,.079,.067];
    fingerRows.forEach((row,i)=>{
      const spread=(i-1.5)*.012;
      const start=V(s*(.492),row,.012);
      const mid=V(s*(.492+lengths[i]*.42),row+spread*.38,.014);
      const end=V(s*(.492+lengths[i]*.75),row+spread*.72,.014);
      const tip=V(s*(.492+lengths[i]),row+spread,.013);
      segment(start,mid,.010,.008,.7);segment(mid,end,.008,.0065,.7);segment(end,tip,.0065,.0048,.7);
    });
    const thumb0=V(s*.458,.674,.02),thumb1=V(s*.478,.694,.03),thumb2=V(s*.502,.706,.034),thumb3=V(s*.518,.71,.035);
    segment(thumb0,thumb1,.013,.011,.72);segment(thumb1,thumb2,.011,.008,.72);segment(thumb2,thumb3,.008,.005,.72);

    // Thigh, kneecap, calf, ankle and foot.
    const hip=V(s*.071,.49),knee=V(s*.083,.285),ankle=V(s*.082,.075);
    sphere(hip,[.071,.086,.074]);
    segment(hip,V(s*.083,.365),.068,.047,.85);
    segment(V(s*.083,.365),knee,.047,.040,.86);
    sphere(knee,[.043,.046,.045]);
    segment(knee,V(s*.082,.17),.039,.029,.82);
    segment(V(s*.082,.17),ankle,.029,.022,.8);
    sphere(V(s*.083,.035,.045),[.045,.035,.092]); // foot points forward
    sphere(V(s*.083,.08),[.025,.03,.026]);
  }

  const merged=mergeGeometries(pieces,true);
  merged.computeVertexNormals();
  const mesh=new THREE.Mesh(merged,new THREE.MeshStandardMaterial({color:'#b9c3d0',roughness:.58,metalness:.08}));
  mesh.name=female?'FemalePracticeDummy':'MalePracticeDummy';
  mesh.userData.dummy=true;
  mesh.userData.referencePose='A-pose';
  return mesh;
}
