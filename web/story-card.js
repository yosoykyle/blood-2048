/**
 * BLOOD 2048 — Story Share Card Renderer (1080×1920, 9:16)
 * Zero-dependency editorial Spotify Wrapped × Anomaly Blood × Material 3
 * Canvas 2D poster generator with Dark Blood and Light Blood themes.
 */

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

const MARGIN_X = 72;
const INNER_W = STORY_WIDTH - MARGIN_X * 2; // 936
const CENTER_X = STORY_WIDTH / 2; // 540

const FONT_DISPLAY = '"Anton", Impact, "Arial Narrow Bold", sans-serif';
const FONT_MONO = '"IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';

// Exact Blood droplet SVG path from web/index.html (viewBox: 354 297.48 316 450.54)
const DROPLET_VIEWBOX = { x: 354, y: 297.48, w: 316, h: 450.54 };
const DROPLET_PATH_D =
  'M 494.75 307.36 A 20 20 0 0 1 529.25 307.36 L 648.24 510 A 158 158 0 1 1 375.76 510 Z';

const MONTH_NAMES = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

const THEMES = {
  dark: {
    ground: '#0a0a0a',
    groundAlt: '#110d0e',
    vignetteCrimson: 'rgba(220, 31, 58, 0.14)',
    vignetteBrass: 'rgba(209, 188, 140, 0.08)',
    frameStroke: 'rgba(255, 255, 255, 0.08)',
    tickStroke: 'rgba(255, 255, 255, 0.22)',
    hairline: '#262422',
    watermark: 'rgba(220, 31, 58, 0.048)',
    grainAlpha: 0.028,
    tray: '#131211',
    trayBorder: '#2e2b28',
    trayShadow: 'rgba(0, 0, 0, 0.62)',
    slot: '#1a1917',
    slotInnerTop: 'rgba(0, 0, 0, 0.34)',
    droplet: '#dc1f3a',
    stampBg: '#e8324c',
    stampFg: '#0a0a0a',
    accent: '#ff596c',
    brass: '#d1bc8c',
    brassInk: '#120e09',
    silver: '#d6d3ce',
    silverInk: '#141211',
    ink: '#f2f2f2',
    inkSoft: '#d8d4ce',
    ash: '#a8a39c',
    ashDim: '#6e6a64',
    pillBg: '#191816',
    pillBorder: '#343230',
    tileRim: 'rgba(255, 255, 255, 0.09)',
    tileShadow: 'rgba(0, 0, 0, 0.38)',
    peakFrameCrimson: '#e8324c',
    peakFrameBrass: '#d1bc8c',
    legendPip: '#f4e6c1',
    tiles: {
      2:    { bg: '#242220', fg: '#f2f0ec', ring: 'rgba(255, 255, 255, 0.08)' },
      4:    { bg: '#342d2a', fg: '#f4f1eb', ring: 'rgba(255, 255, 255, 0.08)' },
      8:    { bg: '#591d27', fg: '#fbf3f2', ring: 'rgba(110, 38, 48, 0.22)' },
      16:   { bg: '#7d1828', fg: '#fff5f6', ring: 'rgba(160, 42, 60, 0.24)' },
      32:   { bg: '#a3152c', fg: '#ffffff', ring: 'rgba(255, 255, 255, 0.14)' },
      64:   { bg: '#c21833', fg: '#ffffff', ring: 'rgba(255, 255, 255, 0.16)' },
      128:  { bg: '#eb3852', fg: '#0a0a0a', ring: 'rgba(10, 10, 10, 0.18)' },
      256:  { bg: '#f56070', fg: '#0a0a0a', ring: 'rgba(10, 10, 10, 0.20)' },
      512:  { bg: '#d1bc8c', fg: '#120e09', ring: 'rgba(255, 255, 255, 0.22)' },
      1024: { bg: '#e4c986', fg: '#120d06', ring: 'rgba(255, 255, 255, 0.26)' },
      2048: { bg: '#f4e6c1', fg: '#0d0809', ring: 'rgba(13, 8, 9, 0.28)' },
      4096: { bg: '#f2f0ec', fg: '#0a0a0a', ring: 'rgba(10, 10, 10, 0.24)' },
    },
  },
  light: {
    ground: '#f4f1ec',
    groundAlt: '#ebe6de',
    vignetteCrimson: 'rgba(196, 22, 48, 0.08)',
    vignetteBrass: 'rgba(110, 86, 32, 0.06)',
    frameStroke: 'rgba(22, 20, 19, 0.10)',
    tickStroke: 'rgba(22, 20, 19, 0.24)',
    hairline: '#ccc5b9',
    watermark: 'rgba(196, 22, 48, 0.045)',
    grainAlpha: 0.032,
    tray: '#e6e1d9',
    trayBorder: '#ccc5b9',
    trayShadow: 'rgba(22, 20, 19, 0.16)',
    slot: '#d8d2c8',
    slotInnerTop: 'rgba(22, 20, 19, 0.10)',
    droplet: '#c41630',
    stampBg: '#b8142c',
    stampFg: '#ffffff',
    accent: '#ab1229',
    brass: '#6e5620',
    brassInk: '#f9f7f3',
    silver: '#cfc8bd',
    silverInk: '#161413',
    ink: '#161413',
    inkSoft: '#3c3732',
    ash: '#524c46',
    ashDim: '#6e675e',
    pillBg: '#e6e1d9',
    pillBorder: '#bdb5a8',
    tileRim: 'rgba(255, 255, 255, 0.55)',
    tileShadow: 'rgba(22, 20, 19, 0.14)',
    peakFrameCrimson: '#b8142c',
    peakFrameBrass: '#6e5620',
    legendPip: '#ffffff',
    tiles: {
      2:    { bg: '#ffffff', fg: '#1a1715', ring: 'rgba(22, 20, 19, 0.08)' },
      4:    { bg: '#e8e2d8', fg: '#1a1715', ring: 'rgba(22, 20, 19, 0.08)' },
      8:    { bg: '#f0c9cd', fg: '#261215', ring: 'rgba(110, 38, 48, 0.14)' },
      16:   { bg: '#eb9aa3', fg: '#2b0c11', ring: 'rgba(110, 22, 36, 0.16)' },
      32:   { bg: '#c41d36', fg: '#ffffff', ring: 'rgba(255, 255, 255, 0.12)' },
      64:   { bg: '#a61329', fg: '#ffffff', ring: 'rgba(255, 255, 255, 0.14)' },
      128:  { bg: '#dfbe6e', fg: '#1b1304', ring: 'rgba(90, 60, 12, 0.18)' },
      256:  { bg: '#cba246', fg: '#1a1102', ring: 'rgba(80, 50, 8, 0.20)' },
      512:  { bg: '#7e5d14', fg: '#ffffff', ring: 'rgba(255, 255, 255, 0.16)' },
      1024: { bg: '#591320', fg: '#fbf0d2', ring: 'rgba(209, 188, 140, 0.30)' },
      2048: { bg: '#131211', fg: '#ff6678', ring: 'rgba(255, 102, 120, 0.55)' },
      4096: { bg: '#2b0c12', fg: '#f4e6c1', ring: 'rgba(244, 230, 193, 0.35)' },
    },
  },
};

