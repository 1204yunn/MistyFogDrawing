import c from './config.js?v=carry1';
import { place } from './physics.js?v=carry1';
import { refog } from './glass.js?v=carry1';
import { uploadConfig } from '../upload-config.js';
import { redrawTrace } from './trace.mjs?v=5';

const feed = new URL('/gallery', uploadConfig.endpoint);
const shown = new Map();



// Trim only the display copy. The uploaded PNG retains its original canvas.
async function fitTrace(img) {
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,1536/Math.max(img.naturalWidth,img.naturalHeight));
  const w=canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
  const h=canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(img,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h).data;
  let l=w,t=h,r=-1,b=-1;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    if(!pixels[(y*w+x)*4+3]) continue;
    l=Math.min(l,x); r=Math.max(r,x);
    t=Math.min(t,y); b=Math.max(b,y);
  }
  if(r<0) return;
  const pad=Math.ceil(Math.max(r-l+1,b-t+1)*.04);
  const crop=ctx.getImageData(l-pad,t-pad,r-l+1+2*pad,b-t+1+2*pad);
  canvas.width=crop.width;
  canvas.height=crop.height;
  ctx.putImageData(crop,0,0);
  redrawTrace(ctx,c.traceWidthPercent);
  img.src=canvas.toDataURL();
  await img.decode();
}
const key = 'misty-retired';
let retired = new Set();
try { retired = new Set(JSON.parse(localStorage.getItem(key))); } catch {}
document.addEventListener('refogged',({detail:{group,returning}})=>{
  for (const [id,img] of shown) if (group.has(img)) {
    try { localStorage.removeItem('misty-pose-'+id); } catch {}
    if(returning.includes(img)) continue;
    retired.add(id);
    shown.delete(id);
  }
  if (retired.size) {
    try { localStorage.setItem(key,JSON.stringify([...retired].slice(-c.maximum))); } catch {}
  }
});
async function update() {
  const response = await fetch(feed, {cache:'no-store', signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw Error('Gallery HTTP '+response.status);
  const ids = (await response.json()).ids.slice(-c.maximum);
  for (const [id,img] of shown) {
    if (!ids.includes(id)) {
      img.remove();
      shown.delete(id);
    }
  }
  for (const id of ids) {
    if (retired.has(id) || shown.has(id)) continue;
    const img = new Image();
    shown.set(id,img);
    img.crossOrigin = 'anonymous';
    img.src = feed.href+'/'+id;
    img.decode().then(() => fitTrace(img)).then(() => {
      let landed=false;
      try { landed=!!localStorage.getItem('misty-pose-'+id); } catch {}
      if (shown.get(id) === img) place(img,id,!landed);
    }).catch(() => {
      if (shown.get(id) === img) shown.delete(id);
    });
  }
}
async function poll() {
  try { await update(); }
  catch (error) { console.warn(error); }
  finally { setTimeout(poll,c.pollMs); }
}
if (new URL(import.meta.url).searchParams.has('preview')) {
  const { preview } = await import('./preview.js?v=live4');
  document.querySelector('#fog').onclick = () => refog(true);
  preview(img => {
    if (document.images.length >= c.maximum) document.images[0]?.remove();
    place(img, crypto.randomUUID(), true,true);
  },fitTrace);
} else {
  poll();
}
