/* ==========================================================================
   BLOOD 2048 — Firebase Social Hub (Auth + Firestore Enterprise Leaderboards)
   - Loads Google-hosted Firebase Modular ESM CDN dynamically so the game stays
     100% playable offline or under strict-CSP sandboxes.
   - Uses explicit named Firestore database ('blood-2048-db').
   - Gates ALL Firestore reads strictly behind signed-in auth state.
   - Zero composite indexes:
       * Daily:   where('dayKey', '==', normDay) + limit(200)
       * Classic: where('mode', '==', 'classic') + limit(200)
     with client-side sorting (score desc, peakTile desc, moves asc, undos asc,
     hints asc) and Global / Country filtering.
   - Atomic runTransaction() in publishRun() preserving immutable createdAt and
     enforcing non-decreasing scores + strict schema parity with firestore.rules.
   ========================================================================== */

const FIREBASE_VERSION = '11.6.0';
const FIREBASE_CDN_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
const DEFAULT_DB_ID = 'blood-2048-db';
const RUNS_COLLECTION = 'runs';
const LEADERBOARD_FETCH_LIMIT = 200;
const TOP_LIMIT = 50;
const MAX_THEORETICAL_SCORE = 3932156;
const AUTO_PUBLISH_DEBOUNCE_MS = 1800;

export const STORAGE_COUNTRY_KEY = 'blood2048-country';
export const STORAGE_SIGNED_IN_HINT_KEY = 'blood2048-was-signed-in';

const VALID_TILES = new Set([
  0, 2, 4, 8, 16, 32, 64, 128, 256, 512,
  1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072,
]);

export const COUNTRIES = Object.freeze([
  Object.freeze({ code: 'GL', name: 'Global' }),
  Object.freeze({ code: 'PH', name: 'Philippines' }),
  Object.freeze({ code: 'US', name: 'United States' }),
  Object.freeze({ code: 'JP', name: 'Japan' }),
  Object.freeze({ code: 'KR', name: 'South Korea' }),
  Object.freeze({ code: 'SG', name: 'Singapore' }),
  Object.freeze({ code: 'GB', name: 'United Kingdom' }),
  Object.freeze({ code: 'CA', name: 'Canada' }),
  Object.freeze({ code: 'AU', name: 'Australia' }),
  Object.freeze({ code: 'DE', name: 'Germany' }),
  Object.freeze({ code: 'FR', name: 'France' }),
  Object.freeze({ code: 'IN', name: 'India' }),
  Object.freeze({ code: 'BR', name: 'Brazil' }),
  Object.freeze({ code: 'ID', name: 'Indonesia' }),
  Object.freeze({ code: 'MY', name: 'Malaysia' }),
  Object.freeze({ code: 'TH', name: 'Thailand' }),
  Object.freeze({ code: 'VN', name: 'Vietnam' }),
  Object.freeze({ code: 'TW', name: 'Taiwan' }),
  Object.freeze({ code: 'HK', name: 'Hong Kong' }),
  Object.freeze({ code: 'CN', name: 'China' }),
  Object.freeze({ code: 'NL', name: 'Netherlands' }),
  Object.freeze({ code: 'SE', name: 'Sweden' }),
  Object.freeze({ code: 'NO', name: 'Norway' }),
  Object.freeze({ code: 'DK', name: 'Denmark' }),
  Object.freeze({ code: 'FI', name: 'Finland' }),
  Object.freeze({ code: 'ES', name: 'Spain' }),
  Object.freeze({ code: 'IT', name: 'Italy' }),
  Object.freeze({ code: 'PL', name: 'Poland' }),
  Object.freeze({ code: 'PT', name: 'Portugal' }),
  Object.freeze({ code: 'CH', name: 'Switzerland' }),
  Object.freeze({ code: 'AT', name: 'Austria' }),
  Object.freeze({ code: 'BE', name: 'Belgium' }),
  Object.freeze({ code: 'IE', name: 'Ireland' }),
  Object.freeze({ code: 'NZ', name: 'New Zealand' }),
  Object.freeze({ code: 'MX', name: 'Mexico' }),
  Object.freeze({ code: 'AR', name: 'Argentina' }),
  Object.freeze({ code: 'CL', name: 'Chile' }),
  Object.freeze({ code: 'CO', name: 'Colombia' }),
  Object.freeze({ code: 'AE', name: 'United Arab Emirates' }),
  Object.freeze({ code: 'SA', name: 'Saudi Arabia' }),
  Object.freeze({ code: 'ZA', name: 'South Africa' }),
  Object.freeze({ code: 'TR', name: 'Turkey' }),
  Object.freeze({ code: 'UA', name: 'Ukraine' }),
]);

const COUNTRY_NAME_MAP = new Map(COUNTRIES.map((c) => [c.code, c.name]));

