import {
  DIRECTION,
  GAME_STATUS,
  loadGameEngine,
} from './wasm-bridge.js';
import { BoardMotionEngine } from './motion.js';
import { BloodSoundEngine } from './sound.js';
import {
  FirebaseSocialHub,
  COUNTRIES,
  getInitials,
  countryCodeToFlag,
  normalizeCountryCode,
  formatCountryOption,
  detectDefaultCountry,
  saveCountryPreference,
  filterEntriesByCountry,
  getTodayUtcKey,
} from './firebase-social.js';
import {
  STORY_WIDTH,
  STORY_HEIGHT,
  computeArchetype,
  renderStoryCard,
  downloadStoryCard,
  shareStoryCard,
} from './story-card.js';

const STORAGE_THEME_KEY = 'color-scheme';
const STORAGE_BEST_KEY = 'blood-2048-best';
const STORAGE_DAILY_BEST_PREFIX = 'blood-2048-daily-best-';
const STORAGE_ACHIEVEMENTS_KEY = 'blood2048-achievements';
const TILE_MILESTONES = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];
const TOAST_MILESTONES = new Set([128, 256, 512, 1024, 2048, 4096]);
const UNDO_STACK_MAX = 16;

const MODE_EXPLAINERS = Object.freeze({
  classic: '',
  daily: 'UTC · resets 00:00',
});

const ACHIEVEMENTS = Object.freeze([
  Object.freeze({
    id: 'first-blood',
    name: 'First Blood',
    desc: 'Forge 64',
    shortDesc: 'Forge 64',
    check: ({ peakTile }) => peakTile >= 64,
  }),
  Object.freeze({
    id: 'arterial-flow',
    name: 'Arterial Flow',
    desc: '5× merge streak',
    shortDesc: '5× streak',
    check: ({ maxStreak }) => maxStreak >= 5,
  }),
  Object.freeze({
    id: 'iron-nerve',
    name: 'Iron Nerve',
    desc: 'Reach 256 · 0 undos',
    shortDesc: '256 · 0 undos',
    check: ({ peakTile, runUndos }) => peakTile >= 256 && runUndos === 0,
  }),
  Object.freeze({
    id: 'crimson-century',
    name: 'Crimson Century',
    desc: 'Forge 512',
    shortDesc: 'Forge 512',
    check: ({ peakTile }) => peakTile >= 512,
  }),
  Object.freeze({
    id: 'daily-contender',
    name: 'Daily Contender',
    desc: 'Score 500+ in Daily',
    shortDesc: '500+ Daily',
    check: ({ mode, score }) => mode === 'daily' && score >= 500,
  }),
  Object.freeze({
    id: 'forged-2048',
    name: '2048 Forged',
    desc: 'Reach 2048',
    shortDesc: 'Reach 2048',
    check: ({ peakTile }) => peakTile >= 2048,
  }),
]);

const DRAG_AXIS_LOCK_PX = 10;
const DRAG_ORIGIN_CANCEL_PX = 8;
const DRAG_SWITCH_HYSTERESIS_PX = 16;
const DRAG_COMMIT_PX = 36;
const DRAG_FLING_PX_PER_MS = 0.42;
const BLOCKED_BUMP_PX = 18;
const BLOCKED_FLING_PX_PER_MS = 0.35;
const HOLD_ALIVE_DELAY_MS = 90;
const KEY_HOLD_PREVIEW_MS = 110;
const HINT_DURATION_MS = 1400;
const TOAST_AUTO_DISMISS_MS = 2200;

const DIR_LABELS = Object.freeze({
  [DIRECTION.UP]: 'Up',
  [DIRECTION.RIGHT]: 'Right',
  [DIRECTION.DOWN]: 'Down',
  [DIRECTION.LEFT]: 'Left',
});

const dom = {
  engineStatusBtn: document.getElementById('engine-status-btn'),
  engineStatusText: document.getElementById('engine-status-text'),
  brandDrop: document.getElementById('brand-drop'),
  modeStamp: document.getElementById('mode-stamp'),
  brandSubText: document.getElementById('brand-sub-text'),
  modeExplainer: document.getElementById('mode-explainer'),
  modeBtns: Array.from(document.querySelectorAll('[data-mode]')),
  movesCounter: document.getElementById('moves-counter'),
  scoreBox: document.getElementById('score-box'),
  scoreValue: document.getElementById('score-value'),
  bestLabel: document.getElementById('best-label'),
  bestValue: document.getElementById('best-value'),
  syncStatus: document.getElementById('sync-status'),
  scoreDeltaLayer: document.getElementById('score-delta-layer'),
  streakStamp: document.getElementById('streak-stamp'),
  newGameBtn: document.getElementById('new-game-btn'),
  undoBtn: document.getElementById('undo-btn'),
  hintBtn: document.getElementById('hint-btn'),
  leaderboardBtn: document.getElementById('leaderboard-btn'),
  soundToggleBtn: document.getElementById('sound-toggle-btn'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  infoBtn: document.getElementById('info-btn'),
  boardRegion: document.getElementById('board-region'),
  boardSurface: document.getElementById('board-surface'),
  previewLayer: document.getElementById('preview-layer'),
  previewOverlayLayer: document.getElementById('preview-overlay-layer'),
  fxLayer: document.getElementById('fx-layer'),
  tileLayer: document.getElementById('tile-layer'),
  boardA11ySummary: document.getElementById('board-a11y-summary'),
  loadingOverlay: document.getElementById('loading-overlay'),
  errorOverlay: document.getElementById('error-overlay'),
  errorTitle: document.getElementById('error-title'),
  errorMessage: document.getElementById('error-message'),
  errorDetail: document.getElementById('error-detail'),
  errorDetailCode: document.getElementById('error-detail-code'),
  retryLoadBtn: document.getElementById('retry-load-btn'),
  copyErrorBtn: document.getElementById('copy-error-btn'),
  copyErrorLabel: document.getElementById('copy-error-label'),
  errorInfoBtn: document.getElementById('error-info-btn'),
  winOverlay: document.getElementById('win-overlay'),
  winSummary: document.getElementById('win-summary'),
  keepPlayingBtn: document.getElementById('keep-playing-btn'),
  winShareBtn: document.getElementById('win-share-btn'),
  winPostBtn: document.getElementById('win-post-btn'),
  winNewGameBtn: document.getElementById('win-new-game-btn'),
  overOverlay: document.getElementById('over-overlay'),
  overSummary: document.getElementById('over-summary'),
  tryAgainBtn: document.getElementById('try-again-btn'),
  overShareBtn: document.getElementById('over-share-btn'),
  overPostBtn: document.getElementById('over-post-btn'),
  overUndoBtn: document.getElementById('over-undo-btn'),
  milestoneToast: document.getElementById('milestone-toast'),
  milestoneToastKicker: document.getElementById('milestone-toast-kicker'),
  milestoneToastValue: document.getElementById('milestone-toast-value'),
  milestoneToastClose: document.getElementById('milestone-toast-close'),
  announcer: document.getElementById('announcer'),
  infoDialog: document.getElementById('info-dialog'),
  dialogCloseBtn: document.getElementById('dialog-close-btn'),
  dialogDoneBtn: document.getElementById('dialog-done-btn'),
  dialogShareBtn: document.getElementById('dialog-share-btn'),
  achievementsCount: document.getElementById('achievements-count'),
  achievementsGrid: document.getElementById('achievements-grid'),
  tileProgressStrip: document.getElementById('tile-progress-strip'),
  // Mobile & Tablet Quick Social Bar
  quickRanksBtn: document.getElementById('quick-ranks-btn'),
  quickRanksGlobe: document.getElementById('quick-ranks-globe'),
  quickRanksLabel: document.getElementById('quick-ranks-label'),
  quickStoryBtn: document.getElementById('quick-story-btn'),
  quickBadgesBtn: document.getElementById('quick-badges-btn'),
  quickBadgesLabel: document.getElementById('quick-badges-label'),
  // Desktop 3-Tab Supporting Rail
  railTabs: Array.from(document.querySelectorAll('[data-rail-tab]')),
  railPanelTiles: document.getElementById('rail-panel-tiles'),
  railPanelRanks: document.getElementById('rail-panel-ranks'),
  railPanelBadges: document.getElementById('rail-panel-badges'),
  railTileProgress: document.getElementById('rail-tile-progress'),
  railHighest: document.getElementById('rail-highest'),
  railShareBtn: document.getElementById('rail-share-btn'),
  railScopeGlobal: document.getElementById('rail-scope-global'),
  railScopeCountry: document.getElementById('rail-scope-country'),
  railRankMode: document.getElementById('rail-rank-mode'),
  railRankSignedOut: document.getElementById('rail-rank-signed-out'),
  railSigninBtn: document.getElementById('rail-signin-btn'),
  railRankUnavailable: document.getElementById('rail-rank-unavailable'),
  railRankLive: document.getElementById('rail-rank-live'),
  railRankEmpty: document.getElementById('rail-rank-empty'),
  railRankList: document.getElementById('rail-rank-list'),
  railRankSelf: document.getElementById('rail-rank-self'),
  railPostBtn: document.getElementById('rail-post-btn'),
  railFullLbBtn: document.getElementById('rail-full-lb-btn'),
  railBadgesCount: document.getElementById('rail-badges-count'),
  railBadgesGrid: document.getElementById('rail-badges-grid'),
  metaStatus: document.getElementById('meta-status'),
  metaSize: document.getElementById('meta-size'),
  metaLoadTime: document.getElementById('meta-load-time'),
  metaImports: document.getElementById('meta-imports'),
  metaAbiCount: document.getElementById('meta-abi-count'),
  themeChoiceBtns: Array.from(document.querySelectorAll('[data-theme-choice]')),
  colorSchemeMeta: document.querySelector('meta[name="color-scheme"]'),
  themeColorMeta: document.querySelector('meta[name="theme-color"]'),
  // Leaderboard dialog
  leaderboardDialog: document.getElementById('leaderboard-dialog'),
  lbCloseBtn: document.getElementById('lb-close-btn'),
  lbDayStamp: document.getElementById('lb-day-stamp'),
  lbAuthBar: document.getElementById('lb-auth-bar'),
  lbAuthIdentity: document.getElementById('lb-auth-identity'),
  lbAuthSummary: document.getElementById('lb-auth-summary'),
  lbSignoutBtn: document.getElementById('lb-signout-btn'),
  lbTabDaily: document.getElementById('lb-tab-daily'),
  lbTabClassic: document.getElementById('lb-tab-classic'),
  lbTabs: Array.from(document.querySelectorAll('[data-lb-tab]')),
  lbScopeGlobal: document.getElementById('lb-scope-global'),
  lbScopeCountry: document.getElementById('lb-scope-country'),
  lbCountrySelect: document.getElementById('lb-country-select'),
  lbSignedOutPanel: document.getElementById('lb-signed-out-panel'),
  lbSigninBtn: document.getElementById('lb-signin-btn'),
  lbExternalLink: document.getElementById('lb-external-link'),
  lbAuthError: document.getElementById('lb-auth-error'),
  lbUnavailablePanel: document.getElementById('lb-unavailable-panel'),
  lbUnavailableCopy: document.getElementById('lb-unavailable-copy'),
  lbListPanel: document.getElementById('lb-list-panel'),
  lbLoadingState: document.getElementById('lb-loading-state'),
  lbEmptyState: document.getElementById('lb-empty-state'),
  lbEmptyCopy: document.getElementById('lb-empty-copy'),
  lbList: document.getElementById('lb-list'),
  lbUserPin: document.getElementById('lb-user-pin'),
  lbStatusMsg: document.getElementById('lb-status-msg'),
  lbShareBtn: document.getElementById('lb-share-btn'),
  lbPostBtn: document.getElementById('lb-post-btn'),
  // Story Card Studio dialog
  storyDialog: document.getElementById('story-dialog'),
  storyCloseBtn: document.getElementById('story-close-btn'),
  storyThemeBtns: Array.from(document.querySelectorAll('[data-story-theme]')),
  storyPreviewCanvas: document.getElementById('story-preview-canvas'),
  storyMetaLine: document.getElementById('story-meta-line'),
  storyCopyTextBtn: document.getElementById('story-copy-text-btn'),
  storyShareBtn: document.getElementById('story-share-btn'),
  storyShareLabel: document.getElementById('story-share-label'),
  storyDownloadBtn: document.getElementById('story-download-btn'),
  storyDownloadLabel: document.getElementById('story-download-label'),
};

const sound = new BloodSoundEngine();
const social = new FirebaseSocialHub();

function loadAchievements() {
  try {
    const raw = localStorage.getItem(STORAGE_ACHIEVEMENTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveAchievements(map) {
  try {
    localStorage.setItem(STORAGE_ACHIEVEMENTS_KEY, JSON.stringify(map));
  } catch {
    // Storage may be disabled; keep achievements in memory
  }
}

function createRunState(mode, dayKey = '') {
  return {
    mode,
    session: null,
    prevScore: 0,
    lastSavedBest: 0,
    moves: 0,
    runUndos: 0,
    runHints: 0,
    streak: 0,
    maxStreak: 0,
    runPeakTile: 0,
    runDayKey: dayKey,
    undoStreakStack: [],
    seenMilestones: new Set(),
    status: GAME_STATUS.PLAYING,
  };
}

const initialCountry = detectDefaultCountry();

const state = {
  wasmModule: null,
  mode: 'classic', // 'classic' | 'daily'
  runs: {
    classic: createRunState('classic', ''),
    daily: createRunState('daily', ''),
  },
  uiDayKey: getTodayUtcKey(),
  highestSeen: 0,
  unlockedTiles: new Set(),
  achievements: loadAchievements(),
  toastQueue: [],
  toastActive: false,
  lastAnnouncedKey: '',
  announceTimer: null,
  lastErrorReport: '',
  copyResetTimer: null,
  toastTimer: null,
  toastHoveredOrFocused: false,
  // Country & Supporting Rail state
  userCountry: initialCountry,
  railTab: 'tiles', // 'tiles' | 'ranks' | 'badges'
  railScope: 'global', // 'global' | 'country'
  // Leaderboard state
  lbTab: 'daily', // 'daily' | 'classic'
  lbScope: 'global', // 'global' | 'country'
  lbBrowseCountry: initialCountry,
  lbSubSeq: 0,
  lbLoading: false,
  lbData: null,
  lbError: '',
  lbPublishing: false,
  lbAutoPostAfterSignIn: false,
  lbStatusTimer: null,
  // Story Card state
  storyTheme: 'dark',
  storyRenderSeq: 0,
  storyCopyTimer: null,
  // Fallback window pointer listeners when setPointerCapture throws
  pointerFallbackCleanup: null,
  // Unified hold / drag / swipe / keyboard intent controller
  intent: {
    phase: 'IDLE', // 'IDLE' | 'HELD' | 'PREVIEWING' | 'BLOCKED'
    source: null,  // 'pointer' | 'keyboard' | null
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startTime: 0,
    cellIdx: -1,
    dir: null,
    preview: null,
    samples: [],
    keyCode: null,
    keyTimer: null,
    keyPreviewShown: false,
  },
};

function activeRun() {
  return state.runs[state.mode];
}

function activeSession() {
  return state.runs[state.mode]?.session ?? null;
}

/* ==========================================================================
   Daily UTC Seed & Mode Storage
   ========================================================================== */

function getDailyUtcInfo() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const d = now.getUTCDate();
  const seed = y * 10000 + m * 100 + d;
  const dateKey = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { seed, dateKey };
}

function getBestStorageKey(mode = state.mode, dayKey = null) {
  if (mode === 'daily') {
    const key = dayKey || state.runs.daily.runDayKey || getTodayUtcKey();
    return `${STORAGE_DAILY_BEST_PREFIX}${key}`;
  }
  return STORAGE_BEST_KEY;
}

function loadSavedBest(mode = state.mode, dayKey = null) {
  try {
    const raw = localStorage.getItem(getBestStorageKey(mode, dayKey));
    const parsed = Number.parseInt(raw ?? '0', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBest(value, mode = state.mode, dayKey = null) {
  try {
    localStorage.setItem(getBestStorageKey(mode, dayKey), String(value));
  } catch {
    // Storage may be disabled; keep playing with in-WASM best score
  }
}

function syncModeUI() {
  const isDaily = state.mode === 'daily';
  const runDayKey = state.runs.daily.runDayKey || getTodayUtcKey();
  for (const btn of dom.modeBtns) {
    btn.setAttribute('aria-checked', String(btn.dataset.mode === state.mode));
  }
  if (dom.bestLabel) {
    dom.bestLabel.textContent = isDaily ? 'Daily Best' : 'Best';
  }
  if (dom.modeStamp) {
    dom.modeStamp.textContent = isDaily ? `Daily ${runDayKey.slice(5)}` : 'Classic';
  }
  if (dom.brandSubText) {
    dom.brandSubText.textContent = isDaily
      ? `Shared UTC board · ${runDayKey}`
      : 'Slide, merge & forge 2048';
  }
  if (dom.modeExplainer) {
    dom.modeExplainer.hidden = !isDaily;
    dom.modeExplainer.textContent = isDaily
      ? MODE_EXPLAINERS.daily
      : '';
  }
  if (dom.railRankMode) {
    dom.railRankMode.textContent = isDaily ? `Daily ${runDayKey.slice(5)}` : 'Classic';
  }
}

/* ==========================================================================
   Theme & Sound Toggle
   ========================================================================== */

const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

const THEME_COLORS = Object.freeze({
  dark: '#0a0a0a',
  light: '#f4f1ec',
});

function getStoredTheme() {
  try {
    const value = localStorage.getItem(STORAGE_THEME_KEY);
    return value === 'light' || value === 'dark' || value === 'system' ? value : null;
  } catch {
    return null;
  }
}

function getSystemTheme() {
  return darkMedia.matches ? 'dark' : 'light';
}

function getRenderedTheme() {
  const stored = getStoredTheme();
  if (stored === 'light' || stored === 'dark') return stored;
  if (stored === 'system') return getSystemTheme();
  return 'dark'; // Dark Blood is the default when unset
}

function syncThemeColorMeta() {
  if (!dom.themeColorMeta) return;
  dom.themeColorMeta.content = THEME_COLORS[getRenderedTheme()];
}

function applyThemePreference(pref) {
  const normalized = pref === 'light' || pref === 'dark' || pref === 'system' ? pref : null;
  try {
    if (normalized) {
      localStorage.setItem(STORAGE_THEME_KEY, normalized);
    } else {
      localStorage.removeItem(STORAGE_THEME_KEY);
    }
  } catch {
    // Still apply theme even when storage is blocked
  }
  if (normalized === 'system') {
    dom.colorSchemeMeta.content = 'light dark';
  } else {
    dom.colorSchemeMeta.content = normalized ?? 'dark';
  }
  syncThemeColorMeta();
  syncThemeChoiceButtons();
}

function syncThemeChoiceButtons() {
  const stored = getStoredTheme();
  const active = stored ?? 'dark';
  for (const btn of dom.themeChoiceBtns) {
    const choice = btn.dataset.themeChoice;
    btn.setAttribute('aria-checked', String(choice === active));
    if (choice === 'system') {
      btn.textContent = 'System';
      btn.setAttribute('aria-label', `System (currently ${getSystemTheme()})`);
    }
  }
}

function toggleThemeSmart() {
  const current = getRenderedTheme();
  const target = current === 'dark' ? 'light' : 'dark';
  applyThemePreference(target);
}

function syncSoundButton() {
  if (!dom.soundToggleBtn) return;
  const muted = sound.isMuted();
  dom.soundToggleBtn.dataset.muted = String(muted);
  dom.soundToggleBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  dom.soundToggleBtn.title = muted ? 'Unmute sound (M)' : 'Mute sound (M)';
}

function handleToggleSound() {
  const muted = sound.toggleMute();
  syncSoundButton();
  announce(muted ? 'Sound muted.' : 'Sound enabled.');
}

darkMedia.addEventListener('change', () => {
  syncThemeColorMeta();
  syncThemeChoiceButtons();
});
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_THEME_KEY) {
    const stored = getStoredTheme();
    dom.colorSchemeMeta.content = stored === 'system' ? 'light dark' : (stored ?? 'dark');
    syncThemeColorMeta();
    syncThemeChoiceButtons();
  }
});

/* ==========================================================================
   Dialog Helpers (closedby fallback + top-layer exit animation fallback)
   ========================================================================== */

let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay();
}

async function closeTopLayer(dialog) {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 400)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
}

function isAnyDialogOpen() {
  return Boolean(
    dom.infoDialog?.open ||
    dom.leaderboardDialog?.open ||
    dom.storyDialog?.open,
  );
}

function openInfoDialog({ scrollToBadges = false } = {}) {
  cancelActiveIntent();
  motion.clearHint();
  hideMilestoneToast();
  renderTileProgress();
  renderAchievements();
  syncThemeChoiceButtons();
  dom.infoDialog.removeAttribute('data-closing');
  if (!dom.infoDialog.open) {
    dom.infoDialog.showModal();
    dom.dialogCloseBtn.focus({ preventScroll: true });
  }
  if (scrollToBadges && dom.achievementsGrid) {
    requestAnimationFrame(() => {
      dom.achievementsGrid.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
}

function wireDialogChrome(dialog, onAfterClose) {
  if (!dialog) return;
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeTopLayer(dialog);
  });
  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
    if (onAfterClose) onAfterClose();
  });
}

