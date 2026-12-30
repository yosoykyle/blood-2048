/**
 * Material 3 Expressive Tactile Motion Engine for Blood 2048.
 *
 * Implements a self-sleeping requestAnimationFrame damped-harmonic spring solver
 * using official M3 Expressive tokens (mass = 1), persistent TileActor instances
 * for uninterrupted velocity handoff across hold -> drag -> commit/cancel,
 * Blood-WASM-driven landing target previews, tiered vector-border shockwaves,
 * distance-attenuated neighbor jostling, and compositor-only dynamic shadows.
 */

export const SPRINGS = Object.freeze({
  fastSpatial: Object.freeze({ zeta: 0.6, k: 800 }),    // lift, radius morph, tilt snap, merge pop
  defaultSpatial: Object.freeze({ zeta: 0.8, k: 380 }), // tile slide/commit, snap-back, spawn
  slowSpatial: Object.freeze({ zeta: 0.8, k: 200 }),    // board micro-recoil settle
  jostle: Object.freeze({ zeta: 0.65, k: 420 }),        // neighbor shockwave jostle
  tilt: Object.freeze({ zeta: 0.55, k: 750 }),          // velocity-coupled tilt wobble
  fastEffects: Object.freeze({ zeta: 1.0, k: 3800 }),   // shadow/opacity alpha
});

const LINEAR_FAST_EFFECTS =
  'linear(0, 0.0202 2.5%, 0.0826 5.5%, 0.4599 18%, 0.635 25%, 0.7547 31.5%, 0.8492 39%, 0.9211 48.5%, 0.9664 60.5%, 0.9893 76%, 1)';
const LINEAR_DEFAULT_EFFECTS =
  'linear(0, 0.0201 2.5%, 0.0821 5.5%, 0.4581 18%, 0.6331 25%, 0.753 31.5%, 0.8479 39%, 0.9202 48.5%, 0.9659 60.5%, 0.9891 76%, 1)';
const LINEAR_SLOW_EFFECTS =
  'linear(0, 0.0196 2.5%, 0.0803 5.5%, 0.4513 18%, 0.6258 25%, 0.7541 32%, 0.8476 39.5%, 0.9193 49%, 0.9651 61%, 0.9886 76.5%, 1)';
const LINEAR_FAST_SPATIAL =
  'linear(0, 0.0307 2.5%, 0.1298 5.5%, 0.6488 16%, 0.8527 21%, 0.9908 26%, 1.0664 31%, 1.0911 35%, 1.0929 39.5%, 1.0157 58%, 0.9937 68.5%, 1)';
const FALLBACK_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

const SUPPORTS_LINEAR = Boolean(
  globalThis.CSS?.supports?.('animation-timing-function', 'linear(0, 1)'),
);

const EASE = Object.freeze({
  fastEffects: SUPPORTS_LINEAR ? LINEAR_FAST_EFFECTS : FALLBACK_EASE,
  defaultEffects: SUPPORTS_LINEAR ? LINEAR_DEFAULT_EFFECTS : FALLBACK_EASE,
  slowEffects: SUPPORTS_LINEAR ? LINEAR_SLOW_EFFECTS : FALLBACK_EASE,
  fastSpatial: SUPPORTS_LINEAR ? LINEAR_FAST_SPATIAL : FALLBACK_EASE,
});

const DIR_VEC = Object.freeze({
  0: Object.freeze({ x: 0, y: -1 }), // UP
  1: Object.freeze({ x: 1, y: 0 }),  // RIGHT
  2: Object.freeze({ x: 0, y: 1 }),  // DOWN
  3: Object.freeze({ x: -1, y: 0 }), // LEFT
});

const RADIUS_REST = 15;
const RADIUS_LIFT = 20;
const RADIUS_MERGE_PEAK = 26;
const MAX_STEP_S = 1 / 120;
const MAX_FRAME_DT_S = 0.032;
const MAX_JOSTLE_PX = 14;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function makeSpring(x, cfg, eps = 0.001, vEps = 0.001) {
  return {
    x,
    v: 0,
    target: x,
    k: cfg.k,
    zeta: cfg.zeta,
    eps,
    vEps,
  };
}

function setSpringConfig(s, cfg) {
  s.k = cfg.k;
  s.zeta = cfg.zeta;
}

function snapSpring(s, value) {
  s.x = value;
  s.v = 0;
  s.target = value;
}

/**
 * Semi-implicit Euler step for a unit-mass damped harmonic oscillator.
 * Returns true while still moving; snaps cleanly to target and returns false when settled.
 */
function stepSpring(s, dt) {
  const disp = s.target - s.x;
  if (Math.abs(disp) < s.eps && Math.abs(s.v) < s.vEps) {
    s.x = s.target;
    s.v = 0;
    return false;
  }

  let remaining = dt;
  const c = 2 * s.zeta * Math.sqrt(s.k);
  while (remaining > 0) {
    const h = remaining > MAX_STEP_S ? MAX_STEP_S : remaining;
    const accel = s.k * (s.target - s.x) - c * s.v;
    s.v += accel * h;
    s.x += s.v * h;
    remaining -= h;
  }

  if (Math.abs(s.target - s.x) < s.eps && Math.abs(s.v) < s.vEps) {
    s.x = s.target;
    s.v = 0;
    return false;
  }
  return true;
}

function getMergeTierSpec(value) {
  if (value >= 1024) {
    return {
      rings: [
        { className: 'shockwave-ring--hero', borderPx: 3, maxScale: 3.6, delayMs: 0, durationMs: 540, easing: EASE.slowEffects },
        { className: 'shockwave-ring--accent', borderPx: 2.5, maxScale: 2.9, delayMs: 45, durationMs: 490, easing: EASE.slowEffects },
        { className: '', borderPx: 1.5, maxScale: 4.1, delayMs: 80, durationMs: 540, easing: EASE.slowEffects },
      ],
      droplets: 10,
      dropletSpeed: 1.38,
      dropletPalette: 'apex',
      flash: true,
      jostlePx: 12,
      jostleDeg: 6,
      squashRipple: 0.05,
      waveDelayPerCellMs: 28,
      recoilPx: 5,
      recoilScale: 0.99,
      scoreBump: 0.14,
    };
  }
  if (value >= 512) {
    return {
      rings: [
        { className: 'shockwave-ring--hero', borderPx: 3, maxScale: 3.0, delayMs: 0, durationMs: 480, easing: EASE.defaultEffects },
        { className: 'shockwave-ring--accent', borderPx: 2, maxScale: 2.35, delayMs: 55, durationMs: 420, easing: EASE.defaultEffects },
      ],
      droplets: 9,
      dropletSpeed: 1.24,
      dropletPalette: 'high',
      flash: true,
      jostlePx: 10.5,
      jostleDeg: 5.2,
      squashRipple: 0.045,
      waveDelayPerCellMs: 22,
      recoilPx: 4,
      recoilScale: 0.992,
      scoreBump: 0.11,
    };
  }
  if (value >= 256) {
    return {
      rings: [
        { className: 'shockwave-ring--accent', borderPx: 3, maxScale: 2.7, delayMs: 0, durationMs: 440, easing: EASE.defaultEffects },
        { className: '', borderPx: 2, maxScale: 2.15, delayMs: 60, durationMs: 400, easing: EASE.defaultEffects },
      ],
      droplets: 8,
      dropletSpeed: 1.15,
      dropletPalette: 'mid',
      flash: true,
      jostlePx: 9.5,
      jostleDeg: 4.8,
      squashRipple: 0.04,
      waveDelayPerCellMs: 18,
      recoilPx: 3.5,
      recoilScale: 0.993,
      scoreBump: 0.1,
    };
  }
  if (value >= 64) {
    return {
      rings: [
        { className: 'shockwave-ring--accent', borderPx: 3, maxScale: 2.3, delayMs: 0, durationMs: 380, easing: EASE.defaultEffects },
        { className: '', borderPx: 1.5, maxScale: 1.75, delayMs: 60, durationMs: 340, easing: EASE.defaultEffects },
      ],
      droplets: 6,
      dropletSpeed: 1.0,
      dropletPalette: 'mid',
      flash: false,
      jostlePx: 7,
      jostleDeg: 3.5,
      squashRipple: 0.03,
      waveDelayPerCellMs: 10,
      recoilPx: 2.5,
      recoilScale: 0.996,
      scoreBump: 0.08,
    };
  }
  if (value >= 16) {
    return {
      rings: [
        { className: 'shockwave-ring--accent', borderPx: 2.5, maxScale: 1.85, delayMs: 0, durationMs: 310, easing: EASE.defaultEffects },
      ],
      droplets: 4,
      dropletSpeed: 0.84,
      dropletPalette: 'crimson',
      flash: false,
      jostlePx: 4.5,
      jostleDeg: 2.2,
      squashRipple: 0.015,
      waveDelayPerCellMs: 0,
      recoilPx: 1.5,
      recoilScale: 0.998,
      scoreBump: 0.06,
    };
  }
  return {
    rings: [
      { className: '', borderPx: 2, maxScale: 1.45, delayMs: 0, durationMs: 240, easing: EASE.fastEffects },
    ],
    droplets: value >= 8 ? 3 : 0,
    dropletSpeed: 0.68,
    dropletPalette: 'crimson',
    flash: false,
    jostlePx: 2.5,
    jostleDeg: 1.2,
    squashRipple: 0,
    waveDelayPerCellMs: 0,
    recoilPx: 0,
    recoilScale: 1,
    scoreBump: 0.045,
  };
}

