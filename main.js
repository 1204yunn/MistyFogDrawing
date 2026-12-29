import * as THREE from './vendor/three/three.module.min.js';
import { SlidingWater } from './water.js';
import { CondensationRegions } from './condensation.js';
import { GlassWiping } from './wiping.js';
import { ArtworkResult } from './artwork-result.js?v=blue29';
import { DrawingStats } from './drawing-stats.js';
import { createGlassIntro, makeIntroBackdrop } from './glass-intro.js?v=cloud23';
import { playGoPop, toggleMusic, musicMuted } from './audio.js?v=blue29';

// Fixed V2 settings shared by shader uniforms and CPU simulations.
// slideRatio is a fraction: 20% = 0.2.
export const parameters = Object.freeze({ density: 0.5, size: 0.65, refraction: 1, fog: 0.8, slideRatio: 0.2, speed: 2, tailLength: 0.85, streakStrength: 2,
  regionCount: 4, regionIntensity: 0.5, regionSize: 1.4, microDensity: 0.8, regionBlur: 1,
  wipeStrength: 0.5, wipeRange: 1, refogSpeed: 1 });
if (!document.getElementById('cloud-scene') || !document.getElementById('coverage-bar')) {
  const url = new URL(location.href);
  if (url.searchParams.get('v') !== 'cloud24') {
    url.searchParams.set('v', 'cloud24');
    location.replace(url.href);
  }
  throw new Error('Incompatible opening markup');
}
const status = document.querySelector('#status');
const host = document.querySelector('#experiment');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const paused = reducedMotion;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
} catch (error) {
  status.textContent = '此裝置無法啟動 WebGL，請使用支援 WebGL 的瀏覽器並啟用硬體加速。';
  throw error;
}
host.appendChild(renderer.domElement);
renderer.domElement.setAttribute('aria-label', '透明水滴在霧藍玻璃上緩緩凝結');

