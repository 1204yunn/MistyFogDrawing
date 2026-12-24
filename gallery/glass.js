import { load,mask,fraction } from './vessel.js?v=11';
import c from './config.js?v=carry1';

const layer = () => document.createElement('canvas').getContext('2d');
const rim=layer();
const scene = layer(), frost = layer(), glass = layer(), holes = layer();
for (const ctx of [scene,glass]) {
  Object.assign(ctx.canvas.style,{position:'fixed', left:'50%',transform:'translateX(-50%)',pointerEvents:'none'});
  document.body.prepend(ctx.canvas);
}
scene.canvas.after(glass.canvas);
const photo=await load(c.background);
let width,height,ratio;
let current=[];
function build() {
  // Both canvases use the same scale and offset; crop only the artwork margins.
  const {top,bottom}=c.visibleBounds;
  const scale=innerHeight/(bottom-top);
  for(const ctx of [scene,glass]) Object.assign(ctx.canvas.style,{
    width:2250*scale+'px',height:4000*scale+'px',top:-top*scale+'px'
  });
  const unit=250*scale;
  ratio=Math.min(devicePixelRatio,2,2200/(16*unit));
  width=Math.round(unit*9*ratio);
  height=Math.round(unit*16*ratio);
  for (const ctx of [scene,frost,glass,holes,rim]) {
    ctx.canvas.width=width;
    ctx.canvas.height=height;
  }
  let seed=1985;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  function glow(ctx,x,y,r,color) {
    const grad=ctx.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color);
    grad.addColorStop(1,color.slice(0,7)+'00');
    ctx.fillStyle=grad;
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  if (photo?.naturalWidth) {
    const s=Math.max(width/photo.naturalWidth,height/photo.naturalHeight);
    const w=photo.naturalWidth*s,h=photo.naturalHeight*s;
    scene.filter="none";
    scene.drawImage(photo,(width-w)/2,(height-h)/2,w,h);
  } else {
    const gradient=scene.createLinearGradient(0,0,width*.35,height);
    for (const [t,color] of [[0,'#406781'],[.37,'#8dafa9'],[.6,'#467983'],[1,'#123843']])
      gradient.addColorStop(t,color);
    scene.fillStyle=gradient;
    scene.fillRect(0,0,width,height);
    glow(scene,width*.72,height*.28,height*.55,'#ffe7bba8');
    for (let i=0;i<2200;i++) {
      const x=random()*width, y=random()*height;
      const light=random()>.48;
      scene.fillStyle=light?'#e1ffff25':'#08273723';
      scene.fillRect(x,y,random()*width*.08,ratio*(.4+random()*1.8));
    }
    for (let i=0;i<100;i++)
      glow(scene,random()*width,random()*height,ratio*(2+random()*18),'#fff6d981');
  }
  // Keep edge pixels opaque under the blur.
  frost.drawImage(scene.canvas,0,0);
  frost.filter='blur('+c.blur*ratio+'px)';
  frost.drawImage(scene.canvas,0,0);
  frost.filter='none';
  frost.fillStyle='rgba(235,251,255,'+c.fog+')';
  frost.fillRect(0,0,width,height);
  for(let i=0;i<32;i++)
    glow(frost,random()*width,random()*height,(.08+random()*.32)*height,
      i%3?'#ffffff28':'#568d9b22');
  const pixels=frost.getImageData(0,0,width,height);
  for(let i=0;i<pixels.data.length;i+=4) {
    const noise=(random()+random()-1)*c.grain;
    for(let k=0;k<3;k++) pixels.data[i+k]+=noise;
  }
  frost.putImageData(pixels,0,0);
  for(let i=0;i<width*height/ratio/ratio*c.drops;i++) {
    const x=random()*width,y=random()*height;
    const r=ratio*(.45+Math.pow(random(),7)*3.6);
    const g=frost.createRadialGradient(x,y-r*.3,0,x,y,r);
    g.addColorStop(0,'#ffffff0a');
    g.addColorStop(.68,'#51758350');
    g.addColorStop(.92,'#ffffffbd');
    g.addColorStop(1,'#ffffff00');
    frost.fillStyle=g;
    frost.fillRect(x-r,y-r,2*r,2*r);
  }
  if(mask) {
    frost.globalCompositeOperation='destination-in';
    frost.drawImage(mask,0,0,width,height);
    frost.globalCompositeOperation='source-over';
    // Keep the outer illustration intact; deepen the clear glass inside.
    const clear=layer();
    clear.canvas.width=width; clear.canvas.height=height;
    clear.drawImage(scene.canvas,0,0);
    clear.globalCompositeOperation='source-atop';
    const tint=clear.createLinearGradient(0,0,width,height);
    tint.addColorStop(0,'#1971a981');
    tint.addColorStop(1,'#044979c2');
    clear.fillStyle=tint;
    clear.fillRect(0,0,width,height);
    clear.globalCompositeOperation='destination-in';
    clear.drawImage(mask,0,0,width,height);
    scene.drawImage(clear.canvas,0,0);
  }
  paint(current);
}

const meter = document.createElement('canvas').getContext('2d',{willReadFrequently:true});
meter.canvas.width=160;
meter.canvas.height=100;
const mist = layer();
mist.canvas.width=96;
mist.canvas.height=64;
const veil = mist.createImageData(96,64);
let fading=null, lastCount=0;

