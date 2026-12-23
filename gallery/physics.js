import { paint } from './glass.js?v=4';
import c from './config.js?v=4';
const { Engine, Bodies, Body, Composite, Events, Vertices } = window.Matter;
const engine = Engine.create({ enableSleeping:true, positionIterations:9 });
engine.gravity.y = c.gravity;
const world = engine.world;
const items = new Map();
const size = c.size*10;
const rad = Math.PI/180;
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
let W,H,L,R,T,B,walls = [], running = false;

// Sample the alpha silhouette, keeping the offset between artwork and mass centre.
function outline(img) {
  const canvas = document.createElement('canvas');
  const n = canvas.width = canvas.height = 96;
  const scale = n/Math.max(img.naturalWidth,img.naturalHeight);
  const w = img.naturalWidth*scale, h = img.naturalHeight*scale;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img,(n-w)/2,(n-h)/2,w,h);
  const pixels = ctx.getImageData(0,0,n,n).data;
  const points = [];
  for (let y=0;y<n;y++) {
    let a=n,b=-1;
    for (let x=0;x<n;x++) if (pixels[(y*n+x)*4+3]>15) {
      a=Math.min(a,x); b=x;
    }
    if (b>=a) for (const x of [a,b+1]) for (const row of [y,y+1])
      points.push({x:(x/n-.5)*size,y:(row/n-.5)*size});
  }
  if (!points.length) return null;
  const hull = Vertices.hull(points);
  return { hull, centre: Vertices.centre(hull) };
}

function resize() {
  const unit = Math.min(innerWidth,innerHeight)/1000;
  const oldW=W, oldH=H;
  W=innerWidth/unit; H=innerHeight/unit;
  L=W*c.area.x/100; R=L+W*c.area.width/100;
  T=H*c.area.y/100; B=T+H*c.area.height/100;
  for (const wall of walls) Composite.remove(world,wall);
  const fixed = {isStatic:true,friction:.65};
  walls = [
    Bodies.rectangle(W/2,B+100,W*3,200,fixed),
    Bodies.rectangle(L-100,B/2,200,B*3,fixed),
    Bodies.rectangle(R+100,B/2,200,B*3,fixed)
  ];
  Composite.add(world,walls);
  for (const item of items.values()) {
    const p=item.body.position;
    Body.setPosition(item.body,{x:p.x*W/oldW,y:p.y*H/oldH});
    if (item.body.isStatic) settle(item);
    draw(item);
  }
}
resize();
window.addEventListener('resize',()=>{ resize(); paint(items.values()); });
new MutationObserver(()=>{
  for (const [body,item] of items) if (!item.img.isConnected) {
    Composite.remove(world,body);
    items.delete(body);
  }
  if (!running) paint(items.values());
}).observe(document.body,{childList:true});

function draw({body,img,centre}) {
  const {x,y}=body.position;
  img.pose={x:x/W,y:y/H,angle:body.angle,dx:centre.x/size,dy:centre.y/size};
  img.style.transform='translate('+x/W*100+'vw,'+y/H*100+'vh) rotate('+body.angle+'rad) translate('+(-50-centre.x/size*100)+'%,'+(-50-centre.y/size*100)+'%)';
}

function settle(item) {
  const {body,mask,id}=item;
  let {x,y}=body.position;
  x=clamp(x,L,R); y=clamp(y,T,B);
  if (mask) {
    const [u,v]=mask.nearest((x-L)/(R-L),(y-T)/(B-T),R-L,B-T);
    x=L+u*(R-L); y=T+v*(B-T);
  }
  Body.setPosition(body,{x,y});
  Body.setStatic(body,true);
  item.img.dataset.settled='true';
  if (!item.preview) {
    try { localStorage.setItem('misty-pose-'+id,JSON.stringify([x/W,y/H,body.angle])); } catch {}
  }
}

// A full layer remains visible but releases its collision space for new drawings.
function releaseLayer() {
  for (const {body} of items.values()) if (body.isStatic) Composite.remove(world,body);
}