class TileActor {
  constructor(id, idx, value, px, py, tileValueClass) {
    this.id = id;
    this.idx = idx;
    this.value = value;
    this.tileValueClass = tileValueClass;
    this.retiring = false;
    this.elevated = false;
    this.lastRadius = -1;
    this.lastElevated = false;
    this.lastMerged = false;

    const el = document.createElement('div');
    el.className = `tile ${tileValueClass(value)}`;
    el.dataset.tileId = String(id);
    el.dataset.digits = String(String(value).length);

    const shadowRest = document.createElement('div');
    shadowRest.className = 'tile-shadow tile-shadow-rest';

    const shadowLift = document.createElement('div');
    shadowLift.className = 'tile-shadow tile-shadow-lift';

    const inner = document.createElement('div');
    inner.className = 'tile-inner';

    const text = document.createElement('span');
    text.className = 'tile-value-text';
    text.textContent = String(value);

    const pressRing = document.createElement('span');
    pressRing.className = 'tile-press-ring';
    pressRing.setAttribute('aria-hidden', 'true');

    inner.appendChild(text);
    inner.appendChild(pressRing);
    el.appendChild(shadowRest);
    el.appendChild(shadowLift);
    el.appendChild(inner);

    this.el = el;
    this.shadowRest = shadowRest;
    this.shadowLift = shadowLift;
    this.inner = inner;
    this.text = text;
    this.pressRing = pressRing;

    // Position in board tile-layer local pixels (velocity carries seamlessly across anchor updates)
    this.x = makeSpring(px, SPRINGS.defaultSpatial, 0.04, 0.15);
    this.y = makeSpring(py, SPRINGS.defaultSpatial, 0.04, 0.15);
    this.jostleX = makeSpring(0, SPRINGS.jostle, 0.04, 0.15);
    this.jostleY = makeSpring(0, SPRINGS.jostle, 0.04, 0.15);
    this.lift = makeSpring(0, SPRINGS.fastSpatial, 0.002, 0.004);
    this.liftAlpha = makeSpring(0, SPRINGS.fastEffects, 0.003, 0.006);
    this.scaleX = makeSpring(1, SPRINGS.defaultSpatial, 0.001, 0.002);
    this.scaleY = makeSpring(1, SPRINGS.defaultSpatial, 0.001, 0.002);
    this.rot = makeSpring(0, SPRINGS.tilt, 0.02, 0.06);
    this.radius = makeSpring(RADIUS_REST, SPRINGS.fastSpatial, 0.05, 0.1);
    this.opacity = makeSpring(1, SPRINGS.fastEffects, 0.004, 0.008);
    this.render();
  }

  setValue(nextValue) {
    if (this.value === nextValue) return;
    this.value = nextValue;
    this.el.className = `tile ${this.tileValueClass(nextValue)}`;
    this.el.dataset.digits = String(String(nextValue).length);
    this.text.textContent = String(nextValue);
  }

  setElevated(flag) {
    if (this.lastElevated === flag) return;
    this.lastElevated = flag;
    this.elevated = flag;
    this.el.dataset.elevated = flag ? 'true' : 'false';
  }

  setMergedFlag(flag) {
    if (this.lastMerged === flag) return;
    this.lastMerged = flag;
    this.el.dataset.merged = flag ? 'true' : 'false';
  }

  setRetiring(flag) {
    this.retiring = flag;
    this.el.dataset.retiring = flag ? 'true' : 'false';
  }

  triggerPressRing(reduced) {
    if (reduced || !this.pressRing.animate) return;
    this.pressRing.getAnimations().forEach((a) => a.cancel());
    this.pressRing.animate(
      [
        { opacity: 0.34, transform: 'scale(0.45)' },
        { opacity: 0, transform: 'scale(1.65)' },
      ],
      {
        duration: 280,
        easing: EASE.fastEffects,
        fill: 'none',
      },
    );
  }

  step(dt) {
    let active = false;
    if (stepSpring(this.x, dt)) active = true;
    if (stepSpring(this.y, dt)) active = true;
    if (stepSpring(this.jostleX, dt)) active = true;
    if (stepSpring(this.jostleY, dt)) active = true;
    if (stepSpring(this.lift, dt)) active = true;
    if (stepSpring(this.liftAlpha, dt)) active = true;
    if (stepSpring(this.scaleX, dt)) active = true;
    if (stepSpring(this.scaleY, dt)) active = true;
    if (stepSpring(this.rot, dt)) active = true;
    if (stepSpring(this.radius, dt)) active = true;
    if (stepSpring(this.opacity, dt)) active = true;
    return active;
  }

  snapAll() {
    snapSpring(this.x, this.x.target);
    snapSpring(this.y, this.y.target);
    snapSpring(this.jostleX, 0);
    snapSpring(this.jostleY, 0);
    snapSpring(this.lift, 0);
    snapSpring(this.liftAlpha, 0);
    snapSpring(this.scaleX, 1);
    snapSpring(this.scaleY, 1);
    snapSpring(this.rot, 0);
    snapSpring(this.radius, RADIUS_REST);
    snapSpring(this.opacity, this.retiring ? 0 : 1);
    this.setElevated(false);
    this.setMergedFlag(false);
  }