/**
 * Compute an editorial Blood run archetype from gameplay stats.
 * @param {{ peakTile?: number, score?: number, moves?: number, maxStreak?: number, undos?: number }} stats
 * @returns {{ title: string, tagline: string }}
 */
export function computeArchetype(stats = {}) {
  const peakTile = Math.max(0, Number(stats?.peakTile) || 0);
  const score = Math.max(0, Number(stats?.score) || 0);
  const moves = Math.max(0, Number(stats?.moves) || 0);
  const maxStreak = Math.max(0, Number(stats?.maxStreak) || 0);
  const rawUndos = stats?.undos;
  const undos = rawUndos === undefined || rawUndos === null || rawUndos === ''
    ? -1
    : Number(rawUndos);

  if (peakTile >= 2048) {
    return { title: 'ARTERIAL SOVEREIGN', tagline: 'Forged the 2048 monument.' };
  }
  if (peakTile >= 1024) {
    return { title: 'CRIMSON ARCHITECT', tagline: 'One merge from immortality.' };
  }
  if (maxStreak >= 6) {
    return { title: 'BLOOD RUSH', tagline: 'Unbroken chain of merges.' };
  }
  if (undos === 0 && peakTile >= 256) {
    return { title: 'IRON NERVE', tagline: 'Zero undos. Pure instinct.' };
  }
  if (score / Math.max(1, moves) >= 18) {
    return { title: 'SURGICAL PRECISION', tagline: 'Every slide drew blood.' };
  }
  if (peakTile >= 512) {
    return { title: 'CLOTTED GOLD', tagline: 'Tempered in deep crimson.' };
  }
  if (peakTile >= 128) {
    return { title: 'VEIN RUNNER', tagline: 'Finding the pulse of the grid.' };
  }
  return { title: 'FIRST BLOOD', tagline: 'Warming up the board.' };
}

function getTileColors(palette, val) {
  if (palette.tiles[val]) return palette.tiles[val];
  if (val > 2048) return palette.tiles[4096];
  return palette.tiles[2];
}

function formatDayStamp(mode, dayKey) {
  if (mode !== 'daily') return 'CLASSIC RUN';
  if (typeof dayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dayKey.trim())) {
    const [, mm, dd] = dayKey.trim().split('-');
    const month = MONTH_NAMES[Number(mm) - 1];
    const day = Number(dd);
    if (month && Number.isFinite(day) && day >= 1 && day <= 31) {
      return `DAILY · ${month} ${day}`;
    }
  }
  return 'DAILY RUN';
}