const vertexShader = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const fragmentShader = /* glsl */`
precision highp float;
#ifndef PERF_WATER
#define PERF_WATER 1
#endif
#ifndef PERF_LIGHT
#define PERF_LIGHT 1
#endif
#ifndef PERF_MOTION
#define PERF_MOTION 1
#endif
#ifndef PERF_FOG
#define PERF_FOG 1
#endif
#ifndef PERF_WIPE
#define PERF_WIPE 1
#endif
#ifndef PERF_BLUR
#define PERF_BLUR 1
#endif
varying vec2 vUv;
uniform vec2 uResolution;
uniform sampler2D uBackground, uWater, uTracks;
uniform sampler2D uDropCache, uFineCache;
uniform vec2 uWaterTexel;
uniform float uStreakStrength;
uniform float uSeed, uDensity, uSize, uRefraction, uFog;
uniform vec2 uPointer;
uniform float uTouch;
uniform sampler2D uCondensation;
uniform sampler2D uWipe;
uniform bool uHasWipe;
uniform vec4 uResultBounds;
uniform sampler2D uResultTrace;
uniform float uMicroDensity, uRegionBlur;
uniform vec2 uPaneScale;
uniform float uFogGrowth;
uniform float uSessionFog;

vec2 wipeShift(vec2 uv) {
#if PERF_WIPE
  if (!uHasWipe) return vec2(0.0);
  vec4 field = texture2D(uWipe,clamp(uv,0.0,1.0));
  return (field.rg*2.0-1.0)*vec2(1.0,-1.0)*field.a*.009;
#else
  return vec2(0.0);
#endif
}

vec2 hash22(vec2 p) {
  // Integer-valued arithmetic below 2^24: identical layout on CPU and GPU.
  vec2 n = mod(floor(p), 2039.0);
  float a = mod(n.x*127.0+n.y*311.0+uSeed*17.0,2039.0);
  float b = mod(a*a+a*13.0+73.0,2039.0);
  return vec2(b,mod(b*b+b*19.0+199.0,2039.0))/2039.0;
}
float hash12(vec2 p) { return hash22(p).x; }

// Dense stationary condensation; moving bodies are simulated independently.
vec4 drops(vec2 p, float scale, float layer) {
  vec2 grid = p * scale;
  vec2 cell = floor(grid);
  vec2 local = fract(grid);
  vec4 result = vec4(0.0);
  float aa = max(.018, scale / uResolution.y * 2.0 / (uSize * .12));
  float contourLimit = (1.0+aa)*1.07;
  float reach = contourLimit*uSize*.30/.91;
#ifndef WATER_CACHE_PASS
  reach += uHasWipe ? .01273*scale : 0.0;
#endif
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 cellDistance = local-offset-clamp(local-offset,.18,.82);
      if (dot(cellDistance,cellDistance) > reach*reach) continue;
      vec2 id = cell + offset;
      vec2 rnd = hash22(id + layer * 31.7);
      if (layer < 10.0 && rnd.x > uDensity*.62) continue;
      vec2 center = offset + .18 + .64 * hash22(id + 91.3 + layer);
      if (length(local-center) > reach) continue;
      vec2 centerUv = (cell+center)/scale / vec2(uResolution.x/uResolution.y,1.0);
#ifndef WATER_CACHE_PASS
      center += wipeShift(centerUv)*vec2(uResolution.x/uResolution.y,1.0)*scale;
#endif
      vec2 q = (local - center) / (uSize * (.065 + .235 * pow(rnd.y, 1.7)));
      q.x *= 1.0 + rnd.x * .28;
      q.y *= .91 + rnd.y * .18;
      float qLength = length(q);
      if (qLength > contourLimit) continue;
      vec3 distribution = texture2D(uCondensation,clamp(centerUv,0.0,1.0)).rgb;
      float presence = layer > 10.0 ? distribution.g*1.20 :
        uDensity*.62*(layer<3.0 ? .55+.45*(distribution.b-.35)/.65 : distribution.b);
      if (rnd.x > presence) continue;
      float angle = atan(q.y, q.x);
      float contour = 1.0 + .045*sin(angle*3.0+rnd.x*22.0)
                           + .025*sin(angle*5.0+rnd.y*19.0);
      float d = qLength / contour;
      float mask = 1.0-smoothstep(1.0-aa, 1.0+aa, d);
#if PERF_MOTION && !defined(WATER_CACHE_PASS)
      float cleared = texture2D(uTracks,clamp(centerUv,0.0,1.0)).r;
      mask *= 1.0-smoothstep(.12,.45,cleared);
#endif
      float height = sqrt(max(0.0, 1.0 - min(d*d, 1.0)));
      vec2 normal = q * (.3 + .7 * pow(clamp(d,0.0,1.0), 2.0));
      if (mask > result.z) result = vec4(normal, mask, height);
    }
  }
  return result;
}
// Subpixel beads use isolated, jittered cells instead of extra neighbor loops.
vec4 microDrops(vec2 p, float scale, float layer, float moisture) {
#ifndef WATER_CACHE_PASS
  p -= wipeShift(p/vec2(uResolution.x/uResolution.y,1.0))*vec2(uResolution.x/uResolution.y,1.0);
#endif
  vec2 grid = p*scale;
  vec2 rnd = hash22(floor(grid)+layer);
  vec2 center = .32+.36*hash22(floor(grid)+layer+19.0);
  vec2 q = (fract(grid)-center)/(.055+.12*rnd.y);
  q.x = q.x*mix(.76,1.35,rnd.x) + q.y*(rnd.y-.5)*.33;
  q.y *= mix(.83,1.18,rnd.y);
  float d = length(q);
  float aa = clamp(scale/uResolution.y*1.8,.06,.85);
  float mask = (1.0-smoothstep(1.0-aa,1.0+aa,d))
    * step(rnd.x,min(.75,moisture*uMicroDensity*1.24));
  return vec4(q*.65,mask*.65,sqrt(max(0.0,1.0-min(d*d,1.0))));
}
vec3 background(vec2 uv) {
  vec2 pane = (uv-.5)/uPaneScale+.5;
  return texture2D(uBackground,pane).rgb;
}

float introNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash12(cell),hash12(cell+vec2(1,0)),f.x),
    mix(hash12(cell+vec2(0,1)),hash12(cell+vec2(1,1)),f.x),f.y);
}

// XY are the local lens normal, Z the droplet edge coverage.
vec3 glassBead(vec2 p, float density, float salt, float cutoff) {
  vec2 field = p*density;
  vec2 id = floor(field)+salt;
  vec2 offset = hash22(id);
  float seed = hash12(id+vec2(31.8,53.6));
  vec2 d = (fract(field)-.5-(offset-.5)*.42) *
    vec2(1.0,mix(.65,1.26,offset.y));
  float radius = mix(.075,.265,offset.x*offset.x);
  vec2 n = d/radius;
  float mask = (1.0-smoothstep(.72,1.10,length(n))) * step(cutoff,seed);
  return vec3(clamp(n,-1.0,1.0)*mask,mask);
}

float cornerCondensation(vec2 uv) {
  // UV points upward, so low y is the bottom of the glass.
  vec2 fromCenter = (uv-vec2(.88,.13))/vec2(.15,.16);
  return 1.0-smoothstep(.18,1.0,length(fromCenter));
}

vec3 fineCondensation(vec2 p, float cluster) {
  return glassBead(p,104.0,57.3,mix(.80,.17,cluster))
    + glassBead(p,218.0,121.0,mix(.77,.24,cluster))*.54;
}

vec4 stationaryDrop(vec2 p, vec2 moisture) {
  vec4 drop = drops(p,8.0,1.0);
  if (drop.z <= .1) drop = drops(p,20.0,5.0);
  if (drop.z < .1 && moisture.r > .008) {
    vec4 medium = drops(p,34.0,13.0);
    vec4 micro = microDrops(p,78.0,23.0,moisture.g);
    vec4 fine = microDrops(p,137.0,47.0,moisture.g);
    if (fine.z > micro.z) micro = fine;
    drop = medium.z > micro.z ? medium : micro;
  }
  return drop;
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / uResolution.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
#ifdef WATER_CACHE_PASS
  #if WATER_CACHE_PASS == 1
    vec4 drop = stationaryDrop(p,texture2D(uCondensation,uv).rg);
    gl_FragColor = vec4(drop.xy*.15+.5,drop.zw);
  #else
    vec3 beads = fineCondensation(p,cornerCondensation(uv));
    gl_FragColor = vec4(beads.xy*.30+.5,beads.z/1.54,1.0);
  #endif
  return;
#else
  vec2 moisture = vec2(0.0);
#if PERF_WATER || PERF_FOG
  moisture = texture2D(uCondensation,uv).rg;
#endif
  vec2 tracks = vec2(0.0);
  float mask = 0.0;
#if PERF_WATER
#if PERF_MOTION
  tracks = texture2D(uTracks,uv).rg;
  float swept = tracks.r;
  moisture *= 1.0-smoothstep(.12,.6,swept)*.85;
#endif
#ifdef USE_WATER_CACHE
  vec2 dropUv = clamp(uv-wipeShift(uv),0.0,1.0);
  vec4 drop = texture2D(uDropCache,dropUv);
  drop.xy = (drop.xy-.5)/.15;
  drop.z *= 1.0-smoothstep(.12,.45,tracks.r);
#else
  vec4 drop = stationaryDrop(p,moisture);
#endif
#if PERF_MOTION
  float water = texture2D(uWater,uv).r;
  float movingMask = smoothstep(.012,.08,water);
  if (movingMask > .01) {
    vec2 gradient = vec2(
      texture2D(uWater,uv+vec2(uWaterTexel.x,0.0)).r-texture2D(uWater,uv-vec2(uWaterTexel.x,0.0)).r,
      texture2D(uWater,uv+vec2(0.0,uWaterTexel.y)).r-texture2D(uWater,uv-vec2(0.0,uWaterTexel.y)).r
    ) / (2.0*uWaterTexel.y);
    drop = mix(drop,vec4(-gradient*.042,1.0,water),movingMask);
  }
#endif
  vec2 normal = drop.xy;
  mask = drop.z;
  float height = drop.w;
#endif
  vec3 base = background(uv);
  // Match the detection version after the intro.
  float reveal = smoothstep(.24,1.0,uFogGrowth);
  float side = smoothstep(.24,.98,uv.x);
  vec3 glassBlue = vec3(188.,218.,233.)/255.0 * mix(1.02,.95,side);
  vec2 lightDelta = (uv-vec2(.16,.79))*vec2(6.2,4.8);
  glassBlue += vec3(.018,.021,.022)*exp(-dot(lightDelta,lightDelta));
  vec3 fogged = base;
  float clarity = 0.0;
  float mist = 0.0;
#if PERF_WIPE
  float traceRim = 0.0;
  vec4 wipeField = uHasWipe ? texture2D(uWipe,uv) : vec4(0.0);
  if (uResultBounds.z > 0.0) {
    vec2 localUV = (uv-uResultBounds.xy)/uResultBounds.zw;
    if (all(greaterThanEqual(localUV,vec2(0.0))) && all(lessThanEqual(localUV,vec2(1.0)))) {
      // Only alpha removes condensation. Keep the original drawing's colour data untouched.
      float centerAlpha = texture2D(uResultTrace,localUV).a;
      vec2 radius = vec2(1.55)/(uResolution*uResultBounds.zw);
      float nearAlpha = .25*(texture2D(uResultTrace,localUV+vec2(radius.x,0.0)).a
        + texture2D(uResultTrace,localUV-vec2(radius.x,0.0)).a
        + texture2D(uResultTrace,localUV+vec2(0.0,radius.y)).a
        + texture2D(uResultTrace,localUV-vec2(0.0,radius.y)).a);
      traceRim = smoothstep(.025,.23,nearAlpha)*(1.0-smoothstep(.15,.85,centerAlpha));
      wipeField = vec4(.5,.5,0.0,mix(centerAlpha,nearAlpha,.25));
    }
  }
  clarity = smoothstep(.013,.48,wipeField.a);
#endif
  const vec3 luminanceWeights = vec3(.2126,.7152,.0722);
#if PERF_FOG
  float grain = hash12(gl_FragCoord.xy * .17) - .5;
  mist = introNoise(p*5.6+8.0)*.72 + introNoise(p*22.0)*.28;
  float filmDensity = mix(.77,.55+mist*.62+moisture.r*.54,uFogGrowth);
  float filmAmount = uFog*mix(.48,.67,uFogGrowth)*filmDensity*uSessionFog;
#if PERF_BLUR
  vec2 blurStep = vec2(.056/aspect,.056)*uRegionBlur*mix(.67,1.0,uFogGrowth);
  vec3 diffuse = base*.30 + (background(uv+blurStep) + background(uv-blurStep)
    + background(uv+vec2(blurStep.x,-blurStep.y)) + background(uv+vec2(-blurStep.x,blurStep.y)))*.175;
#else
  vec3 diffuse = base;
#endif
  diffuse = mix(diffuse,vec3(dot(diffuse,luminanceWeights)),.32);
  vec3 fogTint = mix(vec3(.94,.95,.94),vec3(.98,.985,.975),mix(.22,mist*.54,uFogGrowth));
  vec3 film = mix(diffuse,fogTint,.43);
  film = mix(film,vec3(dot(film,luminanceWeights)),.12*uFogGrowth);
  fogged = mix(base,film,filmAmount);
  vec3 ice = mix(vec3(195.,225.,239.),vec3(180.,212.,229.),side)/255.0;
  vec3 frostedBlue = mix(glassBlue,ice,smoothstep(.015,.31,filmAmount));
  // Fade the original clear blue pane into the current palette as fog builds.
  float coolingPhase = clamp((uSessionFog-.32)/.68,0.0,1.0);
  float depthTint = clamp(.23*uv.x+.77*(1.0-uv.y),0.0,1.0);
  vec3 coldPane = mix(vec3(.37,.68,.83),vec3(.16,.41,.60),depthTint);
  float condensed = smoothstep(0.0,1.0,coolingPhase+
    (mist-.5)*1.8*coolingPhase*(1.0-coolingPhase));
  frostedBlue = mix(coldPane,frostedBlue,condensed);
  fogged = mix(fogged,frostedBlue,reveal*.93);
  fogged += grain*(.012+filmAmount*.032);
  if (uFogGrowth > 0.0 && uFogGrowth < 1.0) {
    float firstFront = uv.x + .22*uv.y + .35*mist;
    float secondFront = 1.0 - uv.x + .24*uv.y + .31*mist;
    float firstVeil = smoothstep(uFogGrowth*2.6-.2,uFogGrowth*2.6+.07,firstFront);
    float secondVeil = smoothstep(uFogGrowth*2.1-.33,uFogGrowth*2.1-.1,secondFront);
    float veils = smoothstep(0.0,.10,uFogGrowth)*(.31*firstVeil+.26*secondVeil);
    fogged = mix(fogged,mix(diffuse,vec3(.98,.985,.977),.65),veils);
  }
#endif
#if PERF_WATER && PERF_MOTION
  // Support strength 2 while keeping blend weights bounded.
  float wet = clamp(tracks.g * uStreakStrength,0.0,1.0);
  fogged = mix(fogged, mix(base,vec3(.60,.74,.78),.28), wet*.52);
  // Thin residual water bends the background only slightly, without white stripes.
  if (wet > .005) fogged = mix(fogged,background(uv+vec2(wet*.002/aspect,0.0)),wet*.15);
#endif
#if PERF_WIPE
  float dampEdge = 0.0;
  if (clarity > 0.0) {
    vec3 clearLight = vec3(172.,205.,222.)/255.0 * mix(1.02,.92,smoothstep(.24,.98,uv.x));
    dampEdge = smoothstep(.05,.31,clarity)*(1.0-smoothstep(.52,.97,clarity));
    fogged = mix(fogged,clearLight,.85*clarity*(1.0-dampEdge*(.14+.21*mist)));
#if PERF_WATER && PERF_MOTION && defined(USE_WATER_CACHE)
    // The persistent wipe field already contains the position and direction of the wet rim.
    fogged = mix(fogged,background(uv-wipeShift(uv)*.42),dampEdge*.14);
#endif
  }
#endif
  vec2 edgeFade = smoothstep(vec2(.36),vec2(.97),abs(uv*2.0-1.0));
  float surroundShade = (1.0-(1.0-edgeFade.x)*(1.0-edgeFade.y))
    *.39*uFogGrowth*(1.0-.35*clarity);
  const vec3 surroundTint = vec3(.69,.84,.91);
  fogged = mix(fogged,surroundTint,surroundShade);
  vec3 color = fogged;
#if PERF_WATER
  if (mask > 0.0) {
  vec2 bend = normal * vec2(1.0/aspect,1.0) * .082 * uRefraction;
  vec3 refracted = background(uv + bend);
  // A blue-gray tint defines the lens against the pale film.
  refracted = mix(mix(refracted,surroundTint,surroundShade),vec3(.59,.75,.81),.08);
  float edge = pow(clamp(1.0-height,0.0,1.0),2.0);
  float shadow = smoothstep(.05,.76,dot(normal,normalize(vec2(.55,-.8))));
  refracted *= 1.0-edge*(.045+.44*shadow);
#if PERF_LIGHT
  // A broad softbox reflection with a small, crisp upper-left glint.
  float glint = exp(-dot(normal-vec2(-.39,.48),normal-vec2(-.39,.48))*95.0);
  float softLight = exp(-dot(normal-vec2(-.3,.5),normal-vec2(-.3,.5))*12.0);
  float litRim = edge*smoothstep(.16,.77,dot(normal,vec2(-.60,.80)));
  refracted = mix(refracted,vec3(.995,1.0,1.0),clamp(glint*.88+softLight*.28+litRim*.72,0.0,1.0));
#endif
  float opacity = .84 + .13 * hash12(floor(p*91.0));
  // Soften bead refraction along the cleared stroke so background details show through.
  color = mix(fogged, refracted, mask*opacity*mix(1.0,.16,clarity)*mix(.58,.88,uFogGrowth));
  }
  float cluster = cornerCondensation(uv);
#ifdef USE_WATER_CACHE
  vec3 fineSample = texture2D(uFineCache,uv).rgb;
  vec3 beads = vec3((fineSample.xy-.5)/.30,fineSample.z*1.54);
#else
  vec3 beads = fineCondensation(p,cluster);
#endif
  if (beads.z > 0.0) {
  float beadShadow = smoothstep(.25,.58,dot(beads.xy,vec2(.57,-.82)));
  vec3 beadRefraction = mix(background(uv+beads.xy*vec2(.003/aspect,.004)),surroundTint,surroundShade);
  float localMoisture = max(smoothstep(.025,.27,moisture.r),cluster*uFogGrowth);
  float beadVisibility = (1.0-clarity)*(.55+.45*localMoisture);
  color = mix(color,beadRefraction,min(beads.z,1.0)*.36*beadVisibility);
#if PERF_LIGHT
  float beadGlint = smoothstep(.20,.56,dot(beads.xy,vec2(-.57,.82)));
  color += (1.0-color)*beadGlint*.64*beadVisibility;
#endif
  color = mix(color,vec3(.43,.61,.68),beadShadow*.35*beadVisibility);
  }
#endif
#if PERF_WIPE
  // The mask's soft shoulder and existing mist break up the wet reflection.
  dampEdge = max(dampEdge,traceRim);
  color = mix(color,vec3(.98,.995,1.0),dampEdge*mix(.52,.72,mist));
#endif
#if PERF_WIPE && PERF_WATER
  if (dampEdge > .01) {
    vec2 displaced = p+(wipeField.rg*2.0-1.0)*vec2(1.0,-1.0)*wipeField.a*.016;
    float pooling = dampEdge*smoothstep(.30,.66,introNoise(displaced*69.0));
    vec3 rimBead = glassBead(displaced*vec2(1.0,.83),121.0,93.0,.54);
    vec2 lens = rimBead.xy;
    float shade = smoothstep(.10,.66,dot(lens,vec2(.55,-.80)));
    vec3 lensColor = background(uv+lens*vec2(.007/aspect,.009));
    lensColor = mix(lensColor,vec3(.63,.74,.74),shade*.34);
#if PERF_LIGHT
    float shine = smoothstep(.19,.68,dot(lens,vec2(-.57,.82)));
    lensColor += (1.0-lensColor)*shine*.65;
#endif
    color = mix(color,lensColor,pooling*min(rimBead.z,1.0)*.86);
    color += (1.0-color)*pooling*.12;
  }
#endif
#if PERF_LIGHT
  vec2 pointerDelta = (uv-uPointer)*vec2(aspect,1.0);
  color += (1.0-color)*exp(-dot(pointerDelta,pointerDelta)*70.0)*uTouch*.22;
#endif
  float vignette = smoothstep(.2,.9,length((uv-.5)*vec2(.8,1.0)));
  color = mix(color,vec3(.86,.94,.97),vignette*.22*(1.0-clarity)*(1.0-mask));
  gl_FragColor = vec4(color,1.0);
#endif
}
`;

