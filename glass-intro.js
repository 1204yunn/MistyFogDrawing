const WORDMARK_MS = 7500;
const INK_STROKE_MS = 6500;
const EXPAND_MS = 3000;
const PANE_ASPECT = 1.9;
const MASK_RESOLUTION = .5;

function buildWetWordmark(wordmark) {
  const create = (tag, attributes) => {
    const node = document.createElementNS(wordmark.namespaceURI, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  };
  const pair = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  const ellipse = (x, y, r, ry) =>
    `M${pair(x-r,y)}a${r.toFixed(2)} ${ry.toFixed(2)} 0 1 0 ${(r*2).toFixed(2)} 0a${r.toFixed(2)} ${ry.toFixed(2)} 0 1 0 ${(-r*2).toFixed(2)} 0Z`;
  const defs = wordmark.ownerSVGElement.querySelector('defs');
  const letters = [...wordmark.children].map(path => ({ path, length: path.getTotalLength() }));
  const gap = 46;
  const drawTime = INK_STROKE_MS - gap * (letters.length - 1);
  const weight = letters.reduce((sum, { length }) => sum + Math.sqrt(length), 0);
  let start = 0;
  return letters.map(({ path, length }, index) => {
    const duration = drawTime * Math.sqrt(length) / weight;
    const maskId = `intro-pen-mask-${index}`;
    const mask = create('mask', {
      id: maskId, maskUnits: 'userSpaceOnUse', 'mask-type': 'alpha',
      x: -15, y: -25, width: 565, height: 200,
    });
    const penPaths = path.getAttribute('d').match(/M[^M]+/g).map(d => create('path', {
      class: 'intro-pen-stroke', d, fill: 'none', stroke: 'white', 'stroke-width': 7,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1,
      'stroke-dasharray': '1 1', 'stroke-dashoffset': 1, visibility: 'hidden',
    }));
    mask.append(...penPaths);
    defs.append(mask);
    const pathWeights = penPaths.map(pen => Math.max(12, pen.getTotalLength()));
    const total = pathWeights.reduce((sum, value) => sum + value, 0);
    let penStart = start;
    const pens = penPaths.map((pen, i) => {
      const time = duration * pathWeights[i] / total;
      const timing = { pen, start: penStart, duration: time, step: 0 };
      penStart += time;
      return timing;
    });
    const ribbons = [[]], shoulder = [], highlights = [], drops = [], glints = [];
    const count = Math.ceil(length / 1.7);
    for (let i = 0; i <= count; i++) {
      const distance = i / count * length;
      const point = path.getPointAtLength(distance);
      const next = path.getPointAtLength(Math.min(length, distance + 1));
      const prev = path.getPointAtLength(Math.max(0, distance - 1));
      const tangent = Math.atan2(next.y-prev.y, next.x-prev.x);
      const nx = -Math.sin(tangent), ny = Math.cos(tangent);
      const width = (.7 + .85*Math.sin(i*.14+index)**2 + .26*Math.sin(i*1.51)) *
        Math.min(1, .18 + Math.min(i,count-i)*.22);
      const offset = (amount, dy = 0) => pair(point.x+nx*amount,point.y+ny*amount+dy);
      if (i > 5 && i < count-4 && Math.sin(i*2.07+index*4)+Math.sin(i*.19) > 1.91) {
        if (ribbons.at(-1).length) ribbons.push([]);
      } else {
        ribbons.at(-1).push([offset(-width),offset(width*.85)]);
      }
      shoulder.push([offset(-width*1.7,-.6),offset(width*1.9,.75)]);
      if (i && Math.sin(i*.43+index) + .6*Math.cos(i*1.83) > -.42) {
        highlights.push(`M${offset(-width*.72,-.32)}L${pair(next.x-nx*width*.72,next.y-ny*width*.72-.32)}`);
      }
      if (i > 1 && i < count && Math.sin(i*4.13+index*3) > .78) {
        const r = .29 + .57*Math.sin(i*2.79)**4;
        const x = point.x+nx*(width+1.1), y = point.y+ny*(width+1.1);
        drops.push(ellipse(x,y,r,r*(1+.6*Math.sin(i*.91)**2)));
        glints.push(ellipse(x-r*.27,y-r*.35,r*.37,r*.20));
      }
    }
    const shape = edges => `M${edges.map(edge => edge[0]).join('L')}L${edges.reverse().map(edge => edge[1]).join('L')}Z`;
    const wet = create('g', { mask: `url(#${maskId})` });
    wet.append(
      create('path', { d: shape(shoulder), fill: '#A9D9F5', opacity: '.15' }),
      create('path', { d: ribbons.filter(points => points.length > 1).map(shape).join(''), fill: 'url(#intro-ink)' }),
      create('path', { d: highlights.join(''), stroke: '#ffffff', 'stroke-width': '.52', opacity: '.72' }),
      create('path', { d: drops.join(''), fill: '#49778a', opacity: '.76' }),
      create('path', { d: glints.join(''), fill: '#ffffff', opacity: '.8' }),
    );
    let runoff = null;
    let runoffStart = 0;
    if ([0, 3, 7, 10].includes(index)) {
      const anchor = path.getPointAtLength(length * (index % 2 ? .68 : .77));
      const x = anchor.x, y = anchor.y + .5;
      runoffStart = start + duration + 180;
      const drift = index % 2 ? -.8 : .65;
      const fall = 2.6 + index % 3 * .55;
      const curve = `M${pair(x,y)}C${pair(x+.15,y+1.7)} ${pair(x+drift,y+fall*.64)} ${pair(x+drift*.72,y+fall)}`;
      runoff = create('path', {
        class: 'intro-runoff', d: curve, pathLength: 1, 'stroke-dasharray': 1,
        'stroke-dashoffset': 1, stroke: 'url(#intro-runoff-light)', 'stroke-width': .48,
        opacity: .42,
      });
      wordmark.append(runoff);
    }
    path.replaceWith(wet);
    start += duration + gap;
    return { pens, runoff, runoffStart, runoffStep: -1 };
  });
}

function makeWipeBrush() {
  const brush = document.createElement('canvas');
  brush.width = brush.height = 64;
  const context = brush.getContext('2d');
  const image = context.createImageData(brush.width, brush.height);
  for (let y = 0; y < brush.height; y++) {
    for (let x = 0; x < brush.width; x++) {
      const dx = (x + .5) / 32 - 1;
      const dy = (y + .5) / 32 - 1;
      const angle = Math.atan2(dy, dx);
      const edge = .86 + .065 * Math.sin(angle * 5) + .055 * Math.cos(angle * 9 + 1);
      const fade = Math.max(0, Math.min(1, (edge - Math.hypot(dx, dy)) / .33));
      image.data[(y * brush.width + x) * 4 + 3] = Math.round(255 * fade * fade * (3 - 2 * fade));
    }
  }
  context.putImageData(image, 0, 0);
  return brush;
}

export function makeIntroBackdrop() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 340;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#EEEFE8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const sky = '169,217,245';   // #A9D9F5
  const blue = '111,195,232';  // #6FC3E8
  const green = '185,230,163'; // #B9E6A3
  const leaf = '143,211,122';  // #8FD37A
  const orange = '244,124,44'; // #F47C2C
  const sand = '216,162,106';  // #D8A26A

  // Broad washes sit behind smaller pools of color.
  const lights = [
    [.15,.59,.24,.58,blue,.55],
    [.42,.67,.32,.55,green,.48],
    [.83,.58,.24,.49,blue,.48],
    [.54,.06,.39,.32,green,.36],
    [.22,.10,.23,.24,sky,.36],
    [.92,.15,.17,.32,leaf,.43],
    [.09,.76,.11,.29,sand,.43],
    [.15,.68,.087,.23,orange,.65],
    [.13,.64,.043,.14,sand,.45],
    [.25,.38,.072,.16,sky,.44],
    [.43,.40,.085,.21,leaf,.35],
    [.31,.82,.11,.26,blue,.64],
    [.46,.78,.11,.26,green,.55],
    [.49,.78,.061,.143,leaf,.88],
    [.47,.83,.024,.064,green,.48],
    [.58,.58,.12,.27,sky,.47],
    [.56,.28,.064,.15,leaf,.27],
    [.63,.49,.069,.165,sand,.62],
    [.64,.56,.032,.083,orange,.58],
    [.70,.73,.08,.19,green,.53],
    [.87,.69,.092,.22,blue,.58],
    [.91,.50,.052,.14,orange,.74],
    [.89,.58,.023,.071,sand,.50],
    [.97,.71,.042,.13,green,.65],
    [.74,.28,.046,.105,sky,.32],
    [.36,.07,.03,.073,orange,.41],
    [.24,.92,.056,.13,sand,.35],
  ];
  for (const [x, y, rx, ry, rgb, opacity] of lights) {
    ctx.save();
    ctx.translate(x * canvas.width, y * canvas.height);
    ctx.scale(rx * canvas.width, ry * canvas.height);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, `rgba(${rgb},${opacity})`);
    glow.addColorStop(.28, `rgba(${rgb},${opacity * .64})`);
    glow.addColorStop(.57, `rgba(${rgb},${opacity * .24})`);
    glow.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  return canvas;
}

