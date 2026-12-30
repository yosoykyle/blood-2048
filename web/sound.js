/**
 * BloodSoundEngine — Zero-dependency procedural Web Audio API & Mobile Haptics
 * soundscape for Anomaly's Blood 2048.
 *
 * Aesthetic: editorial, tactile, musical, arterial — warm D-major pentatonic
 * voicing, weighted mechanical micro-foley, gentle sub-bass warmth, and a
 * shared limiter bus so rapid input never clips or leaks audio nodes.
 */

const STORAGE_KEY = 'blood2048-muted';

// Warm D-major pentatonic ladder (Hz), indexed from tile 4 (log2 = 2) upward.
// Keeps every simultaneous merge consonant, poised, and free of harshness.
const PENTATONIC_HZ = Object.freeze([
  293.66, // D4   (4)
  329.63, // E4   (8)
  369.99, // F#4  (16)
  440.00, // A4   (32)
  493.88, // B4   (64)
  587.33, // D5   (128)
  659.25, // E5   (256)
  739.99, // F#5  (512)
  880.00, // A5   (1024)
  987.77, // B5   (2048)
  1174.66, // D6  (4096)
  1318.51, // E6  (8192)
]);

const MASTER_GAIN_LEVEL = 0.72;
const NOISE_DURATION_SEC = 0.28;

// Minimum spacing (seconds) between repeated high-frequency foley events
// to avoid comb filtering / harsh stacking when holding or mashing keys.
const COOLDOWNS = Object.freeze({
  hold: 0.022,
  slide: 0.028,
  blocked: 0.055,
  undo: 0.04,
  hint: 0.08,
});

function readStoredMute() {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeStoredMute(muted) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, muted ? 'true' : 'false');
  } catch {
    // Ignore storage quota or sandbox errors.
  }
}

function prefersReducedMotion() {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

function safeDisconnect(...nodes) {
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!node) continue;
    try {
      node.disconnect();
    } catch {
      // Already disconnected or torn down.
    }
  }
}

function getAudioContextCtor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

export class BloodSoundEngine {
  constructor() {
    this._muted = readStoredMute();
    this._ctx = null;
    this._masterGain = null;
    this._highpass = null;
    this._limiter = null;
    this._noiseBuffer = null;
    this._audioUnavailable = false;
    this._lastTimes = Object.create(null);
  }

  /** @returns {boolean} */
  isMuted() {
    return this._muted;
  }

  /** @param {boolean} muted */
  setMuted(muted) {
    const next = Boolean(muted);
    this._muted = next;
    writeStoredMute(next);

    if (this._ctx && this._masterGain) {
      try {
        const now = this._ctx.currentTime;
        const target = next ? 0 : MASTER_GAIN_LEVEL;
        this._masterGain.gain.cancelScheduledValues(now);
        this._masterGain.gain.setTargetAtTime(target, now, next ? 0.012 : 0.016);
      } catch {
        // Ignore AudioContext scheduling errors in restricted contexts.
      }
    }
  }

  /** @returns {boolean} new muted state */
  toggleMute() {
    const next = !this._muted;
    this.setMuted(next);
    if (!next) {
      this._playUnmuteTick();
    }
    return next;
  }

  /** Ultra-subtle 18ms tactile mechanical detent tick + light haptic. */
  playHold() {
    this._vibrate(6);
    const ctx = this._prepare();
    if (!ctx || !this._canTrigger('hold', ctx)) return;

    const now = ctx.currentTime;
    const end = now + 0.018;

    // Soft pitched micro-detent
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(192, now);
    osc.frequency.exponentialRampToValueAtTime(92, end);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain);
    gain.connect(this._masterGain);
    osc.onended = () => safeDisconnect(osc, gain);
    osc.start(now);
    osc.stop(end + 0.002);