const backgroundTexture = new THREE.CanvasTexture(makeIntroBackdrop());
backgroundTexture.colorSpace = THREE.NoColorSpace;
backgroundTexture.minFilter = backgroundTexture.magFilter = THREE.LinearFilter;
backgroundTexture.generateMipmaps = false;
const uniforms = {
  uResolution: { value: new THREE.Vector2() }, uBackground: { value: backgroundTexture },
  uSeed: { value: Math.floor(Math.random()*2000) },
  uHasWipe: { value: false },
  uResultBounds: { value: new THREE.Vector4(0,0,0,0) },
  uResultTrace: { value: null },
  uPointer: { value: new THREE.Vector2(-2,-2) }, uTouch: { value: 0 },
  uPaneScale: { value: new THREE.Vector2(1,1) }, uFogGrowth: { value: 0 }, uSessionFog: { value: 1 },
};
const condensation = new CondensationRegions(parameters,uniforms.uSeed.value);
condensation.update(innerWidth/innerHeight);
const slidingWater = new SlidingWater(parameters, uniforms.uSeed.value,condensation);
const wiping = new GlassWiping(parameters);
for (const [name,canvas] of [['uWater',slidingWater.bodyCanvas],['uTracks',slidingWater.trackCanvas],['uCondensation',condensation.canvas],['uWipe',wiping.canvas]]) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.userData.fieldSize = `${canvas.width}/${canvas.height}`;
  uniforms[name] = { value: texture };
}
uniforms.uWaterTexel = { value: new THREE.Vector2() };
for (const key of ['density', 'size', 'refraction', 'fog', 'streakStrength', 'microDensity', 'regionBlur']) {
  uniforms[`u${key[0].toUpperCase()}${key.slice(1)}`] = { value: parameters[key] };
}
const shaderOptions = { uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false };
const material = new THREE.ShaderMaterial({ ...shaderOptions, defines: { USE_WATER_CACHE: 1 } });
const waterCache = ['uDropCache', 'uFineCache'].map((key, index) => {
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  uniforms[key] = { value: target.texture };
  return { target, shader: new THREE.ShaderMaterial({ ...shaderOptions, defines: { WATER_CACHE_PASS: index + 1 } }) };
});
let waterCacheDirty = true;
let perf;
let perfRedraw = false;
const skippedMapResizes = new Set();
const scene = new THREE.Scene();
const paneMesh = new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
scene.add(paneMesh);
const camera = new THREE.Camera();
let failed = false;
renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
  failed = true;
  console.error('Shader compilation failed', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment));
  status.hidden = false; status.textContent = 'Shader 編譯失敗，請更新瀏覽器，或查看開發者工具 Console。';
};

