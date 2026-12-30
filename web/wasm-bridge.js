/**
 * WebAssembly bridge for the Blood-compiled 2048 engine (`./game2048.wasm`).
 *
 * Uses Blood's `std.hot` opaque `u64` handle ABI (`BigInt` in JS) and keeps
 * the handle private so `app.js` interacts with a clean flat API.
 * No JS game-logic fallback is provided — the UI runs directly on Blood WASM.
 */

export const WASM_URL = './game2048.wasm';

/**
 * Core required handle-based exports (original 17-function ABI).
 */
export const EXPORT_MAP = Object.freeze({
  create: 'game_new',
  drop: 'game_drop',
  reset: 'game_reset',
  move: 'game_move',
  undo: 'game_undo',
  cell: 'game_cell',
  score: 'game_score',
  best: 'game_best',
  setBest: 'game_set_best',
  status: 'game_status',
  continueGame: 'game_continue',
  canUndo: 'game_can_undo',
  lastSpawn: 'game_last_spawn',
  mergedMask: 'game_merged_mask',
  previewChanged: 'game_preview_changed',
  previewDest: 'game_preview_dest',
  previewMerge: 'game_preview_merge',
});

/**
 * Extended exports (Smart Hint + Run Telemetry). Bound automatically when present.
 */
export const OPTIONAL_EXPORT_MAP = Object.freeze({
  hint: 'game_hint',
  moves: 'game_moves',
  maxTile: 'game_max_tile',
});

export const DIRECTION = Object.freeze({
  UP: 0,
  RIGHT: 1,
  DOWN: 2,
  LEFT: 3,
});

export const GAME_STATUS = Object.freeze({
  PLAYING: 0,
  WON: 1,
  OVER: 2,
});

/**
 * Load, validate, and instantiate the Blood WASM 2048 engine.
 *
 * @param {object} [options]
 * @param {string} [options.wasmUrl]
 * @param {number} [options.seed] Initial seed passed to `game_new`
 * @param {number} [options.initialBest] Saved high score restored via `game_set_best`
 */
