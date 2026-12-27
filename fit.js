// Fits the named humanoid skeleton to any upright T or A pose model facing +z. P = [[x,y,z],...]
export function fitHuman(P){
  const range=(L,k)=>L.reduce((r,p)=>[Math.min(r[0],p[k]),Math.max(r[1],p[k])],[1e9,-1e9]);
  const [x0,x1]=range(P,0),[y0,y1]=range(P,1),H=y1-y0,cx=(x0+x1)/2,cz=(range(P,2)[0]+range(P,2)[1])/2;
  const N=P.map(p=>[(p[0]-cx)/H,(p[1]-y0)/H,(p[2]-cz)/H]),mean=(L,k,d)=>{if(!L.length)return d;const r=range(L,k);return (r[0]+r[1])/2;};
  const out=[],add=(name,parent,p)=>out.push({name,parent,p:[cx+p[0]*H,y0+p[1]*H,cz+p[2]*H]});
  const spine=[['Hips',null,.53],['Spine','Hips',.59],['Chest','Spine',.65],['UpperChest','Chest',.72],['Neck','UpperChest',.82],['Head','Neck',.875]];
  for(const [n,p,y] of spine)add(n,p,[0,y,mean(N.filter(q=>Math.abs(q[0])<.02&&Math.abs(q[1]-y)<.012),2,0)]);
  for(const [side,s] of [['Left',1],['Right',-1]]){
    const up=N.filter(q=>q[0]*s>0&&q[1]>.35),tip=up.reduce((m,q)=>Math.max(m,q[0]*s),.2),hand=Math.min(.11,tip*.25),W=tip-hand;
    const col=X=>{const c=up.filter(q=>Math.abs(q[0]*s-X)<.008);return [s*X,mean(c,1,.77),mean(c,2,0)];};
    const E=col((.11+W)/2),wr=col(W);
    add(side+'Shoulder','UpperChest',[s*.035,.77,0]);add(side+'UpperArm',side+'Shoulder',[s*.11,E[1],E[2]]);
    add(side+'LowerArm',side+'UpperArm',E);add(side+'Hand',side+'LowerArm',wr);
    // fingers spread up-down (palm forward) or front-back (palm down)
    const h=up.filter(q=>q[0]*s>W+hand*.55),ry=range(h,1),rz=range(h,2),a=rz[1]-rz[0]>ry[1]-ry[0]?2:1,o=3-a,[lo,hi]=h.length?range(h,a):[wr[a]-.03,wr[a]+.03],lane=(hi-lo)/5;
    ['Thumb','Index','Middle','Ring','Little'].forEach((f,i)=>{
      const c=hi-lane*(i+.5),l=up.filter(q=>q[0]*s>W&&Math.abs(q[a]-c)<lane*.6),end=l.length?l.reduce((m,q)=>q[0]*s>m[0]*s?q:m):null;
      const t=[s*(W+hand*.9),wr[1],wr[2]];t[a]=c;if(end){t[0]=end[0];t[o]=end[o];}
      let parent=side+'Hand';
      [i?.45:.25,i?.66:.55,i?.84:.8].forEach((u,j)=>{const name=side+f+(j+1);add(name,parent,wr.map((v,k)=>v+(t[k]-v)*u));parent=name;});
    });
    const leg=y=>{const c=N.filter(q=>q[0]*s>0&&Math.abs(q[1]-y)<.012&&q[0]*s<.25);return [mean(c,0,s*.08),y,mean(c,2,0)];};
    const hip=leg(.42);hip[0]*=.8;hip[1]=.51;
    const foot=N.filter(q=>q[0]*s>0&&q[1]<.05),front=foot.length?range(foot,2)[1]:.08,ankle=leg(.075);
    add(side+'UpperLeg','Hips',hip);add(side+'LowerLeg',side+'UpperLeg',leg(.29));add(side+'Foot',side+'LowerLeg',ankle);
    add(side+'Toes',side+'Foot',[ankle[0],.022,front*.65]);
  }
  return out;
}
