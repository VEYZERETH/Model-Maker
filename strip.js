// Erase a plain backdrop, starting from the picture's visible edge. Returns false if the edge is not one colour.
export function strip(d,w,h){
  const solid=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&d[(y*w+x)*4+3]>127;
  const edge=[];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)
    if(solid(x,y)&&!(solid(x-1,y)&&solid(x+1,y)&&solid(x,y-1)&&solid(x,y+1)))edge.push(y*w+x);
  const bg=[0,1,2].map(c=>edge.map(p=>d[p*4+c]).sort((a,b)=>a-b)[edge.length>>1]);
  const far=p=>Math.hypot(d[p*4]-bg[0],d[p*4+1]-bg[1],d[p*4+2]-bg[2]);
  // Tight match for very even backdrops, so dark clothes on dark grey survive
  const spread=edge.map(far).sort((a,b)=>a-b)[Math.floor(edge.length*.9)];
  const tol=Math.min(40,Math.max(14,spread*2+8)),like=p=>far(p)<tol;
  const stack=edge.filter(like);
  if(!edge.length||stack.length<edge.length*.7)return false;
  while(stack.length){
    const p=stack.pop(),x=p%w,y=(p-x)/w;
    if(!solid(x,y)||!like(p))continue;
    d[p*4+3]=0;
    if(x>0)stack.push(p-1); if(x<w-1)stack.push(p+1); if(y>0)stack.push(p-w); if(y<h-1)stack.push(p+w);
  }
  return true;
}
