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