wireDialogChrome(dom.infoDialog);
wireDialogChrome(dom.leaderboardDialog, () => {
  state.lbAutoPostAfterSignIn = false;
  if (isRailRanksVisible() && social.user) {
    subscribeActiveLeaderboard();
  } else {
    social.stopLeaderboardSubscription();
  }
});
wireDialogChrome(dom.storyDialog);

if (!('closedBy' in HTMLDialogElement.prototype)) {
  const isOutside = (event, dialog) => {
    const r = dialog.getBoundingClientRect();
    return (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    );
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => {
      pressedOutside = isOutside(event, dialog);
    });
    dialog.addEventListener('pointerup', (event) => {
      if (pressedOutside && isOutside(event, dialog)) {
        closeTopLayer(dialog);
      }
    });
  }
}

/* ==========================================================================
   Non-Blocking Milestone & Achievement Toast (popover="manual" with fallback)
   ========================================================================== */

const SUPPORTS_POPOVER = Object.hasOwn(HTMLElement.prototype, 'popover');

function scheduleToastDismiss() {
  clearTimeout(state.toastTimer);
  if (state.toastHoveredOrFocused) return;
  state.toastTimer = setTimeout(() => {
    hideMilestoneToast({ advanceQueue: true });
  }, TOAST_AUTO_DISMISS_MS);
}

function presentToast({ kicker, value, announceText }) {
  if (!dom.milestoneToast || isAnyDialogOpen()) return;
  state.toastActive = true;
  if (dom.milestoneToastKicker) dom.milestoneToastKicker.textContent = kicker;
  dom.milestoneToastValue.textContent = String(value);
  dom.milestoneToast.hidden = false;
  dom.milestoneToast.dataset.open = 'true';

  if (SUPPORTS_POPOVER) {
    try {
      if (!dom.milestoneToast.matches(':popover-open')) {
        dom.milestoneToast.showPopover();
      }
    } catch {
      // Fallback dataset attribute already marks it open
    }
  }

  announce(announceText);
  scheduleToastDismiss();
}

function enqueueToast(payload) {
  if (!dom.milestoneToast || isAnyDialogOpen()) return;
  if (state.toastActive) {
    state.toastQueue.push(payload);
    return;
  }
  presentToast(payload);
}

function showMilestoneToast(tileValue) {
  enqueueToast({
    kicker: 'New peak',
    value: String(tileValue),
    announceText: `New peak tile: ${tileValue}.`,
  });
}

function showAchievementToast(achievement) {
  enqueueToast({
    kicker: 'Achievement',
    value: achievement.name,
    announceText: `Achievement unlocked: ${achievement.name}. ${achievement.desc}.`,
  });
}

function hideMilestoneToast({ advanceQueue = false } = {}) {
  clearTimeout(state.toastTimer);
  state.toastTimer = null;
  if (!advanceQueue) {
    state.toastQueue.length = 0;
  }
  if (!dom.milestoneToast) {
    state.toastActive = false;
    return;
  }
  dom.milestoneToast.dataset.open = 'false';
  if (SUPPORTS_POPOVER) {
    try {
      if (dom.milestoneToast.matches(':popover-open')) {
        dom.milestoneToast.hidePopover();
      }
    } catch {
      // Ignore if already closed
    }
  }
  dom.milestoneToast.hidden = true;
  state.toastActive = false;

  if (advanceQueue && state.toastQueue.length > 0 && !isAnyDialogOpen()) {
    const next = state.toastQueue.shift();
    setTimeout(() => presentToast(next), 180);
  }
}

if (dom.milestoneToast) {
  dom.milestoneToast.addEventListener('pointerenter', () => {
    state.toastHoveredOrFocused = true;
    clearTimeout(state.toastTimer);
  });
  dom.milestoneToast.addEventListener('pointerleave', () => {
    state.toastHoveredOrFocused = false;
    if (dom.milestoneToast.dataset.open === 'true') scheduleToastDismiss();
  });
  dom.milestoneToast.addEventListener('focusin', () => {
    state.toastHoveredOrFocused = true;
    clearTimeout(state.toastTimer);
  });
  dom.milestoneToast.addEventListener('focusout', (event) => {
    if (!dom.milestoneToast.contains(event.relatedTarget)) {
      state.toastHoveredOrFocused = false;
      if (dom.milestoneToast.dataset.open === 'true') scheduleToastDismiss();
    }
  });
}

if (dom.milestoneToastClose) {
  dom.milestoneToastClose.addEventListener('click', hideMilestoneToast);
}

/* ==========================================================================
   Accessibility Announcements
   ========================================================================== */

function announce(message, { dedupe = false } = {}) {
  if (dedupe && message === state.lastAnnouncedKey) return;
  state.lastAnnouncedKey = message;
  clearTimeout(state.announceTimer);
  dom.announcer.textContent = '';
  state.announceTimer = setTimeout(() => {
    dom.announcer.textContent = message;
  }, 40);
}

function updateBoardA11ySummary(cells) {
  const parts = [];
  for (let r = 0; r < 4; r += 1) {
    const rowValues = [];
    for (let c = 0; c < 4; c += 1) {
      const v = cells[r * 4 + c];
      rowValues.push(v === 0 ? 'empty' : String(v));
    }
    parts.push(`Row ${r + 1}: ${rowValues.join(', ')}`);
  }
  dom.boardA11ySummary.textContent = parts.join('. ');
}

/* ==========================================================================
   Persistent Tile Actor Motion Engine
   (Authoritative board state & move previews come strictly from Blood WASM.)
   ========================================================================== */

function tileValueClass(value) {
  return value <= 2048 ? `tile-val-${value}` : 'tile-val-super';
}

const motion = new BoardMotionEngine({
  boardSurface: dom.boardSurface,
  previewLayer: dom.previewLayer,
  previewOverlayLayer: dom.previewOverlayLayer,
  fxLayer: dom.fxLayer,
  tileLayer: dom.tileLayer,
  scoreBox: dom.scoreBox,
  tileValueClass,
});

function showScoreDelta(delta) {
  if (delta <= 0) return;
  const chip = document.createElement('span');
  chip.className = 'score-delta';
  chip.textContent = `+${delta}`;
  dom.scoreDeltaLayer.appendChild(chip);

  const anims = chip.getAnimations();
  if (anims.length === 0) {
    chip.remove();
    return;
  }
  Promise.allSettled(anims.map((a) => a.finished)).finally(() => {
    chip.remove();
  });
}