const TIMEZONE_TO_COUNTRY = Object.freeze({
  'Asia/Manila': 'PH',
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Asia/Singapore': 'SG',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Bangkok': 'TH',
  'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Saigon': 'VN',
  'Asia/Jakarta': 'ID',
  'Asia/Makassar': 'ID',
  'Asia/Jayapura': 'ID',
  'Asia/Taipei': 'TW',
  'Asia/Hong_Kong': 'HK',
  'Asia/Shanghai': 'CN',
  'Asia/Chongqing': 'CN',
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'SA',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Phoenix': 'US',
  'America/Anchorage': 'US',
  'Pacific/Honolulu': 'US',
  'America/Detroit': 'US',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA',
  'America/Halifax': 'CA',
  'America/Montreal': 'CA',
  'America/Mexico_City': 'MX',
  'America/Monterrey': 'MX',
  'America/Sao_Paulo': 'BR',
  'America/Fortaleza': 'BR',
  'America/Argentina/Buenos_Aires': 'AR',
  'America/Santiago': 'CL',
  'America/Bogota': 'CO',
  'Europe/London': 'GB',
  'Europe/Dublin': 'IE',
  'Europe/Paris': 'FR',
  'Europe/Berlin': 'DE',
  'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE',
  'Europe/Zurich': 'CH',
  'Europe/Vienna': 'AT',
  'Europe/Madrid': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Lisbon': 'PT',
  'Europe/Warsaw': 'PL',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK',
  'Europe/Helsinki': 'FI',
  'Europe/Istanbul': 'TR',
  'Europe/Kyiv': 'UA',
  'Europe/Kiev': 'UA',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU',
  'Pacific/Auckland': 'NZ',
  'Africa/Johannesburg': 'ZA',
});

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
  'auth/operation-not-supported-in-this-environment',
]);

/**
 * Normalize an ISO-3166-1 alpha-2 country code (or 'GL' for Global).
 */
export function normalizeCountryCode(raw) {
  if (typeof raw !== 'string') return 'GL';
  const upper = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(upper) ? upper : 'GL';
}

/**
 * Convert an ISO-2 code into its flag emoji, or '🌍' for 'GL'.
 */
export function countryCodeToFlag(code) {
  const norm = normalizeCountryCode(code);
  if (norm === 'GL') return '🌍';
  const a = 0x1F1E6 + (norm.charCodeAt(0) - 65);
  const b = 0x1F1E6 + (norm.charCodeAt(1) - 65);
  return String.fromCodePoint(a, b);
}

export function getCountryName(code) {
  const norm = normalizeCountryCode(code);
  return COUNTRY_NAME_MAP.get(norm) ?? norm;
}

export function formatCountryOption(code) {
  const norm = normalizeCountryCode(code);
  if (norm === 'GL') return '🌍 Global';
  return `${countryCodeToFlag(norm)} ${norm} · ${getCountryName(norm)}`;
}

/**
 * Polite country auto-detection:
 * 1. Saved localStorage preference ('blood2048-country')
 * 2. Intl.DateTimeFormat().resolvedOptions().timeZone
 * 3. navigator.language region subtag
 * 4. Fallback 'GL'
 */
export function detectDefaultCountry() {
  try {
    const saved = localStorage.getItem(STORAGE_COUNTRY_KEY);
    if (saved && /^[A-Z]{2}$/.test(saved.trim().toUpperCase())) {
      return saved.trim().toUpperCase();
    }
  } catch {
    // Storage unavailable
  }

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TIMEZONE_TO_COUNTRY[tz]) {
      return TIMEZONE_TO_COUNTRY[tz];
    }
  } catch {
    // Intl unavailable
  }

  try {
    const lang = navigator.language || '';
    const match = lang.match(/[-_]([A-Z]{2})$/i);
    if (match) {
      return match[1].toUpperCase();
    }
  } catch {
    // Navigator unavailable
  }

  return 'GL';
}

export function saveCountryPreference(code) {
  const norm = normalizeCountryCode(code);
  try {
    localStorage.setItem(STORAGE_COUNTRY_KEY, norm);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  return norm;
}

/**
 * Clamp and coerce a finite integer into [min, max].
 */
function clampInt(value, min, max, fallback = min) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function stripControlChars(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeDisplayName(raw) {
  const cleaned = stripControlChars(raw);
  return (cleaned || 'Blood Player').slice(0, 40);
}

function sanitizePhotoUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512 || /\s/.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && parsed.hostname) {
      return parsed.href.length <= 512 ? parsed.href : '';
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeArchetype(raw) {
  const cleaned = stripControlChars(raw);
  return (cleaned || 'BLOOD FORGER').slice(0, 40);
}

function sanitizeTileValue(val) {
  const n = Math.trunc(Number(val));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return VALID_TILES.has(n) ? n : 0;
}

function sanitizeBoard(board) {
  const out = new Array(16).fill(0);
  if (Array.isArray(board)) {
    for (let i = 0; i < 16; i += 1) {
      out[i] = sanitizeTileValue(board[i]);
    }
  }
  return out;
}

export function isRunningInIframe() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getNormalizedBrowserUrl() {
  try {
    const url = new URL(window.location.href);
    if (url.hostname === '127.0.0.1') {
      url.hostname = 'localhost';
    }
    return url.toString();
  } catch {
    return '';
  }
}

export function buildRunId(uid, mode, dayKey) {
  if (mode === 'daily') {
    return `${uid}_daily_${dayKey}`;
  }
  return `${uid}_classic`;
}

function publishedBestKey(mode, dayKey) {
  if (mode === 'daily') {
    return `daily:${dayKey}`;
  }
  return 'classic';
}

export function getTodayUtcKey() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getInitials(displayName) {
  const safe = sanitizeDisplayName(displayName);
  const parts = safe.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return safe.slice(0, 2).toUpperCase();
}

function sortAndRankEntries(rawDocs, mode, dayKey) {
  const targetDayKey = mode === 'daily' ? dayKey : '';
  const filtered = rawDocs.filter((entry) => entry.mode === mode && entry.dayKey === targetDayKey);
  filtered.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.peakTile !== a.peakTile) return b.peakTile - a.peakTile;
    if (a.moves !== b.moves) return a.moves - b.moves;
    const aUndos = a.undos ?? 999999;
    const bUndos = b.undos ?? 999999;
    if (aUndos !== bUndos) return aUndos - bUndos;
    const aHints = a.hints ?? 999999;
    const bHints = b.hints ?? 999999;
    return aHints - bHints;
  });
  return filtered.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
    globalRank: idx + 1,
  }));
}