const viewport = { width: 0, height: 0, ratio: 0 };
let resizePending = false;
function resize() {
  // Cap both DPR and total fill rate, especially on high-DPR mobile screens.
  const bounds = host.getBoundingClientRect();
  const width = Math.max(1,Math.round(bounds.width)), height = Math.max(1,Math.round(bounds.height));
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1800000/(width*height)));
  if (width===viewport.width && height===viewport.height && ratio===viewport.ratio) return;
  Object.assign(viewport,{width,height,ratio});
  renderer.setPixelRatio(ratio);
  renderer.setSize(width,height,false);
  renderer.getDrawingBufferSize(uniforms.uResolution.value);
  waterCacheDirty = true;
  if (perf?.effects.water !== false) {
    slidingWater.resize(width/height);
    skippedMapResizes.delete('water');
  } else skippedMapResizes.add('water');
  if (perf?.effects.wipe !== false) {
    wiping.resize(width/height);
    skippedMapResizes.delete('wipe');
  } else skippedMapResizes.add('wipe');
  if (perf?.effects.water !== false || perf?.effects.fog) {
    if (condensation.update(width/height)) uniforms.uCondensation.value.needsUpdate = true;
    skippedMapResizes.delete('fog');
  } else skippedMapResizes.add('fog');
  uniforms.uWaterTexel.value.set(1/slidingWater.bodyCanvas.width,1/slidingWater.bodyCanvas.height);
  uniforms.uWater.value.needsUpdate = uniforms.uTracks.value.needsUpdate = true;
  // WebGL allocates immutable texture storage. A resized Canvas needs a new
  // texture rather than uploading changed dimensions into the existing storage.
  for (const name of ['uWater','uTracks','uCondensation','uWipe']) {
    const old = uniforms[name].value, canvas = old.image;
    const size = `${canvas.width}/${canvas.height}`;
    if (old.userData.fieldSize!==size) {
      const texture = new THREE.CanvasTexture(canvas);
      texture.minFilter = texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false; texture.userData.fieldSize = size;
      perf?.watchTexture(texture, name);
      uniforms[name].value = texture; old.dispose();
    } else old.needsUpdate = true;
  }
  return true;
}
const scheduleResize = () => { resizePending = true; };
window.addEventListener('resize', scheduleResize);
window.addEventListener('orientationchange', scheduleResize);
document.addEventListener('fullscreenchange', scheduleResize);
window.visualViewport?.addEventListener('resize', scheduleResize);
new ResizeObserver(scheduleResize).observe(host);
resize();