function normalizeBoard(board) {
  const out = new Array(16).fill(0);
  if (Array.isArray(board) || ArrayBuffer.isView(board)) {
    const len = Math.min(16, board.length);
    for (let i = 0; i < len; i += 1) {
      const n = Number(board[i]);
      out[i] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }
  }
  return out;
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawDroplet(ctx, x, y, height, color) {
  const scale = height / DROPLET_VIEWBOX.h;
  ctx.save();
  ctx.translate(x - DROPLET_VIEWBOX.x * scale, y - DROPLET_VIEWBOX.y * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;

  if (typeof Path2D === 'function') {
    ctx.fill(new Path2D(DROPLET_PATH_D));
  } else {
    // Fallback teardrop approximation for minimal canvas shims
    ctx.beginPath();
    ctx.moveTo(512, 297.48);
    ctx.quadraticCurveTo(670, 500, 670, 590);
    ctx.arc(512, 590, 158, 0, Math.PI, false);
    ctx.quadraticCurveTo(354, 500, 512, 297.48);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  return DROPLET_VIEWBOX.w * scale;
}

function drawCenteredText(ctx, text, centerX, centerY, fontSize) {
  const metrics = ctx.measureText(text);
  const ascent = metrics.actualBoundingBoxAscent;
  const descent = metrics.actualBoundingBoxDescent;
  const baselineY =
    Number.isFinite(ascent) && Number.isFinite(descent)
      ? centerY + (ascent - descent) / 2
      : centerY + fontSize * 0.35;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, centerX, baselineY);
}

let graphemeSegmenter = null;

function segmentGraphemes(text) {
  if (!text) return [];
  const str = String(text);
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    if (!graphemeSegmenter) {
      graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    }
    const out = [];
    for (const part of graphemeSegmenter.segment(str)) {
      out.push(part.segment);
    }
    return out;
  }
  return [...str];
}

function sanitizeControlChars(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

function normalizeCountryCode(country) {
  if (typeof country !== 'string') return '';
  const code = country.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : '';
}

function countryCodeToFlag(code) {
  if (!code || code === 'GL' || !/^[A-Z]{2}$/.test(code)) return '';
  const base = 0x1F1E6;
  return String.fromCodePoint(
    base + code.charCodeAt(0) - 65,
    base + code.charCodeAt(1) - 65,
  );
}

function normalizePositiveRank(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

function measureTrackedText(ctx, text, tracking) {
  if (!text) return 0;
  const graphemes = segmentGraphemes(text);
  let width = 0;
  for (let i = 0; i < graphemes.length; i += 1) {
    width += ctx.measureText(graphemes[i]).width;
    if (i < graphemes.length - 1) width += tracking;
  }
  return width;
}

function drawTrackedText(ctx, text, x, baselineY, tracking, align = 'left') {
  if (!text) return 0;
  const graphemes = segmentGraphemes(text);
  const widths = new Array(graphemes.length);
  let totalWidth = 0;
  for (let i = 0; i < graphemes.length; i += 1) {
    const w = ctx.measureText(graphemes[i]).width;
    widths[i] = w;
    totalWidth += w;
    if (i < graphemes.length - 1) totalWidth += tracking;
  }

  let cursorX = x;
  if (align === 'center') cursorX = x - totalWidth / 2;
  else if (align === 'right') cursorX = x - totalWidth;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < graphemes.length; i += 1) {
    ctx.fillText(graphemes[i], cursorX, baselineY);
    cursorX += widths[i] + (i < graphemes.length - 1 ? tracking : 0);
  }
  ctx.textAlign = prevAlign;
  return totalWidth;
}

function drawTrackedCenteredMiddle(ctx, text, centerX, centerY, tracking, fontSize) {
  const metrics = ctx.measureText(text || 'M');
  const ascent = metrics.actualBoundingBoxAscent;
  const descent = metrics.actualBoundingBoxDescent;
  const baselineY =
    Number.isFinite(ascent) && Number.isFinite(descent)
      ? centerY + (ascent - descent) / 2
      : centerY + fontSize * 0.35;
  ctx.textBaseline = 'alphabetic';
  return drawTrackedText(ctx, text, centerX, baselineY, tracking, 'center');
}

function drawDiamond(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHairline(ctx, x1, y1, x2, y2, color, width = 1.5) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawGrainOverlay(ctx, alpha) {
  if (typeof document === 'undefined' || !alpha) return;
  try {
    const size = 96;
    const tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    const tctx = tile.getContext('2d');
    if (!tctx) return;

    const img = tctx.createImageData(size, size);
    const data = img.data;
    // Deterministic LCG so exports are 100% reproducible
    let seed = 0xB100D204;
    for (let i = 0; i < data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const v = (seed >>> 24) & 0xff;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = Math.round(alpha * 255);
    }
    tctx.putImageData(img, 0, 0);
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern) {
      ctx.save();
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
      ctx.restore();
    }
  } catch (_) {
    // Skip grain gracefully if canvas creation is restricted
  }
}

async function ensureFontsReady() {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    const loads = [];
    if (typeof document.fonts.load === 'function') {
      loads.push(
        document.fonts.load('400 180px "Anton"'),
        document.fonts.load('400 48px "Anton"'),
        document.fonts.load('500 24px "IBM Plex Mono"'),
        document.fonts.load('600 20px "IBM Plex Mono"'),
        document.fonts.load('700 24px "IBM Plex Mono"'),
      );
    }
    const readyPromise = Promise.allSettled([
      ...loads,
      document.fonts.ready,
    ]);
    await Promise.race([
      readyPromise,
      new Promise((resolve) => setTimeout(resolve, 1600)),
    ]);
  } catch (_) {
    // Proceed with fallback metrics if font loading API fails
  }
}

function drawBackdrop(ctx, palette, peakTile) {
  // Base poster fill
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  // Subtle vertical editorial tone wash
  const baseGrad = ctx.createLinearGradient(0, 0, 0, STORY_HEIGHT);
  baseGrad.addColorStop(0, palette.ground);
  baseGrad.addColorStop(0.52, palette.groundAlt);
  baseGrad.addColorStop(1, palette.ground);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  // Atmospheric radial tint centered behind hero & board (tasteful, non-neon)
  const heroGlow = ctx.createRadialGradient(
    CENTER_X, 620, 40,
    CENTER_X, 620, 760,
  );
  heroGlow.addColorStop(0, peakTile >= 1024 ? palette.vignetteBrass : palette.vignetteCrimson);
  heroGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = heroGlow;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  // Subtle lower crimson/brass anchor wash behind board
  const boardWash = ctx.createRadialGradient(
    CENTER_X, 1140, 120,
    CENTER_X, 1140, 680,
  );
  boardWash.addColorStop(0, palette.vignetteCrimson);
  boardWash.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = boardWash;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  // Monumental cropped watermark droplet in top-right poster field
  ctx.save();
  ctx.beginPath();
  ctx.rect(36, 36, STORY_WIDTH - 72, STORY_HEIGHT - 72);
  ctx.clip();
  drawDroplet(ctx, 730, -80, 680, palette.watermark);
  ctx.restore();

  // Tactile deterministic film/paper grain
  drawGrainOverlay(ctx, palette.grainAlpha);

  // Crisp architectural poster inset border + Swiss registration corner ticks
  const inset = 36;
  ctx.save();
  ctx.strokeStyle = palette.frameStroke;
  ctx.lineWidth = 1.5;
  traceRoundedRect(ctx, inset, inset, STORY_WIDTH - inset * 2, STORY_HEIGHT - inset * 2, 18);
  ctx.stroke();

  const tick = 14;
  ctx.strokeStyle = palette.tickStroke;
  ctx.lineWidth = 2;
  const corners = [
    [inset + 18, inset + 18, 1, 1],
    [STORY_WIDTH - inset - 18, inset + 18, -1, 1],
    [inset + 18, STORY_HEIGHT - inset - 18, 1, -1],
    [STORY_WIDTH - inset - 18, STORY_HEIGHT - inset - 18, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * tick);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * tick, cy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMasthead(ctx, palette, mode, dayKey) {
  const centerY = 126;
  const dropH = 54;
  const dropY = centerY - dropH / 2;
  const dropW = drawDroplet(ctx, MARGIN_X, dropY, dropH, palette.droplet);

  // Wordmark: BLOOD 2048
  const wordX = MARGIN_X + dropW + 18;
  ctx.save();
  ctx.font = `400 48px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const metrics = ctx.measureText('BLOOD');
  const ascent = metrics.actualBoundingBoxAscent;
  const descent = metrics.actualBoundingBoxDescent;
  const baselineY =
    Number.isFinite(ascent) && Number.isFinite(descent)
      ? centerY + (ascent - descent) / 2
      : centerY + 17;

  ctx.fillStyle = palette.ink;
  ctx.fillText('BLOOD', wordX, baselineY);
  const bloodW = ctx.measureText('BLOOD').width;
  ctx.fillStyle = palette.droplet;
  ctx.fillText('2048', wordX + bloodW + 9, baselineY);
  ctx.restore();

  // Right-aligned crimson stamp
  const stampText = formatDayStamp(mode, dayKey);
  ctx.save();
  ctx.font = `700 20px ${FONT_MONO}`;
  const tracking = 1.6;
  const textW = measureTrackedText(ctx, stampText, tracking);
  const padX = 18;
  const stampH = 40;
  const stampW = textW + padX * 2;
  const stampX = STORY_WIDTH - MARGIN_X - stampW;
  const stampY = centerY - stampH / 2;

  ctx.fillStyle = palette.stampBg;
  traceRoundedRect(ctx, stampX, stampY, stampW, stampH, 4);
  ctx.fill();

  ctx.fillStyle = palette.stampFg;
  drawTrackedCenteredMiddle(ctx, stampText, stampX + stampW / 2, centerY, tracking, 20);
  ctx.restore();

  // Crisp masthead hairline
  drawHairline(ctx, MARGIN_X, 186, STORY_WIDTH - MARGIN_X, 186, palette.hairline, 1.5);
}

function drawHeroSection(ctx, palette, opts) {
  const {
    mode,
    score,
    best,
    rank,
    country,
    countryRank,
    globalRank,
    isPure,
    playerName,
    archetype,
    peakTile,
  } = opts;

  const normCountry = normalizeCountryCode(country);
  const normCountryRank = normalizePositiveRank(countryRank);
  const normGlobalRank = normalizePositiveRank(globalRank) || normalizePositiveRank(rank);
  const useCountryRank = Boolean(normCountry && normCountry !== 'GL' && normCountryRank > 0);
  const activeRank = useCountryRank ? normCountryRank : normGlobalRank;
  const hasRank = activeRank > 0;

  // Top pill / editorial kicker
  const kickerY = hasRank ? 250 : 254;
  if (hasRank) {
    let label;
    if (useCountryRank) {
      const flag = countryCodeToFlag(normCountry);
      const scope = mode === 'daily' ? 'TODAY' : 'ALL-TIME';
      label = flag
        ? `#${normCountryRank} ${flag} ${normCountry} · ${scope}`
        : `#${normCountryRank} ${normCountry} · ${scope}`;
    } else {
      const scope = mode === 'daily' ? 'TODAY' : 'GLOBAL';
      label = `#${activeRank} ${scope}`;
    }

    let pillBg = palette.pillBg;
    let pillFg = palette.ink;
    let pillBorder = palette.pillBorder;
    let showPip = false;

    if (activeRank === 1) {
      pillBg = palette.brass;
      pillFg = palette.brassInk;
      pillBorder = 'transparent';
      showPip = true;
    } else if (activeRank === 2) {
      pillBg = palette.silver;
      pillFg = palette.silverInk;
      pillBorder = 'transparent';
    } else if (activeRank === 3) {
      pillBg = palette.stampBg;
      pillFg = palette.stampFg;
      pillBorder = 'transparent';
    }

    ctx.save();
    ctx.font = `700 22px ${FONT_MONO}`;
    const tracking = 1.8;
    const textW = measureTrackedText(ctx, label, tracking);
    const pipW = showPip ? 18 : 0;
    const padX = 28;
    const pillW = textW + padX * 2 + pipW;
    const pillH = 48;
    const pillScale = pillW > INNER_W ? INNER_W / pillW : 1;

    ctx.translate(CENTER_X, kickerY);
    if (pillScale < 1) ctx.scale(pillScale, pillScale);

    const pillX = -pillW / 2;
    const pillY = -pillH / 2;

    ctx.fillStyle = pillBg;
    traceRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fill();
    if (pillBorder !== 'transparent') {
      ctx.strokeStyle = pillBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (showPip) {
      drawDiamond(ctx, pillX + padX + 5, 0, 5.5, pillFg);
      ctx.fillStyle = pillFg;
      drawTrackedCenteredMiddle(ctx, label, pillX + padX + pipW + textW / 2, 0, tracking, 22);
    } else {
      ctx.fillStyle = pillFg;
      drawTrackedCenteredMiddle(ctx, label, 0, 0, tracking, 22);
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.font = `600 19px ${FONT_MONO}`;
    ctx.fillStyle = palette.ash;
    const kicker = mode === 'daily' ? 'DAILY RUN WRAP' : 'YOUR RUN WRAP';
    drawTrackedCenteredMiddle(ctx, kicker, CENTER_X, kickerY, 3.6, 19);
    ctx.restore();
  }

  // Massive editorial Anton score readout (auto-fit inside INNER_W)
  const scoreStr = Math.max(0, Math.round(score)).toLocaleString('en-US');
  let scoreFontSize = 212;
  ctx.save();
  ctx.font = `400 ${scoreFontSize}px ${FONT_DISPLAY}`;
  let scoreW = ctx.measureText(scoreStr).width;
  while (scoreW > INNER_W - 24 && scoreFontSize > 104) {
    scoreFontSize -= 8;
    ctx.font = `400 ${scoreFontSize}px ${FONT_DISPLAY}`;
    scoreW = ctx.measureText(scoreStr).width;
  }

  const scoreCenterY = hasRank ? 390 : 386;
  ctx.fillStyle = palette.ink;
  drawCenteredText(ctx, scoreStr, CENTER_X, scoreCenterY, scoreFontSize);
  ctx.restore();

  // Meta line: POINTS · NEW BEST / BEST X · PURE · BY PLAYER
  const cleanName = segmentGraphemes(sanitizeControlChars(playerName)).slice(0, 18).join('');
  const isNewBest = score > 0 && score >= best;
  const metaParts = [{ text: 'POINTS', color: palette.ash }];
  if (isNewBest) {
    metaParts.push({ text: 'NEW BEST', color: palette.brass });
  } else if (best > 0) {
    metaParts.push({ text: `BEST ${Math.round(best).toLocaleString('en-US')}`, color: palette.ash });
  }
  if (isPure) {
    metaParts.push({ text: 'PURE', color: palette.brass });
  }
  if (cleanName) {
    metaParts.push({ text: `BY ${cleanName.toUpperCase()}`, color: palette.inkSoft });
  }

  const metaY = hasRank ? 500 : 496;
  ctx.save();
  ctx.font = `600 20px ${FONT_MONO}`;
  const tracking = 2.2;
  const sep = '·';
  const sepGap = 18;
  const sepW = ctx.measureText(sep).width;
  let totalMetaW = 0;
  const widths = metaParts.map((part) => measureTrackedText(ctx, part.text, tracking));
  for (let i = 0; i < widths.length; i += 1) {
    totalMetaW += widths[i];
    if (i < widths.length - 1) totalMetaW += sepGap * 2 + sepW;
  }

  const mMetrics = ctx.measureText('POINTS');
  const mBaselineOffset =
    Number.isFinite(mMetrics.actualBoundingBoxAscent) &&
    Number.isFinite(mMetrics.actualBoundingBoxDescent)
      ? (mMetrics.actualBoundingBoxAscent - mMetrics.actualBoundingBoxDescent) / 2
      : 7;

  const metaScale = totalMetaW > INNER_W ? INNER_W / totalMetaW : 1;
  ctx.translate(CENTER_X, metaY);
  if (metaScale < 1) ctx.scale(metaScale, metaScale);

  let curX = -totalMetaW / 2;
  ctx.textBaseline = 'alphabetic';
  for (let i = 0; i < metaParts.length; i += 1) {
    ctx.fillStyle = metaParts[i].color;
    drawTrackedText(ctx, metaParts[i].text, curX, mBaselineOffset, tracking, 'left');
    curX += widths[i];
    if (i < metaParts.length - 1) {
      curX += sepGap;
      ctx.fillStyle = palette.ashDim;
      ctx.textAlign = 'left';
      ctx.fillText(sep, curX, mBaselineOffset);
      curX += sepW + sepGap;
    }
  }
  ctx.restore();

  // Archetype crimson stamp
  const stampY = 564;
  ctx.save();
  ctx.font = `700 24px ${FONT_MONO}`;
  const stampTracking = 2.8;
  const archW = measureTrackedText(ctx, archetype.title, stampTracking);
  const showLegendPip = peakTile >= 2048;
  const pipReserve = showLegendPip ? 24 : 0;
  const padX = 28;
  const stampH = 52;
  const stampW = archW + padX * 2 + pipReserve;
  const stampX = CENTER_X - stampW / 2;

  ctx.fillStyle = palette.stampBg;
  traceRoundedRect(ctx, stampX, stampY - stampH / 2, stampW, stampH, 4);
  ctx.fill();

  if (showLegendPip) {
    drawDiamond(ctx, stampX + padX + 6, stampY, 6, palette.legendPip);
    ctx.fillStyle = palette.stampFg;
    drawTrackedCenteredMiddle(
      ctx,
      archetype.title,
      stampX + padX + pipReserve + archW / 2,
      stampY,
      stampTracking,
      24,
    );
  } else {
    ctx.fillStyle = palette.stampFg;
    drawTrackedCenteredMiddle(ctx, archetype.title, CENTER_X, stampY, stampTracking, 24);
  }
  ctx.restore();

  // Archetype tagline
  ctx.save();
  ctx.font = `500 23px ${FONT_MONO}`;
  ctx.fillStyle = palette.inkSoft;
  drawCenteredText(ctx, archetype.tagline, CENTER_X, 626, 23);
  ctx.restore();
}

function drawBoardArtwork(ctx, palette, board, peakTile) {
  const traySize = 780;
  const trayX = (STORY_WIDTH - traySize) / 2; // 150
  const trayY = 696;
  const trayRadius = 36;
  const pad = 28;
  const gap = 20;
  const cellSize = (traySize - pad * 2 - gap * 3) / 4; // 166 exact
  const cellRadius = 24;

  // Grounded tray shadow (no neon glow)
  ctx.save();
  ctx.shadowColor = palette.trayShadow;
  ctx.shadowBlur = 44;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = palette.tray;
  traceRoundedRect(ctx, trayX, trayY, traySize, traySize, trayRadius);
  ctx.fill();
  ctx.restore();

  // Crisp outer tray rim (subtle living pigment shift with peak tile)
  ctx.save();
  let trayBorder = palette.trayBorder;
  if (peakTile >= 2048) trayBorder = palette.peakFrameBrass;
  else if (peakTile >= 512) trayBorder = palette.brass;
  else if (peakTile >= 128) trayBorder = palette.peakFrameCrimson;
  ctx.strokeStyle = trayBorder;
  ctx.lineWidth = peakTile >= 512 ? 2.5 : 2;
  traceRoundedRect(ctx, trayX, trayY, traySize, traySize, trayRadius);
  ctx.stroke();
  ctx.restore();

  // Track peak tile index (first occurrence if tied, or highlight peak >= 16)
  const effectivePeak = peakTile >= 16 ? peakTile : -1;

  for (let i = 0; i < 16; i += 1) {
    const row = Math.floor(i / 4);
    const col = i % 4;
    const x = trayX + pad + col * (cellSize + gap);
    const y = trayY + pad + row * (cellSize + gap);
    const val = board[i];

    // Recessed empty socket
    ctx.save();
    ctx.fillStyle = palette.slot;
    traceRoundedRect(ctx, x, y, cellSize, cellSize, cellRadius);
    ctx.fill();

    // Subtle top inner recess shade
    ctx.clip();
    ctx.fillStyle = palette.slotInnerTop;
    ctx.fillRect(x, y, cellSize, 3);
    ctx.restore();

    if (!val) continue;

    const tileColors = getTileColors(palette, val);
    const isPeak = effectivePeak > 0 && val === effectivePeak;

    // Rest shadow for tile
    ctx.save();
    ctx.shadowColor = palette.tileShadow;
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = tileColors.bg;
    traceRoundedRect(ctx, x, y, cellSize, cellSize, cellRadius);
    ctx.fill();
    ctx.restore();

    // Tile surface + subtle 1px top inner specular rim
    ctx.save();
    traceRoundedRect(ctx, x, y, cellSize, cellSize, cellRadius);
    ctx.fillStyle = tileColors.bg;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = palette.tileRim;
    ctx.fillRect(x, y, cellSize, 2);
    ctx.restore();

    // Tile ring border
    ctx.save();
    traceRoundedRect(ctx, x, y, cellSize, cellSize, cellRadius);
    ctx.strokeStyle = tileColors.ring;
    ctx.lineWidth = val >= 2048 ? 2.5 : 1.5;
    ctx.stroke();
    ctx.restore();

    // Peak Tile accent frame (brass for >= 512, crimson for 16..256)
    if (isPeak) {
      const frameColor = val >= 512 ? palette.peakFrameBrass : palette.peakFrameCrimson;
      ctx.save();
      traceRoundedRect(ctx, x - 5, y - 5, cellSize + 10, cellSize + 10, cellRadius + 5);
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.restore();

      // Tiny crisp editorial corner diamond marker on the monument tile
      drawDiamond(ctx, x + cellSize - 18, y + 18, 5, tileColors.fg);
    }

    // Tile numeral in Anton, optically dead-centered
    const label = String(val);
    let fontSize = 78;
    if (label.length === 3) fontSize = 64;
    else if (label.length === 4) fontSize = 51;
    else if (label.length === 5) fontSize = 41;
    else if (label.length >= 6) fontSize = 33;

    ctx.save();
    ctx.font = `400 ${fontSize}px ${FONT_DISPLAY}`;
    ctx.fillStyle = tileColors.fg;
    drawCenteredText(ctx, label, x + cellSize / 2, y + cellSize / 2, fontSize);
    ctx.restore();
  }
}

function drawStatStrip(ctx, palette, { peakTile, moves, maxStreak }) {
  const topY = 1528;
  const botY = 1666;
  drawHairline(ctx, MARGIN_X, topY, STORY_WIDTH - MARGIN_X, topY, palette.hairline, 1.5);
  drawHairline(ctx, MARGIN_X, botY, STORY_WIDTH - MARGIN_X, botY, palette.hairline, 1.5);

  const colW = INNER_W / 3; // 312
  drawHairline(ctx, MARGIN_X + colW, topY + 20, MARGIN_X + colW, botY - 20, palette.hairline, 1.5);
  drawHairline(
    ctx,
    MARGIN_X + colW * 2,
    topY + 20,
    MARGIN_X + colW * 2,
    botY - 20,
    palette.hairline,
    1.5,
  );

  const peakColor =
    peakTile >= 512 ? palette.brass : peakTile >= 128 ? palette.accent : palette.ink;
  const streakColor = maxStreak >= 3 ? palette.accent : palette.ink;

  const stats = [
    {
      label: 'PEAK TILE',
      value: peakTile > 0 ? String(peakTile) : '—',
      color: peakColor,
    },
    {
      label: 'MOVES',
      value: Math.max(0, Math.round(moves)).toLocaleString('en-US'),
      color: palette.ink,
    },
    {
      label: 'BEST STREAK',
      value: `${Math.max(0, Math.round(maxStreak))}×`,
      color: streakColor,
    },
  ];

  stats.forEach((item, idx) => {
    const cx = MARGIN_X + colW * idx + colW / 2;

    ctx.save();
    ctx.font = `600 17px ${FONT_MONO}`;
    ctx.fillStyle = palette.ash;
    drawTrackedCenteredMiddle(ctx, item.label, cx, topY + 34, 2.2, 17);
    ctx.restore();

    ctx.save();
    let vSize = 64;
    if (item.value.length >= 6) vSize = 52;
    ctx.font = `400 ${vSize}px ${FONT_DISPLAY}`;
    ctx.fillStyle = item.color;
    drawCenteredText(ctx, item.value, cx, topY + 94, vSize);
    ctx.restore();
  });
}

function drawAchievementsStrip(
  ctx,
  palette,
  achievements,
  { score, moves, undos, hints, hasHints, isPure },
) {
  const rowY = 1731;
  const cleanBadges = Array.isArray(achievements)
    ? achievements
        .map((a) => sanitizeControlChars(a).toUpperCase())
        .filter(Boolean)
        .slice(0, 3)
    : [];

  if (cleanBadges.length > 0) {
    ctx.save();
    ctx.font = `700 17px ${FONT_MONO}`;
    const tracking = 1.6;
    const gap = 14;
    const pillH = 44;
    const padX = 20;
    const dotSpace = 16;

    const specs = cleanBadges.map((label) => {
      const tw = measureTrackedText(ctx, label, tracking);
      return { label, tw, w: padX * 2 + dotSpace + tw };
    });

    const totalW = specs.reduce((acc, s) => acc + s.w, 0) + gap * (specs.length - 1);
    // Keep pills safely within INNER_W even if long labels are supplied
    const scale = totalW > INNER_W ? INNER_W / totalW : 1;

    ctx.translate(CENTER_X, rowY);
    ctx.scale(scale, scale);

    let cursorX = -totalW / 2;
    specs.forEach((spec, idx) => {
      const isHighlight = idx === 0;
      ctx.fillStyle = palette.pillBg;
      traceRoundedRect(ctx, cursorX, -pillH / 2, spec.w, pillH, pillH / 2);
      ctx.fill();
      ctx.strokeStyle = isHighlight ? palette.brass : palette.pillBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawDiamond(
        ctx,
        cursorX + padX + 4,
        0,
        4.5,
        isHighlight ? palette.brass : palette.droplet,
      );

      ctx.fillStyle = palette.inkSoft;
      drawTrackedCenteredMiddle(
        ctx,
        spec.label,
        cursorX + padX + dotSpace + spec.tw / 2,
        0,
        tracking,
        17,
      );
      cursorX += spec.w + gap;
    });
    ctx.restore();
    return;
  }

  // Fallback editorial efficiency note when no badges are passed
  const ppm = moves > 0 ? (score / moves).toFixed(1) : '0.0';
  let summary;
  if (isPure) {
    summary = `${ppm} PTS / MOVE  ·  ZERO UNDOS · ZERO HINTS`;
  } else {
    const undosNote =
      undos === 0 && moves > 0 ? 'ZERO UNDOS' : `${Math.max(0, Math.round(undos))} UNDOS`;
    const hintsNote =
      hasHints && hints > 0
        ? ` · ${Math.max(0, Math.round(hints))} ${hints === 1 ? 'HINT' : 'HINTS'}`
        : '';
    summary = `${ppm} PTS / MOVE  ·  ${undosNote}${hintsNote}`;
  }
  ctx.save();
  ctx.font = `500 18px ${FONT_MONO}`;
  ctx.fillStyle = palette.ash;
  drawTrackedCenteredMiddle(ctx, summary, CENTER_X, rowY, 2.0, 18);
  ctx.restore();
}

function getFooterHost() {
  return typeof window !== 'undefined' && window.location?.host
    ? sanitizeControlChars(String(window.location.host)) || 'blood-2048.cloud.run'
    : 'blood-2048.cloud.run';
}

function drawFooter(ctx, palette) {
  const lineY = 1790;
  drawHairline(ctx, MARGIN_X, lineY, STORY_WIDTH - MARGIN_X, lineY, palette.hairline, 1.5);

  // Nudged up and inset ~10px so footer sits cleanly inside bottom registration corner ticks
  const footerY = 1828;
  const footerInsetX = MARGIN_X + 10;
  const rightEdgeX = STORY_WIDTH - footerInsetX;
  const hostText = getFooterHost();

  ctx.save();
  ctx.textBaseline = 'alphabetic';

  ctx.font = `700 17px ${FONT_MONO}`;
  const rightText = 'POWERED BY BLOOD WASM';
  const rTracking = 1.6;
  const rWidth = measureTrackedText(ctx, rightText, rTracking);

  const maxHostW = Math.max(180, rightEdgeX - footerInsetX - rWidth - 58);
  let hostFontSize = 20;
  ctx.font = `500 ${hostFontSize}px ${FONT_MONO}`;
  while (measureTrackedText(ctx, hostText, 0.8) > maxHostW && hostFontSize > 14) {
    hostFontSize -= 1;
    ctx.font = `500 ${hostFontSize}px ${FONT_MONO}`;
  }

  const leftMetrics = ctx.measureText(hostText);
  const baselineY =
    Number.isFinite(leftMetrics.actualBoundingBoxAscent) &&
    Number.isFinite(leftMetrics.actualBoundingBoxDescent)
      ? footerY + (leftMetrics.actualBoundingBoxAscent - leftMetrics.actualBoundingBoxDescent) / 2
      : footerY + 7;

  ctx.fillStyle = palette.inkSoft;
  drawTrackedText(ctx, hostText, footerInsetX, baselineY, 0.8, 'left');

  ctx.font = `700 17px ${FONT_MONO}`;
  ctx.fillStyle = palette.ash;
  drawTrackedText(ctx, rightText, rightEdgeX, baselineY, rTracking, 'right');

  // Tiny crimson Blood droplet marker before right footer stamp
  drawDroplet(ctx, rightEdgeX - rWidth - 26, footerY - 10, 20, palette.droplet);
  ctx.restore();
}

/**
 * Render a 1080×1920 (or canvas-scaled) Blood 2048 Story Share Card.
 * @param {HTMLCanvasElement|OffscreenCanvas} canvas
 * @param {object} runData
 */
export async function renderStoryCard(canvas, runData = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new TypeError('renderStoryCard requires a valid canvas element.');
  }

  await ensureFontsReady();

  if (!canvas.width || !canvas.height) {
    canvas.width = STORY_WIDTH;
    canvas.height = STORY_HEIGHT;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D rendering context for story card.');
  }

  const mode = runData.mode === 'daily' ? 'daily' : 'classic';
  const dayKey = typeof runData.dayKey === 'string' ? runData.dayKey : '';
  const board = normalizeBoard(runData.board);
  const boardMax = board.reduce((m, v) => (v > m ? v : m), 0);
  const score = Math.max(0, Number(runData.score) || 0);
  const best = Math.max(0, Number(runData.best) || 0);
  const peakTile = Math.max(0, Number(runData.peakTile) || boardMax);
  const moves = Math.max(0, Number(runData.moves) || 0);
  const maxStreak = Math.max(0, Number(runData.maxStreak) || 0);
  const rawUndos = runData.undos;
  const hasUndos =
    rawUndos !== undefined &&
    rawUndos !== null &&
    rawUndos !== '' &&
    Number.isFinite(Number(rawUndos));
  const undos = hasUndos ? Math.max(0, Math.round(Number(rawUndos))) : 0;
  const rawHints = runData.hints;
  const hasHints =
    rawHints !== undefined &&
    rawHints !== null &&
    rawHints !== '' &&
    Number.isFinite(Number(rawHints));
  const hints = hasHints ? Math.max(0, Math.round(Number(rawHints))) : 0;
  const isPure = hasUndos && hasHints && undos === 0 && hints === 0 && moves > 0;
  const archetype = computeArchetype({
    peakTile,
    score,
    moves,
    maxStreak,
    undos: hasUndos ? undos : undefined,
  });

  const palette = runData.theme === 'light' ? THEMES.light : THEMES.dark;

  const scaleX = canvas.width / STORY_WIDTH;
  const scaleY = canvas.height / STORY_HEIGHT;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scaleX, scaleY);

  drawBackdrop(ctx, palette, peakTile);
  drawMasthead(ctx, palette, mode, dayKey);
  drawHeroSection(ctx, palette, {
    mode,
    score,
    best,
    rank: runData.rank,
    country: runData.country,
    countryRank: runData.countryRank,
    globalRank: runData.globalRank,
    isPure,
    playerName: runData.playerName,
    archetype,
    peakTile,
  });
  drawBoardArtwork(ctx, palette, board, peakTile);
  drawStatStrip(ctx, palette, { peakTile, moves, maxStreak });
  drawAchievementsStrip(ctx, palette, runData.achievements, {
    score,
    moves,
    undos,
    hints,
    hasHints,
    isPure,
  });
  drawFooter(ctx, palette);

  ctx.restore();

  return { width: STORY_WIDTH, height: STORY_HEIGHT, archetype };
}

function defaultFilename(runData = {}) {
  const mode = runData.mode === 'daily' ? 'daily' : 'classic';
  const day =
    mode === 'daily' && typeof runData.dayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(runData.dayKey)
      ? runData.dayKey
      : String(Math.max(0, Math.round(Number(runData.score) || 0)));
  return `blood-2048-${mode}-${day}.png`;
}

/**
 * Render the story card offscreen and resolve a PNG Blob (1080×1920).
 * @param {object} runData
 * @returns {Promise<Blob>}
 */
export async function exportStoryBlob(runData = {}) {
  if (typeof document === 'undefined' && typeof OffscreenCanvas !== 'function') {
    throw new Error('Canvas export is unavailable in this environment.');
  }

  let canvas;
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.width = STORY_WIDTH;
    canvas.height = STORY_HEIGHT;
  } else {
    canvas = new OffscreenCanvas(STORY_WIDTH, STORY_HEIGHT);
  }

  await renderStoryCard(canvas, runData);

  if (typeof canvas.convertToBlob === 'function') {
    return canvas.convertToBlob({ type: 'image/png' });
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode story card PNG blob.'));
      },
      'image/png',
    );
  });
}