function updateStreakStamp() {
  if (!dom.streakStamp) return;
  const streak = activeRun().streak;
  if (streak >= 2) {
    dom.streakStamp.textContent = `${streak}×`;
    dom.streakStamp.hidden = false;
    dom.streakStamp.setAttribute('aria-label', `${streak} merge streak`);
    if (!motion.isReduced() && dom.streakStamp.animate) {
      dom.streakStamp.getAnimations().forEach((a) => a.cancel());
      dom.streakStamp.animate(
        [
          { transform: 'scale(0.7)' },
          { transform: 'scale(1.16)', offset: 0.55 },
          { transform: 'scale(1)' },
        ],
        { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    }
  } else {
    dom.streakStamp.hidden = true;
  }
}

function peakTierForTile(val) {
  if (val >= 2048) return 'apex';
  if (val >= 512) return 'high';
  if (val >= 64) return 'mid';
  return 'low';
}

function updateLivingIntensity(peakTile) {
  const tier = peakTierForTile(peakTile);
  if (dom.boardSurface) dom.boardSurface.dataset.peakTier = tier;
  if (dom.brandDrop) dom.brandDrop.dataset.peakTier = tier;
}

/* ==========================================================================
   Stats, Tile Collection Strip & Share Run
   ========================================================================== */

function trackDiscoveredTiles(cells) {
  for (const v of cells) {
    if (v > 0) {
      state.unlockedTiles.add(v);
      if (v > state.highestSeen) state.highestSeen = v;
    }
  }
}

function buildTileProgressFragment() {
  const frag = document.createDocumentFragment();
  for (const value of TILE_MILESTONES) {
    const chip = document.createElement('span');
    chip.className = 'progress-chip';
    chip.textContent = String(value);
    if (state.unlockedTiles.has(value)) {
      chip.classList.add('progress-chip--unlocked', tileValueClass(value));
      chip.setAttribute('aria-label', `${value} unlocked`);
    } else {
      chip.setAttribute('aria-label', `${value} locked`);
    }
    frag.appendChild(chip);
  }
  return frag;
}

function renderTileProgress() {
  if (dom.tileProgressStrip) {
    dom.tileProgressStrip.replaceChildren(buildTileProgressFragment());
  }
  if (dom.railTileProgress) {
    dom.railTileProgress.replaceChildren(buildTileProgressFragment());
  }
  if (dom.railHighest) {
    dom.railHighest.textContent = state.highestSeen > 0 ? `Max ${state.highestSeen}` : 'Max —';
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function tileEmoji(val) {
  if (val >= 2048) return '👑';
  if (val >= 512) return '🟨';
  if (val >= 128) return '🩸';
  if (val >= 32) return '🟥';
  if (val >= 8) return '🟫';
  if (val >= 2) return '⬜';
  return '⬛';
}

function buildShareText() {
  const session = activeSession();
  if (!session) return '';
  const run = activeRun();
  const cells = session.board();
  const score = session.score();
  const peak = session.maxTile();
  const moves = session.moves() ?? run.moves;
  const header =
    state.mode === 'daily'
      ? `BLOOD 2048 · Daily ${run.runDayKey || getTodayUtcKey()}`
      : 'BLOOD 2048 · Classic';

  const statsParts = [`Score ${score.toLocaleString()}`, `Peak ${peak}`, `${moves} moves`];
  if (run.maxStreak >= 2) {
    statsParts.push(`${run.maxStreak}× streak`);
  }
  if (run.runUndos === 0 && run.runHints === 0 && moves > 0) {
    statsParts.push('PURE');
  }

  const rows = [];
  for (let r = 0; r < 4; r += 1) {
    let rowStr = '';
    for (let c = 0; c < 4; c += 1) {
      rowStr += tileEmoji(cells[r * 4 + c]);
    }
    rows.push(rowStr);
  }

  return `${header}\n${statsParts.join(' · ')}\n\n${rows.join('\n')}`;
}

/* ==========================================================================
   Achievements (6 Classic Milestones, persisted in localStorage)
   ========================================================================== */

function getUnlockedAchievementNames() {
  return ACHIEVEMENTS.filter((a) => Boolean(state.achievements[a.id])).map((a) => a.name);
}

function renderAchievements() {
  let unlockedTotal = 0;
  const dialogFrag = document.createDocumentFragment();
  const railFrag = document.createDocumentFragment();

  for (const item of ACHIEVEMENTS) {
    const unlocked = Boolean(state.achievements[item.id]);
    if (unlocked) unlockedTotal += 1;

    // Full achievement badge for #info-dialog
    const badge = document.createElement('div');
    badge.className = 'achievement-badge';
    badge.dataset.unlocked = String(unlocked);

    const head = document.createElement('div');
    head.className = 'achievement-head';

    const name = document.createElement('span');
    name.className = 'achievement-name';
    name.textContent = item.name;

    const mark = document.createElement('span');
    mark.className = 'achievement-mark';
    mark.textContent = unlocked ? 'Forged' : 'Locked';

    const desc = document.createElement('span');
    desc.className = 'achievement-desc';
    desc.textContent = item.desc;

    head.append(name, mark);
    badge.append(head, desc);
    dialogFrag.appendChild(badge);

    // Compact 2x3 badge for Desktop Supporting Rail Badges tab
    const railBadge = document.createElement('div');
    railBadge.className = 'rail-badge';
    railBadge.dataset.unlocked = String(unlocked);
    railBadge.setAttribute('aria-label', `${item.name}: ${item.desc} (${unlocked ? 'unlocked' : 'locked'})`);

    const railName = document.createElement('span');
    railName.className = 'rail-badge-name';
    railName.textContent = item.name;

    const railDesc = document.createElement('span');
    railDesc.className = 'rail-badge-desc';
    railDesc.textContent = item.shortDesc || item.desc;

    railBadge.append(railName, railDesc);
    railFrag.appendChild(railBadge);
  }

  if (dom.achievementsGrid) {
    dom.achievementsGrid.replaceChildren(dialogFrag);
  }
  if (dom.achievementsCount) {
    dom.achievementsCount.textContent = `${unlockedTotal} / ${ACHIEVEMENTS.length}`;
  }
  if (dom.railBadgesGrid) {
    dom.railBadgesGrid.replaceChildren(railFrag);
  }
  if (dom.railBadgesCount) {
    dom.railBadgesCount.textContent = `${unlockedTotal} / ${ACHIEVEMENTS.length}`;
  }
  if (dom.quickBadgesLabel) {
    dom.quickBadgesLabel.textContent = `${unlockedTotal}/${ACHIEVEMENTS.length} Badges`;
  }
}

function checkAchievements({ score, peakTile, hadMilestoneSound = false }) {
  const run = activeRun();
  const ctx = {
    mode: state.mode,
    score,
    peakTile,
    maxStreak: run.maxStreak,
    runUndos: run.runUndos,
  };
  let newlyUnlocked = false;
  for (const item of ACHIEVEMENTS) {
    if (state.achievements[item.id]) continue;
    if (item.check(ctx)) {
      state.achievements[item.id] = { unlockedAt: new Date().toISOString() };
      newlyUnlocked = true;
      showAchievementToast(item);
    }
  }
  if (newlyUnlocked) {
    saveAchievements(state.achievements);
    renderAchievements();
    if (!hadMilestoneSound && run.status === GAME_STATUS.PLAYING) {
      sound.playMilestone(Math.max(128, peakTile));
    }
  }
}

/* ==========================================================================
   Story Card Studio (9:16 Wrapped-style Share Card)
   ========================================================================== */

function getCurrentRunSnapshot() {
  const session = activeSession();
  if (!session) return null;
  const run = activeRun();
  const cells = Array.from(session.board());
  const score = session.score();
  const best = session.best();
  const peakTile = Math.max(2, session.maxTile());
  const moves = session.moves() ?? run.moves;
  const mode = state.mode === 'daily' ? 'daily' : 'classic';
  const dayKey = mode === 'daily' ? (run.runDayKey || getTodayUtcKey()) : '';
  const country = normalizeCountryCode(state.userCountry);
  const { globalRank, countryRank } = social.getUserRanks(mode, dayKey, country);
  const archetypeObj = computeArchetype({
    peakTile,
    score,
    moves,
    maxStreak: run.maxStreak,
    undos: run.runUndos,
  });
  return {
    mode,
    dayKey,
    country,
    board: cells,
    score,
    best,
    peakTile,
    moves,
    maxStreak: run.maxStreak,
    undos: run.runUndos,
    hints: run.runHints,
    archetype: archetypeObj.title,
    archetypeTagline: archetypeObj.tagline,
    globalRank,
    countryRank,
    rank: (country !== 'GL' && countryRank) ? countryRank : globalRank,
    playerName: social.user?.displayName ?? '',
    achievements: getUnlockedAchievementNames(),
    theme: state.storyTheme,
  };
}

function syncStoryThemeButtons() {
  for (const btn of dom.storyThemeBtns) {
    btn.setAttribute('aria-checked', String(btn.dataset.storyTheme === state.storyTheme));
  }
}

async function renderStoryPreview() {
  if (!dom.storyPreviewCanvas) return;
  const runData = getCurrentRunSnapshot();
  if (!runData) return;
  const seq = ++state.storyRenderSeq;
  dom.storyPreviewCanvas.width = STORY_WIDTH;
  dom.storyPreviewCanvas.height = STORY_HEIGHT;
  try {
    await renderStoryCard(dom.storyPreviewCanvas, runData);
    if (seq !== state.storyRenderSeq) return;
    if (dom.storyMetaLine) {
      let rankBit = '';
      if (runData.country !== 'GL' && runData.countryRank) {
        rankBit = ` · #${runData.countryRank} ${runData.country}`;
      } else if (runData.globalRank) {
        rankBit = ` · Rank #${runData.globalRank}`;
      }
      dom.storyMetaLine.textContent = `${runData.archetype} · 1080×1920 PNG${rankBit}`;
    }
  } catch (err) {
    if (seq !== state.storyRenderSeq) return;
    console.error('[story-card] render error:', err);
    if (dom.storyMetaLine) {
      dom.storyMetaLine.textContent = 'Preview unavailable — Copy Text still works.';
    }
  }
}

function openStoryDialog() {
  cancelActiveIntent();
  motion.clearHint();
  hideMilestoneToast();
  if (!activeSession() || !dom.storyDialog) return;
  state.storyTheme = getRenderedTheme();
  syncStoryThemeButtons();
  if (dom.infoDialog?.open) dom.infoDialog.close();
  if (dom.leaderboardDialog?.open) dom.leaderboardDialog.close();
  dom.storyDialog.removeAttribute('data-closing');
  if (!dom.storyDialog.open) {
    dom.storyDialog.showModal();
    dom.storyCloseBtn?.focus({ preventScroll: true });
  }
  renderStoryPreview();
}

async function handleStoryDownload() {
  const runData = getCurrentRunSnapshot();
  if (!runData || !dom.storyDownloadBtn) return;
  dom.storyDownloadBtn.disabled = true;
  if (dom.storyDownloadLabel) dom.storyDownloadLabel.textContent = 'Saving…';
  try {
    await downloadStoryCard(runData);
    if (dom.storyDownloadLabel) dom.storyDownloadLabel.textContent = 'Saved PNG!';
    announce('Story card PNG downloaded.');
  } catch (err) {
    console.error('[story-card] download error:', err);
    if (dom.storyDownloadLabel) dom.storyDownloadLabel.textContent = 'Failed';
    announce('Could not download story card PNG.');
  } finally {
    dom.storyDownloadBtn.disabled = false;
    setTimeout(() => {
      if (dom.storyDownloadLabel) dom.storyDownloadLabel.textContent = 'Download PNG';
    }, 1800);
  }
}

async function handleStoryShare() {
  const runData = getCurrentRunSnapshot();
  if (!runData || !dom.storyShareBtn) return;
  dom.storyShareBtn.disabled = true;
  if (dom.storyShareLabel) dom.storyShareLabel.textContent = 'Preparing…';
  try {
    const res = await shareStoryCard(runData, buildShareText());
    if (res.aborted) {
      if (dom.storyShareLabel) dom.storyShareLabel.textContent = 'Share to Story';
    } else if (res.method === 'share') {
      if (dom.storyShareLabel) dom.storyShareLabel.textContent = 'Shared!';
      announce('Story card shared.');
    } else {
      if (dom.storyShareLabel) dom.storyShareLabel.textContent = 'Downloaded!';
      announce('Story card saved as PNG to share.');
    }
  } catch (err) {
    console.error('[story-card] share error:', err);
    if (dom.storyShareLabel) dom.storyShareLabel.textContent = 'Download used';
  } finally {
    dom.storyShareBtn.disabled = false;
    setTimeout(() => {
      if (dom.storyShareLabel) dom.storyShareLabel.textContent = 'Share to Story';
    }, 1800);
  }
}

async function handleStoryCopyText() {
  const text = buildShareText();
  if (!text || !dom.storyCopyTextBtn) return;
  const copied = await copyTextToClipboard(text);
  const label = dom.storyCopyTextBtn.querySelector('.story-copy-label');
  clearTimeout(state.storyCopyTimer);

  if (copied) {
    dom.storyCopyTextBtn.dataset.copied = 'true';
    if (label) label.textContent = 'Copied!';
    announce('Run summary copied to clipboard.');
  } else {
    dom.storyCopyTextBtn.dataset.copied = 'false';
    if (label) label.textContent = 'Copy blocked';
    announce('Could not copy automatically.');
  }

  state.storyCopyTimer = setTimeout(() => {
    dom.storyCopyTextBtn.dataset.copied = 'false';
    if (label) label.textContent = 'Copy Text';
  }, 2000);
}

/* ==========================================================================
   Global & Country Leaderboards + Desktop 3-Tab Rail + Quick Social Bar
   ========================================================================== */

const DESKTOP_RAIL_MEDIA = window.matchMedia('(min-width: 840px)');

function isRailRanksVisible() {
  return DESKTOP_RAIL_MEDIA.matches && state.railTab === 'ranks';
}

function populateCountrySelect() {
  if (!dom.lbCountrySelect) return;
  const frag = document.createDocumentFragment();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Select…';
  frag.appendChild(placeholder);

  const seen = new Set();
  for (const item of COUNTRIES) {
    if (item.code === 'GL') continue;
    seen.add(item.code);
    const opt = document.createElement('option');
    opt.value = item.code;
    opt.textContent = formatCountryOption(item.code);
    frag.appendChild(opt);
  }
  const userCode = normalizeCountryCode(state.userCountry);
  if (userCode !== 'GL' && !seen.has(userCode)) {
    const opt = document.createElement('option');
    opt.value = userCode;
    opt.textContent = formatCountryOption(userCode);
    frag.appendChild(opt);
  }
  dom.lbCountrySelect.replaceChildren(frag);
  dom.lbCountrySelect.value = state.lbScope === 'country' && state.lbBrowseCountry !== 'GL'
    ? normalizeCountryCode(state.lbBrowseCountry)
    : '';
}

function getEffectiveCountryCode(scope, browseCode = state.userCountry) {
  if (scope !== 'country') return 'GL';
  const norm = normalizeCountryCode(browseCode);
  return norm === 'GL' ? 'GL' : norm;
}

function syncCountryControls() {
  const userCode = normalizeCountryCode(state.userCountry);
  const userFlag = countryCodeToFlag(userCode);
  const userShort = userCode === 'GL' ? 'Country' : `${userFlag} ${userCode}`;

  // Desktop rail scope chips
  if (dom.railScopeGlobal) {
    dom.railScopeGlobal.setAttribute('aria-pressed', String(state.railScope === 'global'));
  }
  if (dom.railScopeCountry) {
    dom.railScopeCountry.textContent = userShort;
    dom.railScopeCountry.setAttribute('aria-pressed', String(state.railScope === 'country'));
    dom.railScopeCountry.disabled = userCode === 'GL';
  }

  // Modal dialog scope chips & select (never duplicates "Global" text)
  if (dom.lbScopeGlobal) {
    dom.lbScopeGlobal.setAttribute('aria-pressed', String(state.lbScope === 'global'));
  }
  if (dom.lbScopeCountry) {
    dom.lbScopeCountry.textContent = userCode === 'GL' ? 'My Country' : `${userFlag} ${userCode}`;
    dom.lbScopeCountry.setAttribute('aria-pressed', String(state.lbScope === 'country'));
  }
  if (dom.lbCountrySelect) {
    const desiredVal = state.lbScope === 'country' && state.lbBrowseCountry !== 'GL'
      ? normalizeCountryCode(state.lbBrowseCountry)
      : '';
    if (Array.from(dom.lbCountrySelect.options).some((o) => o.value === desiredVal)) {
      dom.lbCountrySelect.value = desiredVal;
    }
  }

  // Mobile/tablet quick ranks link (inline SVG globe when GL, flag + code when country known)
  if (dom.quickRanksLabel) {
    const activeDay = state.mode === 'daily' ? state.uiDayKey : '';
    const { globalRank, countryRank } = social.getUserRanks(state.mode, activeDay, userCode);
    if (userCode !== 'GL' && countryRank) {
      dom.quickRanksLabel.textContent = `${userFlag} #${countryRank} ${userCode}`;
      if (dom.quickRanksGlobe) dom.quickRanksGlobe.toggleAttribute('hidden', true);
    } else if (globalRank) {
      dom.quickRanksLabel.textContent = `#${globalRank} Global`;
      if (dom.quickRanksGlobe) dom.quickRanksGlobe.toggleAttribute('hidden', false);
    } else if (userCode !== 'GL') {
      dom.quickRanksLabel.textContent = `Ranks · ${userFlag} ${userCode}`;
      if (dom.quickRanksGlobe) dom.quickRanksGlobe.toggleAttribute('hidden', true);
    } else {
      dom.quickRanksLabel.textContent = 'Ranks';
      if (dom.quickRanksGlobe) dom.quickRanksGlobe.toggleAttribute('hidden', false);
    }
  }
}

function showLbStatus(message, tone = 'ok') {
  if (!dom.lbStatusMsg) return;
  clearTimeout(state.lbStatusTimer);
  dom.lbStatusMsg.textContent = message;
  dom.lbStatusMsg.dataset.tone = tone;
  dom.lbStatusMsg.hidden = !message;
  if (message) {
    state.lbStatusTimer = setTimeout(() => {
      if (dom.lbStatusMsg) dom.lbStatusMsg.hidden = true;
    }, 4500);
  }
}

function buildAvatarNode(displayName, photoURL, { small = false } = {}) {
  const wrap = document.createElement('span');
  wrap.className = small ? 'lb-avatar lb-avatar--sm' : 'lb-avatar';
  const fallback = () => {
    wrap.textContent = getInitials(displayName);
  };
  if (photoURL) {
    const img = document.createElement('img');
    img.src = photoURL;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.loading = 'lazy';
    img.addEventListener('error', () => {
      img.remove();
      fallback();
    }, { once: true });
    wrap.appendChild(img);
  } else {
    fallback();
  }
  return wrap;
}

function buildLeaderboardRow(entry, currentUid, { showFlag = true } = {}) {
  const li = document.createElement('li');
  li.className = 'lb-row';
  const isYou = Boolean(currentUid && entry.ownerId === currentUid);
  if (isYou) li.dataset.isYou = 'true';

  const rankEl = document.createElement('span');
  rankEl.className = 'lb-rank';
  if (entry.rank <= 3) rankEl.dataset.podium = String(entry.rank);
  rankEl.textContent = `#${entry.rank}`;
  rankEl.setAttribute('aria-label', `Rank ${entry.rank}`);

  const avatarEl = buildAvatarNode(entry.displayName, entry.photoURL);

  const playerEl = document.createElement('div');
  playerEl.className = 'lb-player';

  const nameRow = document.createElement('div');
  nameRow.className = 'lb-name-row';

  if (showFlag) {
    const flagEl = document.createElement('span');
    flagEl.className = 'lb-flag';
    flagEl.textContent = countryCodeToFlag(entry.country);
    flagEl.setAttribute('aria-hidden', 'true');
    nameRow.appendChild(flagEl);
  }

  const nameEl = document.createElement('span');
  nameEl.className = 'lb-name';
  nameEl.textContent = entry.displayName;
  nameRow.appendChild(nameEl);

  if (entry.isPure) {
    const pureEl = document.createElement('span');
    pureEl.className = 'pure-badge';
    pureEl.textContent = 'PURE';
    pureEl.title = '0 undos · 0 hints';
    nameRow.appendChild(pureEl);
  }

  if (isYou) {
    const youStamp = document.createElement('span');
    youStamp.className = 'blood-stamp lb-you-stamp';
    youStamp.textContent = 'YOU';
    nameRow.appendChild(youStamp);
  }

  const subEl = document.createElement('span');
  subEl.className = 'lb-sub';
  subEl.textContent = entry.archetype;

  playerEl.append(nameRow, subEl);

  const peakEl = document.createElement('span');
  peakEl.className = `lb-peak ${tileValueClass(entry.peakTile)}`;
  peakEl.textContent = String(entry.peakTile);
  peakEl.title = `Peak tile ${entry.peakTile}`;

  const scoreCol = document.createElement('div');
  scoreCol.className = 'lb-score-col';

  const scoreEl = document.createElement('span');
  scoreEl.className = 'lb-score';
  scoreEl.textContent = entry.score.toLocaleString();

  const movesEl = document.createElement('span');
  movesEl.className = 'lb-moves';
  movesEl.textContent = entry.moves === 1 ? '1 move' : `${entry.moves} moves`;

  scoreCol.append(scoreEl, movesEl);
  li.append(rankEl, avatarEl, playerEl, peakEl, scoreCol);
  return li;
}

function buildRailRankRow(entry, currentUid, { showFlag = true } = {}) {
  const li = document.createElement('li');
  li.className = 'rail-rank-row';
  const isYou = Boolean(currentUid && entry.ownerId === currentUid);
  if (isYou) li.dataset.isYou = 'true';

  const numEl = document.createElement('span');
  numEl.className = 'rail-rank-num';
  if (entry.rank <= 3) numEl.dataset.podium = String(entry.rank);
  numEl.textContent = `#${entry.rank}`;

  const playerEl = document.createElement('span');
  playerEl.className = 'rail-rank-player';

  if (showFlag) {
    const flagEl = document.createElement('span');
    flagEl.className = 'lb-flag';
    flagEl.textContent = countryCodeToFlag(entry.country);
    flagEl.setAttribute('aria-hidden', 'true');
    playerEl.appendChild(flagEl);
  }

  const nameEl = document.createElement('span');
  nameEl.className = 'rail-rank-name';
  nameEl.textContent = entry.displayName;
  playerEl.appendChild(nameEl);

  if (entry.isPure) {
    const pureEl = document.createElement('span');
    pureEl.className = 'pure-badge';
    pureEl.textContent = 'PURE';
    pureEl.title = '0 undos · 0 hints';
    playerEl.appendChild(pureEl);
  }

  const scoreEl = document.createElement('span');
  scoreEl.className = 'rail-rank-score';
  scoreEl.textContent = entry.score.toLocaleString();

  li.append(numEl, playerEl, scoreEl);
  return li;
}

function renderRailRanks(snap = social.getSnapshot()) {
  syncCountryControls();
  if (!dom.railPanelRanks) return;

  const showUnavailable = snap.status === 'unavailable';
  const showSignedOut = !showUnavailable && !snap.user;
  const showLive = !showUnavailable && Boolean(snap.user);

  if (dom.railRankUnavailable) dom.railRankUnavailable.hidden = !showUnavailable;
  if (dom.railRankSignedOut) dom.railRankSignedOut.hidden = !showSignedOut;
  if (dom.railRankLive) dom.railRankLive.hidden = !showLive;
  if (dom.railPostBtn) dom.railPostBtn.hidden = !showLive;

  if (!showLive) {
    if (dom.railRankSelf) {
      dom.railRankSelf.textContent = showUnavailable ? 'Offline' : '';
    }
    return;
  }

  const mode = state.mode;
  const dayKey = mode === 'daily' ? state.uiDayKey : '';
  const allEntries = social.getCachedLeaderboard(mode, dayKey);
  const scopeCode = getEffectiveCountryCode(state.railScope, state.userCountry);
  const scoped = allEntries ? filterEntriesByCountry(allEntries, scopeCode) : null;

  if (!scoped) {
    if (dom.railRankEmpty) {
      dom.railRankEmpty.textContent = state.lbError ? 'Could not load rankings.' : 'Loading rankings…';
      dom.railRankEmpty.hidden = false;
    }
    if (dom.railRankList) dom.railRankList.replaceChildren();
    if (dom.railRankSelf) dom.railRankSelf.textContent = '…';
    return;
  }

  if (scoped.length === 0) {
    if (dom.railRankEmpty) {
      dom.railRankEmpty.textContent = scopeCode === 'GL'
        ? 'No runs posted yet. Post yours!'
        : `No ${scopeCode} runs yet. Be #1!`;
      dom.railRankEmpty.hidden = false;
    }
    if (dom.railRankList) dom.railRankList.replaceChildren();
    if (dom.railRankSelf) dom.railRankSelf.textContent = 'Unranked';
    return;
  }

  if (dom.railRankEmpty) dom.railRankEmpty.hidden = true;
  if (dom.railRankList) {
    const frag = document.createDocumentFragment();
    const showFlag = scopeCode === 'GL';
    for (const entry of scoped.slice(0, 4)) {
      frag.appendChild(buildRailRankRow(entry, snap.user.uid, { showFlag }));
    }
    dom.railRankList.replaceChildren(frag);
  }

  if (dom.railRankSelf) {
    const me = scoped.find((r) => r.ownerId === snap.user.uid);
    if (me) {
      dom.railRankSelf.textContent = scopeCode === 'GL'
        ? `#${me.rank} Global`
        : `#${me.rank} ${scopeCode}`;
    } else {
      dom.railRankSelf.textContent = 'Unranked';
    }
  }
}

function selectRailTab(nextTab) {
  if (nextTab !== 'tiles' && nextTab !== 'ranks' && nextTab !== 'badges') return;
  state.railTab = nextTab;

  for (const tab of dom.railTabs) {
    const active = tab.dataset.railTab === nextTab;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }

  if (dom.railPanelTiles) dom.railPanelTiles.hidden = nextTab !== 'tiles';
  if (dom.railPanelRanks) dom.railPanelRanks.hidden = nextTab !== 'ranks';
  if (dom.railPanelBadges) dom.railPanelBadges.hidden = nextTab !== 'badges';

  if (nextTab === 'badges') {
    renderAchievements();
  } else if (nextTab === 'ranks') {
    renderRailRanks();
    // Lazy Firebase init only when user interacts with Ranks tab
    social.ensureInitialized().then((snap) => {
      renderRailRanks(snap);
      if (snap.user && isRailRanksVisible() && !dom.leaderboardDialog?.open) {
        subscribeActiveLeaderboard();
      }
    });
  } else if (!dom.leaderboardDialog?.open) {
    social.stopLeaderboardSubscription();
  }
}

function renderLbAuthBar(snap) {
  if (!dom.lbAuthIdentity || !dom.lbSignoutBtn) return;
  dom.lbAuthIdentity.replaceChildren();
  if (snap.user) {
    if (dom.lbAuthBar) dom.lbAuthBar.hidden = false;
    const avatar = buildAvatarNode(snap.user.displayName, snap.user.photoURL, { small: true });
    const text = document.createElement('span');
    text.className = 'lb-auth-meta';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'lb-auth-name';
    nameSpan.textContent = snap.user.displayName || 'Blood Player';
    text.append(nameSpan, document.createTextNode(' · signed in'));
    dom.lbAuthIdentity.append(avatar, text);
    dom.lbSignoutBtn.hidden = false;
  } else {
    if (dom.lbAuthBar) dom.lbAuthBar.hidden = snap.status !== 'unavailable';
    const text = document.createElement('span');
    text.className = 'lb-auth-meta';
    text.textContent = snap.status === 'unavailable'
      ? 'Leaderboard service unreachable'
      : '';
    dom.lbAuthIdentity.appendChild(text);
    dom.lbSignoutBtn.hidden = true;
  }
}

function renderLbContent(snap = social.getSnapshot()) {
  syncCountryControls();
  renderRailRanks(snap);
  if (!dom.leaderboardDialog) return;
  renderLbAuthBar(snap);

  const scopeCode = getEffectiveCountryCode(state.lbScope, state.lbBrowseCountry);
  if (dom.lbDayStamp) {
    const modePart = state.lbTab === 'daily'
      ? `Daily ${state.uiDayKey.slice(5)}`
      : 'All-Time';
    dom.lbDayStamp.textContent = scopeCode === 'GL'
      ? modePart
      : `${scopeCode} · ${modePart}`;
  }

  for (const tab of dom.lbTabs) {
    const active = tab.dataset.lbTab === state.lbTab;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  if (dom.lbListPanel) {
    dom.lbListPanel.setAttribute(
      'aria-labelledby',
      state.lbTab === 'daily' ? 'lb-tab-daily' : 'lb-tab-classic',
    );
  }

  const showUnavailable = snap.status === 'unavailable';
  const showSignedOut = !showUnavailable && !snap.user;
  const showList = !showUnavailable && Boolean(snap.user);

  if (dom.lbUnavailablePanel) dom.lbUnavailablePanel.hidden = !showUnavailable;
  if (dom.lbSignedOutPanel) dom.lbSignedOutPanel.hidden = !showSignedOut;
  if (dom.lbListPanel) dom.lbListPanel.hidden = !showList;
  if (dom.lbPostBtn) dom.lbPostBtn.hidden = !showList;

  if (showUnavailable && dom.lbUnavailableCopy && snap.unavailableReason) {
    dom.lbUnavailableCopy.textContent =
      'Could not reach the leaderboard service right now. You can keep playing and sharing Story Cards offline.';
  }

  if (showSignedOut && dom.lbExternalLink && snap.openInBrowserUrl) {
    dom.lbExternalLink.href = snap.openInBrowserUrl;
    if (snap.inIframe) {
      dom.lbExternalLink.hidden = false;
    }
  }

  if (!showList) return;

  if (dom.lbLoadingState) dom.lbLoadingState.hidden = !state.lbLoading;

  const allEntries = state.lbData?.entries ?? null;
  const scopedEntries = allEntries ? filterEntriesByCountry(allEntries, scopeCode) : [];
  const topEntries = scopedEntries.slice(0, 50);
  const userEntry = scopedEntries.find((r) => r.ownerId === snap.user.uid) ?? null;
  const hasEntries = topEntries.length > 0;

  if (dom.lbEmptyState) {
    dom.lbEmptyState.hidden = state.lbLoading || hasEntries;
    if (dom.lbEmptyCopy) {
      if (state.lbError) {
        dom.lbEmptyCopy.textContent = 'Could not load rankings right now. Try again shortly.';
      } else if (scopeCode !== 'GL') {
        dom.lbEmptyCopy.textContent = state.lbTab === 'daily'
          ? `No ${scopeCode} runs posted for Daily ${state.uiDayKey} yet. Be #1!`
          : `No Classic runs posted for ${scopeCode} yet. Claim #1!`;
      } else {
        dom.lbEmptyCopy.textContent = state.lbTab === 'daily'
          ? `No runs posted for Daily ${state.uiDayKey} yet. Be the first!`
          : 'No Classic runs posted yet. Be the first on the board!';
      }
    }
  }

  const showFlag = scopeCode === 'GL';
  if (dom.lbList) {
    if (state.lbLoading || !hasEntries) {
      dom.lbList.replaceChildren();
    } else {
      const frag = document.createDocumentFragment();
      for (const entry of topEntries) {
        frag.appendChild(buildLeaderboardRow(entry, snap.user.uid, { showFlag }));
      }
      dom.lbList.replaceChildren(frag);
    }
  }

  if (dom.lbUserPin) {
    if (!state.lbLoading && userEntry && userEntry.rank > 50) {
      const wrap = document.createElement('ol');
      wrap.className = 'lb-list';
      wrap.appendChild(buildLeaderboardRow(userEntry, snap.user.uid, { showFlag }));
      dom.lbUserPin.replaceChildren(wrap);
      dom.lbUserPin.hidden = false;
    } else {
      dom.lbUserPin.hidden = true;
      dom.lbUserPin.replaceChildren();
    }
  }
}

function subscribeActiveLeaderboard() {
  const modalOpen = Boolean(dom.leaderboardDialog?.open);
  const railVisible = isRailRanksVisible();
  if ((!modalOpen && !railVisible) || !social.user) return;

  const targetMode = modalOpen ? state.lbTab : state.mode;
  state.uiDayKey = getTodayUtcKey();
  const dayKey = targetMode === 'daily' ? state.uiDayKey : '';
  const seq = ++state.lbSubSeq;
  const cached = social.getCachedLeaderboard(targetMode, dayKey);

  state.lbError = '';
  if (cached) {
    state.lbLoading = false;
    state.lbData = {
      entries: cached,
      top: cached.slice(0, 50),
      userEntry: cached.find((r) => r.ownerId === social.user?.uid) ?? null,
      total: cached.length,
    };
  } else {
    state.lbLoading = true;
    state.lbData = null;
  }
  renderLbContent();

  social.subscribeLeaderboard(
    targetMode,
    dayKey,
    (result) => {
      if (seq !== state.lbSubSeq) return;
      if (!dom.leaderboardDialog?.open && !isRailRanksVisible()) return;
      state.lbLoading = false;
      state.lbError = '';
      state.lbData = result;
      renderLbContent();
    },
    () => {
      if (seq !== state.lbSubSeq) return;
      state.lbLoading = false;
      state.lbError = 'load-failed';
      renderLbContent();
    },
  );
}

function selectLeaderboardTab(nextTab) {
  if (nextTab !== 'daily' && nextTab !== 'classic') return;
  if (nextTab === state.lbTab) return;
  state.lbTab = nextTab;
  showLbStatus('');
  if (social.user) {
    subscribeActiveLeaderboard();
  } else {
    renderLbContent();
  }
}

function setLeaderboardScope(nextScope, browseCountry = null) {
  if (nextScope === 'country') {
    const code = normalizeCountryCode(browseCountry ?? state.lbBrowseCountry ?? state.userCountry);
    if (code === 'GL') {
      state.lbScope = 'global';
      state.lbBrowseCountry = 'GL';
    } else {
      state.lbScope = 'country';
      state.lbBrowseCountry = code;
    }
  } else {
    state.lbScope = 'global';
  }
  renderLbContent();
}

async function openLeaderboardDialog({ initialTab = null, initialScope = null, autoPost = false } = {}) {
  cancelActiveIntent();
  motion.clearHint();
  hideMilestoneToast();
  if (!dom.leaderboardDialog) return;

  // Never mutate activeRun().runDayKey — only refresh UI's current UTC day!
  state.uiDayKey = getTodayUtcKey();
  state.lbTab = initialTab ?? state.mode;
  if (initialScope === 'country' && state.userCountry !== 'GL') {
    state.lbScope = 'country';
    state.lbBrowseCountry = state.userCountry;
  } else if (initialScope === 'global') {
    state.lbScope = 'global';
  }
  state.lbAutoPostAfterSignIn = autoPost;
  if (dom.lbAuthError) dom.lbAuthError.hidden = true;
  if (dom.lbExternalLink) dom.lbExternalLink.hidden = !social.getSnapshot().inIframe;
  showLbStatus('');

  dom.leaderboardDialog.removeAttribute('data-closing');
  if (!dom.leaderboardDialog.open) {
    dom.leaderboardDialog.showModal();
    dom.lbCloseBtn?.focus({ preventScroll: true });
  }

  renderLbContent();
  const snap = await social.ensureInitialized();
  if (!dom.leaderboardDialog?.open) return;

  renderLbContent(snap);
  if (snap.user) {
    subscribeActiveLeaderboard();
    if (autoPost) {
      state.lbAutoPostAfterSignIn = false;
      handlePublishRun();
    }
  }
}

async function handleGoogleSignIn() {
  if (dom.lbSigninBtn) dom.lbSigninBtn.disabled = true;
  if (dom.railSigninBtn) dom.railSigninBtn.disabled = true;
  if (dom.lbAuthError) dom.lbAuthError.hidden = true;
  try {
    const res = await social.signIn();
    if (res.redirecting) {
      showLbStatus(res.message, 'info');
      return;
    }
    if (!res.ok) {
      if (dom.lbAuthError) {
        dom.lbAuthError.textContent = res.message || 'Sign-in did not complete.';
        dom.lbAuthError.hidden = false;
      }
      if (res.needsExternalBrowser && dom.lbExternalLink && res.openInBrowserUrl) {
        dom.lbExternalLink.href = res.openInBrowserUrl;
        dom.lbExternalLink.hidden = false;
      }
      return;
    }
    if (dom.lbExternalLink) dom.lbExternalLink.hidden = true;
    renderLbContent();
    subscribeActiveLeaderboard();
    if (state.lbAutoPostAfterSignIn && dom.leaderboardDialog?.open) {
      state.lbAutoPostAfterSignIn = false;
      await handlePublishRun();
    }
  } finally {
    if (dom.lbSigninBtn) dom.lbSigninBtn.disabled = false;
    if (dom.railSigninBtn) dom.railSigninBtn.disabled = false;
  }
}

async function handlePublishRun() {
  if (state.lbPublishing) return;
  const runData = getCurrentRunSnapshot();
  if (!runData) return;

  if (!dom.leaderboardDialog?.open) {
    await openLeaderboardDialog({ initialTab: runData.mode, autoPost: true });
    return;
  }

  // Guard UTC midnight rollover on Daily runs before touching Firestore
  const todayUtc = getTodayUtcKey();
  if (runData.mode === 'daily' && runData.dayKey !== todayUtc) {
    showLbStatus(
      `This Daily run is from ${runData.dayKey} UTC. Start a New Game for today's (${todayUtc}) board.`,
      'error',
    );
    return;
  }

  // Synchronously lock publishing before any await to prevent double-click races
  state.lbPublishing = true;
  if (dom.lbPostBtn) {
    dom.lbPostBtn.disabled = true;
    dom.lbPostBtn.textContent = 'Posting…';
  }
  if (dom.railPostBtn) {
    dom.railPostBtn.disabled = true;
  }

  try {
    const snap = await social.ensureInitialized();
    if (!dom.leaderboardDialog?.open) return;

    if (snap.status !== 'ready') {
      showLbStatus('Rankings are offline right now.', 'error');
      return;
    }
    if (!snap.user) {
      state.lbAutoPostAfterSignIn = true;
      showLbStatus('Sign in with Google above to post your run.', 'info');
      dom.lbSigninBtn?.focus({ preventScroll: true });
      return;
    }

    const res = await social.publishRun({
      mode: runData.mode,
      dayKey: runData.dayKey,
      country: runData.country,
      score: runData.score,
      peakTile: runData.peakTile,
      moves: runData.moves,
      maxStreak: runData.maxStreak,
      undos: runData.undos,
      hints: runData.hints,
      board: runData.board,
      archetype: runData.archetype,
    });

    const modeLabel = runData.mode === 'daily' ? "Today's Daily" : 'Classic All-Time';
    if (state.lbTab !== runData.mode) {
      state.lbTab = runData.mode;
    }
    subscribeActiveLeaderboard();

    if (res.saved) {
      const rankBit = (runData.country !== 'GL' && res.countryRank)
        ? ` · #${res.countryRank} ${runData.country}`
        : (res.rank ? ` · Rank #${res.rank}` : '');
      showLbStatus(`Posted ${runData.score.toLocaleString()} to ${modeLabel}${rankBit}!`, 'ok');
      announce(`Score posted to ${modeLabel}${rankBit}.`);
    } else if (res.reason === 'existing-higher') {
      const rankBit = res.rank ? ` (Rank #${res.rank})` : '';
      showLbStatus(
        `Your saved ${modeLabel} best (${res.bestScore.toLocaleString()}) is higher${rankBit}.`,
        'info',
      );
    }
  } catch (err) {
    console.error('[leaderboard] publish error:', err);
    showLbStatus('Could not post run right now. Please try again.', 'error');
  } finally {
    state.lbPublishing = false;
    if (dom.lbPostBtn) {
      dom.lbPostBtn.disabled = false;
      dom.lbPostBtn.textContent = 'Sync Score Now';
    }
    if (dom.railPostBtn) {
      dom.railPostBtn.disabled = false;
    }
  }
}

function renderSyncStatus(info = social.getSyncState()) {
  if (!dom.syncStatus) return;
  if (!social.isSignedIn() || !info || info.state === 'idle') {
    dom.syncStatus.hidden = true;
    dom.syncStatus.dataset.state = 'idle';
    dom.syncStatus.textContent = '';
    return;
  }

  dom.syncStatus.hidden = false;
  dom.syncStatus.dataset.state = info.state;

  if (info.state === 'syncing') {
    dom.syncStatus.textContent = 'Syncing…';
    return;
  }
  if (info.state === 'error') {
    dom.syncStatus.textContent = 'Sync failed';
    return;
  }

  const userCode = normalizeCountryCode(state.userCountry);
  let label = 'Synced';
  if (userCode !== 'GL' && info.countryRank) {
    label = `Synced · #${info.countryRank} ${userCode}`;
  } else if (info.globalRank) {
    label = `Synced · #${info.globalRank}`;
  }
  dom.syncStatus.textContent = label;
}

social.onAuthChange((snap) => {
  renderLbContent(snap);
  renderSyncStatus();
});

social.onSyncStateChange((info) => {
  renderSyncStatus(info);
  if (info.state === 'synced') {
    syncCountryControls();
    renderRailRanks();
  }
});

/* ==========================================================================
   Overlays & Controls Sync
   ========================================================================== */

function setEngineBadge(status, label) {
  if (dom.engineStatusBtn) dom.engineStatusBtn.dataset.state = status;
  if (dom.engineStatusText) dom.engineStatusText.textContent = label;
}

function syncOverlays(status, score, canUndo, { silent = false } = {}) {
  const showWin = status === GAME_STATUS.WON;
  const showOver = status === GAME_STATUS.OVER;

  dom.winOverlay.hidden = !showWin;
  dom.overOverlay.hidden = !showOver;

  const run = activeRun();
  const peak = run.runPeakTile;
  const streakBit = run.maxStreak >= 2 ? ` · Best streak ${run.maxStreak}×` : '';

  if (showWin) {
    dom.winSummary.textContent = `Score ${score.toLocaleString()} · ${run.moves} moves${streakBit}. Keep going, share your card, or post your score.`;
    if (!silent) {
      dom.keepPlayingBtn.focus({ preventScroll: true });
      sound.playWin();
      announce(`You reached 2048! Score is ${score}. Choose Keep Playing, Share Card, Post Score, or New Game.`);
    }
  } else if (showOver) {
    dom.overSummary.textContent = `Score ${score.toLocaleString()} · Peak ${peak} · ${run.moves} moves${streakBit}`;
    dom.overUndoBtn.hidden = !canUndo;
    if (!silent) {
      dom.tryAgainBtn.focus({ preventScroll: true });
      sound.playGameOver();
      announce(`Game over. Final score is ${score}. Peak tile ${peak}.`);
    }
  }
}

function isInteractionBlocked() {
  const session = activeSession();
  const run = activeRun();
  return (
    !session ||
    run.status !== GAME_STATUS.PLAYING ||
    isAnyDialogOpen() ||
    !dom.loadingOverlay.hidden ||
    !dom.errorOverlay.hidden ||
    !dom.winOverlay.hidden ||
    !dom.overOverlay.hidden
  );
}

function syncHintButton() {
  if (!dom.hintBtn) return;
  const session = activeSession();
  const run = activeRun();
  const usable = Boolean(session && session.hasHint && run.status === GAME_STATUS.PLAYING);
  dom.hintBtn.setAttribute('aria-disabled', String(!usable));
  dom.hintBtn.title = session && !session.hasHint
    ? 'Hint unavailable'
    : 'Smart Hint (H)';
}

function syncUI({ commitMove = null, isReset = false, isUndo = false, isModeSwitch = false } = {}) {
  const session = activeSession();
  if (!session) return;
  const run = activeRun();

  const cells = session.board();
  const score = session.score();
  const best = session.best();
  const status = session.status();
  const canUndo = session.canUndo();
  const spawnIdx = session.lastSpawn();
  const mergedMask = session.mergedMask();
  const wasmMoves = session.moves();
  const peakTile = session.maxTile();

  const scoreDelta = !isReset && !isUndo && !isModeSwitch ? score - run.prevScore : 0;

  if (wasmMoves !== null) {
    run.moves = wasmMoves;
  } else if (isReset) {
    run.moves = 0;
  } else if (isUndo) {
    run.moves = Math.max(0, run.moves - 1);
  } else if (commitMove) {
    run.moves += 1;
  }

  // Track combo streak & enforce maxStreak <= moves invariant
  if (isReset) {
    run.streak = 0;
    run.maxStreak = 0;
    run.undoStreakStack.length = 0;
    run.seenMilestones.clear();
    for (const v of cells) {
      if (TOAST_MILESTONES.has(v)) run.seenMilestones.add(v);
    }
    hideMilestoneToast();
  } else if (isUndo) {
    run.maxStreak = Math.min(run.maxStreak, run.moves);
  } else if (commitMove) {
    if (mergedMask !== 0) {
      run.streak += 1;
      if (run.streak > run.maxStreak) run.maxStreak = run.streak;
    } else {
      run.streak = 0;
    }
    run.maxStreak = Math.min(run.maxStreak, run.moves);
  }

  run.runPeakTile = peakTile;
  updateStreakStamp();
  updateLivingIntensity(peakTile);

  dom.scoreValue.textContent = score.toLocaleString();
  dom.bestValue.textContent = best.toLocaleString();
  dom.undoBtn.setAttribute('aria-disabled', String(!canUndo));
  if (dom.movesCounter) {
    dom.movesCounter.textContent = run.moves === 1 ? '1 move' : `${run.moves} moves`;
  }

  if (best > run.lastSavedBest) {
    run.lastSavedBest = best;
    saveBest(best, run.mode, run.runDayKey);
  }

  let maxMergeVal = 0;
  if (commitMove && mergedMask !== 0) {
    for (let i = 0; i < 16; i += 1) {
      if ((mergedMask & (1 << i)) !== 0 && cells[i] > maxMergeVal) {
        maxMergeVal = cells[i];
      }
    }
  }

  // Audio foley for move / merge / milestone
  if (commitMove) {
    if (maxMergeVal > 0) {
      sound.playMerge(maxMergeVal, Math.max(1, run.streak));
    } else {
      sound.playSlide();
    }
  }

  // Non-blocking Milestone Toast on first forged >= 128 in this run
  let newMilestone = 0;
  if (commitMove && !isReset && !isUndo && !isModeSwitch) {
    for (let i = 0; i < 16; i += 1) {
      const v = cells[i];
      if ((mergedMask & (1 << i)) !== 0 && TOAST_MILESTONES.has(v) && !run.seenMilestones.has(v)) {
        run.seenMilestones.add(v);
        if (v > newMilestone) newMilestone = v;
      }
    }
    if (newMilestone > 0 && status === GAME_STATUS.PLAYING) {
      sound.playMilestone(newMilestone);
      showMilestoneToast(newMilestone);
    }
  }

  if (scoreDelta > 0) {
    showScoreDelta(scoreDelta);
    motion.bumpScore(scoreDelta, maxMergeVal || 4);
  }

  trackDiscoveredTiles(cells);
  renderTileProgress();
  updateBoardA11ySummary(cells);

  if (commitMove) {
    motion.commitMove({
      dir: commitMove.dir,
      preview: commitMove.preview,
      nextCells: cells,
      spawnIdx,
      mergedMask,
      releaseVx: commitMove.releaseVx ?? 0,
      releaseVy: commitMove.releaseVy ?? 0,
    });
  } else if (isReset) {
    motion.resetBoard(cells, { animateAll: true });
  } else if (isModeSwitch) {
    motion.resetBoard(cells, { animateAll: false });
  } else {
    motion.syncStatic(cells);
  }

  run.prevScore = score;
  run.status = status;

  if (commitMove && !isReset && !isUndo && !isModeSwitch) {
    checkAchievements({
      score,
      peakTile,
      hadMilestoneSound: newMilestone > 0,
    });
    if (social.isSignedIn()) {
      const isTerminal = status === GAME_STATUS.WON || status === GAME_STATUS.OVER;
      if (isTerminal) {
        const snap = getCurrentRunSnapshot();
        if (snap && snap.score > 0) {
          social.scheduleAutoPublish(snap, { immediate: true });
        }
      } else if (scoreDelta > 0) {
        const snap = getCurrentRunSnapshot();
        if (snap && snap.score > 0) {
          social.scheduleAutoPublish(snap);
        }
      }
    }
  }

  syncHintButton();
  syncOverlays(status, score, canUndo, { silent: isModeSwitch });

  if (isReset) {
    announce(state.mode === 'daily'
      ? `Daily challenge started for ${run.runDayKey}.`
      : 'New classic game started.');
  } else if (isModeSwitch) {
    announce(state.mode === 'daily'
      ? `Switched to Daily challenge (${run.runDayKey}).`
      : 'Switched to Classic mode.');
  } else if (isUndo) {
    announce(`Move undone. Score is ${score}.`);
  } else if (scoreDelta > 0 && status === GAME_STATUS.PLAYING && newMilestone === 0) {
    const streakNote = run.streak >= 2 ? ` ${run.streak} times streak!` : '';
    announce(`Plus ${scoreDelta}.${streakNote} Score ${score}.`);
  }
}

/* ==========================================================================
   Engine Actions (Dual Independent Blood WASM Handles: classic & daily)
   ========================================================================== */

function randomSeed() {
  if (globalThis.crypto?.getRandomValues) {
    const arr = new Int32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return arr[0] === 0 ? 1 : arr[0];
  }
  return ((Date.now() & 0x7fffffff) ^ 0x5bd1e995) | 1;
}

function clearPointerFallbackListeners() {
  if (state.pointerFallbackCleanup) {
    state.pointerFallbackCleanup();
    state.pointerFallbackCleanup = null;
  }
}

function resetIntentState() {
  const intent = state.intent;
  clearTimeout(intent.keyTimer);
  clearPointerFallbackListeners();
  intent.phase = 'IDLE';
  intent.source = null;
  intent.pointerId = null;
  intent.cellIdx = -1;
  intent.dir = null;
  intent.preview = null;
  intent.samples = [];
  intent.keyCode = null;
  intent.keyTimer = null;
  intent.keyPreviewShown = false;
}

function cancelActiveIntent({ releaseVx = 0, releaseVy = 0, blockedBump = false } = {}) {
  const intent = state.intent;
  if (intent.phase === 'IDLE') return;
  const wasBlocked = blockedBump && intent.phase === 'BLOCKED';
  const dir = intent.dir;
  const pid = intent.pointerId;
  releaseCaptureSafely(pid);
  resetIntentState();
  if (wasBlocked) sound.playBlocked();
  motion.cancelMove({ dir, blocked: wasBlocked, releaseVx, releaseVy });
}

function ensureModeSession(mode) {
  if (!state.wasmModule) return null;
  const run = state.runs[mode];
  if (run.session) return run.session;

  if (mode === 'daily') {
    const info = getDailyUtcInfo();
    const savedBest = loadSavedBest('daily', info.dateKey);
    run.runDayKey = info.dateKey;
    run.lastSavedBest = savedBest;
    run.session = state.wasmModule.createSession({
      seed: info.seed,
      initialBest: savedBest,
    });
    return run.session;
  }

  const savedBest = loadSavedBest('classic');
  run.runDayKey = '';
  run.lastSavedBest = savedBest;
  run.session = state.wasmModule.createSession({
    seed: randomSeed(),
    initialBest: savedBest,
  });
  return run.session;
}

function switchMode(nextMode) {
  if (nextMode !== 'classic' && nextMode !== 'daily') return;
  if (nextMode === state.mode && activeSession()) return;

  cancelActiveIntent();
  motion.clearHint();
  motion.clearPreview();
  hideMilestoneToast();

  state.mode = nextMode;
  if (!state.wasmModule) {
    syncModeUI();
    return;
  }

  const isFirstInit = !state.runs[nextMode].session;
  ensureModeSession(nextMode);
  syncModeUI();
  syncUI({ isReset: isFirstInit, isModeSwitch: !isFirstInit });
  syncCountryControls();

  if (isRailRanksVisible() && social.user && !dom.leaderboardDialog?.open) {
    subscribeActiveLeaderboard();
  } else {
    renderRailRanks();
  }
}

function startNewGame() {
  if (!state.wasmModule) return;
  cancelActiveIntent();
  motion.clearHint();
  motion.clearPreview();
  hideMilestoneToast();

  // Flush any new high score from the outgoing run immediately before resetting
  if (social.isSignedIn()) {
    const prevSnap = getCurrentRunSnapshot();
    if (prevSnap && prevSnap.score > 0) {
      social.scheduleAutoPublish(prevSnap, { immediate: true });
    }
  }

  const run = activeRun();
  let nextSeed;
  if (state.mode === 'daily') {
    const info = getDailyUtcInfo();
    run.runDayKey = info.dateKey;
    nextSeed = info.seed;
    const savedBest = loadSavedBest('daily', info.dateKey);
    run.lastSavedBest = savedBest;
    // Recreate handle if UTC day rolled over so yesterday's in-WASM best never leaks into today
    if (run.session) {
      run.session.destroy();
      run.session = null;
    }
    run.session = state.wasmModule.createSession({
      seed: nextSeed,
      initialBest: savedBest,
    });
  } else {
    nextSeed = randomSeed();
    const savedBest = loadSavedBest('classic');
    run.lastSavedBest = savedBest;
    const session = ensureModeSession('classic');
    session.init(nextSeed);
    session.setBest(savedBest);
  }

  run.prevScore = 0;
  run.runUndos = 0;
  run.runHints = 0;
  run.streak = 0;
  run.maxStreak = 0;
  run.undoStreakStack.length = 0;
  syncModeUI();
  syncUI({ isReset: true });
}

function performMove(dir, { previewOverride = null, releaseVx = 0, releaseVy = 0 } = {}) {
  if (isInteractionBlocked()) return false;
  const session = activeSession();
  const run = activeRun();
  motion.clearHint();
  motion.flushPending();
  const preview = previewOverride ?? session.previewMove(dir);
  if (!preview.changed) {
    sound.playBlocked();
    motion.cancelMove({ dir, blocked: true, releaseVx, releaseVy });
    return false;
  }

  // Snapshot streak & maxStreak before committing so undo restores the exact invariant
  const prevStreakSnap = { streak: run.streak, maxStreak: run.maxStreak };
  const changed = session.move(dir);
  if (!changed) {
    sound.playBlocked();
    motion.cancelMove({ dir, blocked: true, releaseVx, releaseVy });
    return false;
  }

  run.undoStreakStack.push(prevStreakSnap);
  if (run.undoStreakStack.length > UNDO_STACK_MAX) {
    run.undoStreakStack.shift();
  }

  syncUI({
    commitMove: {
      dir,
      preview,
      releaseVx,
      releaseVy,
    },
  });
  return true;
}

function performUndo() {
  const session = activeSession();
  if (!session) return;
  const run = activeRun();
  if (!session.canUndo()) {
    sound.playBlocked();
    announce('Undo is not available right now.');
    return;
  }
  const wasOver = run.status === GAME_STATUS.OVER;
  cancelActiveIntent();
  motion.clearHint();
  motion.clearPreview();
  if (session.undo()) {
    run.runUndos += 1;
    const prevSnap = run.undoStreakStack.pop();
    if (prevSnap) {
      run.streak = prevSnap.streak;
      run.maxStreak = prevSnap.maxStreak;
    } else {
      run.streak = 0;
    }
    sound.playUndo();
    syncUI({ isUndo: true });
    if (wasOver) {
      dom.boardRegion.focus({ preventScroll: true });
    }
  }
}

function performHint() {
  if (isInteractionBlocked()) return;
  const session = activeSession();
  const run = activeRun();
  if (!session.hasHint) {
    announce('Smart hint is not available in this build.');
    return;
  }
  cancelActiveIntent();
  motion.flushPending();
  const dir = session.hint();
  if (dir === null || dir < 0 || dir > 3) {
    sound.playBlocked();
    announce('No valid moves left.');
    return;
  }
  const preview = session.previewMove(dir);
  if (!preview.changed) {
    sound.playBlocked();
    return;
  }
  run.runHints += 1;
  sound.playHint();
  motion.showHint(dir, preview, HINT_DURATION_MS);
  announce(`Hint: slide ${DIR_LABELS[dir]}.`);
}

function performContinue() {
  const session = activeSession();
  const run = activeRun();
  if (!session || run.status !== GAME_STATUS.WON) return;
  cancelActiveIntent();
  session.continueGame();
  syncUI();
  dom.boardRegion.focus({ preventScroll: true });
  announce('Continuing past 2048.');
}

/* ==========================================================================
   Unified Hold / Drag / Swipe / Keyboard State Machine
   IDLE -> HELD -> PREVIEWING(dir) | BLOCKED(dir) -> COMMIT | CANCEL
   ========================================================================== */

const KEY_TO_DIR = Object.freeze({
  ArrowUp: DIRECTION.UP,
  ArrowRight: DIRECTION.RIGHT,
  ArrowDown: DIRECTION.DOWN,
  ArrowLeft: DIRECTION.LEFT,
  w: DIRECTION.UP,
  W: DIRECTION.UP,
  d: DIRECTION.RIGHT,
  D: DIRECTION.RIGHT,
  s: DIRECTION.DOWN,
  S: DIRECTION.DOWN,
  a: DIRECTION.LEFT,
  A: DIRECTION.LEFT,
});

function axisComponent(dir, dx, dy) {
  if (dir === DIRECTION.UP) return -dy;
  if (dir === DIRECTION.DOWN) return dy;
  if (dir === DIRECTION.LEFT) return -dx;
  return dx;
}

function computePointerVelocity(samples, now) {
  const recent = samples.filter((s) => now - s.t <= 110);
  if (recent.length < 2) return { vxMs: 0, vyMs: 0 };
  const first = recent[0];
  const last = recent[recent.length - 1];
  const dt = Math.max(8, last.t - first.t);
  return {
    vxMs: (last.x - first.x) / dt,
    vyMs: (last.y - first.y) / dt,
  };
}

function chooseDirection(dx, dy, currentDir) {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  const dist = Math.hypot(dx, dy);
  if (dist < DRAG_ORIGIN_CANCEL_PX) return null;

  if (currentDir === null) {
    if (dist < DRAG_AXIS_LOCK_PX) return null;
    return absX >= absY
      ? (dx >= 0 ? DIRECTION.RIGHT : DIRECTION.LEFT)
      : (dy >= 0 ? DIRECTION.DOWN : DIRECTION.UP);
  }

  const isHoriz = currentDir === DIRECTION.LEFT || currentDir === DIRECTION.RIGHT;
  if (isHoriz) {
    if (absY > absX + DRAG_SWITCH_HYSTERESIS_PX) {
      return dy >= 0 ? DIRECTION.DOWN : DIRECTION.UP;
    }
    return dx >= 0 ? DIRECTION.RIGHT : DIRECTION.LEFT;
  }
  if (absX > absY + DRAG_SWITCH_HYSTERESIS_PX) {
    return dx >= 0 ? DIRECTION.RIGHT : DIRECTION.LEFT;
  }
  return dy >= 0 ? DIRECTION.DOWN : DIRECTION.UP;
}

function releaseCaptureSafely(pointerId) {
  if (pointerId === null) return;
  try {
    if (dom.boardSurface.hasPointerCapture(pointerId)) {
      dom.boardSurface.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore release errors on synthetic events
  }
}

function showKeyPreview(dir) {
  const intent = state.intent;
  const session = activeSession();
  if (!session || intent.source !== 'keyboard' || intent.dir !== dir || isInteractionBlocked()) return;
  motion.flushPending();
  const preview = session.previewMove(dir);
  intent.preview = preview;
  intent.keyPreviewShown = true;
  if (preview.changed) {
    intent.phase = 'PREVIEWING';
    motion.applyDragPreview({
      dir,
      preview,
      alongPx: 26,
      velocityPxPerSec: 120,
      progress: 0.92,
    });
  } else {
    intent.phase = 'BLOCKED';
    motion.applyBlockedPreview({ dir, alongPx: 28 });
  }
}

function commitPendingKeyIfAny() {
  const intent = state.intent;
  if (intent.source !== 'keyboard' || intent.dir === null) return;
  const dir = intent.dir;
  const preview = intent.preview;
  resetIntentState();
  performMove(dir, { previewOverride: preview });
}

window.addEventListener('keydown', (event) => {
  if (isAnyDialogOpen() || !dom.errorOverlay.hidden || !dom.loadingOverlay.hidden) return;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable ||
      Boolean(target.closest('[role="tablist"]'))
    )
  ) {
    return;
  }

  if (event.key === 'Escape' && state.intent.phase !== 'IDLE') {
    event.preventDefault();
    cancelActiveIntent();
    return;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
    event.preventDefault();
    performUndo();
    return;
  }

  if (event.ctrlKey || event.metaKey || event.altKey) return;

  const dir = KEY_TO_DIR[event.key];
  if (dir !== undefined) {
    event.preventDefault();
    if (isInteractionBlocked()) return;
    if (event.repeat) return;

    motion.clearHint();
    if (state.intent.source === 'keyboard' && state.intent.keyCode !== event.code) {
      commitPendingKeyIfAny();
      if (isInteractionBlocked()) return;
    } else if (state.intent.source === 'pointer') {
      cancelActiveIntent();
    }

    const intent = state.intent;
    intent.phase = 'HELD';
    intent.source = 'keyboard';
    intent.dir = dir;
    intent.keyCode = event.code;
    intent.startTime = performance.now();
    intent.preview = null;
    intent.keyPreviewShown = false;

    clearTimeout(intent.keyTimer);
    intent.keyTimer = setTimeout(() => {
      showKeyPreview(dir);
    }, KEY_HOLD_PREVIEW_MS);
    return;
  }

  const lower = event.key.toLowerCase();
  if (lower === 'u' || lower === 'z') {
    event.preventDefault();
    performUndo();
  } else if (lower === 'h') {
    event.preventDefault();
    performHint();
  } else if (lower === 'l') {
    event.preventDefault();
    openLeaderboardDialog();
  } else if (lower === 'm') {
    event.preventDefault();
    handleToggleSound();
  } else if (lower === 'r') {
    event.preventDefault();
    startNewGame();
  }
});

window.addEventListener('keyup', (event) => {
  const intent = state.intent;
  if (intent.source !== 'keyboard') return;
  if (event.code !== intent.keyCode && KEY_TO_DIR[event.key] !== intent.dir) return;

  event.preventDefault();
  const dir = intent.dir;
  const preview = intent.preview;
  const wasBlocked = intent.phase === 'BLOCKED';
  resetIntentState();

  if (wasBlocked) {
    sound.playBlocked();
    motion.cancelMove({ dir, blocked: true });
    return;
  }
  performMove(dir, { previewOverride: preview });
});

window.addEventListener('blur', () => {
  if (state.intent.phase !== 'IDLE') {
    cancelActiveIntent();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.intent.phase !== 'IDLE') {
    cancelActiveIntent();
  }
});

dom.boardSurface.addEventListener('pointerdown', (event) => {
  if (isInteractionBlocked()) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (state.intent.source === 'pointer' && state.intent.pointerId !== null) return;
  if (state.intent.source === 'keyboard') {
    cancelActiveIntent();
  }

  motion.clearHint();
  motion.flushPending();
  const now = performance.now();
  const cellIdx = motion.hitTestCell(event.clientX, event.clientY);

  const intent = state.intent;
  intent.phase = 'HELD';
  intent.source = 'pointer';
  intent.pointerId = event.pointerId;
  intent.startX = event.clientX;
  intent.startY = event.clientY;
  intent.lastX = event.clientX;
  intent.lastY = event.clientY;
  intent.startTime = now;
  intent.cellIdx = cellIdx;
  intent.dir = null;
  intent.preview = null;
  intent.samples = [{ x: event.clientX, y: event.clientY, t: now }];

  try {
    dom.boardSurface.setPointerCapture(event.pointerId);
  } catch {
    // Attach window fallback listeners so touch/pointer cannot get stuck if capture fails
    const onWinUp = (e) => handlePointerFinish(e, false);
    const onWinCancel = (e) => handlePointerFinish(e, true);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinCancel);
    state.pointerFallbackCleanup = () => {
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinCancel);
    };
  }

  if (cellIdx >= 0) sound.playHold();
  motion.beginHold(cellIdx);
});

dom.boardSurface.addEventListener('pointermove', (event) => {
  const intent = state.intent;
  if (intent.source !== 'pointer' || intent.pointerId !== event.pointerId) return;
  if (isInteractionBlocked()) {
    cancelActiveIntent();
    return;
  }

  const session = activeSession();
  if (!session) return;

  const now = performance.now();
  intent.lastX = event.clientX;
  intent.lastY = event.clientY;
  intent.samples.push({ x: event.clientX, y: event.clientY, t: now });
  if (intent.samples.length > 16) intent.samples.shift();

  const dx = event.clientX - intent.startX;
  const dy = event.clientY - intent.startY;
  const nextDir = chooseDirection(dx, dy, intent.dir);

  if (nextDir === null) {
    if (intent.phase !== 'HELD') {
      intent.phase = 'HELD';
      intent.dir = null;
      intent.preview = null;
      motion.clearPreview();
      motion.beginHold(intent.cellIdx);
    } else if (now - intent.startTime >= HOLD_ALIVE_DELAY_MS) {
      motion.updateHoldJitter(intent.cellIdx, dx, dy);
    }
    return;
  }

  if (nextDir !== intent.dir || !intent.preview) {
    intent.dir = nextDir;
    intent.preview = session.previewMove(nextDir);
  }

  const alongPx = Math.max(0, axisComponent(intent.dir, dx, dy));
  const { vxMs, vyMs } = computePointerVelocity(intent.samples, now);
  const vAlongPxPerSec = axisComponent(intent.dir, vxMs, vyMs) * 1000;

  if (intent.preview.changed) {
    intent.phase = 'PREVIEWING';
    const progress = (alongPx - DRAG_AXIS_LOCK_PX) / 52 + 0.25;
    motion.applyDragPreview({
      dir: intent.dir,
      preview: intent.preview,
      alongPx,
      velocityPxPerSec: vAlongPxPerSec,
      progress,
    });
  } else {
    intent.phase = 'BLOCKED';
    motion.applyBlockedPreview({ dir: intent.dir, alongPx });
  }
});

function handlePointerFinish(event, isCanceled) {
  const intent = state.intent;
  if (intent.source !== 'pointer' || intent.pointerId !== event.pointerId) return;

  releaseCaptureSafely(event.pointerId);

  const now = performance.now();
  const dx = event.clientX - intent.startX;
  const dy = event.clientY - intent.startY;
  const { vxMs, vyMs } = computePointerVelocity(intent.samples, now);
  const releaseVx = vxMs * 1000;
  const releaseVy = vyMs * 1000;

  if (isCanceled || intent.phase === 'HELD' || intent.dir === null) {
    cancelActiveIntent({ releaseVx, releaseVy });
    return;
  }

  const dir = intent.dir;
  const preview = intent.preview;
  const phase = intent.phase;
  const alongPx = axisComponent(dir, dx, dy);
  const vAlongMs = axisComponent(dir, vxMs, vyMs);

  if (phase === 'PREVIEWING' && (alongPx >= DRAG_COMMIT_PX || vAlongMs >= DRAG_FLING_PX_PER_MS)) {
    resetIntentState();
    performMove(dir, { previewOverride: preview, releaseVx, releaseVy });
    return;
  }

  if (phase === 'BLOCKED' && (alongPx >= BLOCKED_BUMP_PX || vAlongMs >= BLOCKED_FLING_PX_PER_MS)) {
    cancelActiveIntent({ releaseVx, releaseVy, blockedBump: true });
    return;
  }

  cancelActiveIntent({ releaseVx, releaseVy });
}

dom.boardSurface.addEventListener('pointerup', (event) => handlePointerFinish(event, false));
dom.boardSurface.addEventListener('pointercancel', (event) => handlePointerFinish(event, true));
dom.boardSurface.addEventListener('lostpointercapture', (event) => handlePointerFinish(event, true));

/* ==========================================================================
   Button Wiring
   ========================================================================== */

dom.newGameBtn.addEventListener('click', startNewGame);
dom.winNewGameBtn.addEventListener('click', startNewGame);
dom.tryAgainBtn.addEventListener('click', startNewGame);
dom.undoBtn.addEventListener('click', performUndo);
dom.overUndoBtn.addEventListener('click', performUndo);
if (dom.hintBtn) dom.hintBtn.addEventListener('click', performHint);
if (dom.leaderboardBtn) dom.leaderboardBtn.addEventListener('click', () => openLeaderboardDialog());
if (dom.soundToggleBtn) dom.soundToggleBtn.addEventListener('click', handleToggleSound);
dom.keepPlayingBtn.addEventListener('click', performContinue);
dom.themeToggleBtn.addEventListener('click', toggleThemeSmart);
dom.infoBtn.addEventListener('click', () => openInfoDialog());
if (dom.engineStatusBtn) dom.engineStatusBtn.addEventListener('click', () => openInfoDialog());
dom.errorInfoBtn.addEventListener('click', () => openInfoDialog());
dom.dialogCloseBtn.addEventListener('click', () => closeTopLayer(dom.infoDialog));
dom.dialogDoneBtn.addEventListener('click', () => closeTopLayer(dom.infoDialog));
dom.retryLoadBtn.addEventListener('click', boot);
dom.copyErrorBtn.addEventListener('click', handleCopyError);

for (const btn of [dom.winShareBtn, dom.overShareBtn, dom.dialogShareBtn, dom.lbShareBtn, dom.railShareBtn, dom.quickStoryBtn]) {
  if (btn) {
    btn.addEventListener('click', openStoryDialog);
  }
}

for (const btn of [dom.winPostBtn, dom.overPostBtn, dom.lbPostBtn, dom.railPostBtn]) {
  if (btn) {
    btn.addEventListener('click', handlePublishRun);
  }
}

// Mobile & Tablet Quick Social Bar
if (dom.quickRanksBtn) {
  dom.quickRanksBtn.addEventListener('click', () => {
    openLeaderboardDialog({
      initialTab: state.mode,
      initialScope: state.userCountry !== 'GL' ? 'country' : 'global',
    });
  });
}
if (dom.quickBadgesBtn) {
  dom.quickBadgesBtn.addEventListener('click', () => openInfoDialog({ scrollToBadges: true }));
}

// Desktop 3-Tab Supporting Rail (roving tabindex + ArrowLeft/ArrowRight/Home/End)
for (let i = 0; i < dom.railTabs.length; i += 1) {
  const tab = dom.railTabs[i];
  tab.addEventListener('click', () => selectRailTab(tab.dataset.railTab));
  tab.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }
    event.preventDefault();
    let nextIdx = i;
    if (event.key === 'ArrowRight') nextIdx = (i + 1) % dom.railTabs.length;
    else if (event.key === 'ArrowLeft') nextIdx = (i - 1 + dom.railTabs.length) % dom.railTabs.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = dom.railTabs.length - 1;
    const nextTab = dom.railTabs[nextIdx];
    nextTab.focus();
    selectRailTab(nextTab.dataset.railTab);
  });
}

