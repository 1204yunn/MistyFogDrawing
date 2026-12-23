import c from './config.js';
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
  return r => {
    const i = valid[Math.floor(r * valid.length)];
    return [(i % w + .5)/w, (Math.floor(i/w) + .5)/h];
  };
}
const sample = await landingPoints();

function place(img, id, animate) {
  // 固定每份投稿的落點，重整與不同裝置使用相同比例位置。
  const random = i => parseInt(id.replaceAll('-', '').slice(i, i+4), 16)/65536;
  const [u,v] = sample ? sample(random(0)) : [random(0), random(4)];
  const x = c.area.x + u*c.area.width, y = c.area.y + v*c.area.height;
  const start = c.entry.x + random(8)*c.entry.width;
  const phase = random(12)*Math.PI*2;
  const frame = t => {
    const wave = Math.sin(phase + t*3*Math.PI)*Math.sin(Math.PI*t);
    const left = start + (x-start)*t + wave*c.drift;
    const top = c.entry.y + (y-c.entry.y)*(t + .035*Math.sin(4*Math.PI*t));
    return {
      transform: 'translate('+left+'vw,'+top+'vh) translate(-50%,-50%) rotate('+c.rotation*wave+'deg)',
      opacity: c.opacity*Math.min(1,t*4),
    };
  };
  Object.assign(img.style, { top:0, left:0, width:c.size+'vmin', height:c.size+'vmin', ...frame(1) });
  document.body.append(img);
  if (animate) img.animate(Array.from({length:81}, (_,i) => frame(i/80)), {
    duration:c.seconds*1000*(.85+.3*random(16)), easing:'ease-in-out'
  });
}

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
      if (shown.get(id) === img) place(img,id,!initial.has(id));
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
    place(img, crypto.randomUUID(), true);
  });
} else {
  poll();
}