function triggerDownload(blob, outName) {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/**
 * Download the rendered story card PNG cleanly via an ephemeral anchor.
 * @param {object} runData
 * @param {string} [filename]
 * @returns {Promise<{ method: 'download', filename: string }>}
 */
export async function downloadStoryCard(runData = {}, filename) {
  const outName = filename || defaultFilename(runData);
  const blob = await exportStoryBlob(runData);
  triggerDownload(blob, outName);
  return { method: 'download', filename: outName };
}

/**
 * Share the rendered story card PNG via Web Share API (files) when supported,
 * otherwise fall back cleanly to downloading the PNG.
 * @param {object} runData
 * @param {string} [fallbackText]
 * @returns {Promise<{ method: 'share' | 'download', filename: string, aborted?: boolean }>}
 */
export async function shareStoryCard(runData = {}, fallbackText = '') {
  const outName = defaultFilename(runData);
  const blob = await exportStoryBlob(runData);
  const text =
    fallbackText ||
    `I scored ${Math.max(0, Math.round(Number(runData.score) || 0)).toLocaleString('en-US')} in BLOOD 2048.`;

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    typeof File === 'function'
  ) {
    const file = new File([blob], outName, { type: 'image/png' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: 'BLOOD 2048',
          text,
        });
        return { method: 'share', filename: outName };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { method: 'share', filename: outName, aborted: true };
        }
        // Any non-abort share error falls through to clean download
      }
    }
  }

  triggerDownload(blob, outName);
  return { method: 'download', filename: outName };
}