const glass = renderer.domElement;
const participation = document.querySelector('#participation');
const menu = document.querySelector('#corner-menu');
const music = menu.querySelector('button');
function updateMusicIcon() {
  music.classList.toggle('muted', musicMuted);
  music.setAttribute('aria-label', musicMuted ? '開啟音樂' : '關閉音樂');
}
updateMusicIcon();
music.addEventListener('click', () => {
  toggleMusic();
  updateMusicIcon();
});
menu.querySelector('a').href = location.href.split('#')[0];
document.addEventListener('pointerdown', event => {
  if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.open) {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});

// Capture before a button disables itself or closes its dialog.
document.addEventListener('click', event => {
  const button = event.target.closest?.('button');
  if (!button || button.matches(':disabled') || button.closest('[inert]')) return;
  void playGoPop().catch(error => console.warn('Button sound unavailable', error));
}, true);
const participationForm = document.querySelector('#participation-form');
const consent = document.querySelector('#participation-consent');
const startButton = document.querySelector('#participation-start');
const replay = document.querySelector('#experience-replay');
const clockDisplay = document.querySelector('#experience-clock');
const countdownDisplay = document.querySelector('#preparation-countdown');
let countdownAnimation;
const summary = document.querySelector('#drawing-summary');
const coverageBar = document.querySelector('#coverage-bar');
const repeatBar = document.querySelector('#repeat-bar');
// The result snapshots the live mask before its 20-second retention expires.
const artwork = new ArtworkResult({ mask: wiping.canvas });
const countdownMs = 3000;
const drawingMs = 3000;
const intro = createGlassIntro(reducedMotion);
let stats;
let phase = 'intro';
let timer;
let pointerId = null;
let pointerRect;

