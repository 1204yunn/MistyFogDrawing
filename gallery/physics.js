import { W,H,edges,profile,mask as vessel } from './vessel.js?v=11';
import { paint, refog, isFogging } from './glass.js?v=carry1';
import c from './config.js?v=carry1';
const { Engine, Bodies, Body, Composite, Events, Vertices } = window.Matter;
const engine = Engine.create({ enableSleeping:true, positionIterations:9 });
engine.gravity.y = c.gravity;
const world = engine.world;
const items = new Map();
const size = c.size*10;
const rad = Math.PI/180;
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
let L,R,T,B,walls = [], running = false;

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
  const centre=Vertices.centre(hull);
  // Keep antialiased edge pixels apart, including the solver's contact tolerance.
  Vertices.scale(hull,1.018,1.018,centre);
  return { hull, centre };
}

function boundaries() {
  L=W*c.area.x/100; R=L+W*c.area.width/100;
  T=H*c.area.y/100; B=T+H*c.area.height/100;
  const fixed={isStatic:true,friction:.55};
  walls=edges.map(([x,y,u,v])=>Bodies.rectangle((x+u)/2,(y+v)/2,
    Math.hypot(u-x,v-y)+5,6,{...fixed,angle:Math.atan2(v-y,u-x)}));
  if(!vessel) walls=[
    Bodies.rectangle(W/2,B+100,W*3,200,fixed),
    Bodies.rectangle(L-100,B/2,200,B*3,fixed),
    Bodies.rectangle(R+100,B/2,200,B*3,fixed)
  ];
  // Internal seams are visual only. Only the outside silhouette blocks motion.
  if(vessel) for(const wall of walls) wall.collisionFilter.category=2;
  Composite.add(world,walls);
}
boundaries();
new MutationObserver(records=>{
  for (const [body,item] of items) if (!item.img.isConnected) {
    Composite.remove(world,body);
    items.delete(body);
  }
  if(records.some(record=>record.removedNodes.length)) resumeUnsupported();
  if (!running) paint(items.values());
}).observe(document.body,{childList:true});

function draw({body,img,centre}) {
  const {x,y}=body.position;
  img.pose={x:x/W,y:y/H,angle:body.angle,dx:centre.x/size,dy:centre.y/size};
  img.style.transform='translate('+x/W*100+'vw,'+y/H*100+'vh) rotate('+body.angle+'rad) translate('+(-50-centre.x/size*100)+'%,'+(-50-centre.y/size*100)+'%)';
}

const waiting=[];
let entryDelay=0;
document.addEventListener('refogged',({detail:{group,returning}})=>{
  const previous=new Map();
  for(const [body,item] of items) if(group.has(item.img)) {
    previous.set(item.img,item);
    Composite.remove(world,body);
    items.delete(body);
  }
  entryDelay=0;
  const pending=waiting.splice(0);
  for(const img of returning) {
    const item=previous.get(img);
    if(!item) continue;
    delete img.dataset.settled;
    delete img.pose;
    place(img,item.id,true,item.preview,true);
  }
  waiting.push(...pending);
  paint(items.values());
});
let retry=0;
const gap=2;

// Sweep a convex silhouette vertically down each candidate lane. The first
// separating-axis contact is the height at which this drawing would land.
function lanes(body,preferred,others,arrival=false) {
  const local=body.vertices.map(v=>({x:v.x-body.position.x,y:v.y-body.position.y}));
  const left=L-Math.min(...local.map(v=>v.x))+gap;
  const right=R-Math.max(...local.map(v=>v.x))-gap;
  const floor=B-Math.max(...local.map(v=>v.y));
  const obstacles=others.map(other=>{
    const axes=[...body.axes,...other.axes].map(({x,y})=>{
      const a=local.map(v=>v.x*x+v.y*y);
      const b=other.vertices.map(v=>v.x*x+v.y*y);
      return {x,y,min:Math.min(...b)-Math.max(...a)-gap,max:Math.max(...b)-Math.min(...a)+gap};
    });
    return {axes,other};
  });
  const contains=profile(local);
  const candidates=[];
  const count=Math.max(1,Math.ceil((right-left)/(size*.06)));
  for(let i=0;i<=count;i++) {
    const x=left+(right-left)*i/count;
    let y=floor, penalty=0;
    for(const {axes,other} of obstacles) {
      let lo=-Infinity,hi=Infinity;
      for(const a of axes) {
        const d=x*a.x;
        if(Math.abs(a.y)<1e-7) {
          if(d<a.min || d>a.max) {lo=Infinity; break;}
        } else {
          const u=(a.min-d)/a.y,v=(a.max-d)/a.y;
          lo=Math.max(lo,Math.min(u,v));
          hi=Math.min(hi,Math.max(u,v));
          if(lo>hi) break;
        }
      }
      if(lo<=hi) y=Math.min(y,lo);
      if(!other.isStatic && Math.abs(x-other.position.x)<size) penalty+=size;
    }
    let entry=Math.min(H*c.entry.y/100,-size*.54);
    if(vessel) {
      if(arrival) {
        // Only approach through the upper contour, never a pocket below the seam.
        if(x<W*c.inlet.left/100 || x>W*c.inlet.right/100) continue;
        let top=0;
        while(top<440 && !contains(x,top,12)) top+=8;
        if(top>=440 || y<top+24) continue;
        const crowded=others.some(b=>b.bounds.min.y<top+size*.34 &&
          b.bounds.max.x>x-size*.57 && b.bounds.min.x<x+size*.57);
        if(crowded) continue;
        let bottom=top;
        while(bottom+12<=y && contains(x,bottom+12,9)) bottom+=12;
        const load=others.reduce((n,b)=>n+Math.max(0,1-Math.abs(x-b.position.x)/size),0);
        const repeat=Math.max(0,1-Math.abs(x-lastEntry)/(size*1.3));
        const score=Math.min(bottom-top,420)-load*145-repeat*420-Math.abs(x-preferred)*.52;
        candidates.push({x,y:bottom,entry:top,score});
        continue;
      }
      let bottom;
      for(let scan=y;scan>=T;scan-=10) {
        if(contains(x,scan,9)) {
          if(bottom===undefined) bottom=scan;
          entry=scan;
        } else if(bottom!==undefined) break;
      }
      if(bottom===undefined) continue;
      y=bottom;
    }
    if(y>=T) candidates.push({x,y,entry,score:y-penalty-.16*Math.abs(x-preferred)});
  }
  return candidates.sort((a,b)=>b.score-a.score);
}

