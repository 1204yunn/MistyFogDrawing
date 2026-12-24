// Estimate stroke width from ink area and the horizontal/vertical edge count.
// Adjust only the display alpha, with rounded ends and a bounded radius.
export function balanceTrace({data,width:w,height:h},percent) {
  if (!percent) return;
  const distance=new Float32Array(w*h);
  let area=0,edges=0,diagonals=0;
  for(let i=0;i<distance.length;i++) {
    const a=data[i*4+3]/255;
    distance[i]=a>.06 ? 1-a : Infinity;
    if(a<.5) continue;
    area++;
    if(data[(i-1)*4+3]<128) edges+=2;
    if(data[(i-w)*4+3]<128) edges+=2;
    if(data[(i-w-1)*4+3]<128) diagonals+=2;
    if(data[(i-w+1)*4+3]<128) diagonals+=2;
  }
  if(!edges) return;
  const size=Math.max(w,h);
  const width=16*area/(Math.PI*(edges+diagonals/Math.SQRT2));
  const delta=size*percent/100-width;
  const shrink=delta<0;
  // Avoid eroding broad filled silhouettes or removing fine details aggressively.
  if(shrink && width>size*.2) return;
  const radius=Math.min(size*.028,Math.abs(delta)/2);
  if(shrink) {
    for(let i=0;i<distance.length;i++){
      const alpha=data[i*4+3]/255;
      distance[i]=alpha<.94 ? alpha : Infinity;
    }
  }
  if(radius<=size*.002) return; // Keep strokes already within 0.4% of the reference.
  // Two distance passes over the padded crop approximate a circular brush.
  const d=distance;
  for(let i=w+1;i<d.length-w-1;i++) {
    d[i]=Math.min(d[i],d[i-1]+1,d[i-w]+1,d[i-w-1]+Math.SQRT2,d[i-w+1]+Math.SQRT2);
  }
  for(let i=d.length-w-2;i>w;i--) {
    d[i]=Math.min(d[i],d[i+1]+1,d[i+w]+1,d[i+w+1]+Math.SQRT2,d[i+w-1]+Math.SQRT2);
    const alpha=255*(1+radius-d[i]);
    data[i*4+3]=shrink ? Math.min(data[i*4+3],255-alpha) : Math.max(data[i*4+3],alpha);
  }
}