function endStroke() {
  stats?.endStroke();
  if (pointerId === null) return;
  const id = pointerId;
  pointerId = null;
  if (glass.hasPointerCapture(id)) glass.releasePointerCapture(id);
}

// The exported PNG is also a read-only mask for the live glass behind the card.
function alignResultGlass() {
  if (!uniforms.uResultTrace.value) return;
  const box = artwork.thumbnail.getBoundingClientRect();
  const screen = glass.getBoundingClientRect();
  const scale = Math.min(box.width/artwork.thumbnail.width,box.height/artwork.thumbnail.height);
  const w = artwork.thumbnail.width*scale, h = artwork.thumbnail.height*scale;
  uniforms.uResultBounds.value.set(
    (box.left-screen.left+(box.width-w)/2)/screen.width,
    (screen.bottom-box.bottom+(box.height-h)/2)/screen.height,
    w/screen.width,h/screen.height);
  perfRedraw = true;
}
new ResizeObserver(alignResultGlass).observe(artwork.preview);
artwork.panel.addEventListener('scroll',alignResultGlass);
artwork.panel.addEventListener('animationend',alignResultGlass);
window.addEventListener('resize',alignResultGlass);

// A tapered screen print crossing the edge of the paper.
const dots = document.querySelector('#mist-dots');
for (let y = -9; y <= 9; y++) {
  for (let x = -11; x <= 11; x++) {
    const weight = 1 - Math.hypot(x / 11, y / 9);
    if (weight <= 0) continue;
    const dot = document.createElementNS(dots.namespaceURI, 'circle');
    dot.setAttribute('cx', 306 + x * 6);
    dot.setAttribute('cy', 245 + y * 6);
    dot.setAttribute('r', 2.1 * weight);
    dot.setAttribute('opacity', Math.min(1, weight * 3));
    dots.append(dot);
  }
}

let roundNumber = 0;
function reportStats() {
  document.querySelector('#artwork-title span').textContent = '#' + String(++roundNumber).padStart(2, '0');
  const result = stats.summary();
  const seconds = ms => (ms / 1000).toFixed(2);
  const values = [
    [(result.coverage * 100).toFixed(2), '/%'],
    [(result.repeatRatio * 100).toFixed(2), '/%'],
    [seconds(result.firstStrokeMs ?? 0), '/s'],
    [result.strokeCount, '/次'],
    [seconds(result.drawingMs), '/s'],
    [seconds(result.pauseMs), '/s'],
  ];
  summary.querySelectorAll('dd').forEach((value, index) => {
    const unit = document.createElement('small');
    unit.textContent = values[index][1];
    value.replaceChildren(String(values[index][0]), unit);
  });
  coverageBar.style.setProperty('--fill', `${result.coverage * 100}%`);
  repeatBar.style.setProperty('--fill', `${result.repeatRatio * 100}%`);
  artwork.show(result.strokeCount > 0 && (!perf || wiping.active));
  if (!artwork.preview.hidden && perf?.effects.wipe !== false) {
    const trace = new THREE.CanvasTexture(artwork.thumbnail);
    trace.minFilter = trace.magFilter = THREE.LinearFilter;
    trace.generateMipmaps = false;
    uniforms.uResultTrace.value = trace;
    alignResultGlass();
    artwork.preview.classList.add('glass-active');
  }
}

