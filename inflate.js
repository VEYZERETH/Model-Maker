import * as THREE from 'three';
const tex=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;};
export const backTexture=tex;
export function inflate(pic){
  const k=Math.min(1,280/Math.max(pic.w,pic.h)),W=Math.round(pic.w*k)+2,H=Math.round(pic.h*k)+2,N=W*H;
  const inside=new Uint8Array(N),u=new Float32Array(N);
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++)inside[y*W+x]=pic.mask(Math.floor((x-.5)/k),Math.floor((y-.5)/k))?1:0;
  for(let n=0;n<450;n++)for(let p=W;p<N-W;p++)if(inside[p])u[p]+=1.9*((u[p-1]+u[p+1]+u[p-W]+u[p+W]+2)/4-u[p]);
  const cap=.5*Math.sqrt(u.reduce((a,b)=>Math.max(a,b),0))||1,full=p=>inside[p]&&inside[p+1]&&inside[p+W]&&inside[p+W+1];
  const pos=[],uv=[],front=[],back=[],s=2/Math.max(W,H);
  for(const side of [1,-1])for(let p=0;p<N;p++){
    const x=p%W,y=(p-x)/W,rim=!(full(p)&&full(p-1)&&full(p-W)&&full(p-W-1));
    const z=rim?0:cap*Math.tanh(Math.sqrt(Math.max(0,u[p]))/cap);
    pos.push((x-W/2)*s,(H/2-y)*s,side*z*s);
    const a=(x-.5)/(W-2);uv.push(side>0?a:1-a,1-(y-.5)/(H-2));
  }
  for(let p=0;p<N-W-1;p++)if(full(p)){
    front.push(p,p+W,p+1,p+1,p+W,p+W+1);
    back.push(N+p,N+p+1,N+p+W,N+p+1,N+p+W+1,N+p+W);
  }
  if(!front.length)throw new Error('subject too thin');
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(front.concat(back));g.addGroup(0,front.length,0);g.addGroup(front.length,back.length,1);g.computeVertexNormals();
  // Without a back picture: soft colours only, so the face is not repeated
  const tiny=document.createElement('canvas');tiny.width=Math.max(4,pic.w>>5);tiny.height=Math.max(4,pic.h>>5);
  const t=tiny.getContext('2d');t.translate(tiny.width,0);t.scale(-1,1);t.drawImage(pic.c,0,0,tiny.width,tiny.height);
  return new THREE.Mesh(g,[new THREE.MeshStandardMaterial({map:tex(pic.c)}),new THREE.MeshStandardMaterial({map:tex(tiny)})]);
}