if (dom.railScopeGlobal) {
  dom.railScopeGlobal.addEventListener('click', () => {
    state.railScope = 'global';
    renderRailRanks();
  });
}
if (dom.railScopeCountry) {
  dom.railScopeCountry.addEventListener('click', () => {
    if (state.userCountry === 'GL') return;
    state.railScope = 'country';
    renderRailRanks();
  });
}
if (dom.railSigninBtn) {
  dom.railSigninBtn.addEventListener('click', handleGoogleSignIn);
}
if (dom.railFullLbBtn) {
  dom.railFullLbBtn.addEventListener('click', () => {
    openLeaderboardDialog({
      initialTab: state.mode,
      initialScope: state.railScope,
    });
  });
}

// Leaderboard Dialog Country Scope Bar
if (dom.lbScopeGlobal) {
  dom.lbScopeGlobal.addEventListener('click', () => setLeaderboardScope('global'));
}
if (dom.lbScopeCountry) {
  dom.lbScopeCountry.addEventListener('click', () => {
    if (state.userCountry === 'GL') {
      dom.lbCountrySelect?.focus();
      showLbStatus('Pick your country from the selector to filter by country.', 'info');
      return;
    }
    setLeaderboardScope('country', state.userCountry);
  });
}
if (dom.lbCountrySelect) {
  dom.lbCountrySelect.addEventListener('change', () => {
    const raw = dom.lbCountrySelect.value;
    if (!raw) return;
    const code = normalizeCountryCode(raw);
    if (code === 'GL') {
      state.lbScope = 'global';
      state.lbBrowseCountry = 'GL';
    } else {
      state.userCountry = saveCountryPreference(code);
      state.lbBrowseCountry = code;
      state.lbScope = 'country';
    }
    renderLbContent();
  });
}