export function filterEntriesByCountry(rankedEntries, countryScope) {
  const scope = normalizeCountryCode(countryScope);
  if (!Array.isArray(rankedEntries)) return [];
  if (scope === 'GL') return rankedEntries;
  const scoped = rankedEntries.filter((entry) => entry.country === scope);
  return scoped.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
    globalRank: entry.globalRank ?? entry.rank,
  }));
}

export class FirebaseSocialHub {
  constructor() {
    this.status = 'idle'; // 'idle' | 'loading' | 'ready' | 'unavailable'
    this.unavailableReason = '';
    this.config = null;
    this.sdk = null;
    this.app = null;
    this.auth = null;
    this.db = null;
    this.user = null;
    this.authReady = false;
    this._initPromise = null;
    this._authUnsub = null;
    this._authListeners = new Set();
    this._syncListeners = new Set();
    this._syncState = {
      state: 'idle', // 'idle' | 'syncing' | 'synced' | 'error'
      mode: null,
      score: 0,
      globalRank: null,
      countryRank: null,
    };
    this._boardUnsub = null;
    this._boardKey = '';
    this._cache = new Map(); // `${mode}:${dayKey}` -> globally ranked array
    this._publishedBest = new Map(); // 'classic' | 'daily:YYYY-MM-DD' -> number
    this._hydratedFor = '';
    this._autoTimers = new Map(); // key -> timeout handle
    this._pendingSnapshots = new Map(); // key -> cloned runSnapshot awaiting debounce
    this._queuedSnapshots = new Map(); // key -> cloned runSnapshot awaiting in-flight publish
    this._publishTail = Promise.resolve();
    this._publishInFlightCount = 0;
  }

  /**
   * True when Firebase Auth & Firestore are ready and a user is signed in.
   */
  isSignedIn() {
    return Boolean(this.user && this.db && this.sdk);
  }

  /**
   * Returns true only when this browser previously completed sign-in and has not signed out.
   * Lets app.js lazily restore Firebase in the background without hitting Firebase for new visitors.
   */
  shouldAutoRestoreSession() {
    try {
      return localStorage.getItem(STORAGE_SIGNED_IN_HINT_KEY) === '1';
    } catch {
      return false;
    }
  }

  _setSignedInHint(signedIn) {
    try {
      if (signedIn) {
        localStorage.setItem(STORAGE_SIGNED_IN_HINT_KEY, '1');
      } else {
        localStorage.removeItem(STORAGE_SIGNED_IN_HINT_KEY);
      }
    } catch {
      // Storage unavailable (private mode / quota)
    }
  }