  render() {
    const tx = this.x.x + this.jostleX.x;
    const ty = this.y.x + this.jostleY.x;
    const liftFactor = clamp(this.lift.x, -0.15, 1.35);
    const liftScale = 1 + liftFactor * 0.055;
    const sx = Math.max(0.1, this.scaleX.x * liftScale);
    const sy = Math.max(0.1, this.scaleY.x * liftScale);
    const rot = clamp(this.rot.x, -8, 8);
    const op = clamp(this.opacity.x, 0, 1);
    const liftAlpha = clamp(this.liftAlpha.x, 0, 1);

    this.el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    this.el.style.opacity = op >= 0.999 ? '1' : op.toFixed(3);

    const r = clamp(this.radius.x, 12, 30);
    if (Math.abs(r - this.lastRadius) >= 0.08) {
      this.lastRadius = r;
      this.el.style.setProperty('--tile-radius', `${r.toFixed(2)}px`);
    }

    // Compositor-only two-layer neutral dynamic elevation shadows
    this.shadowRest.style.opacity = (1 - liftAlpha).toFixed(3);
    this.shadowLift.style.opacity = liftAlpha.toFixed(3);
    if (liftAlpha > 0.005) {
      const shX = clamp(-rot * 0.85, -8, 8);
      const shY = liftAlpha * 10 + 3;
      const shScale = 1 + liftAlpha * 0.03;
      this.shadowLift.style.transform = `translate3d(${shX.toFixed(2)}px, ${shY.toFixed(2)}px, 0) scale(${shScale.toFixed(4)})`;
    } else {
      this.shadowLift.style.transform = 'translate3d(0, 0, 0) scale(1)';
    }

    this.setElevated(liftAlpha > 0.08 || this.lastMerged);
  }
}

