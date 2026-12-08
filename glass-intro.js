const EXPAND_MS = 3000;
const PANE_ASPECT = 1.9;
const FILM_WIDTH = 1000;
const FILM_HEIGHT = 650;
const FILM_INNER_RADIUS = 160;
const SIDE_MIST_POSITIONS = [
  [-.34, -.25],
  [-.38, .20],
  [.36, -.21],
  [.35, .25],
];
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

export function createGlassIntro(reducedMotion) {
  const svg = document.querySelector('#glass-intro');
  const pane = svg.querySelector('#intro-pane');
  const surround = svg.querySelector('#intro-surround');
  const surroundHaze = svg.querySelector('#intro-surround-haze-layer');
  const film = svg.querySelector('#intro-film-layer');
  const filmArt = svg.querySelector('#intro-film-art');
  const surface = svg.querySelector('#intro-film-surface');
  const displacement = svg.querySelector('#intro-film-displacement');
  const grain = svg.querySelector('#intro-film-edge-grain');
  const sideMist = svg.querySelector('#intro-side-mist');
  const surroundMask = svg.querySelector('#intro-surround-mask');
  const outline = svg.querySelector('#intro-film-outline');
  pane.setAttribute('d', outline.getAttribute('d'));
  const outlineScale = outline.getAttribute('transform');
  let expansionStart, finishExpansion;
  let maskWidth, maskHeight;
  let lastGrow, lastRippleScale;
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
    const progress = expansionStart === undefined ? 0 :
      reducedMotion ? 1 : Math.min(1, Math.max(0, (now - expansionStart) / EXPAND_MS));
    const grow = progress * progress * (3 - 2 * progress);
    if (!reducedMotion) {
      // Ease the ripple out early in the expansion, while the film is still in view.
      const ripple = Math.round(32 * Math.sin(now * .0021) * Math.max(0, 1 - grow * 3));
      if (ripple !== lastRippleScale) {
        displacement.setAttribute('scale', ripple);
        surface.setAttribute('filter', ripple ? 'url(#intro-film-ripple)' : 'none');
        lastRippleScale = ripple;
      }
    }
    const paneWidth = Math.min(width, height * PANE_ASPECT) * .93;
    // Scale both axes together, with the corners past the viewport at handoff.
    const coverWidth = Math.max(width, height * PANE_ASPECT) * 1.38;
    const frameWidth = paneWidth + (coverWidth - paneWidth) * grow;
    const frameHeight = frameWidth / PANE_ASPECT;
    paneScale.set(frameWidth / width, frameHeight / height);
    const resized = width !== maskWidth || height !== maskHeight;
    if (resized || grow !== lastGrow) {
      const portrait = width <= 600 && height > width;
      const openingWidth = portrait ? FILM_HEIGHT : FILM_WIDTH;
      const openingHeight = portrait ? FILM_WIDTH : FILM_HEIGHT;
      const opening = Math.min(width / openingWidth, height / openingHeight) * .98;
      const cover = Math.hypot(width, height) / (2 * FILM_INNER_RADIUS) * 1.06;
      const scale = opening + (cover - opening) * grow;
      const transform = `rotate(${portrait ? 90 : 0}) scale(${scale}) translate(${-FILM_WIDTH / 2} ${-FILM_HEIGHT / 2})`;
      filmArt.setAttribute('transform', transform);
      pane.setAttribute('transform', transform + ' ' + outlineScale);
    }
    if (resized) {
      svg.setAttribute('viewBox', `${-width / 2} ${-height / 2} ${width} ${height}`);
      maskWidth = width;
      maskHeight = height;
      for (const element of [surroundHaze, surroundMask, surroundMask.firstElementChild]) {
        element.setAttribute('x', -width / 2);
        element.setAttribute('y', -height / 2);
        element.setAttribute('width', width);
        element.setAttribute('height', height);
      }
      surround.setAttribute('d', `M${-width / 2} ${-height / 2}h${width}v${height}h${-width}Z`);
      const mistScale = Math.min(1.08, Math.max(.48, width / 850));
      Array.from(sideMist.children).forEach((puff, index) => {
        const [x, y] = SIDE_MIST_POSITIONS[index];
        puff.setAttribute('transform', `translate(${x * width} ${y * height}) scale(${mistScale})`);
      });
    }
    if (grow !== lastGrow) {
      film.setAttribute('opacity', 1 - grow * grow);
      sideMist.setAttribute('opacity', .8 * (1 - grow));
      grain.style.display = grow >= .45 ? 'none' : '';
      grain.style.opacity = .92 * (1 - Math.min(1, grow / .45));
      lastGrow = grow;
    }
    if (progress === 1) {
      svg.remove();
      finishExpansion();
    }
    return grow;
  }

  return {
    update,
    expand() {
      film.classList.add('is-expanding');
      expansionStart = performance.now();
      return new Promise(resolve => { finishExpansion = resolve; });
    },
  };
}