export async function loadGameEngine({
  wasmUrl = WASM_URL,
  seed = 1,
  initialBest = 0,
} = {}) {
  const startedAt = performance.now();

  let response;
  try {
    response = await fetch(wasmUrl, { cache: 'no-store' });
  } catch (err) {
    throw new Error(`Network error while fetching ${wasmUrl}: ${err.message}`);
  }

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status} (${response.statusText || 'Not Found'}) while loading ${wasmUrl}. Compile the Blood 2048 engine to web/game2048.wasm first.`,
    );
  }

  const bytes = await response.arrayBuffer();
  if (bytes.byteLength < 8) {
    throw new Error(`${wasmUrl} is empty or too small to be a valid WebAssembly binary.`);
  }

  const magic = new Uint8Array(bytes, 0, 4);
  const isWasmMagic =
    magic[0] === 0x00 &&
    magic[1] === 0x61 &&
    magic[2] === 0x73 &&
    magic[3] === 0x6d;
  if (!isWasmMagic) {
    throw new Error(
      `${wasmUrl} does not have a valid WebAssembly magic header (check server path or build output).`,
    );
  }

  const module = await WebAssembly.compile(bytes);
  const declaredImports = WebAssembly.Module.imports(module);
  if (declaredImports.length > 0) {
    const names = declaredImports.map((imp) => `${imp.module}.${imp.name}`).join(', ');
    throw new Error(`Expected zero-import freestanding Blood WASM, found imports: ${names}.`);
  }

  const instance = await WebAssembly.instantiate(module, {});
  const raw = instance.exports;

  // Required once after instantiation for Blood WASM static constructors.
  if (typeof raw.__wasm_call_ctors === 'function') {
    raw.__wasm_call_ctors();
  }

  // Validate required handle-based ABI exports.
  const missing = [];
  for (const [key, exportName] of Object.entries(EXPORT_MAP)) {
    if (typeof raw[exportName] !== 'function') {
      missing.push(`${exportName} (${key})`);
    }
  }

  if (missing.length > 0) {
    const found = Object.keys(raw).join(', ') || '(none)';
    throw new Error(
      `Missing required WASM exports: ${missing.join(', ')}. Found exports: ${found}.`,
    );
  }

  const hasHint = typeof raw[OPTIONAL_EXPORT_MAP.hint] === 'function';
  const hasMoves = typeof raw[OPTIONAL_EXPORT_MAP.moves] === 'function';
  const hasMaxTile = typeof raw[OPTIONAL_EXPORT_MAP.maxTile] === 'function';

  let abiCount = Object.keys(EXPORT_MAP).length;
  if (hasHint) abiCount += 1;
  if (hasMoves) abiCount += 1;
  if (hasMaxTile) abiCount += 1;

  const toI32 = (n) => n | 0;
  const activeSessions = new Set();

  function createSession({ seed: sessionSeed = 1, initialBest: sessionInitialBest = 0 } = {}) {
    let handle = null;

    const ensureHandle = (activeSeed = sessionSeed) => {
      if (handle === null) {
        // Keep u64 handle strictly as BigInt; never convert to Number.
        handle = raw[EXPORT_MAP.create](toI32(activeSeed));
        if (typeof handle !== 'bigint') {
          throw new Error(`Expected ${EXPORT_MAP.create} to return BigInt u64 handle.`);
        }
        if (sessionInitialBest > 0) {
          raw[EXPORT_MAP.setBest](handle, toI32(sessionInitialBest));
        }
      }
      return handle;
    };

    ensureHandle(sessionSeed);

    const session = {
      hasHint,
      hasMoves,
      hasMaxTile,

      /**
       * Start a fresh game. Reuses the existing handle via `game_reset`
       * (preserving `best`), or allocates one via `game_new` if previously dropped.
       */
      init(nextSeed) {
        if (handle === null) {
          ensureHandle(nextSeed);
        } else {
          raw[EXPORT_MAP.reset](handle, toI32(nextSeed));
        }
      },

      move(dir) {
        return (raw[EXPORT_MAP.move](ensureHandle(), toI32(dir)) | 0) !== 0;
      },

      undo() {
        return (raw[EXPORT_MAP.undo](ensureHandle()) | 0) !== 0;
      },

      cell(idx) {
        return raw[EXPORT_MAP.cell](ensureHandle(), toI32(idx)) | 0;
      },

      board() {
        const h = ensureHandle();
        const cells = new Array(16);
        for (let i = 0; i < 16; i += 1) {
          cells[i] = raw[EXPORT_MAP.cell](h, i) | 0;
        }
        return cells;
      },

      score() {
        return raw[EXPORT_MAP.score](ensureHandle()) | 0;
      },

      best() {
        return raw[EXPORT_MAP.best](ensureHandle()) | 0;
      },

      setBest(bestValue) {
        raw[EXPORT_MAP.setBest](ensureHandle(), toI32(bestValue));
      },

      status() {
        return raw[EXPORT_MAP.status](ensureHandle()) | 0;
      },

      continueGame() {
        raw[EXPORT_MAP.continueGame](ensureHandle());
      },

      canUndo() {
        return (raw[EXPORT_MAP.canUndo](ensureHandle()) | 0) !== 0;
      },

      lastSpawn() {
        return raw[EXPORT_MAP.lastSpawn](ensureHandle()) | 0;
      },

      mergedMask() {
        return raw[EXPORT_MAP.mergedMask](ensureHandle()) | 0;
      },

      /**
       * Returns recommended direction (0..3) computed inside Blood WASM,
       * -1 if no legal move exists, or null if the loaded binary predates `game_hint`.
       */
      hint() {
        if (!hasHint) return null;
        return raw[OPTIONAL_EXPORT_MAP.hint](ensureHandle()) | 0;
      },

      /**
       * Returns total committed moves tracked inside Blood WASM, or null if unavailable.
       */
      moves() {
        if (!hasMoves) return null;
        return raw[OPTIONAL_EXPORT_MAP.moves](ensureHandle()) | 0;
      },

      /**
       * Returns current highest tile on the board (uses `game_max_tile` when exported).
       */
      maxTile() {
        const h = ensureHandle();
        if (hasMaxTile) {
          return raw[OPTIONAL_EXPORT_MAP.maxTile](h) | 0;
        }
        let peak = 0;
        for (let i = 0; i < 16; i += 1) {
          const v = raw[EXPORT_MAP.cell](h, i) | 0;
          if (v > peak) peak = v;
        }
        return peak;
      },

      previewChanged(dir) {
        return (raw[EXPORT_MAP.previewChanged](ensureHandle(), toI32(dir)) | 0) !== 0;
      },

      previewDest(dir, srcIdx) {
        return raw[EXPORT_MAP.previewDest](ensureHandle(), toI32(dir), toI32(srcIdx)) | 0;
      },

      previewMerge(dir, srcIdx) {
        return raw[EXPORT_MAP.previewMerge](ensureHandle(), toI32(dir), toI32(srcIdx)) | 0;
      },

      /**
       * Pure WASM-backed move preview with zero JS game-rule duplication.
       * Returns `{ changed, moves: Array<{ src, dest, mergeVal, value }> }`.
       */
      previewMove(dir) {
        const h = ensureHandle();
        const d = toI32(dir);
        const changed = (raw[EXPORT_MAP.previewChanged](h, d) | 0) !== 0;
        const moves = [];
        for (let src = 0; src < 16; src += 1) {
          const value = raw[EXPORT_MAP.cell](h, src) | 0;
          if (value <= 0) continue;
          const dest = raw[EXPORT_MAP.previewDest](h, d, src) | 0;
          if (dest < 0) continue;
          const mergeVal = raw[EXPORT_MAP.previewMerge](h, d, src) | 0;
          moves.push({ src, dest, mergeVal, value });
        }
        return { changed, moves };
      },

      destroy() {
        if (handle !== null) {
          raw[EXPORT_MAP.drop](handle);
          handle = null;
        }
        activeSessions.delete(session);
      },
    };

    activeSessions.add(session);
    return session;
  }

  // Allocate the initial GameState handle up front so metadata reflects live state.
  const defaultSession = createSession({ seed, initialBest });
  const loadTimeMs = Math.max(0.1, performance.now() - startedAt);

  return {
    ...defaultSession,
    createSession,
    destroy() {
      for (const s of Array.from(activeSessions)) {
        s.destroy();
      }
      activeSessions.clear();
    },
    meta: {
      url: wasmUrl,
      byteLength: bytes.byteLength,
      loadTimeMs,
      abiCount,
      exports: Object.keys(raw),
      imports: [],
      hasMemory: raw.memory instanceof WebAssembly.Memory,
    },
  };
}
