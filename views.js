// Find two similar-sized subjects (front + back, or two sides) and return them left to right
export function split(d,w,h){
  const lab=new Int32Array(w*h),found=[];
  for(let s=0;s<w*h;s++){
    if(lab[s]||d[s*4+3]<128)continue;
    const id=found.length+1,stack=[s];let n=0,sx=0;lab[s]=id;
    const go=q=>{if(!lab[q]&&d[q*4+3]>127){lab[q]=id;stack.push(q);}};
    while(stack.length){const p=stack.pop(),x=p%w;n++;sx+=x;
      if(x>0)go(p-1);if(x<w-1)go(p+1);if(p>=w)go(p-w);if(p<w*(h-1))go(p+w);}
    found.push({id,n,x:sx/n});
  }
  const [a,b]=found.sort((p,q)=>q.n-p.n);
  if(!b||b.n<a.n*.5)return null;
  return [a,b].sort((p,q)=>p.x-q.x).map(v=>{const out=d.slice();for(let p=0;p<w*h;p++)if(lab[p]!==v.id)out[p*4+3]=0;return out;});
}

// Reference sheets: tall wide figures are front/back, tall narrow ones are side views. Small panels are ignored.
export function findViews(d,w,h){
  const lab=new Int32Array(w*h),found=[];let id=0;
  for(let s=0;s<w*h;s++){
    if(lab[s]||d[s*4+3]<128)continue;
    const stack=[s];lab[s]=++id;let n=0,x0=w,x1=0,y0=h,y1=0;
    const go=q=>{if(!lab[q]&&d[q*4+3]>127){lab[q]=id;stack.push(q);}};
    while(stack.length){const p=stack.pop(),x=p%w,y=(p-x)/w;n++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      if(x>0)go(p-1);if(x<w-1)go(p+1);if(y>0)go(p-w);if(y<h-1)go(p+w);}
    const bw=x1-x0+1,bh=y1-y0+1;if(bh>h*.45&&n<bw*bh*.75)found.push({id,x:x0,r:bw/bh});
  }
  found.sort((a,b)=>a.x-b.x);
  const wide=found.filter(v=>v.r>.6),narrow=found.filter(v=>v.r<.45);
  if(!wide.length||!narrow.length)return null;
  const only=v=>{if(!v)return null;const out=d.slice();for(let p=0;p<w*h;p++)if(lab[p]!==v.id)out[p*4+3]=0;return out;};
  return {front:only(wide[0]),back:only(wide[1]),side:only(narrow[0])};
}
// Side view -> centre and half-depth of the body on every row, as shares of its height
export function profile(d,w,h){
  const rows=[];let skin=0,sn=0,body=0,bn=0;
  for(let y=0;y<h;y++){let a=-1,b=-1;
    for(let x=0;x<w;x++){const i=(y*w+x)*4;if(d[i+3]<128)continue;if(a<0)a=x;b=x;
      if(y<h*.16){body+=x;bn++;if(d[i]>140&&d[i]>d[i+1]+12&&d[i]-d[i+2]>35){skin+=x;sn++;}}}
    rows.push(a<0?rows[y-1]||[w/2,0]:[(a+b)/2,(b-a)/2]);}
  const face=sn&&skin/sn<body/bn?-1:1; // the face shows which way is forward
  const mid=rows.slice(h*.2|0,h*.6|0).map(r=>r[0]).sort((a,b)=>a-b),ref=mid[mid.length>>1];
  return rows.map(([c,half])=>[face*(c-ref)/h,half/h]);
}

// Where a row of close-up panels begins (a long straight edge in the lower half), or the full height
export function panelTop(d,w,h){
  for(let y=h>>1;y<h-4;y++){let n=0;for(let x=0;x<w;x++){const a=(y*w+x)*4,b=((y+3)*w+x)*4;
    if(Math.abs(d[a]-d[b])+Math.abs(d[a+1]-d[b+1])+Math.abs(d[a+2]-d[b+2])>18)n++;}
    if(n>w*.6)return y;}
  return h;
}

// Sheet backdrops shade from top to floor: judge each row against its own middle colour, with a tight match
export function stripSheet(d,w,h){
  const bg=[];
  for(let y=0;y<h;y++)bg.push([0,1,2].map(c=>{const r=[];for(let x=0;x<w;x+=3)r.push(d[(y*w+x)*4+c]);return r.sort((a,b)=>a-b)[r.length>>1];}));
  const like=p=>{const b=bg[p/w|0];return Math.hypot(d[p*4]-b[0],d[p*4+1]-b[1],d[p*4+2]-b[2])<14;};
  const stack=[],seen=new Uint8Array(w*h),go=p=>{if(!seen[p]&&like(p)){seen[p]=1;stack.push(p);}};
  for(let x=0;x<w;x++){go(x);go((h-1)*w+x);}for(let y=0;y<h;y++){go(y*w);go(y*w+w-1);}
  while(stack.length){const p=stack.pop(),x=p%w;d[p*4+3]=0;if(x>0)go(p-1);if(x<w-1)go(p+1);if(p>=w)go(p-w);if(p<w*(h-1))go(p+w);}
}

// First row of the caption pills under a reference sheet, so they never become part of the model
export function captionTop(d,w,h){
  for(let y=h*.8|0;y<h;y++){let run=0;for(let x=0;x<w;x++){const i=(y*w+x)*4;run=Math.max(d[i],d[i+1],d[i+2])<28?run+1:0;if(run>w*.055)return y-2;}}
  return h;
}
