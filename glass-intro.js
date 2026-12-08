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
  ctx.scale(canvas.width, canvas.height);
  const backdrop = ctx.createRadialGradient(.5, .5, 0, .5, .5, .68);
  backdrop.addColorStop(0, '#eceef0');
  backdrop.addColorStop(.38, '#d5d9de');
  backdrop.addColorStop(.55, '#edf3f7');
  backdrop.addColorStop(.65, '#f9fdff');
  backdrop.addColorStop(.79, '#78d4f5');
  backdrop.addColorStop(1, '#00a7de');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, 1, 1);

  // Paint the opening film's gradients into the texture so droplets can refract them.
  for (const halo of document.querySelectorAll('#intro-halos rect')) {
    const id = halo.getAttribute('fill').slice(5, -1);
    const source = document.getElementById(id);
    const inherited = document.querySelector(source.getAttribute('href') || '#' + id);
    const x = source.cx.baseVal.valueInSpecifiedUnits / 100;
    const y = source.cy.baseVal.valueInSpecifiedUnits / 100;
    const radius = source.r.baseVal.valueInSpecifiedUnits / 100;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    for (const stop of inherited.querySelectorAll('stop')) {
      const alpha = Math.round(Number(stop.getAttribute('stop-opacity')) * 255);
      gradient.addColorStop(stop.offset.baseVal, stop.getAttribute('stop-color') + alpha.toString(16).padStart(2, '0'));
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1, 1);
  }
  return canvas;
}

export function createGlassIntro(reducedMotion) {
  const svg = document.querySelector('#glass-intro');
  const surround = svg.querySelector('#intro-surround');
  const surroundHaze = svg.querySelector('#intro-surround-haze-layer');
  const sideMist = svg.querySelector('#intro-side-mist');
  const film = svg.querySelector('#intro-film-layer');
  const surface = svg.querySelector('#intro-film-surface');
  const displacement = svg.querySelector('#intro-film-displacement');
  const grain = svg.querySelector('#intro-film-edge-grain');
  let expansionStart, finishExpansion, viewportWidth, viewportHeight, lastGrow;
  let lastRippleScale;

  function update(now, width, height, paneScale) {
    const portrait = width <= 600 && height > width;
    const aspect = portrait ? 2 / 3 : PANE_ASPECT;
    // Preserve the original framing of the WebGL backdrop through the handoff.
    const paneWidth = Math.min(width, height * aspect) * .93;
    const coverWidth = Math.max(width, height * aspect) * 1.38;
    const resized = width !== viewportWidth || height !== viewportHeight;
    if (!svg.isConnected) {
      if (resized) {
        paneScale.set(coverWidth / width, coverWidth / aspect / height);
        viewportWidth = width;
        viewportHeight = height;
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
    if (resized || grow !== lastGrow) {
      const frameWidth = paneWidth + (coverWidth - paneWidth) * grow;
      paneScale.set(frameWidth / width, frameWidth / aspect / height);

      // The traced silhouette contains a centered circle that covers the corners at handoff.
      const openingWidth = portrait ? FILM_HEIGHT : FILM_WIDTH;
      const openingHeight = portrait ? FILM_WIDTH : FILM_HEIGHT;
      const opening = Math.min(width / openingWidth, height / openingHeight) * .98;
      const cover = Math.hypot(width, height) / (2 * FILM_INNER_RADIUS) * 1.06;
      const scale = opening + (cover - opening) * grow;
      film.setAttribute('transform', `rotate(${portrait ? 90 : 0}) scale(${scale}) translate(${-FILM_WIDTH / 2} ${-FILM_HEIGHT / 2})`);
      film.setAttribute('opacity', 1 - grow * grow);
      surround.setAttribute('opacity', 1 - grow);
      surroundHaze.setAttribute('opacity', 1 - grow);
      sideMist.setAttribute('opacity', .8 * (1 - grow));
      grain.style.display = grow >= .45 ? 'none' : '';
      grain.style.opacity = .92 * (1 - Math.min(1, grow / .45));
      lastGrow = grow;
    }

    if (resized) {
      svg.setAttribute('viewBox', `${-width / 2} ${-height / 2} ${width} ${height}`);
      viewportWidth = width;
      viewportHeight = height;
      surround.setAttribute('d', `M${-width / 2} ${-height / 2}h${width}v${height}h${-width}Z`);
      surroundHaze.setAttribute('x', -width / 2);
      surroundHaze.setAttribute('y', -height / 2);
      surroundHaze.setAttribute('width', width);
      surroundHaze.setAttribute('height', height);
      const mistScale = Math.min(1.08, Math.max(.48, width / 850));
      Array.from(sideMist.children).forEach((puff, index) => {
        const [x, y] = SIDE_MIST_POSITIONS[index];
        puff.setAttribute('transform', `translate(${x * width} ${y * height}) scale(${mistScale})`);
      });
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
