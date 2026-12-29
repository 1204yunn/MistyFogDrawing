const trackUrl = new URL('./assets/water_ambient.mp3.mp3', import.meta.url);
const level = .115;
let context, starting, source, ambientGain;
export let musicMuted = false;
try { musicMuted = sessionStorage.getItem('water-muted') === 'true'; } catch {}
export function toggleMusic() {
  musicMuted = !musicMuted;
  try { sessionStorage.setItem('water-muted', String(musicMuted)); } catch {}
  if (!musicMuted) startAmbientAudio();
  if (ambientGain) {
    const volume = ambientGain.gain;
    volume.cancelScheduledValues(context.currentTime);
    volume.setTargetAtTime(musicMuted ? 0 : level, context.currentTime, .02);
  }
}
const activation = new AbortController();

export function makeAmbientLoop(context, decoded) {
  const length = Math.min(decoded.length, Math.round(decoded.sampleRate * 30));
  // This recording fades in for its first few seconds. Loop a steady section.
  const start = Math.min(6 * decoded.sampleRate, decoded.length - length);
  const overlap = Math.min(Math.round(decoded.sampleRate * .85), Math.floor(length / 3));
  const frames = length - overlap;
  const loop = context.createBuffer(decoded.numberOfChannels, frames, decoded.sampleRate);
  for (let channel = 0; channel < loop.numberOfChannels; channel++) {
    const original = decoded.getChannelData(channel);
    const samples = loop.getChannelData(channel);
    samples.set(original.subarray(start, start + frames));
    for (let i = 0; i < overlap; i++) {
      const angle = i / Math.max(1, overlap - 1) * Math.PI / 2;
      samples[i] = original[start + frames + i] * Math.cos(angle) + original[start + i] * Math.sin(angle);
    }
  }
  return loop;
}

function finishActivation() {
  if (source && context.state === 'running') activation.abort();
}

function startAmbientAudio() {
  if (!context) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    context = new AudioContext();
  }
  if (context.state !== 'running') void context.resume().then(finishActivation, () => {});
  if (source || starting) return;
  starting = (async () => {
    const response = await fetch(trackUrl);
    if (!response.ok) throw new Error('Water ambient audio could not be loaded');
    const decoded = await context.decodeAudioData(await response.arrayBuffer());
    const gain = ambientGain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(musicMuted ? 0 : level, context.currentTime + 2);
    gain.connect(context.destination);
    source = context.createBufferSource();
    source.buffer = makeAmbientLoop(context, decoded);
    source.loop = true;
    source.connect(gain);
    source.start();
    finishActivation();
  })().catch(error => console.error('Ambient water audio could not start:', error))
    .finally(() => { starting = null; });
}

for (const type of ['pointerdown', 'pointerup', 'keydown']) {
  document.addEventListener(type, startAmbientAudio, { passive: true, signal: activation.signal });
}
startAmbientAudio();

export async function playGoPop() {
  if (!context || context.state === 'closed') return;
  if (context.state !== 'running') await context.resume();
  const now = context.currentTime;
  for (const [delay, pitch, volume] of [[0, 440, .105], [.085, 660, .065]]) {
    const t = now + delay;
    const bubble = context.createOscillator();
    const envelope = context.createGain();
    bubble.frequency.setValueAtTime(pitch * .68, t);
    bubble.frequency.exponentialRampToValueAtTime(pitch * 1.5, t + .045);
    bubble.frequency.exponentialRampToValueAtTime(pitch * 1.42, t + .14);
    envelope.gain.setValueAtTime(0, t);
    envelope.gain.linearRampToValueAtTime(volume, t + .007);
    envelope.gain.exponentialRampToValueAtTime(.0001, t + .155);
    bubble.connect(envelope).connect(context.destination);
    bubble.start(t);
    bubble.stop(t + .16);
  }
}