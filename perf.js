const controls = {
  water: 'WebGL 水珠（全部）',
  motion: '滑落水珠與動態拖尾',
  light: '動態光影、觸控光暈與水珠高光',
  fog: '霧氣 Shader',
  wipe: '玻璃擦拭水痕',
  blur: '背景模糊（Shader 與 CSS）',
};

const phases = {
  intro: '開場動畫', 'wiping-intro': '開場擦拭', consent: '確認同意',
  expanding: '放大轉場', countdown: '倒數', drawing: '正式擦拭', result: '結果',
};

function timings(samples) {
  if (!samples.length) return '—';
  const sorted = [...samples].sort((a, b) => a - b);
  const at = p => sorted[Math.ceil(p * sorted.length) - 1].toFixed(1);
  return `${at(.5)} / ${at(.95)} ms`;
}

export function createPerfPanel(onChange) {
  const panel = document.createElement('details');
  panel.className = 'perf-panel';
  panel.open = true;
  panel.innerHTML = `
    <summary>效能診斷</summary>
    <fieldset><legend>勾選代表啟用</legend></fieldset>
    <pre aria-label="效能讀數"></pre>
    <p>幀間隔、提交時間及輸入延遲以中位數 / P95 顯示。輸入延遲從正式擦拭事件到 WebGL 提交返回，未包含 GPU 完成及螢幕顯示時間。關閉水痕時仍提交測試幀，開場說明顯影照常。</p>`;
  const stats = panel.querySelector('pre');
  const fieldset = panel.querySelector('fieldset');
  const effects = {};
  let inputTime = null;
  let frameTimes = [];
  let submitTimes = [];
  let inputTimes = [];
  let inputReading = '—';
  let uploads = {};
  let frameCount = 0;
  let lastFrame = null;
  let windowStart = performance.now();
  let lastPhase;

  function reset(now = performance.now()) {
    frameTimes = [];
    submitTimes = [];
    inputTimes = [];
    uploads = {};
    frameCount = 0;
    lastFrame = null;
    inputTime = null;
    windowStart = now;
  }

  for (const [effect, title] of Object.entries(controls)) {
    effects[effect] = true;
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.name = effect;
    checkbox.addEventListener('change', () => {
      effects[effect] = checkbox.checked;
      reset();
      inputReading = '—';
      stats.textContent = '重新取樣…';
      onChange(effect, checkbox.checked);
    });
    label.append(checkbox, title);
    fieldset.append(label);
  }
  document.body.append(panel);

  return {
    effects,
    get pendingInput() { return inputTime !== null; },
    input(time) { inputTime ??= time; },
    frame(start, end) {
      if (lastFrame !== null) frameTimes.push(start - lastFrame);
      lastFrame = start;
      frameCount++;
      submitTimes.push(end - start);
      if (inputTime !== null) {
        inputTimes.push(Math.max(0, end - inputTime));
        inputTime = null;
      }
    },
    watchTexture(texture, key) {
      texture.onUpdate = () => { uploads[key] = (uploads[key] ?? 0) + 1; };
    },
    tick(now, phase) {
      if (phase !== lastPhase) {
        if (inputTimes.length) inputReading = timings(inputTimes);
        if (phase === 'drawing') inputReading = '—';
        reset(now);
        lastPhase = phase;
      }
      const elapsed = now - windowStart;
      if (elapsed < 1000) return;
      if (inputTimes.length) inputReading = timings(inputTimes);
      const rate = count => ((count ?? 0) * 1000 / elapsed).toFixed(1);
      stats.textContent = [
        `畫面　${phases[phase] ?? phase}`,
        `WebGL FPS　${rate(frameCount)}`,
        `幀間隔　${timings(frameTimes)}`,
        `WebGL 提交　${timings(submitTimes)}`,
        `擦拭輸入延遲（最近）　${inputReading}`,
        `紋理更新／秒　水珠 ${rate(uploads.uWater)}  拖尾 ${rate(uploads.uTracks)}`,
        `水痕 ${rate(uploads.uWipe)}  凝結 ${rate(uploads.uCondensation)}  底圖 ${rate(uploads.uBackground)}`,
      ].join('\n');
      frameTimes = [];
      submitTimes = [];
      inputTimes = [];
      frameCount = 0;
      uploads = {};
      windowStart = now;
    },
  };
}