Events.on(engine,'collisionStart',({pairs})=>{
  for (const {bodyA,bodyB} of pairs) {
    for (const body of [bodyA,bodyB]) {
      const item=items.get(body);
      if (!item || item.hit || body.isStatic) continue;
      item.hit=true;
      item.contact=item.age;
      const other=body===bodyA?bodyB:bodyA;
      if (items.has(other)) {
        const dx=body.position.x-other.position.x;
        const sign=Math.sign(dx) || item.spin;
        Body.setAngularVelocity(body,body.angularVelocity+sign*c.roll*rad);
        Body.setVelocity(body,{x:body.velocity.x+sign*c.roll,y:body.velocity.y});
      }
    }
  }
});

function step() {
  for (const [body,item] of items) {
    if (!item.img.isConnected) {
      Composite.remove(world,body);
      items.delete(body);
      continue;
    }
    if (body.isStatic) continue;
    item.age++;
    if (!item.hit) {
      const t=Math.min(1,item.age/item.frames);
      const wave=Math.sin(item.phase+t*3*Math.PI);
      const x=W*(item.start+(item.end-item.start)*t+c.drift/100*wave*Math.sin(Math.PI*t));
      const margin=Math.min(size*.66,(R-L)/2);
      const target=clamp(x,L+margin,R-margin);
      const speed=(B-H*c.entry.y/100)/item.frames;
      Body.setVelocity(body,{x:clamp((target-body.position.x)*.12,-6,6),
        y:speed*(1+.24*Math.cos(t*4*Math.PI))-engine.gravity.y*.278});
      Body.setAngularVelocity(body,(item.angle+c.rotation*rad*wave-body.angle)*.1);
      item.img.style.opacity=c.opacity*Math.min(1,t*4);
    } else {
      const elapsed=item.age-item.contact;
      item.img.style.opacity=c.opacity;
      if (body.isSleeping || elapsed>420 || (elapsed>45 && body.speed<.08 && body.angularSpeed<.002)) {
        if (body.position.y<T && !item.released) {
          releaseLayer();
          item.released=true;
          item.contact=item.age;
          window.Matter.Sleeping.set(body,false);
        } else settle(item);
      }
    }
  }
  Engine.update(engine,1000/60);
}

let last,carry;
function tick(now) {
  carry+=Math.min(80,now-last);
  last=now;
  while (carry>=1000/60) { step(); carry-=1000/60; }
  running=false;
  for (const item of items.values()) {
    draw(item);
    if (!item.body.isStatic) running=true;
  }
  paint(items.values());
  if (running) requestAnimationFrame(tick);
}

export function place(img,id,animate,mask,preview=false) {
  const shape=outline(img);
  if (!shape) return;
  const random=i=>parseInt(id.replaceAll('-','').slice(i,i+4),16)/65536;
  const start=(c.entry.x+c.entry.width*random(8))/100;
  const angle=(random(20)*2-1)*c.tilt*rad;
  const phase=random(24)*Math.PI*2;
  let end=(L+(R-L)*random(0))/W;
  // Aim every second preview drawing near its predecessor for a visible collision.
  if (preview && document.images.length%2) {
    const previous=[...items.values()].filter(item=>item.img.isConnected).at(-1);
    if (previous) end=previous.end+(random(0)<.5?-1:1)*size*.24/W;
  }
  const body=Bodies.fromVertices(clamp(start*W,L+Math.min(size*.66,(R-L)/2),R-Math.min(size*.66,(R-L)/2)),H*c.entry.y/100,[shape.hull],{
    restitution:c.bounce, friction:c.friction, frictionAir:.025, sleepThreshold:50
  });
  Body.setAngle(body,angle);
  const item={body,img,id,mask,preview,centre:shape.centre,start,end,angle,phase,
    age:0,frames:60*c.seconds*(.85+.3*random(16)),spin:random(28)<.5?-1:1};
  items.set(body,item);
  Composite.add(world,body);
  Object.assign(img.style,{top:0,left:0,width:c.size+'vmin',height:c.size+'vmin',opacity:animate?0:c.opacity});
  document.body.append(img);
  if (!animate) {
    let pose;
    try { pose=JSON.parse(localStorage.getItem('misty-pose-'+id)); } catch {}
    Body.setPosition(body,{x:pose?pose[0]*W:end*W,y:pose?pose[1]*H:T+random(4)*(B-T)});
    if (pose) Body.setAngle(body,pose[2]);
    settle(item);
  }
  draw(item);
  if (!running) {
    running=true;
    last=performance.now(); carry=1000/60;
    requestAnimationFrame(tick);
  }
}