function coverage() {
  const a=c.area;
  meter.clearRect(0,0,160,100);
  meter.drawImage(holes.canvas,width*a.x/100,height*a.y/100,width*a.width/100,height*a.height/100,0,0,160,100);
  const pixels=meter.getImageData(0,0,160,100).data;
  let total=0;
  for (let i=3;i<pixels.length;i+=4) total+=pixels[i];
  return total/(160*100*255*fraction);
}

export const isFogging=()=>!!fading;
export function refog(manual=false) {
  if (fading) return;
  // Map iteration preserves entry order. Pending uploads are not in current.
  const group=new Set(current.filter(({img})=>img.isConnected).map(({img})=>img));
  if (!group.size) return;
  const start=performance.now();
  fading={group,progress:0};
  function advance(now) {
    const t=Math.min(1,(now-start)/Math.max(1,c.refogSeconds*1000));
    if (t>=1 || ![...group].some(img=>img.isConnected)) {
      fading=null;
      lastCount=0;
      const returning=manual || !c.carryOver ? [] :
        [...group].filter(img=>img.isConnected).slice(-c.carryOver);
      for(const img of group) img.remove();
      current=[];
      document.dispatchEvent(new CustomEvent('refogged',{detail:{group,returning}}));
      return;
    }
    fading.progress=t;
    requestAnimationFrame(advance);
    if (!current.some(item=>!item.body.isStatic)) paint(current);
  }
  requestAnimationFrame(advance);
}

// Uneven condensation spreads over the old strokes; arrivals stay clear.
function outlineMist() {
  rim.clearRect(0,0,width,height);
  const r=c.rimWidth*ratio;
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6;
    rim.drawImage(holes.canvas,Math.cos(a)*r,Math.sin(a)*r);
  }
  rim.globalCompositeOperation='source-in';
  rim.fillStyle='white';
  rim.fillRect(0,0,width,height);
  rim.globalCompositeOperation='destination-out';
  rim.drawImage(holes.canvas,0,0);
  if(mask) {
    rim.globalCompositeOperation='destination-in';
    rim.drawImage(mask,0,0,width,height);
  }
  rim.globalCompositeOperation='source-over';
}

function condense(t) {
  for(let y=0;y<64;y++) for(let x=0;x<96;x++) {
    const delay=.25+.11*Math.sin(x*.08+y*.13)+.08*Math.cos(y*.27-x*.07)+.05*Math.sin(x*.27+y*.34);
    const p=Math.max(0,Math.min(1,(t-delay)*2));
    veil.data[4*(y*96+x)+3]=255*p*p*(3-2*p);
  }
  mist.putImageData(veil,0,0);
  holes.globalCompositeOperation='destination-out';
  holes.drawImage(mist.canvas,0,0,width,height);
  holes.globalCompositeOperation='source-over';
}

function strokes(list) {
  for(const {img} of list) {
    if (!img.isConnected) continue;
    const s=c.size*Math.min(width,height)/100;
    const scale=s/Math.max(img.naturalWidth,img.naturalHeight);
    const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    const {x,y,angle,dx,dy}=img.pose;
    holes.save();
    holes.translate(x*width,y*height);
    holes.rotate(angle);
    holes.globalAlpha=Number(img.style.opacity);
    holes.drawImage(img,-w/2-dx*s,-h/2-dy*s,w,h);
    holes.restore();
  }
}

export function paint(items) {
  current=Array.from(items).filter(({img})=>img.isConnected);
  holes.clearRect(0,0,width,height);
  if (fading) {
    strokes(current.filter(({img})=>fading.group.has(img)));
    if(fading.width!==width || fading.height!==height || current.some(i=>fading.group.has(i.img) && !i.body.isStatic)) {
      outlineMist();
      fading.width=width;
      fading.height=height;
    }
    condense(Math.min(1,fading.progress/.79));
    strokes(current.filter(({img})=>!fading.group.has(img)));
  } else {
    const settled=current.filter(({img})=>img.dataset.settled);
    strokes(settled);
    const full=current.length>=c.maximum && settled.length>=c.maximum/2;
    if (settled.length!==lastCount || full) {
      lastCount=settled.length;
      if (lastCount && (coverage()>=c.refogAt || full)) refog();
    }
    strokes(current.filter(({img})=>!img.dataset.settled));
  }
  if(mask) {
    holes.globalCompositeOperation='destination-in';
    holes.drawImage(mask,0,0,width,height);
  }
  holes.globalCompositeOperation='source-in';
  holes.fillStyle='white';
  holes.fillRect(0,0,width,height);
  holes.globalCompositeOperation='source-over';
  glass.globalCompositeOperation='copy';
  glass.drawImage(frost.canvas,0,0);
  glass.globalCompositeOperation='source-over';
  if(fading) {
    const t=fading.progress;
    const tail=Math.max(0,Math.min(1,(t-.51)/.49));
    glass.save();
    glass.globalAlpha=.94*Math.min(1,t/.22)*(1-tail*tail*(3-2*tail));
    glass.filter='blur('+ratio*(.25+tail*3)+'px)';
    glass.drawImage(rim.canvas,0,0);
    glass.restore();
  }
  glass.shadowColor='rgba(255,255,255,.85)';
  glass.shadowBlur=1.5*ratio;
  glass.shadowOffsetY=1.5*ratio;
  glass.drawImage(holes.canvas,0,0);
  glass.shadowColor='transparent';
  glass.globalCompositeOperation='destination-out';
  glass.drawImage(holes.canvas,0,0);
}
build();
window.addEventListener('resize',build);
