import * as THREE from 'three';
const tex=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;};
export const backTexture=tex;
// Half-depth of a person at each height (both as a share of total height)
const DEPTH=[[0,.035],[.1,.027],[.3,.032],[.45,.048],[.5,.062],[.58,.047],[.66,.055],[.74,.066],[.8,.052],[.84,.04],[.9,.06],[.96,.056],[1,.03]];
const bump=(dx,dy,rx,ry)=>Math.exp(-((dx/rx)**2)-((dy/ry)**2));
// Skin colour is taken from the hands, so any skin tone (or monster skin) works
function findFace(d,w,h){
  const at=p=>[d[p*4]-d[p*4+1],d[p*4+1]-d[p*4+2],(d[p*4]+d[p*4+1]+d[p*4+2])/3],hands=[];
  for(let y=0;y<h*.5;y++)for(let x=0;x<w;x++)if((x<w*.04||x>w*.96)&&d[(y*w+x)*4+3]>127)hands.push(at(y*w+x));
  const ref=[0,1,2].map(k=>hands.map(v=>v[k]).sort((a,b)=>a-b)[hands.length>>1]);
  const gloved=!hands.length||Math.abs(ref[0])+Math.abs(ref[1])<22; // grey or black: not skin
  const skin=p=>{if(d[p*4+3]<128)return false;const [a,b,l]=at(p);
    return gloved?a>12&&b>=0&&a+b>35&&l>50:Math.abs(a-ref[0])<22&&Math.abs(b-ref[1])<22&&Math.abs(l-ref[2])<65;};
  const seen=new Uint8Array(w*h);let best=null;
  for(let y=0;y<h*.3;y++)for(let x=Math.floor(w*.35);x<w*.65;x++){
    const s=y*w+x;if(seen[s]||!skin(s))continue;
    const stack=[s];seen[s]=1;let n=0,x0=x,x1=x,y0=y,y1=y;
    while(stack.length){const p=stack.pop(),i=p%w,j=(p-i)/w;n++;x0=Math.min(x0,i);x1=Math.max(x1,i);y0=Math.min(y0,j);y1=Math.max(y1,j);
      for(const q of [p-1,p+1,p-w,p+w])if(q>=0&&q<h*.34*w&&!seen[q]&&skin(q)){seen[q]=1;stack.push(q);}}
    if(n>60&&(!best||n>best.n))best={n,x:(x0+x1)/2,rx:(x1-x0)/2,y:y0,ry:y1-y0};
  }
  return best;
}
// Scars, tattoos and other marks: darker spots sink a little, lighter ones rise
function relief({c,w,h},size){
  const d=c.getContext('2d').getImageData(0,0,w,h).data,R=Math.max(2,Math.round(h/250));
  const lum=(x,y)=>{const i=(Math.min(h-1,Math.max(0,y|0))*w+Math.min(w-1,Math.max(0,x|0)))*4;return d[i+3]>127?(d[i]+d[i+1]+d[i+2])/3:null;};
  return (x,y)=>{const m=lum(x,y);if(m===null)return 0;let sum=0,n=0;
    for(const [a,b] of [[-R,0],[R,0],[0,-R],[0,R],[-R,-R],[R,R],[-R,R],[R,-R]]){const v=lum(x+a,y+b);if(v===null)return 0;sum+=v;n++;}
    return Math.max(-1,Math.min(1,(m-sum/n)/60))*.004*size;};
}
function sculptHuman({c,w,h}){
  const d=c.getContext('2d').getImageData(0,0,w,h).data;
  const face=findFace(d,w,h);
  // Build: compare this body's waist and head widths with an average adult
  const half=fy=>{const y=Math.floor((1-fy)*(h-1)),on=x=>d[(y*w+x)*4+3]>127;let l=w>>1,r=l;
    if(!on(l))return 0;while(l>0&&on(l-1))l--;while(r<w-1&&on(r+1))r++;return (r-l)/2/h;};
  const clamp=v=>Math.min(2,Math.max(.7,v)),build=clamp((half(.55)||.1)/.1),headSize=Math.min(1,clamp((half(.91)||.065)/.065));
  const size=2*h/Math.max(w,h);
  return (px,py,raw,side)=>{
    const fy=1-py/h;let i=1;while(i<DEPTH.length-1&&DEPTH[i][0]<fy)i++;
    const [a,p]=DEPTH[i-1],[b,q]=DEPTH[i],D=(p+(q-p)*Math.min(1,Math.max(0,(fy-a)/(b-a))))*size*.82*(fy>.83?headSize:build);
    let z=D*Math.tanh(raw/D);
    const mx=(px-w/2)/h,torso=bump(mx,0,.09,1);
    if(side>0){ // pecs with a centre line
      z+=size*torso*bump(0,fy-.745,1,.035)*(.009*bump(Math.abs(mx)-.045,0,.035,1)-.006*bump(mx,0,.012,1));
    }else{ // spine groove and seat
      z+=size*(-.007*bump(mx,fy-.7,.012,.09)+.012*bump(Math.abs(mx)-.04,fy-.49,.035,.035));
    }
    if(face&&side>0){
      const u=(px-face.x)/face.rx,v=(py-face.y)/face.ry,au=Math.abs(u),edge=Math.min(1,raw/.03);
      if(v>-.2&&v<1.04&&au<1.2){
        z+=edge*(.024*bump(u,v-.62,.16,.13)+.012*bump(u,v-.48,.09,.17) // nose
          -.014*bump(au-.45,v-.43,.24,.1)+.011*bump(au-.4,v-.28,.4,.08) // eyes, brow
          +.008*bump(au-.62,v-.58,.22,.16)+.01*bump(u,v-.79,.28,.06)+.018*bump(u,v-.95,.3,.09)); // cheeks, lips, chin
        z*=1-.18*Math.min(1,Math.max(0,au+v*.7-1.15)*2); // tapered jaw
      }else if(v>=1.04&&v<1.45&&au<1)z*=.66; // neck sits back, so the jaw stands out
    }
    return z;
  };
}
// Turns the AI depth map into local relief: folds, pockets, nose and lips stand out
function aiRelief({depth:D,mask,w,h}){
  const R=Math.max(4,Math.round(h/16)),W=w+1,sum=new Float64Array(W*(h+1)),num=new Float64Array(W*(h+1));
  const at=(x,y)=>D.d[Math.min(D.h-1,y*D.h/h|0)*D.w+Math.min(D.w-1,x*D.w/w|0)];
  let lo=255,hi=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const on=mask(x,y),v=on?at(x,y):0,p=(y+1)*W+x+1;if(on){lo=Math.min(lo,v);hi=Math.max(hi,v);}
    sum[p]=v+sum[p-1]+sum[p-W]-sum[p-W-1];num[p]=(on?1:0)+num[p-1]+num[p-W]-num[p-W-1];}
  const box=(t,x,y)=>{const a=Math.max(0,x-R),b=Math.min(w,x+R),c=Math.max(0,y-R),d=Math.min(h,y+R);return t[d*W+b]-t[c*W+b]-t[d*W+a]+t[c*W+a];};
  return (px,py)=>{const x=Math.min(w-1,Math.max(0,px|0)),y=Math.min(h-1,Math.max(0,py|0));
    if(!mask(x,y))return 0;return Math.max(-.25,Math.min(.25,(at(x,y)-box(sum,x,y)/box(num,x,y))/Math.max(20,hi-lo)));};
}
export function inflate(pic){
  const ai=pic.depth?aiRelief(pic):null;
  const k=Math.min(1,420/Math.max(pic.w,pic.h)),W=Math.round(pic.w*k)+2,H=Math.round(pic.h*k)+2,N=W*H;
  const inside=new Uint8Array(N),u=new Float32Array(N);
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++)inside[y*W+x]=pic.mask(Math.floor((x-.5)/k),Math.floor((y-.5)/k))?1:0;
  for(let n=0;n<500;n++)for(let p=W;p<N-W;p++)if(inside[p])u[p]+=1.9*((u[p-1]+u[p+1]+u[p-W]+u[p+W]+2)/4-u[p]);
  // Characters (two views) keep their full roundness; single objects are flattened
  const human=(pic.back||pic.side)&&pic.h>pic.w*.9,P=pic.side,tall=2*pic.h/Math.max(pic.w,pic.h);
  const cap=(human?1.1:pic.back?.65:.5)*Math.sqrt(u.reduce((a,b)=>Math.max(a,b),0))||1,s=2/Math.max(W,H);
  const pos=[],uv=[],front=[],back=[],made=new Map(),rim=new Set();
  const vert=(key,x,y,z)=>{
    let n=made.get(key);
    if(n===undefined){n=made.size;made.set(key,n);const a=(x-.5)/(W-2),v=1-(y-.5)/(H-2);
      if(!z)rim.add(n*2);
      // Feet point forward
      const t=human&&!P?Math.min(1,Math.max(0,(.09-(H-1.5-y)/(H-2))/.06)):0;
      for(const side of [1,-1]){let d=sculpt&&z?sculpt((x-.5)/k,(y-.5)/k,z*s,side):z*s;
        let off=0;
        if(P){const [mid,half]=P[Math.round(Math.min(1,Math.max(0,(y-.5)/(H-2)))*(P.length-1))];off=mid*tall;
          if(z){const D=Math.max(.004,half*tall);d=D*Math.tanh(z*s/(D*.6));}}
        if(detail&&z&&side>0)d=Math.max(0,d+detail((x-.5)/k,(y-.5)/k));if(ai&&z&&side>0)d=Math.max(d*.4,d+ai((x-.5)/k,(y-.5)/k)*tall*.14);
        pos.push((x-W/2)*s,(H/2-y)*s,side*d+off+(side>0?t*.08:0));uv.push(side>0?a:1-a,v);}}
    return n*2;
  };
  const sculpt=human&&!P?sculptHuman(pic):null,detail=pic.back?relief(pic,2*pic.h/Math.max(pic.w,pic.h)):null;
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