function fits(body,x,y,others) {
  Body.setPosition(body,{x,y});
  if(vessel && !profile(body.vertices)(0,0,-5)) return false;
  return !others.some(other=>Matter.Collision.collides(body,other)?.depth>.25);
}

function restore(item,pose,others) {
  const {body}=item;
  if(pose) {
    Body.setAngle(body,pose[2]);
    const x=pose[0]*W,y=pose[1]*H;
    if(x>=L && x<=R && y>=T && y<=B && fits(body,x,y,others) &&
       body.bounds.min.x>=L-1 && body.bounds.max.x<=R+1 && body.bounds.max.y<=B+1 ) return true;
  }
  for(const slot of lanes(body,item.preferred*W,others)) {
    let {x,y}=slot;
    if(fits(body,x,y,others)) return true;
  }
  return false;
}

// Probe just below the hull. Side contact alone cannot support a drawing.
function supported(body) {
  const fixed=world.bodies.filter(b=>b!==body && b.isStatic);
  const p={...body.position};
  Body.setPosition(body,{x:p.x,y:p.y+3});
  const contact=Matter.Query.collides(body,fixed).some(hit=>
    (hit.bodyA===body ? -hit.normal.y : hit.normal.y)>.14);
  Body.setPosition(body,p);
  return contact;
}

function resumeUnsupported() {
  let changed=false;
  const stack=[...items.values()].sort((a,b)=>b.body.position.y-a.body.position.y);
  for(const item of stack) {
    const {body,img}=item;
    if(!body.isStatic || supported(body)) continue;
    Body.setStatic(body,false);
    Matter.Sleeping.set(body,false);
    delete img.dataset.settled;
    item.hit=true;
    item.contact=item.age;
    item.end=body.position.x/W;
    item.still=0;
    changed=true;
  }
  if(changed && !running) {
    running=true;
    last=performance.now(); carry=1000/60;
    requestAnimationFrame(tick);
  }
}

function freeze(item) {
  const {body,id}=item;
  const {x,y}=body.position;
  Body.setStatic(body,true);
  item.img.dataset.settled='true';
  if (!item.preview) {
    try { localStorage.setItem('misty-pose-'+id,JSON.stringify([x/W,y/H,body.angle])); } catch {}
  }
}

