import c from './config.js?v=live4';
export function preview(drop, fitTrace) {
  const paths = [
    'M100 171 C-60 64 57 3 100 69 C154 -1 250 77 100 171',
    'M23 97 C15 6 166 -2 175 84 S56 206 27 108 M71 67 l-3 17 M121 63 l2 16 M64 113 Q99 158 142 103',
    'M97 18 L119 75 182 79 132 117 144 179 96 143 44 176 62 114 13 73 79 76 Z',
    'M96 14 C78 54 31 96 49 144 S152 197 158 130 Q162 89 96 14 M70 127 Q70 146 89 151',
    'M15 111 Q-1 68 46 72 C52 9 135 15 141 69 C193 51 205 123 153 119 L29 121 Q17 120 15 111 M59 140 l-14 27 M103 139 l-17 36 M144 140 l-14 28'
  ];
  let index = 0, timer, generation = 0;
  async function show(src) {
    const current = generation;
    const img = new Image();
    img.src = src;
    await img.decode();
    if(src.startsWith('blob:')) await fitTrace(img);
    if (current === generation) drop(img);
  }
  function sample() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.translate(24,24); ctx.scale(2.76,2.76);
    ctx.lineWidth = c.traceWidthPercent ? canvas.width*c.traceWidthPercent/276 : 22;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = ['#51747d','#fff','#799ba4'][index%3];
    ctx.stroke(new Path2D(paths[index++ % paths.length]));
    show(canvas.toDataURL());
  }
  function stop() {
    clearInterval(timer);
    generation++;
  }
  const files = document.querySelector('#files');
  document.querySelector('#add').onclick = sample;
  document.querySelector('#choose').onclick = () => files.click();
  files.onchange = async () => {
    if (!files.files.length) return;
    stop();
    const selected = [...files.files];
    files.value = '';
    const current = generation;
    for (const file of selected) {
      if (current !== generation) break;
      if (file.type !== 'image/png') continue;
      const src = URL.createObjectURL(file);
      try { await show(src); }
      catch { alert('無法讀取 PNG，請換一張圖片。'); }
      finally { URL.revokeObjectURL(src); }
    }
  };
  document.querySelector('#reset').onclick = () => {
    stop();
    document.querySelectorAll('img').forEach(img => img.remove());
  };
  sample();
  timer = setInterval(()=>{
    if (![...document.images].some(img=>!img.pose)) sample();
  }, c.previewInterval);
}