if (dom.lbCloseBtn) {
  dom.lbCloseBtn.addEventListener('click', () => closeTopLayer(dom.leaderboardDialog));
}
if (dom.lbSigninBtn) {
  dom.lbSigninBtn.addEventListener('click', handleGoogleSignIn);
}
if (dom.lbSignoutBtn) {
  dom.lbSignoutBtn.addEventListener('click', async () => {
    await social.signOutUser();
    showLbStatus('Signed out.', 'info');
    renderLbContent();
  });
}

for (let i = 0; i < dom.lbTabs.length; i += 1) {
  const tab = dom.lbTabs[i];
  tab.addEventListener('click', () => selectLeaderboardTab(tab.dataset.lbTab));
  tab.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }
    event.preventDefault();
    let nextIdx = i;
    if (event.key === 'ArrowRight') nextIdx = (i + 1) % dom.lbTabs.length;
    else if (event.key === 'ArrowLeft') nextIdx = (i - 1 + dom.lbTabs.length) % dom.lbTabs.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = dom.lbTabs.length - 1;
    const nextTab = dom.lbTabs[nextIdx];
    nextTab.focus();
    selectLeaderboardTab(nextTab.dataset.lbTab);
  });
}

if (dom.storyCloseBtn) {
  dom.storyCloseBtn.addEventListener('click', () => closeTopLayer(dom.storyDialog));
}
if (dom.storyDownloadBtn) {
  dom.storyDownloadBtn.addEventListener('click', handleStoryDownload);
}
if (dom.storyShareBtn) {
  dom.storyShareBtn.addEventListener('click', handleStoryShare);
}
if (dom.storyCopyTextBtn) {
  dom.storyCopyTextBtn.addEventListener('click', handleStoryCopyText);
}
for (const btn of dom.storyThemeBtns) {
  btn.addEventListener('click', () => {
    const nextTheme = btn.dataset.storyTheme === 'light' ? 'light' : 'dark';
    if (nextTheme === state.storyTheme) return;
    state.storyTheme = nextTheme;
    syncStoryThemeButtons();
    renderStoryPreview();
  });
}