function panePath(width, height, wave) {
  const x = fraction => (fraction - .5) * width;
  const y = fraction => (fraction - .5) * height;
  const point = (px, py) => `${x(px)} ${y(py)}`;
  const curve = (ax, ay, bx, by, cx, cy) =>
    `C${point(ax, ay)} ${point(bx, by)} ${point(cx, cy)}`;
  const { top, right, bottom, left } = wave;
  return [
    `M${point(.14, .04)}`,
    curve(.28, .04, .38, top - .046, .53, top),
    curve(.68, top + .008, .74, .058, .86, .034),
    curve(.96, .02, .987, .10, .984, .25),
    curve(.976, .36, 1.017 + right, .52, .992 + right, .67),
    curve(.976, .76, .994, .94, .877, .958),
    curve(.75, .96, .66, .995 + bottom, .49, .992 + bottom),
    curve(.33, .989 + bottom, .29, .946, .15, .965),
    curve(.039, .978, .014, .884, .023, .755),
    curve(.027, .667, -.015 + left, .585, .009 + left, .435),
    curve(.04, .32, .016, .255, .031, .166),
    curve(.045, .075, .071, .039, .14, .04),
    'Z',
  ].join('');
}

export function createGlassIntro(reducedMotion) {
  const svg = document.querySelector('#glass-intro');
  const pane = svg.querySelector('#intro-pane');
  const surround = svg.querySelector('#intro-surround');
  const surroundHaze = svg.querySelector('#intro-surround-haze-layer');
  const edges = svg.querySelector('#intro-edges');
  const wordmark = svg.querySelector('#intro-wordmark');
  const titleLayer = svg.querySelector('#intro-wordmark-layer');
  const eraseMask = svg.querySelector('#intro-erase-mask');
  const strokes = svg.querySelector('#intro-wipe-strokes');
  const film = svg.querySelector('#intro-film-layer');
  const wipeReflection = svg.querySelector('#intro-wipe-reflection');
  const runoff = svg.querySelector('#intro-edge-runoff');
  const beadCoverage = svg.querySelector('#intro-bead-coverage');
  const edgePatches = [
    { x: .53, scale: 1.08, tilt: -12 },
    { x: .86, scale: .76, tilt: 17 },
    { x: .15, scale: .92, tilt: 9, outflowDelay: 850 },
    { x: .877, scale: .83, tilt: -14, outflowDelay: 2100 },
  ].map(patch => {
    const group = document.createElementNS(svg.namespaceURI, 'g');
    const lens = document.createElementNS(svg.namespaceURI, 'use');
    lens.setAttribute('href', patch.outflowDelay ? '#intro-outflow-patch' : '#intro-wet-patch');
    group.append(lens);
    if (patch.outflowDelay) {
      const bead = document.createElementNS(svg.namespaceURI, 'ellipse');
      bead.setAttribute('class', 'intro-outflow-bead');
      bead.setAttribute('rx', '3.2');
      bead.setAttribute('ry', '4.1');
      bead.setAttribute('fill', 'url(#intro-wet-lens)');
      bead.style.animationDelay = `${patch.outflowDelay}ms`;
      group.append(bead);
    }
    runoff.append(group);
    return { ...patch, group };
  });
  const inkStrokes = buildWetWordmark(wordmark);
  let started, expansionStart, finishExpansion, finishWordmark;
  let stopWiping;
  let maskWidth, maskHeight;
  let lastGrow;
  const wordmarkComplete = new Promise(resolve => { finishWordmark = resolve; });

  function enableWiping(onRevealed, onStroke) {
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    const reveal = document.querySelector('#intro-reveal');
    const copy = document.querySelector('#participation-reveal');
    const ring = document.querySelector('#intro-brush');
    const mask = document.createElement('canvas');
    const context = mask.getContext('2d', { willReadFrequently: true });
    const brush = makeWipeBrush();
    const textLines = [...copy.querySelector('.participation-copy').children];
    let rect;
    let radius;
    let revealSamples = [];
    let sampleBounds;
    let frame = 0;
    let vectorSize;
    let stroke;
    let changedStroke;
    let revealed = false;
    let pointerId = null;
    let previous;
    let previousStroke;

    function resizeMask() {
      const next = svg.getBoundingClientRect();
      if (rect && rect.width === next.width && rect.height === next.height) return;
      let old;
      if (rect) {
        old = document.createElement('canvas');
        old.width = mask.width;
        old.height = mask.height;
        old.getContext('2d').drawImage(mask, 0, 0);
        previous = null;
        previousStroke = null;
        if (pointerId !== null && svg.hasPointerCapture(pointerId)) svg.releasePointerCapture(pointerId);
        pointerId = null;
        ring.hidden = true;
      }
      rect = next;
      vectorSize ??= { width: rect.width, height: rect.height };
      const scaleX = rect.width / vectorSize.width;
      const scaleY = rect.height / vectorSize.height;
      strokes.setAttribute('transform', `scale(${scaleX} ${scaleY})`);
      const scale = Math.min(MASK_RESOLUTION, 1024 / Math.max(rect.width, rect.height));
      mask.width = Math.max(1, Math.round(rect.width * scale));
      mask.height = Math.max(1, Math.round(rect.height * scale));
      if (old) context.drawImage(old, 0, 0, mask.width, mask.height);
      radius = Math.max(13, Math.min(19, rect.width * .036));
      ring.style.width = ring.style.height = `${radius * 2}px`;
      sampleText();
    }

    function sampleText() {
      copy.parentElement.style.setProperty('--participation-copy-half',
        `${copy.firstElementChild.getBoundingClientRect().height / 2}px`);
      const range = document.createRange();
      revealSamples = textLines.flatMap(line => {
        range.selectNodeContents(line);
        return Array.from(range.getClientRects()).flatMap(bounds => {
          const count = Math.max(1, Math.ceil(bounds.width / 8));
          return Array.from({ length: count }, (_, index) => ({
            x: Math.floor((bounds.left - rect.left + bounds.width * (index + .5) / count) * mask.width / rect.width),
            y: Math.floor((bounds.top - rect.top + bounds.height / 2) * mask.height / rect.height),
          }));
        });
      }).filter(({ x, y }) => x >= 0 && y >= 0 && x < mask.width && y < mask.height);
      if (revealSamples.length) {
        const xs = revealSamples.map(sample => sample.x);
        const ys = revealSamples.map(sample => sample.y);
        const left = Math.min(...xs), top = Math.min(...ys);
        sampleBounds = { left, top, width: Math.max(...xs)-left+1, height: Math.max(...ys)-top+1 };
      }
    }

    function publishMask() {
      frame = 0;
      if (changedStroke) {
        changedStroke.path.setAttribute('d', changedStroke.data);
        changedStroke = null;
      }
      // A raster CSS mask works on HTML in embedded browsers and shares the coverage used below.
      copy.style.setProperty('--intro-wipe-mask', `url("${mask.toDataURL()}")`);
      checkReveal();
    }

    function checkReveal() {
      if (revealed || !revealSamples.length) return;
      const { left, top, width, height } = sampleBounds;
      const pixels = context.getImageData(left, top, width, height).data;
      const visible = revealSamples.filter(({ x, y }) =>
        pixels[((y-top)*width+x-left)*4+3] >= 200).length;
      if (visible >= revealSamples.length * .82) {
        revealed = true;
        onRevealed();
      }
    }

    function stamp(x, y, angle) {
      context.setTransform(mask.width / rect.width, 0, 0, mask.height / rect.height, 0, 0);
      context.translate(x, y);
      context.rotate(angle);
      context.drawImage(brush, -radius, -radius, radius * 2, radius * 2);
      const px = (x + Math.sin(y*.19)*.8) * vectorSize.width / rect.width;
      const py = (y + Math.sin(x*.17)*.8) * vectorSize.height / rect.height;
      if (!previous && stroke.data === '') {
        stroke.data = `M${(px-.01).toFixed(2)} ${py.toFixed(2)}`;
      }
      stroke.data += `L${px.toFixed(2)} ${py.toFixed(2)}`;
      changedStroke = stroke;
    }

    let strokeCount = 0;
    function beginWipe() {
      if (changedStroke) changedStroke.path.setAttribute('d', changedStroke.data);
      previous = null;
      const path = document.createElementNS(svg.namespaceURI, 'path');
      path.id = `intro-wipe-stroke-${++strokeCount}`;
      svg.querySelector('defs').append(path);
      stroke = { path, data: '' };
      for (const [width, opacity] of [[1,.12],[.88,.22],[.76,.33],[.65,.55],[.54,1]]) {
        const layer = document.createElementNS(svg.namespaceURI, 'use');
        layer.setAttribute('href', `#${path.id}`);
        layer.setAttribute('stroke', 'currentColor');
        layer.setAttribute('stroke-width', radius * 2 * width * vectorSize.width / rect.width);
        layer.setAttribute('opacity', opacity);
        strokes.append(layer);
      }
    }

    function wipe(point) {
      const from = previous ?? point;
      const dx = point.x - from.x;
      const dy = point.y - from.y;
      const distance = Math.hypot(dx, dy);
      if (previous && distance < 2) return;
      const steps = Math.max(1, Math.ceil(distance / (radius * .24)));
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const x = from.x + dx * t;
        const y = from.y + dy * t;
        stamp(x, y, Math.sin(x * .037 + y * .051) * 1.1);
      }
      previous = point;
      if (!frame) frame = requestAnimationFrame(publishMask);
    }

    function showRing(event) {
      ring.style.transform = `translate3d(${event.clientX}px,${event.clientY}px,0)`;
      ring.hidden = false;
    }

    function wipeEvent(event) {
      wipe({ x: event.clientX - rect.left, y: event.clientY - rect.top });
      const point = { x: (event.clientX-rect.left)/rect.width, y: (event.clientY-rect.top)/rect.height, time: event.timeStamp };
      if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) {
        previousStroke = null;
        return;
      }
      if (previousStroke && Math.hypot(point.x-previousStroke.x,point.y-previousStroke.y) >= .0015) {
        onStroke(previousStroke,point);
        previousStroke = point;
      } else if (!previousStroke) {
        previousStroke = point;
      }
    }

    resizeMask();
    titleLayer.setAttribute('mask', 'url(#intro-erase-mask)');
    film.setAttribute('mask', 'url(#intro-erase-mask)');
    runoff.setAttribute('mask', 'url(#intro-erase-mask)');
    svg.addEventListener('pointerdown', event => {
      if (event.button !== 0 || pointerId !== null || !event.isPrimary) return;
      pointerId = event.pointerId;
      svg.setPointerCapture(pointerId);
      beginWipe();
      previousStroke = null;
      showRing(event);
      wipeEvent(event);
    }, options);
    svg.addEventListener('pointermove', event => {
      if (event.pointerId !== pointerId && (pointerId !== null || event.pointerType !== 'mouse')) return;
      showRing(event);
      if (event.pointerId === pointerId) {
        for (const sample of event.getCoalescedEvents?.() ?? []) wipeEvent(sample);
        wipeEvent(event);
      }
    }, options);
    svg.addEventListener('pointerup', event => {
      if (event.pointerId === pointerId) wipeEvent(event);
    }, options);
    svg.addEventListener('lostpointercapture', event => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      if (event.pointerType !== 'mouse') ring.hidden = true;
    }, options);
    svg.addEventListener('pointerleave', () => { ring.hidden = true; }, options);
    window.addEventListener('resize', () => {
      resizeMask();
      if (!frame) frame = requestAnimationFrame(publishMask);
    }, options);
    document.fonts?.addEventListener('loadingdone', () => {
      sampleText();
      checkReveal();
    }, options);
    reveal.addEventListener('click', () => {
      resizeMask();
      const bounds = copy.querySelector('.participation-copy').getBoundingClientRect();
      for (let y = bounds.top; y <= bounds.bottom + radius / 2; y += radius) {
        beginWipe();
        wipe({ x: bounds.left - rect.left, y: y - rect.top });
        wipe({ x: bounds.right - rect.left, y: y - rect.top });
      }
      cancelAnimationFrame(frame);
      publishMask();
    }, options);
    stopWiping = () => {
      listeners.abort();
      svg.classList.remove('is-wipeable');
      if (pointerId !== null && svg.hasPointerCapture(pointerId)) svg.releasePointerCapture(pointerId);
      if (frame) cancelAnimationFrame(frame);
      ring.hidden = true;
    };
  }

  function update(now, width, height, paneScale) {
    if (!svg.isConnected) {
      if (width !== maskWidth || height !== maskHeight) {
        const coverWidth = Math.max(width, height * PANE_ASPECT) * 1.38;
        paneScale.set(coverWidth / width, coverWidth / PANE_ASPECT / height);
        maskWidth = width;
        maskHeight = height;
      }
      return 1;
    }
    started ??= now;
    const elapsed = now - started;
    for (const stroke of inkStrokes) {
      for (const pen of stroke.pens) {
        if (pen.step === 1000 || (!reducedMotion && elapsed <= pen.start)) continue;
        const t = reducedMotion ? 1 : Math.min(1, (elapsed - pen.start) / pen.duration);
        const step = Math.round((.72*t + .28*t*t*(3 - 2*t)) * 1000);
        if (step === pen.step) continue;
        if (pen.step === 0) pen.pen.removeAttribute('visibility');
        pen.pen.setAttribute('stroke-dashoffset', 1 - step / 1000);
        pen.step = step;
      }
      if (!stroke.runoff || stroke.runoffStep === 40) continue;
      const start = stroke.runoffStart;
      if (!reducedMotion && elapsed < start) continue;
      const progress = reducedMotion ? 1 : Math.min(1, (elapsed - start) / 5200);
      const step = Math.round((1 - (1 - progress) ** 2) * 40);
      if (step === stroke.runoffStep) continue;
      stroke.runoff.setAttribute('stroke-dashoffset', (1 - step / 40).toFixed(3));
      stroke.runoffStep = step;
    }
    const progress = expansionStart === undefined ? 0 :
      reducedMotion ? 1 : Math.min(1, Math.max(0, (now - expansionStart) / EXPAND_MS));
    const grow = progress * progress * (3 - 2 * progress);
    const paneWidth = Math.min(width, height * PANE_ASPECT) * .93;
    // Scale both axes together, with the corners past the viewport at handoff.
    const coverWidth = Math.max(width, height * PANE_ASPECT) * 1.38;
    const frameWidth = paneWidth + (coverWidth - paneWidth) * grow;
    const frameHeight = frameWidth / PANE_ASPECT;
    paneScale.set(frameWidth / width, frameHeight / height);
    const wave = (rate, offset) => reducedMotion ? 0 : Math.sin(elapsed * rate + offset) * .012 * (1 - grow);
    const paneWave = {
      top: .014 + wave(.0021, 0),
      right: wave(.0017, 1.8),
      bottom: wave(.0019, 2.6),
      left: wave(.002, 4),
    };
    const d = panePath(frameWidth, frameHeight, paneWave);
    if (grow < 1) {
      const anchors = [paneWave.top, .034, .965, .958];
      const size = Math.min(1, Math.max(.72, paneWidth / 480));
      edgePatches.forEach(({ x, scale, tilt, group }, index) => {
        const left = (x - .5) * frameWidth;
        const top = (anchors[index] - .5) * frameHeight;
        group.setAttribute('transform', `translate(${left} ${top}) rotate(${tilt}) scale(${scale * size})`);
      });
    }
    if (width !== maskWidth || height !== maskHeight) {
      svg.setAttribute('viewBox', `${-width / 2} ${-height / 2} ${width} ${height}`);
      wordmark.setAttribute('transform', `scale(${paneWidth * .68 / 514}) translate(-257 -75)`);
      maskWidth = width;
      maskHeight = height;
      for (const element of [eraseMask, eraseMask.firstElementChild, beadCoverage, surroundHaze]) {
        element.setAttribute('x', -width / 2);
        element.setAttribute('y', -height / 2);
        element.setAttribute('width', width);
        element.setAttribute('height', height);
      }
      eraseMask.lastElementChild.setAttribute('transform', `translate(${-width / 2} ${-height / 2})`);
      beadCoverage.firstElementChild.setAttribute('transform', `translate(${-width / 2} ${-height / 2})`);
    }
    pane.setAttribute('d', d);
    surround.setAttribute('d', `M${-width / 2} ${-height / 2}h${width}v${height}h${-width}Z${d}`);
    if (grow !== lastGrow) {
      edges.setAttribute('opacity', 1 - grow);
      film.setAttribute('opacity', 1 - grow);
      wipeReflection.setAttribute('opacity', 1 - grow);
      runoff.setAttribute('opacity', 1 - grow);
      wordmark.setAttribute('opacity', 1 - grow);
      lastGrow = grow;
    }
    if ((reducedMotion || elapsed >= WORDMARK_MS) && finishWordmark) {
      finishWordmark();
      finishWordmark = null;
    }
    if (progress === 1) {
      svg.remove();
      finishExpansion();
    }
    return grow;
  }

  return {
    update,
    wordmarkComplete,
    enableWiping,
    expand() {
      stopWiping?.();
      stopWiping = null;
      expansionStart = performance.now();
      return new Promise(resolve => { finishExpansion = resolve; });
    },
  };
}
