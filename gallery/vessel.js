import c from './config.js?v=11';
export const W=1000,H=W*16/9;
export async function load(src) {
  if (!src) return null;
  const img=new Image();
  img.src=src;
  await img.decode();
  return img;
}
const source=await load(c.mask);
export const mask=source && document.createElement('canvas');
if(mask) {
  mask.width=1125; mask.height=2000;
  const {x,y,width,height}=c.maskBox;
  mask.getContext('2d').drawImage(source,x/2,y/2,width/2,height/2);
}
const sample=document.createElement('canvas');
sample.width=500; sample.height=Math.ceil(H/2);
const ctx=sample.getContext('2d');
if(mask) ctx.drawImage(mask,0,0,sample.width,sample.height);
else ctx.fillRect(0,0,sample.width,sample.height);
const pixels=ctx.getImageData(0,0,sample.width,sample.height).data;
const rows=[];
let count=0;
for(let y=0;y<sample.height;y++) {
  let left=Infinity,right=-Infinity;
  for(let x=0;x<sample.width;x++) {
    if(pixels[(y*sample.width+x)*4+3]<c.alpha) continue;
    left=Math.min(left,2*x); right=2*x+2; count++;
  }
  rows.push({left,right});
}
if(!count) throw Error('遮罩沒有可用範圍');
export const fraction=count/(sample.width*sample.height);
export const edges=[];
if(mask) {
  let prev;
  for(let row=0;row<rows.length;row+=7) {
    const {left,right}=rows[row];
    if(left>right) continue;
    const y=row*2;
    if(prev) {
      edges.push([prev.left,prev.y,left,y],[prev.right,prev.y,right,y]);
    } else edges.push([left,y,right,y]);
    prev={left,right,y};
  }
  edges.push([prev.left,prev.y,prev.right,prev.y]);
}

// Find vertical intervals where every edge of the rotated silhouette fits.
export function profile(vertices) {
  const points=[];
  vertices.forEach((v,i)=>{
    const next=vertices[(i+1)%vertices.length];
    const n=Math.max(1,Math.ceil(Math.abs(v.y-next.y)/10));
    for(let j=0;j<n;j++) points.push({x:v.x+(next.x-v.x)*j/n,y:v.y+(next.y-v.y)*j/n});
  });
  return (x,y,pad=0)=>points.every(p=>{
    const row=rows[Math.floor((y+p.y)/2)];
    return row && x+p.x>=row.left+pad && x+p.x<=row.right-pad;
  });
}