for (const btn of dom.modeBtns) {
  btn.addEventListener('click', () => switchMode(btn.dataset.mode));
}

for (const btn of dom.themeChoiceBtns) {
  btn.addEventListener('click', () => {
    const choice = btn.dataset.themeChoice;
    applyThemePreference(choice);
  });
}

/* ==========================================================================
   Error Diagnostics & Clipboard Helper
   ========================================================================== */

function isWasmCspError(err) {
  const raw = `${err?.name ?? ''} ${err?.message ?? ''} ${err ?? ''}`;
  return /Content Security Policy|wasm-unsafe-eval|unsafe-eval|compiling or instantiating WebAssembly/i.test(raw);
}

function buildErrorReport(err) {
  const name = err instanceof Error && err.name ? err.name : 'Error';
  const message = err instanceof Error ? err.message : String(err);
  const cspBlocked = isWasmCspError(err);
  const hasWasm = typeof WebAssembly === 'object' && WebAssembly !== null;
  const hasCompile = hasWasm && typeof WebAssembly.compile === 'function';
  const hasInstantiate = hasWasm && typeof WebAssembly.instantiate === 'function';

  let origin = 'unavailable';
  try {
    origin = window.origin ?? window.location?.origin ?? 'unknown';
  } catch {
    origin = 'restricted';
  }

  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }

  const lines = [
    `${name}: ${message}`,
    '',
    'Diagnostics:',
    `- origin: ${origin}`,
    `- in_iframe: ${inIframe}`,
    `- wasm_supported: ${hasWasm} (compile=${hasCompile}, instantiate=${hasInstantiate})`,
    `- csp_blocked_wasm: ${cspBlocked}`,
  ];

  return {
    text: lines.join('\n'),
    cspBlocked,
  };
}

