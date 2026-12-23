import c from './config.js?v=2';
import { place } from './physics.js';
import { uploadConfig } from '../upload-config.js';

const feed = new URL('/gallery', uploadConfig.endpoint);
const shown = new Map();
if (c.background) document.body.style.backgroundImage = 'url("' + c.background + '")';

async function landingPoints() {
  if (!c.mask) return null;
  const mask = new Image();
  mask.src = c.mask;
  await mask.decode();
  const canvas = document.createElement('canvas');
  const w = canvas.width = mask.naturalWidth;
  const h = canvas.height = mask.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(mask, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const valid = [];
  for (let i = 0; i < w*h; i++) {
    if (pixels[4*i+3] >= c.alpha) valid.push(i);
  }
  if (!valid.length) throw Error('遮罩內沒有可用落點');
  return {
    nearest(x,y,width,height) {
      const index=Math.min(w-1,Math.floor(x*w))+Math.min(h-1,Math.floor(y*h))*w;
      if (pixels[index*4+3]>=c.alpha) return [x,y];
      let best=Infinity, result;
      for(const i of valid) {
        const u=(i%w+.5)/w, v=(Math.floor(i/w)+.5)/h;
        const distance=((u-x)*width)**2+((v-y)*height)**2;
        if (distance<best) { best=distance; result=[u,v]; }
      }
      return result;
    }
  };
}
const mask = await landingPoints();
let initial;
async function update() {
  const response = await fetch(feed, {cache:'no-store', signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw Error('Gallery HTTP '+response.status);
  const ids = (await response.json()).ids.slice(-c.maximum);
  initial ??= new Set(ids);
  for (const [id,img] of shown) {
    if (!ids.includes(id)) {
      img.remove();
      shown.delete(id);
    }
  }
  for (const id of ids) {
    if (shown.has(id)) continue;
    const img = new Image();
    shown.set(id,img);
    img.crossOrigin = 'anonymous';
    img.src = feed.href+'/'+id;
    img.decode().then(() => {
      if (shown.get(id) === img) place(img,id,!initial.has(id),mask);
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
  const { preview } = await import('./preview.js');
  preview(img => {
    if (document.images.length >= c.maximum) document.images[0]?.remove();
    place(img, crypto.randomUUID(), true,mask,true);
  });
} else {
  poll();
}