function updateSession() {
  clearTimeout(timer);
  const now = performance.now();
  if (now >= stats.end) {
    phase = 'result';
    perfRedraw = true;
    endStroke();
    clockDisplay.hidden = true;
    replay.hidden = false;
    reportStats();
    return;
  }
  const waiting = now < stats.start;
  phase = waiting ? 'countdown' : 'drawing';
  const remaining = (waiting ? stats.start : stats.end) - now;
  const seconds = Math.ceil(remaining / 1000);
  clockDisplay.hidden = waiting;
  countdownDisplay.hidden = !waiting;
  if (waiting && countdownDisplay.dataset.display !== String(seconds)) {
    countdownDisplay.dataset.display = seconds;
    countdownDisplay.setAttribute('aria-label', '準備倒數 ' + seconds + ' 秒');
    countdownAnimation?.cancel();
    if (!reducedMotion) {
      countdownAnimation = countdownDisplay.animate([
        { opacity: 0, scale: .87 },
        { opacity: 1, scale: 1, offset: .23 },
        { opacity: .94, scale: 1.035, offset: .72 },
        { opacity: 0, scale: 1.10 },
      ], { duration: 1000, fill: 'both', easing: 'ease-in-out' });
      countdownAnimation.currentTime = seconds * 1000 - remaining;
    }
  }
  if (!waiting) clockDisplay.dataset.display = `剩餘 ${seconds} 秒`;
  if (!waiting) clockDisplay.setAttribute('aria-label', clockDisplay.dataset.display);
  timer = setTimeout(updateSession, remaining - (seconds - 1) * 1000);
}

function resetGlass() {
  wiping.reset();
  slidingWater.clearWipeWater();
  uniforms.uTouch.value = 0;
}

function startSession() {
  clearTimeout(timer);
  endStroke();
  uniforms.uResultBounds.value.set(0,0,0,0);
  uniforms.uResultTrace.value?.dispose();
  uniforms.uResultTrace.value = null;
  artwork.preview.classList.remove('glass-active');
  artwork.reset();
  if (phase !== 'expanding') resetGlass();
  summary.querySelectorAll('dd').forEach(value => { value.textContent = ''; });
  replay.hidden = true;
  countdownDisplay.dataset.display = '';
  const start = performance.now() + countdownMs;
  stats = new DrawingStats(start, start + drawingMs);
  updateSession();
}

consent.checked = false;
consent.addEventListener('change', () => {
  startButton.disabled = !consent.checked;
  void playGoPop().catch(error => console.warn('Consent sound unavailable', error));
});
participationForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (phase !== 'consent' || !consent.checked) return;
  phase = 'expanding';

  startButton.disabled = true;
  consent.disabled = true;
  participation.inert = true;
  resetGlass();
  const expansion = intro.expand();
  if (!reducedMotion) {
    await participation.animate([{ opacity: 1 }, { opacity: 0, scale: 1.06 }], {
      duration: 450, easing: 'ease-in', fill: 'forwards',
    }).finished;
  }
  participation.hidden = true;
  await expansion;
  startSession();
});
replay.addEventListener('click', startSession);

function pointerPoint(event, rect) {
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
  return { x, y, time: event.timeStamp };
}

function paint(from, to) {
  perf?.input(to.time);
  paintGlass(from, to);
  if (perf?.effects.light !== false) {
    uniforms.uPointer.value.set(to.x, 1 - to.y);
    uniforms.uTouch.value = 1;
  }
}

function paintGlass(from, to) {
  if (perf?.effects.wipe === false) return;
  wiping.stroke(from, to);
  if (!paused && motionEnabled()) slidingWater.nudge(from, to, true);
}

glass.addEventListener('pointerdown', event => {
  if (phase === 'countdown' && event.timeStamp >= stats.start) updateSession();
  if (phase !== 'drawing' || failed || pointerId !== null || event.button !== 0 ||
      event.timeStamp < stats.start || event.timeStamp >= stats.end) return;
  pointerRect = glass.getBoundingClientRect();
  const point = pointerPoint(event, pointerRect);
  if (!point) return;
  glass.setPointerCapture(event.pointerId);
  pointerId = event.pointerId;
  stats.begin(point);
});

function movePointer(event) {
  if (event.pointerId !== pointerId) return;
  const samples = event.getCoalescedEvents?.();
  for (const sample of samples?.length ? samples : [event]) {
    const point = pointerPoint(sample, pointerRect);
    if (!point) {
      endStroke();
      return;
    }
    stats.move(point, paint);
  }
}
glass.addEventListener('pointermove', movePointer);
glass.addEventListener('pointerup', event => {
  if (event.pointerId !== pointerId) return;
  movePointer(event);
  endStroke();
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  glass.addEventListener(type, event => { if (event.pointerId === pointerId) endStroke(); });
}
window.addEventListener('blur', endStroke);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) endStroke();
  if (phase === 'countdown' || phase === 'drawing') updateSession();
});

glass.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  failed = true;
  endStroke();
  status.hidden = false;
  status.textContent = '圖形連線暫時中斷，正在等待恢復…';
});
glass.addEventListener('webglcontextrestored', () => {
  failed = false;
  status.hidden = true;
  viewport.width = 0;
  scheduleResize();
});

let previous = performance.now();
let nextFrame = previous;
let lastWipeFrame = -Infinity;
let waterReady = false;
const frameInterval = 1000 / 60;
function motionEnabled() {
  return perf?.effects.water !== false && perf?.effects.motion !== false;
}