function resetCopyButton() {
  clearTimeout(state.copyResetTimer);
  dom.copyErrorBtn.dataset.copied = 'false';
  dom.copyErrorLabel.textContent = 'Copy error';
}

function fallbackExecCopy(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.cssText = 'position:fixed;inset-block-start:0;inset-inline-start:-9999px;opacity:0;';
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.appendChild(textarea);
  textarea.focus({ preventScroll: true });
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  textarea.remove();
  if (active) {
    active.focus({ preventScroll: true });
  }
  return ok;
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback inside sandboxed iframes
    }
  }
  return fallbackExecCopy(text);
}

async function handleCopyError() {
  const text = state.lastErrorReport || dom.errorDetail.textContent || '';
  if (!text) return;

  const copied = await copyTextToClipboard(text);
  clearTimeout(state.copyResetTimer);

  if (copied) {
    dom.copyErrorBtn.dataset.copied = 'true';
    dom.copyErrorLabel.textContent = 'Copied!';
    announce('Error details copied to clipboard.');
    state.copyResetTimer = setTimeout(resetCopyButton, 2000);
  } else {
    dom.copyErrorBtn.dataset.copied = 'false';
    dom.copyErrorLabel.textContent = 'Select & copy';
    const range = document.createRange();
    range.selectNodeContents(dom.errorDetailCode);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
    announce('Automatic copy blocked. Error text selected — press Ctrl+C or Cmd+C.');
    state.copyResetTimer = setTimeout(resetCopyButton, 2000);
  }
}