    // Subtle mechanical click transient
    const noise = this._createNoiseSource(ctx);
    if (noise) {
      const bp = ctx.createBiquadFilter();
      const nGain = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now);
      bp.Q.setValueAtTime(3.0, now);

      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.036, now + 0.0015);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.013);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this._masterGain);
      noise.onended = () => safeDisconnect(noise, bp, nGain);
      noise.start(now, this._noiseOffset(0.02));
      noise.stop(now + 0.015);
    }
  }

  /** Soft weighted mechanical slide whoosh (~65ms). */
  playSlide() {
    const ctx = this._prepare();
    if (!ctx || !this._canTrigger('slide', ctx)) return;

    const now = ctx.currentTime;
    const dur = 0.065;
    const end = now + dur;

    // Bandpass-filtered friction whoosh (ceramic on brushed slate)
    const noise = this._createNoiseSource(ctx);
    if (noise) {
      const bp = ctx.createBiquadFilter();
      const nGain = ctx.createGain();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.55, now);
      bp.frequency.setValueAtTime(520, now);
      bp.frequency.exponentialRampToValueAtTime(1180, now + 0.026);
      bp.frequency.exponentialRampToValueAtTime(640, end);

      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.09, now + 0.009);
      nGain.gain.exponentialRampToValueAtTime(0.0001, end);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this._masterGain);
      noise.onended = () => safeDisconnect(noise, bp, nGain);
      noise.start(now, this._noiseOffset(dur + 0.01));
      noise.stop(end + 0.004);
    }

    // Gentle low weighted body
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(132, now);
    body.frequency.exponentialRampToValueAtTime(78, now + 0.056);

    bGain.gain.setValueAtTime(0.0001, now);
    bGain.gain.linearRampToValueAtTime(0.052, now + 0.006);
    bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.058);

    body.connect(bGain);
    bGain.connect(this._masterGain);
    body.onended = () => safeDisconnect(body, bGain);
    body.start(now);
    body.stop(now + 0.062);
  }

  /**
   * Musical pentatonic merge chime pitched by log2(tileValue) with gentle
   * streak lift, arterial sub-bass thump on >=64, and brass shimmer on >=512.
   * @param {number} tileValue
   * @param {number} [streak=1]
   */
  playMerge(tileValue, streak = 1) {
    const val = Math.max(4, Number(tileValue) || 4);
    this._vibrate(val >= 64 ? [12, 20, 18] : 10);

    const ctx = this._prepare();
    if (!ctx) return;

    const now = ctx.currentTime;
    const exp = Math.max(2, Math.round(Math.log2(val)));
    const noteIdx = Math.min(exp - 2, PENTATONIC_HZ.length - 1);
    const baseHz = PENTATONIC_HZ[noteIdx];

    // Gentle upward lift of +20 cents per streak step (capped at +160 cents)
    const cleanStreak = Math.max(1, Number(streak) || 1);
    const streakCents = Math.min(cleanStreak - 1, 8) * 20;
    const freq = baseHz * Math.pow(2, streakCents / 1200);

    const decay = val >= 512 ? 0.30 : val >= 64 ? 0.24 : 0.19;
    const tierBoost = Math.min(0.06, Math.max(0, exp - 2) * 0.007);

    // 1. Woody editorial bell / marimba fundamental
    const fund = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const fGain = ctx.createGain();
    fund.type = 'triangle';
    fund.frequency.setValueAtTime(freq, now);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(5200, freq * 4.8), now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(900, freq * 2.0), now + decay);
    lp.Q.setValueAtTime(0.7, now);

    fGain.gain.setValueAtTime(0.0001, now);
    fGain.gain.linearRampToValueAtTime(0.20 + tierBoost, now + 0.004);
    fGain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    fund.connect(lp);
    lp.connect(fGain);
    fGain.connect(this._masterGain);
    fund.onended = () => safeDisconnect(fund, lp, fGain);
    fund.start(now);
    fund.stop(now + decay + 0.01);

    // 2. Soft octave harmonic for crisp definition (attenuated on upper tiles)
    const harmonicScale = val >= 512 ? 0.038 : val >= 128 ? 0.05 : 0.062;
    const overtone = ctx.createOscillator();
    const oGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(Math.min(4400, freq * 2), now);

    const oDecay = decay * 0.62;
    oGain.gain.setValueAtTime(0.0001, now);
    oGain.gain.linearRampToValueAtTime(harmonicScale, now + 0.0025);
    oGain.gain.exponentialRampToValueAtTime(0.0001, now + oDecay);

    overtone.connect(oGain);
    oGain.connect(this._masterGain);
    overtone.onended = () => safeDisconnect(overtone, oGain);
    overtone.start(now);
    overtone.stop(now + oDecay + 0.008);

    // 3. Warm sub-bass arterial thump on >= 64
    if (val >= 64) {
      const subDur = val >= 512 ? 0.165 : val >= 256 ? 0.145 : 0.125;
      const subPeak = val >= 512 ? 0.25 : 0.19;
      const subStart = val >= 256 ? 94 : 108;
      const subEnd = val >= 256 ? 46 : 54;

      const sub = ctx.createOscillator();
      const sGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(subStart, now);
      sub.frequency.exponentialRampToValueAtTime(subEnd, now + subDur * 0.78);

      sGain.gain.setValueAtTime(0.0001, now);
      sGain.gain.linearRampToValueAtTime(subPeak, now + 0.005);
      sGain.gain.exponentialRampToValueAtTime(0.0001, now + subDur);

      sub.connect(sGain);
      sGain.connect(this._masterGain);
      sub.onended = () => safeDisconnect(sub, sGain);
      sub.start(now);
      sub.stop(now + subDur + 0.01);
    }

    // 4. Crisp harmonic brass shimmer on >= 512
    if (val >= 512) {
      this._playBrassLayer(ctx, freq, now, 0.26, 0.044, 1.0035);
      this._playBrassLayer(ctx, freq * 0.74915, now + 0.012, 0.24, 0.028, 0.9965); // warm lower 4th / inverted 5th
    }
  }

  /** Muted low double-knock (~70ms) + double haptic pulse. */
  playBlocked() {
    this._vibrate([8, 24, 8]);
    const ctx = this._prepare();
    if (!ctx || !this._canTrigger('blocked', ctx)) return;

    const now = ctx.currentTime;
    this._playKnock(ctx, now, 148, 82, 0.031, 0.15);
    this._playKnock(ctx, now + 0.037, 118, 68, 0.033, 0.115);
  }

  /** Crisp descending two-note reverse tick (~80ms). */
  playUndo() {
    const ctx = this._prepare();
    if (!ctx || !this._canTrigger('undo', ctx)) return;

    const now = ctx.currentTime;
    this._playTickNote(ctx, now, 587.33, 505, 0.036, 0.13);
    this._playTickNote(ctx, now + 0.038, 440.0, 368, 0.042, 0.115);
  }

  /** Delicate clean crystal ping (~110ms). */
  playHint() {
    const ctx = this._prepare();
    if (!ctx || !this._canTrigger('hint', ctx)) return;

    const now = ctx.currentTime;
    const dur = 0.11;

    const main = ctx.createOscillator();
    const mGain = ctx.createGain();
    main.type = 'sine';
    main.frequency.setValueAtTime(1174.66, now); // D6

    mGain.gain.setValueAtTime(0.0001, now);
    mGain.gain.linearRampToValueAtTime(0.115, now + 0.003);
    mGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    main.connect(mGain);
    mGain.connect(this._masterGain);
    main.onended = () => safeDisconnect(main, mGain);
    main.start(now);
    main.stop(now + dur + 0.006);

    // Pure airy fifth shimmer
    const glint = ctx.createOscillator();
    const gGain = ctx.createGain();
    glint.type = 'sine';
    glint.frequency.setValueAtTime(1760.0, now + 0.006); // A6

    gGain.gain.setValueAtTime(0.0001, now + 0.006);
    gGain.gain.linearRampToValueAtTime(0.042, now + 0.01);
    gGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    glint.connect(gGain);
    gGain.connect(this._masterGain);
    glint.onended = () => safeDisconnect(glint, gGain);
    glint.start(now + 0.006);
    glint.stop(now + dur + 0.006);
  }

  /** Warm 3-note rising arterial chord (~260ms). */
  playMilestone(tileValue) {
    const ctx = this._prepare();
    if (!ctx) return;

    const now = ctx.currentTime;
    const val = Math.max(64, Number(tileValue) || 128);
    // Keep chord roots comfortably warm in D4..A4 regardless of tile value.
    const roots = [293.66, 329.63, 369.99, 440.0]; // D4, E4, F#4, A4
    const step = Math.max(0, Math.round(Math.log2(val)) - 7);
    const root = roots[Math.min(step, roots.length - 1)];
    const notes = [root, root * 1.4983, root * 2]; // Root, warm 5th, octave

    // Subtle sub-arterial warmth underneath
    const bed = ctx.createOscillator();
    const bedGain = ctx.createGain();
    bed.type = 'sine';
    bed.frequency.setValueAtTime(root * 0.5, now);

    bedGain.gain.setValueAtTime(0.0001, now);
    bedGain.gain.linearRampToValueAtTime(0.11, now + 0.025);
    bedGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.255);

    bed.connect(bedGain);
    bedGain.connect(this._masterGain);
    bed.onended = () => safeDisconnect(bed, bedGain);
    bed.start(now);
    bed.stop(now + 0.265);

    notes.forEach((hz, idx) => {
      const start = now + idx * 0.052;
      const end = start + (0.205 - idx * 0.025);
      const peak = 0.125 - idx * 0.015;
      this._playWarmBell(ctx, hz, start, end - start, peak);
    });
  }

  /** Triumphant editorial brass/bell arpeggio (~520ms). */
  playWin() {
    const ctx = this._prepare();
    if (!ctx) return;

    const now = ctx.currentTime;
    // D major 9 luminous editorial fanfare: D4 -> F#4 -> A4 -> D5 -> E5 -> F#5
    const arpeggio = [
      { hz: 293.66, t: 0.00, dur: 0.30, gain: 0.12 },
      { hz: 369.99, t: 0.07, dur: 0.30, gain: 0.12 },
      { hz: 440.00, t: 0.14, dur: 0.31, gain: 0.125 },
      { hz: 587.33, t: 0.21, dur: 0.31, gain: 0.135 },
      { hz: 739.99, t: 0.28, dur: 0.24, gain: 0.115 },
    ];

    for (let i = 0; i < arpeggio.length; i += 1) {
      const n = arpeggio[i];
      this._playWarmBell(ctx, n.hz, now + n.t, n.dur, n.gain);
    }

    // Editorial filtered brass bloom supporting the apex
    this._playBrassLayer(ctx, 293.66, now + 0.12, 0.39, 0.052, 1.0025);
    this._playBrassLayer(ctx, 440.00, now + 0.18, 0.34, 0.044, 0.9975);
    this._playBrassLayer(ctx, 587.33, now + 0.24, 0.28, 0.036, 1.003);
  }

  /** Understated descending resonant cadence (~360ms). */
  playGameOver() {
    const ctx = this._prepare();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Poised minor-tinged editorial resolution: D4 -> B3 -> A3 -> D3
    const cadence = [
      { hz: 293.66, t: 0.00, dur: 0.19, gain: 0.13 },
      { hz: 246.94, t: 0.085, dur: 0.19, gain: 0.12 },
      { hz: 146.83, t: 0.175, dur: 0.185, gain: 0.15 },
    ];

    for (let i = 0; i < cadence.length; i += 1) {
      const n = cadence[i];
      const start = now + n.t;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.hz, start);
      osc.frequency.exponentialRampToValueAtTime(n.hz * 0.992, start + n.dur);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.max(420, n.hz * 3.1), start);
      lp.frequency.exponentialRampToValueAtTime(Math.max(260, n.hz * 1.45), start + n.dur);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(n.gain, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this._masterGain);
      osc.onended = () => safeDisconnect(osc, lp, gain);
      osc.start(start);
      osc.stop(start + n.dur + 0.01);
    }
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  _playUnmuteTick() {
    const ctx = this._prepare();
    if (!ctx) return;

    const now = ctx.currentTime;
    this._playTickNote(ctx, now, 440.0, 587.33, 0.032, 0.105);
  }

  _playWarmBell(ctx, hz, start, dur, peak) {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hz, start);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(4800, hz * 4.5), start);
    lp.frequency.exponentialRampToValueAtTime(Math.max(700, hz * 1.9), start + dur);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this._masterGain);
    osc.onended = () => safeDisconnect(osc, lp, gain);
    osc.start(start);
    osc.stop(start + dur + 0.01);

    const shimmer = ctx.createOscillator();
    const sGain = ctx.createGain();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(Math.min(4200, hz * 2), start);

    const sDur = dur * 0.65;
    sGain.gain.setValueAtTime(0.0001, start);
    sGain.gain.linearRampToValueAtTime(peak * 0.28, start + 0.004);
    sGain.gain.exponentialRampToValueAtTime(0.0001, start + sDur);

    shimmer.connect(sGain);
    sGain.connect(this._masterGain);
    shimmer.onended = () => safeDisconnect(shimmer, sGain);
    shimmer.start(start);
    shimmer.stop(start + sDur + 0.008);
  }

  _playBrassLayer(ctx, hz, start, dur, peak, detuneRatio) {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(hz * detuneRatio, start);

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.1, start);
    lp.frequency.setValueAtTime(Math.max(360, hz * 1.6), start);
    lp.frequency.exponentialRampToValueAtTime(Math.min(3600, hz * 4.4), start + dur * 0.34);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, hz * 2.0), start + dur);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this._masterGain);
    osc.onended = () => safeDisconnect(osc, lp, gain);
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }

  _playKnock(ctx, start, startHz, endHz, dur, peak) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, start);
    osc.frequency.exponentialRampToValueAtTime(endHz, start + dur);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(gain);
    gain.connect(this._masterGain);
    osc.onended = () => safeDisconnect(osc, gain);
    osc.start(start);
    osc.stop(start + dur + 0.004);

    const noise = this._createNoiseSource(ctx);
    if (noise) {
      const lp = ctx.createBiquadFilter();
      const nGain = ctx.createGain();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340, start);

      nGain.gain.setValueAtTime(0.0001, start);
      nGain.gain.linearRampToValueAtTime(peak * 0.32, start + 0.002);
      nGain.gain.exponentialRampToValueAtTime(0.0001, start + dur * 0.8);

      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(this._masterGain);
      noise.onended = () => safeDisconnect(noise, lp, nGain);
      noise.start(start, this._noiseOffset(dur));
      noise.stop(start + dur);
    }
  }

  _playTickNote(ctx, start, startHz, endHz, dur, peak) {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startHz, start);
    osc.frequency.exponentialRampToValueAtTime(endHz, start + dur);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1900, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this._masterGain);
    osc.onended = () => safeDisconnect(osc, lp, gain);
    osc.start(start);
    osc.stop(start + dur + 0.004);
  }

  _canTrigger(key, ctx) {
    const minGap = COOLDOWNS[key] || 0;
    if (minGap <= 0) return true;
    const now = ctx.currentTime;
    const prev = this._lastTimes[key] ?? -Infinity;
    if (now - prev < minGap) return false;
    this._lastTimes[key] = now;
    return true;
  }

  _prepare() {
    if (this._muted) return null;
    const ctx = this._ensureContext();
    if (!ctx || !this._masterGain) return null;

    if (ctx.state === 'suspended') {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        return null;
      }
    }

    return ctx;
  }

  _ensureContext() {
    if (this._ctx) return this._ctx;
    if (this._audioUnavailable) return null;

    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) {
      this._audioUnavailable = true;
      return null;
    }

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      const hp = ctx.createBiquadFilter();
      const limiter = ctx.createDynamicsCompressor();

      // Clean sub-rumble rolloff before limiting so arterial thumps stay tight
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(28, ctx.currentTime);
      hp.Q.setValueAtTime(0.7, ctx.currentTime);

      master.gain.setValueAtTime(this._muted ? 0 : MASTER_GAIN_LEVEL, ctx.currentTime);

      // Gentle broadcast-style limiter preventing clipping on rapid arrow mashing
      limiter.threshold.setValueAtTime(-12, ctx.currentTime);
      limiter.knee.setValueAtTime(18, ctx.currentTime);
      limiter.ratio.setValueAtTime(8, ctx.currentTime);
      limiter.attack.setValueAtTime(0.002, ctx.currentTime);
      limiter.release.setValueAtTime(0.12, ctx.currentTime);

      master.connect(hp);
      hp.connect(limiter);
      limiter.connect(ctx.destination);

      this._ctx = ctx;
      this._masterGain = master;
      this._highpass = hp;
      this._limiter = limiter;
      this._noiseBuffer = this._buildNoiseBuffer(ctx);
      return ctx;
    } catch {
      this._audioUnavailable = true;
      return null;
    }
  }

  _buildNoiseBuffer(ctx) {
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_DURATION_SEC));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      // Deterministic lightly warmed noise (subtle 1-pole tilt)
      let seed = 0x9e3779b9;
      let prev = 0;
      for (let i = 0; i < length; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const white = (seed / 0xffffffff) * 2 - 1;
        prev = prev * 0.28 + white * 0.72;
        data[i] = prev;
      }
      return buffer;
    } catch {
      return null;
    }
  }

  _createNoiseSource(ctx) {
    if (!this._noiseBuffer) return null;
    try {
      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      return src;
    } catch {
      return null;
    }
  }

  _noiseOffset(sliceDur) {
    const maxStart = Math.max(0, NOISE_DURATION_SEC - sliceDur - 0.01);
    return maxStart > 0 ? Math.random() * maxStart : 0;
  }

  _vibrate(pattern) {
    if (this._muted || prefersReducedMotion()) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore unsupported/blocked vibration calls.
    }
  }
}