function paintWater(frameTime, prioritizeWipe) {
  if (!motionEnabled()) return false;
  const changed = slidingWater.paint(frameTime, prioritizeWipe);
  if (changed) uniforms.uWater.value.needsUpdate = true;
  if (slidingWater.tracksPainted) uniforms.uTracks.value.needsUpdate = true;
  return changed || slidingWater.tracksPainted;
}

function advanceWater(delta, prioritizeWipe) {
  slidingWater.update(paused ? 0 : delta * parameters.speed);
  return paintWater(undefined, prioritizeWipe);
}

function renderGlass() {
  const start = perf ? performance.now() : 0;
  if (waterCacheDirty && perf?.effects.water !== false) {
    const { x, y } = uniforms.uResolution.value;
    // Cache lens geometry in GPU memory. Color and refraction are still evaluated
    // against the current glass lighting, wipe field and moving drops.
    try {
      for (const { target, shader } of waterCache) {
        target.setSize(x, y);
        renderer.setRenderTarget(target);
        paneMesh.material = shader;
        renderer.render(scene, camera);
      }
      waterCacheDirty = false;
    } finally {
      renderer.setRenderTarget(null);
      paneMesh.material = material;
    }
  }
  renderer.render(scene, camera);
  perf?.frame(start, performance.now());
}

function animate(now) {
  requestAnimationFrame(animate);
  if (document.hidden || failed) { previous = nextFrame = now; return; }
  perf?.tick(now, phase);
  let resized = false;
  if (resizePending) {
    resizePending = false;
    if (resize()) {
      resized = true;
      endStroke();
      previous = now;
      nextFrame = now;
    }
  }
  if (now + .25 < nextFrame) {
    // Static presentation can submit a due water map without waiting for the
    // next simulation tick. Keep a single render budget during a gesture.
    if (!paused && uniforms.uFogGrowth.value === 1 && pointerId === null &&
        uniforms.uTouch.value === 0 && now - lastWipeFrame > 50) {
      const frameTime = slidingWater.time + Math.min((now - previous) / 1000, .1) * parameters.speed;
      if (paintWater(frameTime)) renderGlass();
    }
    return;
  }
  // Carry fractional refresh intervals forward, rather than rounding up at each frame.
  nextFrame = now + frameInterval - (now - nextFrame) % frameInterval;
  const delta = Math.min((now - previous) / 1000, .1);
  previous = now;
  const prioritizeWipe = phase === 'drawing' && (wiping.dirty || perf?.pendingInput);
  let waterChanged = waterReady;
  waterReady = false;
  if (!prioritizeWipe && motionEnabled()) waterChanged = advanceWater(delta, false) || waterChanged;
  const touchChanged = uniforms.uTouch.value > 0;
  if (touchChanged) {
    uniforms.uTouch.value *= Math.exp(-delta * 2.5);
    if (uniforms.uTouch.value < .005) uniforms.uTouch.value = 0;
  }
  const wipeChanged = perf?.effects.wipe !== false && wiping.update(delta);
  if (wipeChanged) {
    uniforms.uWipe.value.needsUpdate = true;
    lastWipeFrame = now;
  }
  uniforms.uHasWipe.value = phase !== 'result' && perf?.effects.wipe !== false && wiping.active;
  const fog = intro.update(now, viewport.width, viewport.height, uniforms.uPaneScale.value);
  const fogStart = .32;
  let sessionFog = 1;
  const animateFog = !reducedMotion && perf?.effects.fog !== false;
  if (animateFog && phase === 'expanding') {
    const t = Math.max(0, (fog - .66) / .34);
    sessionFog = 1 - (1 - fogStart) * t * t * (3 - 2 * t);
  } else if (animateFog && phase === 'countdown') {
    const t = Math.min(1, Math.max(0, 1 - (stats.start - now) / countdownMs));
    sessionFog = fogStart + (1 - fogStart) * t * t * (3 - 2 * t);
  }
  if (resized || waterChanged || wipeChanged || touchChanged || fog !== uniforms.uFogGrowth.value ||
      sessionFog !== uniforms.uSessionFog.value ||
      !status.hidden || perfRedraw || perf?.pendingInput) {
    uniforms.uFogGrowth.value = fog;
    uniforms.uSessionFog.value = sessionFog;
    renderGlass();
    perfRedraw = false;
    status.hidden = true;
  }
  // Submit the newest wipe before spending CPU time preparing the next water map.
  if (prioritizeWipe && motionEnabled()) waterReady = advanceWater(delta, true);
}
if (new URLSearchParams(location.search).get('perf') === '1') {
  const { createPerfPanel } = await import('./perf.js');
  perf = createPerfPanel((effect, enabled) => {
    material.defines[`PERF_${effect.toUpperCase()}`] = enabled ? 1 : 0;
    material.needsUpdate = true;
    if (effect === 'blur') document.body.classList.toggle('perf-no-blur', !enabled);
    if (effect === 'light' && !enabled) uniforms.uTouch.value = 0;
    // Restore maps whose resize was skipped while disabled.
    if (enabled && (skippedMapResizes.has(effect) || (effect === 'water' && skippedMapResizes.has('fog')))) {
      viewport.width = 0;
      scheduleResize();
    }
    perfRedraw = true;
  });
  for (const key of ['uBackground', 'uCondensation', 'uWater', 'uTracks', 'uWipe']) {
    perf.watchTexture(uniforms[key].value, key);
  }
}
phase = 'consent';
participation.hidden = false;
requestAnimationFrame(animate);