window.addEventListener('pagehide', (event) => {
  if (social.isSignedIn()) {
    const snap = getCurrentRunSnapshot();
    if (snap && snap.score > 0) {
      social.scheduleAutoPublish(snap, { immediate: true });
    }
  }
  if (!event.persisted) {
    resetIntentState();
    hideMilestoneToast();
    social.destroy();
    motion.destroy();
    if (state.wasmModule) {
      state.wasmModule.destroy();
      state.wasmModule = null;
    }
    state.runs.classic.session = null;
    state.runs.daily.session = null;
  }
});

/* ==========================================================================
   Boot: Strictly load the Blood-compiled WASM module (no fake JS fallback)
   ========================================================================== */

async function boot() {
  resetIntentState();
  hideMilestoneToast();
  motion.clearPreview();
  if (state.wasmModule) {
    state.wasmModule.destroy();
    state.wasmModule = null;
  }
  state.runs.classic = createRunState('classic', '');
  state.runs.daily = createRunState('daily', '');
  state.uiDayKey = getTodayUtcKey();

  resetCopyButton();
  state.lastErrorReport = '';
  dom.loadingOverlay.hidden = false;
  dom.errorOverlay.hidden = true;
  dom.winOverlay.hidden = true;
  dom.overOverlay.hidden = true;
  dom.undoBtn.setAttribute('aria-disabled', 'true');
  if (dom.hintBtn) dom.hintBtn.setAttribute('aria-disabled', 'true');
  setEngineBadge('loading', 'Loading…');
  dom.metaStatus.textContent = 'Loading…';
  dom.metaSize.textContent = '—';
  dom.metaLoadTime.textContent = '—';
  if (dom.metaImports) dom.metaImports.textContent = '—';
  if (dom.metaAbiCount) dom.metaAbiCount.textContent = '—';

  populateCountrySelect();
  syncCountryControls();
  renderTileProgress();
  renderAchievements();
  syncThemeColorMeta();
  syncThemeChoiceButtons();
  syncSoundButton();
  syncModeUI();
  renderSyncStatus();

  try {
    const isDaily = state.mode === 'daily';
    const dailyInfo = isDaily ? getDailyUtcInfo() : null;
    const initialDayKey = isDaily ? dailyInfo.dateKey : '';
    const initialBest = loadSavedBest(state.mode, initialDayKey);
    const initialSeed = isDaily ? dailyInfo.seed : randomSeed();

    const wasmModule = await loadGameEngine({
      seed: initialSeed,
      initialBest,
    });
    state.wasmModule = wasmModule;

    const run = activeRun();
    run.session = wasmModule;
    run.runDayKey = initialDayKey;
    run.lastSavedBest = initialBest;
    run.prevScore = 0;

    const sizeLabel = formatBytes(wasmModule.meta.byteLength);
    const loadLabel = `${wasmModule.meta.loadTimeMs.toFixed(1)} ms`;
    setEngineBadge('ready', 'How to play & engine info');
    dom.metaStatus.textContent = 'Ready (Blood WebAssembly)';
    dom.metaSize.textContent = sizeLabel;
    dom.metaLoadTime.textContent = loadLabel;
    if (dom.metaImports) {
      dom.metaImports.textContent = `${wasmModule.meta.imports.length} (freestanding)`;
    }
    if (dom.metaAbiCount) {
      dom.metaAbiCount.textContent = `${wasmModule.meta.abiCount} functions`;
    }

    dom.loadingOverlay.hidden = true;
    syncModeUI();
    syncUI({ isReset: true });
    renderRailRanks();

    // Quietly restore returning signed-in sessions so auto-sync works immediately.
    // Signed-out visitors make 0 Firebase network requests on initial load.
    if (social.shouldAutoRestoreSession()) {
      social.ensureInitialized().catch(() => {});
    }
  } catch (err) {
    const report = buildErrorReport(err);
    state.lastErrorReport = report.text;

    dom.loadingOverlay.hidden = true;
    dom.errorOverlay.hidden = false;
    setEngineBadge('error', report.cspBlocked ? 'Engine blocked' : 'Engine error');
    dom.metaStatus.textContent = report.cspBlocked ? 'Blocked by sandbox policy' : 'Unavailable';

    if (report.cspBlocked) {
      dom.errorTitle.textContent = 'WebAssembly blocked';
      dom.errorMessage.textContent =
        "This preview sandbox blocked WebAssembly compilation (requires 'wasm-unsafe-eval'). Open the HTML file directly or in a browser tab to play.";
      announce('WebAssembly compilation was blocked by the preview sandbox.');
    } else {
      dom.errorTitle.textContent = 'Could not start engine';
      dom.errorMessage.textContent =
        'The Blood-compiled WebAssembly engine could not be loaded. Check diagnostic details below or retry.';
      announce('Failed to load Blood game engine.');
    }

    dom.errorDetail.hidden = false;
    dom.errorDetailCode.textContent = report.text;
  }
}

boot();
