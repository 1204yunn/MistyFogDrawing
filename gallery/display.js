import c from './config.js?v=11';
import { place } from './physics.js?v=11';
import { refog } from './glass.js?v=11';
import { uploadConfig } from '../upload-config.js';

const feed = new URL('/gallery', uploadConfig.endpoint);
const shown = new Map();



let initial;
const key = 'misty-retired';
let retired = new Set();
try { retired = new Set(JSON.parse(localStorage.getItem(key))); } catch {}
document.addEventListener('refogged',({detail})=>{
  for (const [id,img] of shown) if (detail.has(img)) {
    retired.add(id);
    try { localStorage.removeItem('misty-pose-'+id); } catch {}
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
  initial ??= new Set(ids);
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
  const { preview } = await import('./preview.js?v=11');
  document.querySelector('#fog').onclick = () => refog(true);
  preview(img => {
    if (document.images.length >= c.maximum) document.images[0]?.remove();
    place(img, crypto.randomUUID(), true,true);
  });
} else {
  poll();
}