// Only restored history may be placed directly. A live drawing stays at contact.
let lastEntry=-W;
function admit() {
  while(waiting.length && !waiting[0].img.isConnected) waiting.shift();
  if(!waiting.length || isFogging() || entryDelay>0) return;
  const item=waiting[0];
  const {body,img}=item;
  const others=[...items.keys()];
  if (!others.length && !item.animate) img.style.opacity=c.opacity;
  const moving=others.some(b=>!b.isStatic);
  if (!item.animate && restore(item,item.pose,others) && supported(body)) {
    freeze(item);
  } else {
    Body.setAngle(body,item.angle);
    const slot=lanes(body,item.preferred*W,others,true)[0];
    if(!slot) {
      // A full inlet can stay blocked by a moving pile. Fade its settled base.
      item.blocked=(item.blocked||0)+1;
      if(!moving || (item.blocked>=40 && others.some(b=>b.isStatic))) {
        item.blocked=0;
        refog();
      }
      return;
    }
    lastEntry=slot.x;
    item.start=slot.x/W;
    item.end=slot.x/W;
    if(vessel) {
      const lower=others.filter(b=>b.position.y>760);
      const left=lower.filter(b=>b.position.x<450).length;
      item.end=left*2<=lower.length ? .23+.1*item.preferred : .48+.13*item.preferred;
    }
    item.entering=!!vessel;
    body.collisionFilter.mask=vessel ? 1 : 0xffffffff;
    item.age=0;
    item.hit=false;
    item.animate=true;
    img.style.opacity=0;
    Body.setVelocity(body,{x:0,y:0});
    Body.setAngularVelocity(body,0);
    Matter.Sleeping.set(body,false);
    Body.setPosition(body,{x:item.start*W,y:vessel ? -size*.53 : slot.entry});
  }
  waiting.shift();
  if(item.returning) entryDelay=Math.ceil(c.carryInterval*60/1000);
  items.set(body,item);
  Composite.add(world,body);
  draw(item);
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
  if(entryDelay>0) entryDelay--;
  for (const [body,item] of items) {
    if (!item.img.isConnected) {
      Composite.remove(world,body);
      items.delete(body);
      continue;
    }
    if (body.isStatic) continue;
    item.age++;
    if(item.entering && body.position.y>size*.7 && profile(body.vertices)(0,0,6)) {
      body.collisionFilter.mask=0xffffffff;
      item.entering=false;
    }
    if (!item.hit) {
      const t=Math.min(1,item.age/item.frames);
      const wave=Math.sin(item.phase+t*3*Math.PI);
      const progress=vessel ? clamp((body.position.y-665)/315,0,1) : t;
      const travel=progress*progress*(3-2*progress);
      const x=W*(item.start+(item.end-item.start)*travel+
        Math.min(c.drift/100,size*.12/W)*wave*Math.sin(Math.PI*t));
      const margin=Math.min(size*.4,(R-L)/2);
      const target=clamp(x,L+margin,R-margin);
      const speed=(vessel ? H*.78 : B-H*c.entry.y/100)/item.frames;
      Body.setVelocity(body,{x:clamp((target-body.position.x)*.12,-6,6),
        y:speed*(1+.24*Math.cos(t*4*Math.PI))-engine.gravity.y*.278});
      Body.setAngularVelocity(body,(item.angle+c.rotation*rad*wave-body.angle)*.1);
      item.img.style.opacity=c.opacity*Math.min(1,t*6);
    } else {
      const elapsed=item.age-item.contact;
      // Keep rolling toward open space after a collision.
      if(vessel && body.position.y>730 && body.position.y<1120 && !body.isSleeping && elapsed<180) {
        const vx=clamp((item.end*W-body.position.x)*.016,-3,3);
        Body.setVelocity(body,{x:body.velocity.x*.9+vx*.1,y:body.velocity.y});
      }
      item.img.style.opacity=c.opacity*Math.min(1,item.age/item.frames*6);
      const slow=body.isSleeping || (body.speed<.11 && body.angularSpeed<.004);
      item.still=slow ? (item.still||0)+1 : 0;
      if(item.still>=20) {
        item.still=0;
        const rests=supported(body);
        if(rests) {
          freeze(item);
        } else {
          Matter.Sleeping.set(body,false);
          const dir=body.position.x<500 ? 1 : -1;
          Body.setVelocity(body,{x:dir,y:1});
          Body.setAngularVelocity(body,dir*.021);
        }
      }
    }
  }
  Engine.update(engine,1000/60);
  if(waiting.length && ++retry%12===0) admit();
}

let last,carry;
function tick(now) {
  carry+=Math.min(80,now-last);
  last=now;
  while (carry>=1000/60) { step(); carry-=1000/60; }
  running=waiting.length>0;
  for (const item of items.values()) {
    draw(item);
    if (!item.body.isStatic) running=true;
  }
  paint(items.values());
  if (running) requestAnimationFrame(tick);
}

export function place(img,id,animate,preview=false,returning=false) {
  const shape=outline(img);
  if (!shape) return;
  const random=i=>parseInt(id.replaceAll('-','').slice(i,i+4),16)/65536;
  const start=(c.entry.x+c.entry.width*random(8))/100;
  const angle=(random(20)*2-1)*c.tilt*rad;
  const phase=random(24)*Math.PI*2;
  const preferred=clamp(start,L/W,R/W);
  const body=Bodies.fromVertices(0,0,[shape.hull],{
    restitution:c.bounce, friction:c.friction, frictionAir:.025, sleepThreshold:50,slop:.01
  });
  Body.setAngle(body,angle);
  const item={body,img,id,preview,returning,centre:shape.centre,preferred,angle,phase,animate,
    age:0,frames:60*c.seconds*(.85+.3*random(16)),spin:random(28)<.5?-1:1};
  Object.assign(img.style,{top:0,left:0,width:c.size+'vmin',height:c.size+'vmin',opacity:animate?0:c.opacity});
  document.body.append(img);
  if (!animate) {
    try { item.pose=JSON.parse(localStorage.getItem('misty-pose-'+id)); } catch {}
  }
  waiting.push(item);
  if(waiting.length===1) admit();
  if (!running) {
    running=true;
    last=performance.now(); carry=1000/60;
    requestAnimationFrame(tick);
  }
}
