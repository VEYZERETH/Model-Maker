import * as THREE from 'three';
const tex=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;};
export const backTexture=tex;
export function inflate(pic){
  const k=Math.min(1,340/Math.max(pic.w,pic.h)),W=Math.round(pic.w*k)+2,H=Math.round(pic.h*k)+2,N=W*H;
  const inside=new Uint8Array(N),u=new Float32Array(N);
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++)inside[y*W+x]=pic.mask(Math.floor((x-.5)/k),Math.floor((y-.5)/k))?1:0;
  for(let n=0;n<500;n++)for(let p=W;p<N-W;p++)if(inside[p])u[p]+=1.9*((u[p-1]+u[p+1]+u[p-W]+u[p+W]+2)/4-u[p]);
  // Characters (two views) keep their full roundness; single objects are flattened
  const cap=(pic.back?1.1:.5)*Math.sqrt(u.reduce((a,b)=>Math.max(a,b),0))||1,s=2/Math.max(W,H);
  const pos=[],uv=[],front=[],back=[],made=new Map(),rim=new Set(),human=pic.back&&pic.h>pic.w*.9;
  const vert=(key,x,y,z)=>{
    let n=made.get(key);
    if(n===undefined){n=made.size;made.set(key,n);const a=(x-.5)/(W-2),v=1-(y-.5)/(H-2);
      if(!z)rim.add(n*2);
      // Feet point forward
      const t=human?Math.min(1,Math.max(0,(.09-(H-1.5-y)/(H-2))/.06)):0;
      for(const side of [1,-1]){pos.push((x-W/2)*s,(H/2-y)*s,side*z*s+(side>0?t*.17:0));uv.push(side>0?a:1-a,v);}}
    return n*2;
  };
  // Marching squares: smooth outline, and thin fingers stay in one piece
  for(let p=0;p<N-W-1;p++){
    const c=[p,p+1,p+W+1,p+W];if(!c.some(q=>inside[q]))continue;
    const poly=[];
    c.forEach((q,i)=>{const r=c[(i+1)%4],x=q%W,y=(q-x)/W,x2=r%W,y2=(r-x2)/W;
      if(inside[q])poly.push(vert(q*3,x,y,cap*Math.tanh(Math.sqrt(Math.max(0,u[q]))/cap)));
      if(inside[q]!==inside[r])poly.push(vert(Math.min(q,r)*3+(y===y2?1:2),(x+x2)/2,(y+y2)/2,0));});
    poly.forEach((a,i)=>{const b=poly[(i+1)%poly.length];if(rim.has(a)&&rim.has(b))front.push(a,b,b+1,a,b+1,a+1);});
    for(let i=1;i<poly.length-1;i++){front.push(poly[0],poly[i+1],poly[i]);back.push(poly[0]+1,poly[i]+1,poly[i+1]+1);}
  }
  if(!front.length)throw new Error('subject too thin');
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(front.concat(back));g.addGroup(0,front.length,0);g.addGroup(front.length,back.length,1);g.computeVertexNormals();
  // Without a back picture: soft colours only, so the face is not repeated
  const tiny=document.createElement('canvas');tiny.width=Math.max(4,pic.w>>5);tiny.height=Math.max(4,pic.h>>5);
  const t=tiny.getContext('2d');t.translate(tiny.width,0);t.scale(-1,1);t.drawImage(pic.c,0,0,tiny.width,tiny.height);
  return new THREE.Mesh(g,[new THREE.MeshStandardMaterial({map:tex(pic.c),side:THREE.DoubleSide}),new THREE.MeshStandardMaterial({map:tex(tiny)})]);
}