export class BoardMotionEngine {
  constructor({ boardSurface, previewLayer, previewOverlayLayer, fxLayer, tileLayer, scoreBox, tileValueClass }) {
    this.boardSurface = boardSurface;
    this.previewLayer = previewLayer;
    this.previewOverlayLayer = previewOverlayLayer;
    this.fxLayer = fxLayer;
    this.tileLayer = tileLayer;
    this.scoreBox = scoreBox;
    this.tileValueClass = tileValueClass;

    this.nextActorId = 1;
    this.cellActors = new Array(16).fill(null);
    this.retiringActors = [];
    this.pendingTimers = new Set();
    this.pendingFlushes = [];

    this.boardRecoilX = makeSpring(0, SPRINGS.slowSpatial, 0.04, 0.1);
    this.boardRecoilY = makeSpring(0, SPRINGS.slowSpatial, 0.04, 0.1);
    this.boardRecoilScale = makeSpring(1, SPRINGS.slowSpatial, 0.0008, 0.002);
    this.scoreScale = makeSpring(1, SPRINGS.fastSpatial, 0.001, 0.003);

    this.metrics = { pad: 12, gap: 12, cell: 80, stride: 92, innerWidth: 356, slotOffsets: null };
    this.previewKey = '';
    this.previewRefs = null;
    this.heldCellIdx = -1;
    this.hintTimer = null;
    this.hintActive = false;

    this.rafId = 0;
    this.lastFrameTime = 0;

    this.reducedMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.onReducedChange = () => {
      if (this.isReduced()) {
        this.snapBoardToRest();
      }
    };
    this.reducedMedia.addEventListener('change', this.onReducedChange);

    this.resizeObserver = null;
    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.boardSurface);
    }

    this.measure();
  }

  isReduced() {
    return this.reducedMedia.matches;
  }

  measure() {
    const cs = getComputedStyle(this.boardSurface);
    const pad = Number.parseFloat(cs.paddingLeft) || 12;
    const backdrop = this.boardSurface.querySelector('.grid-backdrop');
    const backdropCs = backdrop ? getComputedStyle(backdrop) : null;
    const gap = backdropCs
      ? (Number.parseFloat(backdropCs.columnGap) || Number.parseFloat(backdropCs.gap) || 12)
      : 12;
    const rowGap = backdropCs
      ? (Number.parseFloat(backdropCs.rowGap) || gap)
      : gap;
    const innerWidth = Math.max(0, this.tileLayer.clientWidth || (this.boardSurface.clientWidth - pad * 2));
    const innerHeight = Math.max(0, this.tileLayer.clientHeight || innerWidth);
    const cellW = Math.max(1, (innerWidth - gap * 3) / 4);
    const cellH = Math.max(1, (innerHeight - rowGap * 3) / 4);
    const strideX = cellW + gap;
    const strideY = cellH + rowGap;

    // Use exact floating-point grid track math with resolved columnGap/rowGap
    // so tiles match CSS Grid 1fr tracks to < 0.05px and stay immune to board transforms.
    const slotOffsets = new Array(16);
    for (let i = 0; i < 16; i += 1) {
      slotOffsets[i] = {
        x: (i % 4) * strideX,
        y: Math.floor(i / 4) * strideY,
      };
    }
    this.metrics = { pad, gap, cell: cellW, cellH, stride: strideX, strideY, innerWidth, slotOffsets };
    return this.metrics;
  }

  cellOrigin(idx) {
    if (this.metrics.slotOffsets?.[idx]) {
      return this.metrics.slotOffsets[idx];
    }
    const row = Math.floor(idx / 4);
    const col = idx % 4;
    return {
      x: col * this.metrics.stride,
      y: row * (this.metrics.strideY ?? this.metrics.stride),
    };
  }

  cellCenterInBoard(idx) {
    const o = this.cellOrigin(idx);
    return {
      x: this.metrics.pad + o.x + this.metrics.cell / 2,
      y: this.metrics.pad + o.y + this.metrics.cell / 2,
    };
  }

  hitTestCell(clientX, clientY) {
    const rect = this.tileLayer.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    if (lx < -4 || ly < -4 || lx > rect.width + 4 || ly > rect.height + 4) return -1;
    const col = clamp(Math.floor(lx / this.metrics.stride), 0, 3);
    const row = clamp(Math.floor(ly / (this.metrics.strideY ?? this.metrics.stride)), 0, 3);
    return row * 4 + col;
  }

  handleResize() {
    this.measure();
    for (let i = 0; i < 16; i += 1) {
      const actor = this.cellActors[i];
      if (!actor) continue;
      const o = this.cellOrigin(i);
      snapSpring(actor.x, o.x);
      snapSpring(actor.y, o.y);
      actor.render();
    }
    this.previewKey = '';
  }

  scheduleTimeout(fn, ms) {
    const id = setTimeout(() => {
      this.pendingTimers.delete(id);
      fn();
    }, ms);
    this.pendingTimers.add(id);
    return id;
  }

  flushPending() {
    for (const id of this.pendingTimers) {
      clearTimeout(id);
    }
    this.pendingTimers.clear();

    const flushes = this.pendingFlushes.splice(0);
    for (const fn of flushes) {
      fn();
    }

    // Remove retiring actors cleanly
    for (const actor of this.retiringActors) {
      actor.el.remove();
    }
    this.retiringActors = [];
  }

  wake() {
    if (this.rafId !== 0) return;
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame((now) => this.tick(now));
  }

  tick(now) {
    this.rafId = 0;
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = clamp(rawDt > 0 ? rawDt : 1 / 60, 1 / 240, MAX_FRAME_DT_S);

    let anyActive = false;

    for (let i = 0; i < 16; i += 1) {
      const actor = this.cellActors[i];
      if (!actor) continue;
      if (actor.step(dt)) anyActive = true;
      actor.render();
    }

    for (let i = this.retiringActors.length - 1; i >= 0; i -= 1) {
      const actor = this.retiringActors[i];
      const moving = actor.step(dt);
      actor.render();
      if (!moving || actor.opacity.x <= 0.01) {
        actor.el.remove();
        this.retiringActors.splice(i, 1);
      } else {
        anyActive = true;
      }
    }

    if (stepSpring(this.boardRecoilX, dt)) anyActive = true;
    if (stepSpring(this.boardRecoilY, dt)) anyActive = true;
    if (stepSpring(this.boardRecoilScale, dt)) anyActive = true;

    const brx = this.boardRecoilX.x;
    const bry = this.boardRecoilY.x;
    const brs = this.boardRecoilScale.x;
    if (Math.abs(brx) > 0.01 || Math.abs(bry) > 0.01 || Math.abs(brs - 1) > 0.0005) {
      this.boardSurface.style.transform = `translate3d(${brx.toFixed(2)}px, ${bry.toFixed(2)}px, 0) scale(${brs.toFixed(4)})`;
    } else if (this.boardSurface.style.transform) {
      this.boardSurface.style.transform = '';
    }

    if (this.scoreBox) {
      if (stepSpring(this.scoreScale, dt)) anyActive = true;
      const ss = this.scoreScale.x;
      if (Math.abs(ss - 1) > 0.001) {
        this.scoreBox.style.transform = `scale(${ss.toFixed(4)})`;
      } else if (this.scoreBox.style.transform) {
        this.scoreBox.style.transform = '';
      }
    }

    if (anyActive) {
      this.rafId = requestAnimationFrame((t) => this.tick(t));
    }
  }

  snapBoardToRest() {
    this.flushPending();
    this.heldCellIdx = -1;
    for (let i = 0; i < 16; i += 1) {
      const actor = this.cellActors[i];
      if (!actor) continue;
      const o = this.cellOrigin(i);
      actor.x.target = o.x;
      actor.y.target = o.y;
      actor.snapAll();
      actor.render();
    }
    snapSpring(this.boardRecoilX, 0);
    snapSpring(this.boardRecoilY, 0);
    snapSpring(this.boardRecoilScale, 1);
    snapSpring(this.scoreScale, 1);
    this.boardSurface.style.transform = '';
    if (this.scoreBox) this.scoreBox.style.transform = '';
  }

  createActor(idx, value) {
    const o = this.cellOrigin(idx);
    const actor = new TileActor(this.nextActorId, idx, value, o.x, o.y, this.tileValueClass);
    this.nextActorId += 1;
    this.tileLayer.appendChild(actor.el);
    return actor;
  }

  resetBoard(cells, { animateAll = true } = {}) {
    this.flushPending();
    this.clearPreview();
    this.measure();
    this.heldCellIdx = -1;

    for (let i = 0; i < 16; i += 1) {
      if (this.cellActors[i]) {
        this.cellActors[i].el.remove();
        this.cellActors[i] = null;
      }
    }
    this.tileLayer.replaceChildren();
    if (this.fxLayer) {
      this.fxLayer.replaceChildren();
    }

    const reduced = this.isReduced();
    let spawnIndex = 0;
    for (let i = 0; i < 16; i += 1) {
      const value = cells[i];
      if (value <= 0) continue;
      const actor = this.createActor(i, value);
      this.cellActors[i] = actor;
      if (animateAll) {
        if (reduced) {
          snapSpring(actor.opacity, 0);
          actor.opacity.target = 1;
          actor.render();
        } else {
          snapSpring(actor.scaleX, 0.55);
          snapSpring(actor.scaleY, 0.55);
          snapSpring(actor.radius, RADIUS_MERGE_PEAK);
          snapSpring(actor.opacity, 0);
          setSpringConfig(actor.scaleX, SPRINGS.defaultSpatial);
          setSpringConfig(actor.scaleY, SPRINGS.defaultSpatial);
          const delay = spawnIndex * 36;
          spawnIndex += 1;
          actor.render();
          if (delay === 0) {
            actor.scaleX.target = 1;
            actor.scaleY.target = 1;
            actor.radius.target = RADIUS_REST;
            actor.opacity.target = 1;
          } else {
            this.scheduleTimeout(() => {
              if (this.cellActors[i] !== actor) return;
              actor.scaleX.target = 1;
              actor.scaleY.target = 1;
              actor.radius.target = RADIUS_REST;
              actor.opacity.target = 1;
              this.wake();
            }, delay);
          }
        }
      }
    }
    this.wake();
  }

  syncStatic(cells) {
    this.flushPending();
    this.clearPreview();
    this.measure();
    this.heldCellIdx = -1;

    const reduced = this.isReduced();
    for (let i = 0; i < 16; i += 1) {
      const val = cells[i];
      const existing = this.cellActors[i];
      if (val <= 0) {
        if (existing) {
          existing.el.remove();
          this.cellActors[i] = null;
        }
        continue;
      }
      if (existing) {
        const o = this.cellOrigin(i);
        existing.setValue(val);
        existing.setMergedFlag(false);
        existing.setRetiring(false);
        existing.x.target = o.x;
        existing.y.target = o.y;
        existing.jostleX.target = 0;
        existing.jostleY.target = 0;
        existing.lift.target = 0;
        existing.liftAlpha.target = 0;
        existing.rot.target = 0;
        existing.radius.target = RADIUS_REST;
        existing.scaleX.target = 1;
        existing.scaleY.target = 1;
        existing.opacity.target = 1;
        if (reduced) existing.snapAll();
        existing.render();
      } else {
        const actor = this.createActor(i, val);
        this.cellActors[i] = actor;
        if (!reduced) {
          snapSpring(actor.scaleX, 0.72);
          snapSpring(actor.scaleY, 0.72);
          snapSpring(actor.radius, RADIUS_LIFT);
          snapSpring(actor.opacity, 0);
          actor.scaleX.target = 1;
          actor.scaleY.target = 1;
          actor.radius.target = RADIUS_REST;
          actor.opacity.target = 1;
        }
      }
    }
    this.wake();
  }

  /* ========================================================================
     Hold / Drag / Aim Physics
     ======================================================================== */

  beginHold(cellIdx) {
    this.heldCellIdx = cellIdx;
    if (this.isReduced()) return;

    const pressedActor = cellIdx >= 0 ? this.cellActors[cellIdx] : null;
    for (let i = 0; i < 16; i += 1) {
      const actor = this.cellActors[i];
      if (!actor) continue;
      if (actor === pressedActor) {
        setSpringConfig(actor.lift, SPRINGS.fastSpatial);
        setSpringConfig(actor.scaleX, SPRINGS.fastSpatial);
        setSpringConfig(actor.scaleY, SPRINGS.fastSpatial);
        actor.lift.target = 1;
        actor.liftAlpha.target = 1;
        actor.radius.target = RADIUS_LIFT;
        actor.scaleX.target = 1.02;
        actor.scaleY.target = 1.02;
        actor.triggerPressRing(false);
      } else if (pressedActor) {
        // Subtle neighbor micro-settle so the grabbed tile pops forward
        actor.scaleX.target = 0.985;
        actor.scaleY.target = 0.985;
      }
    }
    this.wake();
  }

  updateHoldJitter(cellIdx, dx, dy) {
    if (this.isReduced()) return;
    const actor = cellIdx >= 0 ? this.cellActors[cellIdx] : null;
    if (!actor) return;
    actor.rot.target = clamp(dx * 0.28, -4, 4);
    actor.x.target = this.cellOrigin(cellIdx).x + clamp(dx * 0.22, -4, 4);
    actor.y.target = this.cellOrigin(cellIdx).y + clamp(dy * 0.22, -4, 4);
    this.wake();
  }

  ensurePreviewElements(dir, preview, isBlocked) {
    const key = isBlocked
      ? `blocked:${dir}`
      : `${dir}:${preview.moves.map((m) => `${m.src}>${m.dest}:${m.mergeVal}`).join(',')}`;

    if (this.previewKey === key && this.previewRefs) {
      return this.previewRefs;
    }

    this.previewKey = key;
    const { pad, cell } = this.metrics;
    const cellH = this.metrics.cellH ?? cell;
    const backFrag = document.createDocumentFragment();
    const frontFrag = document.createDocumentFragment();
    const refs = { items: [], wall: null };

    if (isBlocked) {
      const wall = document.createElement('div');
      wall.className = 'preview-wall';
      const thickness = 3;
      const span = '62%';
      if (dir === 0) {
        wall.style.cssText = `inset-block-start: ${Math.max(4, pad * 0.45)}px; inset-inline-start: 19%; inline-size: ${span}; block-size: ${thickness}px;`;
      } else if (dir === 2) {
        wall.style.cssText = `inset-block-end: ${Math.max(4, pad * 0.45)}px; inset-inline-start: 19%; inline-size: ${span}; block-size: ${thickness}px;`;
      } else if (dir === 3) {
        wall.style.cssText = `inset-inline-start: ${Math.max(4, pad * 0.45)}px; inset-block-start: 19%; block-size: ${span}; inline-size: ${thickness}px;`;
      } else {
        wall.style.cssText = `inset-inline-end: ${Math.max(4, pad * 0.45)}px; inset-block-start: 19%; block-size: ${span}; inline-size: ${thickness}px;`;
      }
      frontFrag.appendChild(wall);
      refs.wall = wall;
      this.previewLayer.replaceChildren(backFrag);
      if (this.previewOverlayLayer) {
        this.previewOverlayLayer.replaceChildren(frontFrag);
      }
      this.previewRefs = refs;
      return refs;
    }

    const mergeTargets = new Map();
    const slideTargets = new Set();

    for (const m of preview.moves) {
      if (m.dest === m.src && m.mergeVal === 0) continue;

      if (m.mergeVal > 0) {
        mergeTargets.set(m.dest, m.mergeVal);
      } else {
        slideTargets.add(m.dest);
      }

      if (m.dest !== m.src) {
        // Directional connector stem spanning from source edge toward destination center
        const from = this.cellCenterInBoard(m.src);
        const to = this.cellCenterInBoard(m.dest);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const len = Math.hypot(dx, dy);
        const edgeInset = cell * 0.36;
        const stemLen = Math.max(8, len - edgeInset - cell * 0.22);
        const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
        const ux = dx / (len || 1);
        const uy = dy / (len || 1);
        const startX = from.x + ux * edgeInset;
        const startY = from.y + uy * edgeInset;

        const stem = document.createElement('div');
        stem.className = `preview-stem${m.mergeVal > 0 ? ' preview-stem--merge' : ''}`;
        stem.style.left = `${startX.toFixed(1)}px`;
        stem.style.top = `${(startY - 1).toFixed(1)}px`;
        stem.style.width = `${stemLen.toFixed(1)}px`;
        stem.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
        backFrag.appendChild(stem);
        refs.items.push({ el: stem, kind: 'stem', merge: m.mergeVal > 0 });
      }
    }

    // Dashed landing target ghosts for sliding non-merging tiles (underneath moving tiles)
    for (const destIdx of slideTargets) {
      const o = this.cellOrigin(destIdx);
      const ghost = document.createElement('div');
      ghost.className = 'preview-ghost';
      ghost.style.left = `${(pad + o.x).toFixed(2)}px`;
      ghost.style.top = `${(pad + o.y).toFixed(2)}px`;
      ghost.style.width = `${cell.toFixed(2)}px`;
      ghost.style.height = `${cellH.toFixed(2)}px`;
      backFrag.appendChild(ghost);
      refs.items.push({ el: ghost, kind: 'ghost' });
    }

    // Solid merge-target rings + projected merged value badge (above tile-layer!)
    for (const [destIdx, mergeVal] of mergeTargets.entries()) {
      const o = this.cellOrigin(destIdx);
      const target = document.createElement('div');
      target.className = 'preview-merge';
      target.style.left = `${(pad + o.x).toFixed(2)}px`;
      target.style.top = `${(pad + o.y).toFixed(2)}px`;
      target.style.width = `${cell.toFixed(2)}px`;
      target.style.height = `${cellH.toFixed(2)}px`;

      const badge = document.createElement('span');
      badge.className = `preview-merge-badge ${this.tileValueClass(mergeVal)}`;
      badge.textContent = String(mergeVal);
      target.appendChild(badge);

      frontFrag.appendChild(target);
      refs.items.push({ el: target, kind: 'merge' });
    }

    this.previewLayer.replaceChildren(backFrag);
    if (this.previewOverlayLayer) {
      this.previewOverlayLayer.replaceChildren(frontFrag);
    }
    this.previewRefs = refs;
    return refs;
  }

  applyDragPreview({ dir, preview, alongPx, velocityPxPerSec = 0, progress = 1 }) {
    const p = clamp(progress, 0.25, 1);
    const refs = this.ensurePreviewElements(dir, preview, false);

    for (const item of refs.items) {
      if (item.kind === 'ghost') {
        item.el.style.opacity = (0.68 * p).toFixed(3);
      } else if (item.kind === 'stem') {
        item.el.style.opacity = ((item.merge ? 0.78 : 0.5) * p).toFixed(3);
      } else if (item.kind === 'merge') {
        item.el.style.opacity = clamp(p * 1.15, 0.45, 1).toFixed(3);
      }
    }

    const moveMap = new Map();
    const mergeDestSet = new Set();
    for (const m of preview.moves) {
      moveMap.set(m.src, m);
      if (m.mergeVal > 0) mergeDestSet.add(m.dest);
    }

    if (this.isReduced()) {
      for (let i = 0; i < 16; i += 1) {
        const actor = this.cellActors[i];
        if (!actor) continue;
        snapSpring(actor.opacity, mergeDestSet.has(i) ? 0.62 : 1);
        actor.render();
      }
      return;
    }

    const vec = DIR_VEC[dir];
    const speed = Math.abs(velocityPxPerSec);
    const stretch = 1 + Math.min(speed * 0.00028, 0.045);
    const invStretch = 1 / stretch;
    const isHoriz = vec.x !== 0;
    const tiltDeg = clamp(velocityPxPerSec * 0.012, -6, 6);

    for (let i = 0; i < 16; i += 1) {
      const actor = this.cellActors[i];
      if (!actor) continue;
      const o = this.cellOrigin(i);
      const m = moveMap.get(i);
      const isMoving = m && (m.dest !== m.src || m.mergeVal > 0);
      const isPressed = i === this.heldCellIdx;
      const isMergeDest = mergeDestSet.has(i);

      if (isMoving) {
        const destOrigin = this.cellOrigin(m.dest);
        const destDelta = Math.hypot(destOrigin.x - o.x, destOrigin.y - o.y);
        const maxTrack = Math.max(destDelta * 0.72, m.mergeVal > 0 ? 6 : 0);
        const dragDist = Math.min(Math.max(0, alongPx) * 0.42, maxTrack);

        actor.x.target = o.x + vec.x * dragDist;
        actor.y.target = o.y + vec.y * dragDist;
        actor.lift.target = m.mergeVal > 0 ? 0.85 : 0.65;
        actor.liftAlpha.target = m.mergeVal > 0 ? 0.9 : 0.7;
        actor.radius.target = RADIUS_LIFT;
        actor.rot.target = isHoriz ? tiltDeg * Math.sign(vec.x || 1) * 0.75 : clamp(tiltDeg * 0.35, -3.5, 3.5);
        actor.scaleX.target = isHoriz ? stretch : invStretch;
        actor.scaleY.target = isHoriz ? invStretch : stretch;
        actor.opacity.target = isMergeDest ? 0.68 : 1;
      } else {
        // Stationary tiles stay grounded so moving tiles clearly separate visually
        actor.x.target = o.x;
        actor.y.target = o.y;
        actor.lift.target = isPressed ? 0.35 : 0;
        actor.liftAlpha.target = isPressed ? 0.4 : 0;
        actor.radius.target = RADIUS_REST;
        actor.rot.target = 0;
        actor.scaleX.target = 1;
        actor.scaleY.target = 1;
        actor.opacity.target = isMergeDest ? 0.68 : 0.94;
      }
    }
    this.wake();
  }

  applyBlockedPreview({ dir, alongPx }) {
    const refs = this.ensurePreviewElements(dir, null, true);
    const ratio = clamp(Math.max(0, alongPx) / 52, 0.15, 1);
    if (refs.wall) {
      refs.wall.style.opacity = (0.55 * ratio).toFixed(3);
    }

    if (this.isReduced()) return;

    const vec = DIR_VEC[dir];
    const disp = 10 * Math.tanh(Math.max(0, alongPx) / 42);
    for (let i = 0; i < 16; i += 1) {
      const actor = this.cellActors[i];
      if (!actor) continue;
      const o = this.cellOrigin(i);
      actor.x.target = o.x + vec.x * disp;
      actor.y.target = o.y + vec.y * disp;
      actor.lift.target = 0.2 * ratio;
      actor.liftAlpha.target = 0.25 * ratio;
      actor.rot.target = vec.x * disp * 0.22;
      actor.scaleX.target = 1 - Math.abs(vec.x) * 0.015 * ratio;
      actor.scaleY.target = 1 - Math.abs(vec.y) * 0.015 * ratio;
      actor.opacity.target = 1;
    }
    this.wake();
  }

  showHint(dir, preview, durationMs = 1400) {
    if (!preview?.changed) return;
    this.clearHint();
    this.hintActive = true;
    this.boardSurface.dataset.hintActive = 'true';
    this.applyDragPreview({
      dir,
      preview,
      alongPx: this.isReduced() ? 0 : 18,
      velocityPxPerSec: 0,
      progress: 1,
    });
    this.hintTimer = setTimeout(() => {
      this.hintTimer = null;
      this.clearHint();
    }, durationMs);
  }

  clearHint() {
    if (this.hintTimer !== null) {
      clearTimeout(this.hintTimer);
      this.hintTimer = null;
    }
    if (!this.hintActive) return;
    this.hintActive = false;
    delete this.boardSurface.dataset.hintActive;
    this.clearPreview();
    if (!this.isReduced()) {
      for (let i = 0; i < 16; i += 1) {
        const actor = this.cellActors[i];
        if (!actor) continue;
        const o = this.cellOrigin(i);
        setSpringConfig(actor.x, SPRINGS.defaultSpatial);
        setSpringConfig(actor.y, SPRINGS.defaultSpatial);
        actor.x.target = o.x;
        actor.y.target = o.y;
        actor.lift.target = 0;
        actor.liftAlpha.target = 0;
        actor.radius.target = RADIUS_REST;
        actor.scaleX.target = 1;
        actor.scaleY.target = 1;
        actor.rot.target = 0;
        actor.opacity.target = 1;
      }
      this.wake();
    }
  }

  clearPreview() {
    if (this.hintTimer !== null) {
      clearTimeout(this.hintTimer);
      this.hintTimer = null;
    }
    if (this.hintActive) {
      this.hintActive = false;
      delete this.boardSurface.dataset.hintActive;
    }
    this.previewKey = '';
    this.previewRefs = null;
    this.previewLayer.replaceChildren();
    if (this.previewOverlayLayer) {
      this.previewOverlayLayer.replaceChildren();
    }
    for (let i = 0; i < 16; i += 1) {
      const actor = this.cellActors[i];
      if (actor && !actor.retiring && actor.opacity.target < 1) {
        actor.opacity.target = 1;
        if (this.isReduced()) {
          snapSpring(actor.opacity, 1);
          actor.render();
        }
      }
    }
  }

  /* ========================================================================
     Commit / Cancel / Shockwaves / Neighbor Jostle
     ======================================================================== */

  cancelMove({ dir = null, blocked = false, releaseVx = 0, releaseVy = 0 } = {}) {
    this.clearPreview();
    this.heldCellIdx = -1;

    if (this.isReduced()) {
      this.snapBoardToRest();
      return;
    }

    const vec = blocked && dir !== null ? DIR_VEC[dir] : null;

    for (let i = 0; i < 16; i += 1) {
      const actor = this.cellActors[i];
      if (!actor) continue;
      const o = this.cellOrigin(i);
      setSpringConfig(actor.x, SPRINGS.defaultSpatial);
      setSpringConfig(actor.y, SPRINGS.defaultSpatial);
      actor.x.target = o.x;
      actor.y.target = o.y;
      if (blocked && vec) {
        actor.x.v += vec.x * 110;
        actor.y.v += vec.y * 110;
        actor.jostleX.v += vec.x * 95;
        actor.jostleY.v += vec.y * 95;
      } else {
        actor.x.v += clamp(releaseVx * 0.35, -360, 360);
        actor.y.v += clamp(releaseVy * 0.35, -360, 360);
      }
      actor.lift.target = 0;
      actor.liftAlpha.target = 0;
      actor.radius.target = RADIUS_REST;
      actor.scaleX.target = 1;
      actor.scaleY.target = 1;
      actor.rot.target = 0;
      actor.opacity.target = 1;
    }
    this.wake();
  }

  emitShockwave(destIdx, value) {
    if (this.isReduced()) return;
    const spec = getMergeTierSpec(value);
    const center = this.cellCenterInBoard(destIdx);
    const size = this.metrics.cell;

    for (const r of spec.rings) {
      const ring = document.createElement('div');
      ring.className = `shockwave-ring ${r.className}`.trim();
      ring.style.left = `${(center.x - size / 2).toFixed(1)}px`;
      ring.style.top = `${(center.y - size / 2).toFixed(1)}px`;
      ring.style.width = `${size.toFixed(1)}px`;
      ring.style.height = `${size.toFixed(1)}px`;
      ring.style.borderWidth = `${r.borderPx}px`;
      ring.style.opacity = '0';
      this.fxLayer.appendChild(ring);

      if (ring.animate) {
        const anim = ring.animate(
          [
            { opacity: 0.78, transform: 'scale(0.76)' },
            { opacity: 0, transform: `scale(${r.maxScale})` },
          ],
          {
            delay: r.delayMs,
            duration: r.durationMs,
            easing: r.easing,
            fill: 'none',
          },
        );
        anim.finished.finally(() => ring.remove());
      } else {
        ring.remove();
      }
    }

    if (spec.droplets > 0) {
      this.emitDroplets(destIdx, value, spec);
    }

    if (spec.flash) {
      const flash = document.createElement('div');
      flash.className = 'fx-flash';
      this.fxLayer.appendChild(flash);
      if (flash.animate) {
        const anim = flash.animate(
          [
            { opacity: 0 },
            { opacity: 1, offset: 0.25 },
            { opacity: 0 },
          ],
          {
            duration: 160,
            easing: EASE.fastEffects,
            fill: 'none',
          },
        );
        anim.finished.finally(() => flash.remove());
      } else {
        flash.remove();
      }
    }
  }

  emitDroplets(destIdx, value, specOverride = null) {
    if (this.isReduced()) return;
    const spec = specOverride ?? getMergeTierSpec(value);
    const count = spec.droplets || 0;
    if (count <= 0 || !this.fxLayer) return;

    const center = this.cellCenterInBoard(destIdx);
    const cellSize = this.metrics.cell || 80;
    const speedScale = (spec.dropletSpeed || 1) * (cellSize / 82);
    const palette = spec.dropletPalette || 'crimson';

    const classPool =
      palette === 'apex'
        ? ['blood-droplet--crimson', 'blood-droplet--bright', 'blood-droplet--brass', 'blood-droplet--bone']
        : palette === 'high'
          ? ['blood-droplet--crimson', 'blood-droplet--bright', 'blood-droplet--brass']
          : palette === 'mid'
            ? ['blood-droplet--crimson', 'blood-droplet--bright', 'blood-droplet--claret']
            : ['blood-droplet--crimson', 'blood-droplet--claret'];

    for (let i = 0; i < count; i += 1) {
      const drop = document.createElement('div');
      const toneClass = classPool[i % classPool.length];
      drop.className = `blood-droplet ${toneClass}`;

      const sizePx = (value >= 512 ? 7 : value >= 64 ? 6 : 5) + ((i * 7) % 4);
      drop.style.left = `${(center.x - sizePx / 2).toFixed(1)}px`;
      drop.style.top = `${(center.y - sizePx / 2).toFixed(1)}px`;
      drop.style.width = `${sizePx}px`;
      drop.style.height = `${sizePx}px`;

      // Evenly spread around 360deg with deterministic organic jitter so bursts look natural
      const angle = ((Math.PI * 2) / count) * i + (((destIdx * 13 + i * 19) % 10) - 5) * 0.08;
      const dist = (34 + ((destIdx * 17 + i * 29) % 26)) * speedScale;
      const dx = Math.cos(angle) * dist;
      const dyBase = Math.sin(angle) * dist;
      const gravity = (24 + ((i * 11) % 18)) * speedScale;

      const xMid = dx * 0.58;
      const yMid = dyBase * 0.58 - 6 * speedScale;
      const xEnd = dx;
      const yEnd = dyBase + gravity;

      // Orient teardrop tail along travel direction
      const deg = (Math.atan2(dyBase, dx) * 180) / Math.PI - 45;
      const durMs = 340 + ((i * 37) % 140) + (value >= 256 ? 80 : 0);

      this.fxLayer.appendChild(drop);

      if (drop.animate) {
        const anim = drop.animate(
          [
            {
              transform: `translate3d(0px, 0px, 0) rotate(${deg.toFixed(1)}deg) scale(0.4)`,
              opacity: 0.96,
              offset: 0,
            },
            {
              transform: `translate3d(${xMid.toFixed(1)}px, ${yMid.toFixed(1)}px, 0) rotate(${(deg + 12).toFixed(1)}deg) scale(1.05)`,
              opacity: 0.92,
              offset: 0.42,
            },
            {
              transform: `translate3d(${xEnd.toFixed(1)}px, ${yEnd.toFixed(1)}px, 0) rotate(${(deg + 28).toFixed(1)}deg) scale(0.15)`,
              opacity: 0,
              offset: 1,
            },
          ],
          {
            duration: durMs,
            easing: EASE.defaultEffects,
            fill: 'none',
          },
        );
        const cleanup = () => drop.remove();
        anim.finished.then(cleanup, cleanup);
        this.scheduleTimeout(cleanup, durMs + 120);
      } else {
        drop.remove();
      }
    }
  }

  applyNeighborJostle(mergedCells) {
    if (this.isReduced() || mergedCells.length === 0) return;

    const mergedIdxSet = new Set(mergedCells.map((m) => m.idx));
    const accum = new Map();

    for (const m of mergedCells) {
      const spec = getMergeTierSpec(m.value);
      const mr = Math.floor(m.idx / 4);
      const mc = m.idx % 4;

      for (let i = 0; i < 16; i += 1) {
        if (mergedIdxSet.has(i) || !this.cellActors[i]) continue;
        const r = Math.floor(i / 4);
        const c = i % 4;
        const dx = c - mc;
        const dy = r - mr;
        const dist = Math.hypot(dx, dy);
        if (dist <= 0.01) continue;

        const atten = 1 / dist;
        const push = spec.jostlePx * atten;
        const ux = dx / dist;
        const uy = dy / dist;
        const entry = accum.get(i) ?? { jx: 0, jy: 0, rot: 0, squash: 0, delay: Infinity };
        entry.jx += ux * push;
        entry.jy += uy * push;
        entry.rot += (ux !== 0 ? Math.sign(ux) : 1) * spec.jostleDeg * atten;
        entry.squash = Math.max(entry.squash, spec.squashRipple * atten);
        entry.delay = Math.min(entry.delay, dist * spec.waveDelayPerCellMs);
        accum.set(i, entry);
      }
    }

    for (const [idx, impulse] of accum.entries()) {
      const actor = this.cellActors[idx];
      if (!actor) continue;
      const mag = Math.hypot(impulse.jx, impulse.jy);
      const clampFactor = mag > MAX_JOSTLE_PX ? MAX_JOSTLE_PX / mag : 1;
      const jx = impulse.jx * clampFactor;
      const jy = impulse.jy * clampFactor;
      const rot = clamp(impulse.rot, -6, 6);

      const fire = () => {
        if (this.cellActors[idx] !== actor) return;
        // Convert desired peak px push to spring velocity impulse (for zeta=0.65, k=420, peak ~ v * 0.029)
        actor.jostleX.v += jx * 34;
        actor.jostleY.v += jy * 34;
        actor.rot.v += rot * 24;
        if (impulse.squash > 0.004) {
          actor.scaleX.v += impulse.squash * 16;
          actor.scaleY.v -= impulse.squash * 16;
        }
        this.wake();
      };

      if (impulse.delay >= 12) {
        this.scheduleTimeout(fire, impulse.delay);
      } else {
        fire();
      }
    }
  }

  bumpScore(delta, maxMergeVal = 4) {
    if (this.isReduced() || !this.scoreBox || delta <= 0) return;
    const spec = getMergeTierSpec(maxMergeVal);
    setSpringConfig(this.scoreScale, SPRINGS.fastSpatial);
    this.scoreScale.v += spec.scoreBump * 28;
    this.wake();
  }

  commitMove({ dir, preview, nextCells, spawnIdx, mergedMask, releaseVx = 0, releaseVy = 0 }) {
    this.flushPending();
    this.clearPreview();
    this.measure();
    this.heldCellIdx = -1;

    const reduced = this.isReduced();
    const vec = DIR_VEC[dir];
    const isHoriz = vec.x !== 0;

    // Group Blood-WASM preview moves by destination cell
    const byDest = new Map();
    for (const m of preview.moves) {
      let arr = byDest.get(m.dest);
      if (!arr) {
        arr = [];
        byDest.set(m.dest, arr);
      }
      arr.push(m);
    }

    const oldActors = this.cellActors.slice();
    const nextActors = new Array(16).fill(null);
    const mergedCells = [];

    for (const [destIdx, sources] of byDest.entries()) {
      const destOrigin = this.cellOrigin(destIdx);
      const isMerge = (mergedMask & (1 << destIdx)) !== 0 || sources.length === 2;

      // Primary surviving actor: prefer the tile closer to dest or first valid source
      const primaryMove = sources[0];
      const primaryActor = oldActors[primaryMove.src] ?? this.createActor(primaryMove.src, nextCells[destIdx]);
      primaryActor.idx = destIdx;
      primaryActor.setRetiring(false);
      nextActors[destIdx] = primaryActor;

      const moved = primaryMove.src !== destIdx;
      const distCells = Math.abs(Math.floor(primaryMove.src / 4) - Math.floor(destIdx / 4)) +
        Math.abs((primaryMove.src % 4) - (destIdx % 4));

      if (reduced) {
        primaryActor.setValue(nextCells[destIdx]);
        primaryActor.x.target = destOrigin.x;
        primaryActor.y.target = destOrigin.y;
        primaryActor.snapAll();
        primaryActor.render();
      } else {
        setSpringConfig(primaryActor.x, SPRINGS.defaultSpatial);
        setSpringConfig(primaryActor.y, SPRINGS.defaultSpatial);
        primaryActor.x.target = destOrigin.x;
        primaryActor.y.target = destOrigin.y;
        primaryActor.x.v += clamp(releaseVx * 0.55, -720, 720);
        primaryActor.y.v += clamp(releaseVy * 0.55, -720, 720);
        primaryActor.lift.target = 0;
        primaryActor.liftAlpha.target = 0;
        primaryActor.radius.target = RADIUS_REST;
        primaryActor.rot.target = 0;
        primaryActor.scaleX.target = 1;
        primaryActor.scaleY.target = 1;
        primaryActor.opacity.target = 1;

        if (moved && !isMerge) {
          // Carry crisp impact squash-and-stretch on landing
          const kick = clamp(distCells * 0.032 + 0.025, 0.03, 0.09);
          primaryActor.scaleX.v += isHoriz ? -kick * 22 : kick * 22;
          primaryActor.scaleY.v += isHoriz ? kick * 22 : -kick * 22;
        }
      }

      if (isMerge) {
        const mergedVal = nextCells[destIdx];
        mergedCells.push({ idx: destIdx, value: mergedVal });
        primaryActor.setMergedFlag(true);

        // Retiring partner slides smoothly into dest behind the surviving tile
        if (sources.length > 1) {
          const secondaryMove = sources[1];
          const secondaryActor = oldActors[secondaryMove.src];
          if (secondaryActor && secondaryActor !== primaryActor) {
            if (reduced) {
              secondaryActor.el.remove();
            } else {
              secondaryActor.setRetiring(true);
              setSpringConfig(secondaryActor.x, SPRINGS.defaultSpatial);
              setSpringConfig(secondaryActor.y, SPRINGS.defaultSpatial);
              secondaryActor.x.target = destOrigin.x;
              secondaryActor.y.target = destOrigin.y;
              secondaryActor.x.v += clamp(releaseVx * 0.55, -720, 720);
              secondaryActor.y.v += clamp(releaseVy * 0.55, -720, 720);
              secondaryActor.lift.target = 0;
              secondaryActor.liftAlpha.target = 0;
              secondaryActor.rot.target = 0;
              secondaryActor.scaleX.target = 0.88;
              secondaryActor.scaleY.target = 0.88;
              secondaryActor.opacity.target = 0;
              this.retiringActors.push(secondaryActor);
            }
          }
        }

        if (!reduced) {
          const promote = () => {
            primaryActor.setValue(mergedVal);
            primaryActor.setMergedFlag(false);
            setSpringConfig(primaryActor.scaleX, SPRINGS.fastSpatial);
            setSpringConfig(primaryActor.scaleY, SPRINGS.fastSpatial);
            snapSpring(primaryActor.scaleX, 0.88);
            snapSpring(primaryActor.scaleY, 0.88);
            primaryActor.scaleX.target = 1;
            primaryActor.scaleY.target = 1;
            primaryActor.scaleX.v = mergedVal >= 256 ? 4.4 : 3.2;
            primaryActor.scaleY.v = mergedVal >= 256 ? 4.4 : 3.2;
            snapSpring(primaryActor.radius, RADIUS_MERGE_PEAK);
            primaryActor.radius.target = RADIUS_REST;
            primaryActor.render();
            this.emitShockwave(destIdx, mergedVal);
            this.wake();
          };
          this.pendingFlushes.push(() => {
            primaryActor.setValue(mergedVal);
            primaryActor.setMergedFlag(false);
          });
          this.scheduleTimeout(promote, 65);
        }
      }
    }

    // Any orphaned old actors (defensive cleanup)
    for (let i = 0; i < 16; i += 1) {
      const a = oldActors[i];
      if (!a) continue;
      if (!nextActors.includes(a) && !this.retiringActors.includes(a)) {
        a.el.remove();
      }
    }

    this.cellActors = nextActors;

    // Neighbor jostle + board micro-recoil for merges
    if (!reduced && mergedCells.length > 0) {
      let maxVal = 0;
      for (const m of mergedCells) {
        if (m.value > maxVal) maxVal = m.value;
      }
      const spec = getMergeTierSpec(maxVal);
      if (spec.recoilPx > 0) {
        const recoilApply = () => {
          this.boardRecoilX.v += vec.x * spec.recoilPx * 26;
          this.boardRecoilY.v += vec.y * spec.recoilPx * 26;
          this.boardRecoilScale.v -= (1 - spec.recoilScale) * 28;
          this.wake();
        };
        this.scheduleTimeout(recoilApply, 60);
      }
      this.scheduleTimeout(() => this.applyNeighborJostle(mergedCells), 65);
    }

    // Authoritative spawned tile from Blood WASM
    if (spawnIdx >= 0 && spawnIdx < 16 && nextCells[spawnIdx] > 0) {
      const spawnVal = nextCells[spawnIdx];
      const doSpawn = () => {
        if (this.cellActors[spawnIdx]) {
          this.cellActors[spawnIdx].el.remove();
        }
        const actor = this.createActor(spawnIdx, spawnVal);
        this.cellActors[spawnIdx] = actor;
        if (reduced) {
          snapSpring(actor.opacity, 0);
          actor.opacity.target = 1;
        } else {
          snapSpring(actor.scaleX, 0.55);
          snapSpring(actor.scaleY, 0.55);
          snapSpring(actor.radius, RADIUS_MERGE_PEAK);
          snapSpring(actor.opacity, 0);
          setSpringConfig(actor.scaleX, SPRINGS.defaultSpatial);
          setSpringConfig(actor.scaleY, SPRINGS.defaultSpatial);
          actor.scaleX.target = 1;
          actor.scaleY.target = 1;
          actor.radius.target = RADIUS_REST;
          actor.opacity.target = 1;
        }
        actor.render();
        this.wake();
      };

      if (reduced) {
        doSpawn();
      } else {
        this.pendingFlushes.push(() => {
          if (!this.cellActors[spawnIdx]) {
            const actor = this.createActor(spawnIdx, spawnVal);
            this.cellActors[spawnIdx] = actor;
          }
        });
        this.scheduleTimeout(doSpawn, 70);
      }
    }

    this.wake();
  }

  destroy() {
    this.flushPending();
    if (this.hintTimer !== null) {
      clearTimeout(this.hintTimer);
      this.hintTimer = null;
    }
    this.hintActive = false;
    if (this.fxLayer) {
      this.fxLayer.replaceChildren();
    }
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.reducedMedia.removeEventListener('change', this.onReducedChange);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }
}