  /**
   * Return the highest score known to be published in Firestore for `(mode, dayKey)`.
   */
  getPublishedBest(mode, dayKey = getTodayUtcKey()) {
    const normMode = mode === 'daily' ? 'daily' : 'classic';
    const normDay = normMode === 'daily'
      ? (typeof dayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dayKey) ? dayKey : getTodayUtcKey())
      : '';
    return this._publishedBest.get(publishedBestKey(normMode, normDay)) ?? 0;
  }

  _recordPublishedBest(mode, dayKey, score) {
    const normMode = mode === 'daily' ? 'daily' : 'classic';
    const normDay = normMode === 'daily' ? dayKey : '';
    if (normMode === 'daily' && !/^\d{4}-\d{2}-\d{2}$/.test(normDay)) return;
    const safeScore = clampInt(score, 0, MAX_THEORETICAL_SCORE, 0);
    const key = publishedBestKey(normMode, normDay);
    const prev = this._publishedBest.get(key) ?? 0;
    if (safeScore > prev) {
      this._publishedBest.set(key, safeScore);
    }
  }

  /**
   * Subscribe to automatic/manual cloud sync status updates.
   * Receives `{ state: 'idle' | 'syncing' | 'synced' | 'error', mode, score, globalRank, countryRank, error? }`.
   */
  onSyncStateChange(callback) {
    this._syncListeners.add(callback);
    callback(this.getSyncState());
    return () => {
      this._syncListeners.delete(callback);
    };
  }

  getSyncState() {
    return { ...this._syncState };
  }

  _emitSyncState(nextState) {
    const payload = {
      state: nextState.state || 'idle',
      mode: nextState.mode ?? null,
      score: nextState.score ?? 0,
      globalRank: nextState.globalRank ?? null,
      countryRank: nextState.countryRank ?? null,
    };
    if (nextState.state === 'error' && nextState.error !== undefined) {
      payload.error = nextState.error;
    }
    this._syncState = payload;
    for (const cb of this._syncListeners) {
      try {
        cb({ ...payload });
      } catch (err) {
        console.error('[firebase-social] sync listener error:', err);
      }
    }
  }

  _clearAutoTimer(key) {
    const timer = this._autoTimers.get(key);
    if (timer !== undefined) {
      clearTimeout(timer);
      this._autoTimers.delete(key);
    }
    this._pendingSnapshots.delete(key);
  }

  _clearAutoSyncState({ emitIdle = false } = {}) {
    for (const timer of this._autoTimers.values()) {
      clearTimeout(timer);
    }
    this._autoTimers.clear();
    this._pendingSnapshots.clear();
    this._queuedSnapshots.clear();
    if (emitIdle) {
      this._emitSyncState({
        state: 'idle',
        mode: null,
        score: 0,
        globalRank: null,
        countryRank: null,
      });
    }
  }

  /**
   * Subscribe to auth state changes. Receives `{ user, authReady, status, unavailableReason }`.
   */
  onAuthChange(callback) {
    this._authListeners.add(callback);
    callback(this.getSnapshot());
    return () => {
      this._authListeners.delete(callback);
    };
  }

  getSnapshot() {
    return {
      status: this.status,
      unavailableReason: this.unavailableReason,
      user: this.user,
      authReady: this.authReady,
      inIframe: isRunningInIframe(),
      openInBrowserUrl: getNormalizedBrowserUrl(),
    };
  }

  _emitAuth() {
    const snap = this.getSnapshot();
    for (const cb of this._authListeners) {
      try {
        cb(snap);
      } catch (err) {
        console.error('[firebase-social] listener error:', err);
      }
    }
  }

  _logFirestoreError(err, operationType, path) {
    const authUser = this.auth?.currentUser ?? null;
    const providerData = Array.isArray(authUser?.providerData) ? authUser.providerData : [];
    const errorInfo = {
      error: err instanceof Error ? err.message : String(err),
      operationType,
      path,
      authInfo: {
        userId: authUser?.uid ?? null,
        emailVerified: Boolean(authUser?.emailVerified),
        isAnonymous: Boolean(authUser?.isAnonymous),
        tenantId: authUser?.tenantId ?? null,
        providerInfo: providerData.map((p) => ({
          providerId: p.providerId ?? '',
        })),
      },
    };
    console.error(JSON.stringify(errorInfo));
    return errorInfo;
  }

  /**
   * Lazily fetch config and dynamically import Firebase Modular ESM SDK.
   * Always resolves cleanly (never rejects) so offline/CSP sandboxes keep running.
   */
  ensureInitialized() {
    if (this.status === 'ready' || this.status === 'unavailable') {
      return Promise.resolve(this.getSnapshot());
    }
    if (this._initPromise) {
      return this._initPromise;
    }

    this.status = 'loading';
    this._emitAuth();

    this._initPromise = (async () => {
      try {
        const res = await fetch('./firebase-config.json', { cache: 'no-cache' });
        if (!res.ok) {
          throw new Error(`firebase-config.json HTTP ${res.status}`);
        }
        const config = await res.json();
        if (!config?.apiKey || !config?.projectId || !config?.appId) {
          throw new Error('firebase-config.json is missing required Firebase keys');
        }

        const [appMod, authMod, fsMod] = await Promise.all([
          import(`${FIREBASE_CDN_BASE}/firebase-app.js`),
          import(`${FIREBASE_CDN_BASE}/firebase-auth.js`),
          import(`${FIREBASE_CDN_BASE}/firebase-firestore.js`),
        ]);

        const app = appMod.getApps().length > 0
          ? appMod.getApp()
          : appMod.initializeApp(config);
        const auth = authMod.getAuth(app);
        const dbId = config.firestoreDatabaseId || DEFAULT_DB_ID;
        const db = fsMod.getFirestore(app, dbId);

        this.config = config;
        this.sdk = { appMod, authMod, fsMod };
        this.app = app;
        this.auth = auth;
        this.db = db;
        this.status = 'ready';

        // Gate ALL Firestore subscriptions strictly inside onAuthStateChanged.
        await new Promise((resolve) => {
          let settled = false;
          this._authUnsub = authMod.onAuthStateChanged(auth, (user) => {
            const prevUid = this.user?.uid ?? null;
            const nextUid = user?.uid ?? null;
            this.user = user || null;
            this.authReady = true;
            if (!user) {
              this._clearAutoSyncState({ emitIdle: true });
              this._setSignedInHint(false);
              this.stopLeaderboardSubscription();
              this._cache.clear();
              this._publishedBest.clear();
              this._hydratedFor = '';
            } else {
              this._setSignedInHint(true);
              if (prevUid && prevUid !== nextUid) {
                this._clearAutoSyncState({ emitIdle: true });
                this.stopLeaderboardSubscription();
                this._cache.clear();
                this._publishedBest.clear();
                this._hydratedFor = '';
              }
              void this._hydratePublishedBest(user.uid);
            }
            this._emitAuth();
            if (!settled) {
              settled = true;
              resolve();
            }
          });
          // Safety cap so UI never stalls indefinitely on blocked auth frames
          setTimeout(() => {
            if (!settled) {
              settled = true;
              this.authReady = true;
              this._emitAuth();
              resolve();
            }
          }, 3000);
        });
      } catch (err) {
        this.status = 'unavailable';
        this.unavailableReason = err instanceof Error ? err.message : 'Leaderboard service unreachable';
        this.authReady = true;
        this._emitAuth();
      }
      return this.getSnapshot();
    })();

    return this._initPromise;
  }

  /**
   * Lightweight getDoc hydration for the signed-in user's own Classic and today's Daily docs
   * so we know their cloud best immediately without requiring the Leaderboard tab to open.
   */
  async _hydratePublishedBest(uid) {
    const docFn = this.sdk?.fsMod?.doc;
    const getDocFn = this.sdk?.fsMod?.getDoc;
    if (!uid || !this.db || !docFn || !getDocFn) return;
    const todayUtc = getTodayUtcKey();
    const hydrateKey = `${uid}:${todayUtc}`;
    if (this._hydratedFor === hydrateKey) return;
    this._hydratedFor = hydrateKey;

    const classicRef = docFn(this.db, RUNS_COLLECTION, buildRunId(uid, 'classic', ''));
    const dailyRef = docFn(this.db, RUNS_COLLECTION, buildRunId(uid, 'daily', todayUtc));

    const [classicRes, dailyRes] = await Promise.allSettled([
      getDocFn(classicRef),
      getDocFn(dailyRef),
    ]);

    if (!this.user || this.user.uid !== uid) return;

    if (classicRes.status === 'fulfilled' && classicRes.value?.exists?.()) {
      const data = classicRes.value.data?.();
      this._recordPublishedBest('classic', '', data?.score ?? 0);
    } else if (classicRes.status === 'rejected') {
      this._hydratedFor = '';
    }

    if (dailyRes.status === 'fulfilled' && dailyRes.value?.exists?.()) {
      const data = dailyRes.value.data?.();
      this._recordPublishedBest('daily', todayUtc, data?.score ?? 0);
    } else if (dailyRes.status === 'rejected') {
      this._hydratedFor = '';
    }
  }

  /**
   * Sign in with Google using signInWithPopup ONLY (never signInWithRedirect).
   * Normalizes 127.0.0.1 -> localhost before opening popup.
   */
  async signIn() {
    const snap = await this.ensureInitialized();
    if (snap.status !== 'ready' || !this.auth || !this.sdk) {
      return {
        ok: false,
        code: 'unavailable',
        message: 'Online leaderboard is unavailable right now.',
        needsExternalBrowser: false,
        openInBrowserUrl: getNormalizedBrowserUrl(),
      };
    }

    const openInBrowserUrl = getNormalizedBrowserUrl();
    const inIframe = isRunningInIframe();

    if (window.location.hostname === '127.0.0.1' && openInBrowserUrl && !inIframe) {
      window.location.replace(openInBrowserUrl);
      return {
        ok: false,
        redirecting: true,
        code: 'localhost-normalized',
        message: 'Switching to localhost for Google Sign-In…',
        needsExternalBrowser: false,
        openInBrowserUrl,
      };
    }

    if (inIframe) {
      try {
        const provider = new this.sdk.authMod.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const result = await this.sdk.authMod.signInWithPopup(this.auth, provider);
        this._setSignedInHint(true);
        return { ok: true, user: result.user };
      } catch (err) {
        const code = err?.code || 'auth/popup-blocked';
        return {
          ok: false,
          code,
          message: 'Embedded previews may block Google Sign-In popups.',
          needsExternalBrowser: true,
          openInBrowserUrl,
        };
      }
    }

    try {
      const provider = new this.sdk.authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await this.sdk.authMod.signInWithPopup(this.auth, provider);
      this._setSignedInHint(true);
      return { ok: true, user: result.user };
    } catch (err) {
      const code = err?.code || 'auth/error';
      const needsExternalBrowser = POPUP_FALLBACK_CODES.has(code);
      let message = 'Google Sign-In did not complete. Please try again.';
      if (code === 'auth/popup-blocked') {
        message = 'Your browser blocked the sign-in popup.';
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        message = 'Sign-in window was closed before completing.';
      } else if (code === 'auth/unauthorized-domain') {
        message = 'This host is not authorized for sign-in popups.';
      }
      return {
        ok: false,
        code,
        message,
        needsExternalBrowser,
        openInBrowserUrl,
      };
    }
  }

  async signOutUser() {
    this._clearAutoSyncState({ emitIdle: true });
    this._setSignedInHint(false);
    this.stopLeaderboardSubscription();
    this._cache.clear();
    this._publishedBest.clear();
    this._hydratedFor = '';
    if (!this.auth || !this.sdk) return;
    try {
      await this.sdk.authMod.signOut(this.auth);
    } catch (err) {
      console.error('[firebase-social] signOut error:', err);
    }
  }

  stopLeaderboardSubscription() {
    if (this._boardUnsub) {
      try {
        this._boardUnsub();
      } catch {
        // Ignore teardown errors
      }
      this._boardUnsub = null;
    }
    this._boardKey = '';
  }

  getCachedLeaderboard(mode, dayKey = getTodayUtcKey()) {
    const key = mode === 'daily' ? `daily:${dayKey}` : 'classic:';
    return this._cache.get(key) ?? null;
  }

  /**
   * Look up the current signed-in user's cached global and country ranks.
   */
  getUserRanks(mode, dayKey = getTodayUtcKey(), country = 'GL') {
    if (!this.user) return { globalRank: null, countryRank: null };
    const rows = this.getCachedLeaderboard(mode, dayKey);
    if (!rows) return { globalRank: null, countryRank: null };
    const match = rows.find((r) => r.ownerId === this.user.uid);
    const globalRank = match ? match.rank : null;
    const normCountry = normalizeCountryCode(country);
    if (normCountry === 'GL') {
      return { globalRank, countryRank: null };
    }
    const countryRows = filterEntriesByCountry(rows, normCountry);
    const countryMatch = countryRows.find((r) => r.ownerId === this.user.uid);
    return {
      globalRank,
      countryRank: countryMatch ? countryMatch.rank : null,
    };
  }

  /**
   * Back-compat helper returning the user's global rank.
   */
  getUserRank(mode, dayKey = getTodayUtcKey()) {
    return this.getUserRanks(mode, dayKey, 'GL').globalRank;
  }

  _normalizeDoc(docSnap) {
    const d = docSnap.data();
    const hasUndos = typeof d.undos === 'number' && Number.isFinite(d.undos);
    const hasHints = typeof d.hints === 'number' && Number.isFinite(d.hints);
    const undos = hasUndos ? clampInt(d.undos, 0, 200000, 0) : null;
    const hints = hasHints ? clampInt(d.hints, 0, 200000, 0) : null;
    const isPure = hasUndos && hasHints && undos === 0 && hints === 0;
    const board = sanitizeBoard(d.board);
    const boardMax = Math.max(2, ...board);
    const rawPeak = sanitizeTileValue(d.peakTile);
    const peakTile = rawPeak >= 2 ? rawPeak : boardMax;

    return {
      id: docSnap.id,
      ownerId: typeof d.ownerId === 'string' ? d.ownerId : '',
      displayName: sanitizeDisplayName(d.displayName),
      photoURL: sanitizePhotoUrl(d.photoURL),
      mode: d.mode === 'daily' ? 'daily' : 'classic',
      dayKey: typeof d.dayKey === 'string' ? d.dayKey : '',
      country: normalizeCountryCode(d.country),
      score: clampInt(d.score, 0, MAX_THEORETICAL_SCORE, 0),
      peakTile,
      moves: clampInt(d.moves, 0, 200000, 0),
      maxStreak: clampInt(d.maxStreak, 0, 5000, 0),
      undos,
      hints,
      isPure,
      board,
      archetype: sanitizeArchetype(d.archetype),
    };
  }

  _buildModeQuery(normMode, normDay) {
    const { collection, query, where, limit } = this.sdk.fsMod;
    if (normMode === 'daily') {
      // Single-field equality on dayKey: zero composite index, immune to cross-day eviction.
      return query(
        collection(this.db, RUNS_COLLECTION),
        where('dayKey', '==', normDay),
        limit(LEADERBOARD_FETCH_LIMIT),
      );
    }
    return query(
      collection(this.db, RUNS_COLLECTION),
      where('mode', '==', 'classic'),
      limit(LEADERBOARD_FETCH_LIMIT),
    );
  }

  /**
   * Fetch leaderboard once (strictly requires signed-in user).
   */
  async fetchLeaderboard(mode, dayKey = getTodayUtcKey()) {
    const normMode = mode === 'daily' ? 'daily' : 'classic';
    const normDay = normMode === 'daily' ? dayKey : '';

    if (!this.user || !this.db || !this.sdk) {
      return { entries: [], top: [], userEntry: null, total: 0 };
    }

    const { getDocs } = this.sdk.fsMod;
    try {
      const q = this._buildModeQuery(normMode, normDay);
      const snap = await getDocs(q);
      const docs = [];
      snap.forEach((docSnap) => docs.push(this._normalizeDoc(docSnap)));
      const ranked = sortAndRankEntries(docs, normMode, normDay);
      this._cache.set(`${normMode}:${normDay}`, ranked);
      const userEntry = this.user
        ? (ranked.find((r) => r.ownerId === this.user.uid) ?? null)
        : null;
      if (userEntry) {
        this._recordPublishedBest(normMode, normDay, userEntry.score);
      }
      return {
        entries: ranked,
        top: ranked.slice(0, TOP_LIMIT),
        userEntry,
        total: ranked.length,
      };
    } catch (err) {
      this._logFirestoreError(err, 'list', RUNS_COLLECTION);
      throw err;
    }
  }

  /**
   * Subscribe live to a mode leaderboard (strictly requires signed-in user).
   */
  subscribeLeaderboard(mode, dayKey, onUpdate, onError) {
    const normMode = mode === 'daily' ? 'daily' : 'classic';
    const normDay = normMode === 'daily' ? (dayKey || getTodayUtcKey()) : '';
    const nextKey = `${normMode}:${normDay}`;

    this.stopLeaderboardSubscription();

    if (!this.user || !this.db || !this.sdk) {
      onUpdate({ entries: [], top: [], userEntry: null, total: 0 });
      return () => {};
    }

    const { onSnapshot } = this.sdk.fsMod;
    const q = this._buildModeQuery(normMode, normDay);

    this._boardKey = nextKey;
    this._boardUnsub = onSnapshot(
      q,
      (snap) => {
        if (!this.user || this._boardKey !== nextKey) return;
        const docs = [];
        snap.forEach((docSnap) => docs.push(this._normalizeDoc(docSnap)));
        const ranked = sortAndRankEntries(docs, normMode, normDay);
        this._cache.set(nextKey, ranked);
        const userEntry = ranked.find((r) => r.ownerId === this.user.uid) ?? null;
        if (userEntry) {
          this._recordPublishedBest(normMode, normDay, userEntry.score);
        }
        onUpdate({
          entries: ranked,
          top: ranked.slice(0, TOP_LIMIT),
          userEntry,
          total: ranked.length,
        });
      },
      (err) => {
        this._logFirestoreError(err, 'list', RUNS_COLLECTION);
        if (onError) onError(err);
      },
    );

    return () => this.stopLeaderboardSubscription();
  }

  _cloneRunSnapshot(runSnapshot, normMode, normDay, safeScore) {
    return {
      mode: normMode,
      dayKey: normDay,
      score: safeScore,
      peakTile: runSnapshot.peakTile,
      moves: runSnapshot.moves,
      maxStreak: runSnapshot.maxStreak,
      board: Array.isArray(runSnapshot.board) ? [...runSnapshot.board] : [],
      archetype: runSnapshot.archetype,
      country: runSnapshot.country ?? 'GL',
      undos: runSnapshot.undos ?? 0,
      hints: runSnapshot.hints ?? 0,
    };
  }

  _queueSnapshot(key, snapshot) {
    const existing = this._queuedSnapshots.get(key);
    if (existing && snapshot.score <= existing.score) {
      return;
    }
    this._queuedSnapshots.set(key, snapshot);
  }

  _enqueueExclusive(taskFn) {
    const run = this._publishTail.then(taskFn, taskFn);
    this._publishInFlightCount += 1;
    const tracked = run.finally(() => {
      this._publishInFlightCount = Math.max(0, this._publishInFlightCount - 1);
      if (this._publishInFlightCount === 0 && this._queuedSnapshots.size > 0 && this.isSignedIn()) {
        this._flushQueuedSnapshots();
      }
    });
    this._publishTail = tracked.catch(() => {});
    return run;
  }

  _flushQueuedSnapshots() {
    if (!this.isSignedIn() || this._queuedSnapshots.size === 0) return;
    const batch = Array.from(this._queuedSnapshots.values());
    this._queuedSnapshots.clear();
    for (const snap of batch) {
      if (snap.mode === 'daily' && snap.dayKey !== getTodayUtcKey()) continue;
      if (snap.score <= this.getPublishedBest(snap.mode, snap.dayKey)) continue;
      void this._enqueueExclusive(() => this._executePublish(snap, { isAuto: true }));
    }
  }

  /**
   * Automatically sync a new personal best score to Firestore.
   * - Silently no-ops if signed out, score <= 0, stale daily dayKey, or score <= cloud best.
   * - Debounces active-play updates by 1800ms (coalescing bursts into a single write).
   * - Pass `{ immediate: true }` on Win / Game Over / New Game to flush immediately.
   * - Serializes writes with manual `publishRun()` and queues the latest higher snapshot while in flight.
   */
  scheduleAutoPublish(runSnapshot, { immediate = false } = {}) {
    if (!this.isSignedIn() || !runSnapshot || typeof runSnapshot !== 'object') {
      return;
    }
    const score = clampInt(runSnapshot.score, 0, MAX_THEORETICAL_SCORE, 0);
    if (score <= 0) return;

    const normMode = runSnapshot.mode === 'daily' ? 'daily' : 'classic';
    let normDay = '';
    if (normMode === 'daily') {
      const todayUtc = getTodayUtcKey();
      if (typeof runSnapshot.dayKey !== 'string' || runSnapshot.dayKey !== todayUtc) {
        return;
      }
      normDay = runSnapshot.dayKey;
    }

    if (score <= this.getPublishedBest(normMode, normDay)) {
      return;
    }

    const key = publishedBestKey(normMode, normDay);
    const cloned = this._cloneRunSnapshot(runSnapshot, normMode, normDay, score);

    if (immediate) {
      this._clearAutoTimer(key);
      if (this._publishInFlightCount > 0) {
        this._queueSnapshot(key, cloned);
        return;
      }
      void this._enqueueExclusive(() => this._executePublish(cloned, { isAuto: true }));
      return;
    }

    // Active play: keep a higher (or equal, avoiding endless timer reset) pending snapshot
    const existingPending = this._pendingSnapshots.get(key);
    if (existingPending && score <= existingPending.score) {
      return;
    }

    this._clearAutoTimer(key);
    this._pendingSnapshots.set(key, cloned);
    const timer = setTimeout(() => {
      this._autoTimers.delete(key);
      const latest = this._pendingSnapshots.get(key);
      this._pendingSnapshots.delete(key);
      if (!latest || !this.isSignedIn()) return;
      if (latest.mode === 'daily' && latest.dayKey !== getTodayUtcKey()) return;
      if (latest.score <= this.getPublishedBest(latest.mode, latest.dayKey)) return;
      if (this._publishInFlightCount > 0) {
        this._queueSnapshot(key, latest);
        return;
      }
      void this._enqueueExclusive(() => this._executePublish(latest, { isAuto: true }));
    }, AUTO_PUBLISH_DEBOUNCE_MS);
    this._autoTimers.set(key, timer);
  }

  /**
   * Atomically publish the current run to /runs/{runId} using runTransaction().
   * Respects non-decreasing score updates and preserves immutable createdAt.
   * Serialized with automatic background publishes so concurrent writes never overlap.
   */
  async publishRun({
    mode,
    dayKey,
    score,
    peakTile,
    moves,
    maxStreak,
    board,
    archetype,
    country = 'GL',
    undos = 0,
    hints = 0,
  }) {
    if (!this.isSignedIn()) {
      return { saved: false, reason: 'not-signed-in' };
    }

    const normMode = mode === 'daily' ? 'daily' : 'classic';
    const normDay = normMode === 'daily'
      ? (typeof dayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dayKey) ? dayKey : getTodayUtcKey())
      : '';
    const safeScore = clampInt(score, 0, MAX_THEORETICAL_SCORE, 0);
    const key = publishedBestKey(normMode, normDay);
    const pending = this._pendingSnapshots.get(key);
    if (pending && safeScore >= pending.score) {
      this._clearAutoTimer(key);
    }

    const snapshot = this._cloneRunSnapshot(
      { mode: normMode, dayKey: normDay, score: safeScore, peakTile, moves, maxStreak, board, archetype, country, undos, hints },
      normMode,
      normDay,
      safeScore,
    );

    return this._enqueueExclusive(() => this._executePublish(snapshot, { isAuto: false }));
  }

  async _executePublish(snapshot, { isAuto = false } = {}) {
    if (!this.isSignedIn()) {
      return { saved: false, reason: 'not-signed-in' };
    }

    const normMode = snapshot.mode === 'daily' ? 'daily' : 'classic';
    const normDay = normMode === 'daily' ? snapshot.dayKey : '';

    if (isAuto && normMode === 'daily' && normDay !== getTodayUtcKey()) {
      return { saved: false, reason: 'stale-day' };
    }
    if (isAuto && snapshot.score <= this.getPublishedBest(normMode, normDay)) {
      return {
        saved: false,
        reason: 'existing-higher',
        bestScore: this.getPublishedBest(normMode, normDay),
      };
    }

    const normCountry = normalizeCountryCode(snapshot.country);
    const runId = buildRunId(this.user.uid, normMode, normDay);
    const path = `${RUNS_COLLECTION}/${runId}`;
    const { doc, runTransaction, serverTimestamp } = this.sdk.fsMod;
    const ref = doc(this.db, RUNS_COLLECTION, runId);

    const safeBoard = sanitizeBoard(snapshot.board);
    const boardMax = Math.max(2, ...safeBoard);
    const safeMoves = clampInt(snapshot.moves, 0, 200000, 0);
    const safeMaxStreak = Math.min(safeMoves, clampInt(snapshot.maxStreak, 0, 5000, 0));
    const safePeak = VALID_TILES.has(snapshot.peakTile) && snapshot.peakTile >= 2 && safeBoard.includes(snapshot.peakTile)
      ? snapshot.peakTile
      : boardMax;

    const basePayload = {
      ownerId: this.user.uid,
      displayName: sanitizeDisplayName(this.user.displayName),
      photoURL: sanitizePhotoUrl(this.user.photoURL),
      mode: normMode,
      dayKey: normDay,
      country: normCountry,
      score: clampInt(snapshot.score, 0, MAX_THEORETICAL_SCORE, 0),
      peakTile: safePeak,
      moves: safeMoves,
      maxStreak: safeMaxStreak,
      undos: clampInt(snapshot.undos, 0, 200000, 0),
      hints: clampInt(snapshot.hints, 0, 200000, 0),
      board: safeBoard,
      archetype: sanitizeArchetype(snapshot.archetype),
    };

    this._emitSyncState({
      state: 'syncing',
      mode: normMode,
      score: basePayload.score,
      globalRank: null,
      countryRank: null,
    });

    let txResult;
    try {
      txResult = await runTransaction(this.db, async (tx) => {
        const existingSnap = await tx.get(ref);
        if (!existingSnap.exists()) {
          tx.set(ref, {
            ...basePayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return {
            saved: true,
            created: true,
            bestScore: basePayload.score,
          };
        }

        const existing = existingSnap.data();
        const existingScore = clampInt(existing?.score, 0, MAX_THEORETICAL_SCORE, 0);
        if (basePayload.score < existingScore) {
          return {
            saved: false,
            reason: 'existing-higher',
            bestScore: existingScore,
          };
        }

        tx.set(ref, {
          ...basePayload,
          createdAt: existing.createdAt,
          updatedAt: serverTimestamp(),
        });
        return {
          saved: true,
          created: false,
          bestScore: basePayload.score,
        };
      });
    } catch (err) {
      this._logFirestoreError(err, 'write', path);
      this._emitSyncState({
        state: 'error',
        mode: normMode,
        score: basePayload.score,
        globalRank: null,
        countryRank: null,
        error: err instanceof Error ? err.message : String(err),
      });
      if (isAuto) {
        return {
          saved: false,
          reason: 'error',
          error: err instanceof Error ? err.message : String(err),
        };
      }
      throw err;
    }

    this._recordPublishedBest(normMode, normDay, txResult.bestScore);

    if (txResult.saved) {
      await this.fetchLeaderboard(normMode, normDay).catch(() => null);
    }

    if (!this.user) {
      return {
        ...txResult,
        rank: null,
        globalRank: null,
        countryRank: null,
      };
    }

    const ranks = this.getUserRanks(normMode, normDay, normCountry);
    this._emitSyncState({
      state: 'synced',
      mode: normMode,
      score: txResult.bestScore,
      globalRank: ranks.globalRank,
      countryRank: ranks.countryRank,
    });

    return {
      ...txResult,
      rank: ranks.globalRank,
      globalRank: ranks.globalRank,
      countryRank: ranks.countryRank,
    };
  }

  destroy() {
    this._clearAutoSyncState({ emitIdle: false });
    this.stopLeaderboardSubscription();
    if (this._authUnsub) {
      try {
        this._authUnsub();
      } catch {
        // Ignore teardown errors
      }
      this._authUnsub = null;
    }
    this._authListeners.clear();
    this._syncListeners.clear();
  }
}
