// Zhang-Suen thinning. Each pass removes a boundary layer without severing
// connected strokes. Neighbours start at north and proceed clockwise.
const passes=[0,1].map(pass=>Uint8Array.from({length:256},(_,mask)=>{
  const bits=Array.from({length:8},(_,i)=>(mask>>i)&1);
  const count=bits.reduce((a,b)=>a+b);
  if(count<2 || count>6) return 0;
  const starts=bits.filter((b,i)=>b && !bits[(i+7)%8]).length;
  if(starts!==1) return 0;
  const [n,,e,,s,,w]=bits;
  return pass ? !(n*e*w || n*s*w) : !(n*e*s || e*s*w);
}));

export function centerline({data,width:w,height:h}) {
  const ink=new Uint8Array(w*h);
  const active=new Int32Array(w*h);
  let count=0,edges=0,peak=0;
  for(let i=3;i<data.length;i+=4) peak=Math.max(peak,data[i]);
  if(!peak) return null;
  for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++) {
    const i=y*w+x;
    if(data[4*i+3]<peak*.5) continue;
    ink[i]=1;
    active[count++]=i;
    edges+=2-ink[i-1]-ink[i-w];
  }
  // Keep broad solid silhouettes intact instead of reducing them to a dot.
  if(!count || (count>w*h*.45 && count/edges>Math.max(w,h)*.12)) return null;
  const removed=new Int32Array(count);
  let before;
  do {
    before=count;
    for(const remove of passes) {
      let kept=0,cut=0;
      for(let k=0;k<count;k++) {
        const i=active[k];
        const mask=ink[i-w]|ink[i-w+1]<<1|ink[i+1]<<2|ink[i+w+1]<<3|
          ink[i+w]<<4|ink[i+w-1]<<5|ink[i-1]<<6|ink[i-w-1]<<7;
        if(remove[mask]) removed[cut++]=i;
        else active[kept++]=i;
      }
      for(let j=0;j<cut;j++) ink[removed[j]]=0;
      count=kept;
    }
  } while(count && count<before);
  return count ? active.subarray(0,count) : null;
}

// Render at a bounded resolution, with a round brush in display CSS pixels.
export function redrawTrace(ctx,percent) {
  if(!percent) return;
  const canvas=ctx.canvas;
  const scale=480/Math.max(canvas.width,canvas.height);
  const work=document.createElement('canvas');
  const w=work.width=Math.round(canvas.width*scale);
  const h=work.height=Math.round(canvas.height*scale);
  const sample=work.getContext('2d');
  sample.drawImage(canvas,0,0,w,h);
  const points=centerline(sample.getImageData(0,0,w,h));
  if(!points) return;
  canvas.width=w;
  canvas.height=h;
  ctx.lineWidth=480*percent/100;
  ctx.lineCap='round';
  ctx.strokeStyle='white';
  ctx.beginPath();
  for(const i of points) {
    const x=i%w+.5,y=Math.floor(i/w)+.5;
    ctx.moveTo(x,y);
    ctx.lineTo(x+.01,y);
  }
  ctx.stroke();
}
