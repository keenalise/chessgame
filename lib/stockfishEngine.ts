'use client';

/** One analysed line (one MultiPV slot). */
export interface EngineLine {
  /** Centipawn score, normalized to White's perspective (positive = good for White). */
  cp: number | null;
  /** Mate-in-N, normalized to White's perspective (positive = White mates). */
  mate: number | null;
  /** Principal variation for this line, as UCI moves. */
  pv: string[];
  /** 1 = best line, 2 = second best, ... */
  multipv: number;
}

export interface EngineEvaluation {
  /** Centipawn score of the best line, normalized to White's perspective. */
  cp: number | null;
  /** Mate-in-N of the best line, normalized to White's perspective. */
  mate: number | null;
  bestMove: string | null;
  depth: number;
  /** Principal variation of the best line (UCI moves). */
  pv: string[];
  /** All MultiPV lines, ordered best-first. Length 1 unless multiPv > 1. */
  lines: EngineLine[];
  /** True when the search was cut short (cancelled or timed out). */
  incomplete?: boolean;
}

export interface EvaluateOptions {
  /** Search depth (ignored when movetime is given). Default 14. */
  depth?: number;
  /** Fixed thinking time in ms. Takes precedence over depth. */
  movetime?: number;
  /** Number of lines to return (1-5). Default 1. */
  multiPv?: number;
  /** Stockfish Skill Level 0-20 (20 = full strength). Default 20. */
  skillLevel?: number;
  /** Skip the in-memory cache (used for live analysis that may be re-run). */
  noCache?: boolean;
}

type PendingResolve = (evaluation: EngineEvaluation) => void;

/** Max time to wait for one position's search before giving up on it. */
const EVAL_TIMEOUT_MS = 15000;
/** Cap on cached evaluations, to keep memory bounded during long reviews. */
const MAX_CACHE_ENTRIES = 600;

const EMPTY_EVAL: EngineEvaluation = {
  cp: null,
  mate: null,
  bestMove: null,
  depth: 0,
  pv: [],
  lines: [],
  incomplete: true,
};

/**
 * Thin wrapper around the Stockfish Web Worker (files served from
 * /public/stockfish/) speaking the UCI protocol directly. Kept as a
 * singleton so the whole app shares one engine instance instead of
 * spinning up a new WASM worker per evaluation.
 *
 * The bundled build is "Stockfish 2019-08-15 64 POPCNT Multi-Variant", which
 * advertises Threads, Hash, MultiPV and Skill Level but NOT UCI_Elo /
 * UCI_LimitStrength - so bot difficulty is built on Skill Level + depth
 * (see lib/chessBots.ts) rather than an Elo cap.
 *
 * Searches are serialized through a queue because the engine can only search
 * one position at a time.
 */
class StockfishEngine {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private pending: PendingResolve | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private idName = '';

  /** Options currently applied to the engine, so we only re-send on change. */
  private applied = { multiPv: 1, skillLevel: 20 };

  /** Bumped by cancelAll() so queued/in-flight searches can bail out. */
  private generation = 0;

  private cache = new Map<string, EngineEvaluation>();

  /** Per-search accumulator: multipv slot -> latest info for that slot. */
  private lines = new Map<number, EngineLine>();
  private searchDepth = 0;
  private turnIsWhite = true;

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const supportsWasm =
      typeof WebAssembly === 'object' &&
      WebAssembly.validate(Uint8Array.of(0x0, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00));

    this.worker = new Worker(supportsWasm ? '/stockfish/stockfish.wasm.js' : '/stockfish/stockfish.js');
    this.worker.addEventListener('message', (e: MessageEvent<string>) => this.handleMessage(e.data));
    return this.worker;
  }

  private handleMessage(line: string) {
    if (typeof line !== 'string') return;
    if (line.startsWith('id name')) {
      this.idName = line.slice('id name'.length).trim();
      return;
    }
    if (line === 'uciok' || line === 'readyok') return; // handled via one-shot listeners below

    if (line.startsWith('info') && line.includes('score')) {
      const depth = this.matchInt(line, /\bdepth (\d+)/);
      if (depth != null) this.searchDepth = depth;

      const multipv = this.matchInt(line, /\bmultipv (\d+)/) ?? 1;
      const cpRaw = this.matchInt(line, /score cp (-?\d+)/);
      const mateRaw = this.matchInt(line, /score mate (-?\d+)/);
      const pvMatch = line.match(/\bpv (.+)$/);

      // Scores come from the side-to-move's point of view; flip to White's.
      const sign = this.turnIsWhite ? 1 : -1;
      this.lines.set(multipv, {
        multipv,
        cp: cpRaw != null ? cpRaw * sign : null,
        mate: mateRaw != null ? mateRaw * sign : null,
        pv: pvMatch ? pvMatch[1].trim().split(/\s+/) : [],
      });
      return;
    }

    if (line.startsWith('bestmove')) {
      const bestMove = line.split(' ')[1] ?? null;
      this.pending?.(this.collect(bestMove === '(none)' ? null : bestMove));
      this.pending = null;
    }
  }

  private matchInt(line: string, re: RegExp): number | null {
    const m = line.match(re);
    return m ? parseInt(m[1], 10) : null;
  }

  /** Builds the final evaluation from whatever info lines have arrived. */
  private collect(bestMove: string | null, incomplete = false): EngineEvaluation {
    const lines = Array.from(this.lines.values()).sort((a, b) => a.multipv - b.multipv);
    const best = lines[0];
    return {
      cp: best?.cp ?? null,
      mate: best?.mate ?? null,
      bestMove: bestMove ?? best?.pv[0] ?? null,
      depth: this.searchDepth,
      pv: best?.pv ?? [],
      lines,
      ...(incomplete ? { incomplete: true } : {}),
    };
  }

  private async waitFor(predicate: (line: string) => boolean): Promise<void> {
    const worker = this.ensureWorker();
    return new Promise((resolve) => {
      const listener = (e: MessageEvent<string>) => {
        if (typeof e.data === 'string' && predicate(e.data)) {
          worker.removeEventListener('message', listener);
          resolve();
        }
      };
      worker.addEventListener('message', listener);
    });
  }

  private async init(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const worker = this.ensureWorker();
      const uciOk = this.waitFor((line) => line === 'uciok');
      worker.postMessage('uci');
      await uciOk;

      const readyOk = this.waitFor((line) => line === 'readyok');
      worker.postMessage('isready');
      await readyOk;
    })();
    return this.ready;
  }

  /** Engine identification, e.g. "Stockfish 2019-08-15 64 POPCNT Multi-Variant". */
  async getIdName(): Promise<string> {
    await this.init();
    return this.idName;
  }

  /**
   * Evaluates a position (by FEN). Returns cp/mate scores normalized to White's
   * perspective regardless of whose turn it is, so callers can compare
   * evaluations across plies without re-flipping signs.
   */
  async evaluate(fen: string, options: EvaluateOptions = {}): Promise<EngineEvaluation> {
    const opts = {
      depth: options.depth ?? 14,
      movetime: options.movetime,
      multiPv: Math.max(1, Math.min(5, options.multiPv ?? 1)),
      skillLevel: Math.max(0, Math.min(20, options.skillLevel ?? 20)),
      noCache: options.noCache ?? false,
    };

    // Only full-strength, deterministic searches are cacheable; a reduced
    // Skill Level is deliberately random, so caching it would freeze the bot
    // into repeating one move.
    const cacheable = !opts.noCache && opts.skillLevel === 20;
    const key = `${fen}|${opts.movetime ? `t${opts.movetime}` : `d${opts.depth}`}|p${opts.multiPv}`;
    if (cacheable) {
      const hit = this.cache.get(key);
      if (hit) return hit;
    }

    const generation = this.generation;
    const run = () => this.runSearch(fen, opts, generation);
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);

    const evaluation = await result;
    if (cacheable && !evaluation.incomplete) {
      if (this.cache.size >= MAX_CACHE_ENTRIES) {
        const oldest = this.cache.keys().next().value;
        if (oldest !== undefined) this.cache.delete(oldest);
      }
      this.cache.set(key, evaluation);
    }
    return evaluation;
  }

  private async runSearch(
    fen: string,
    opts: { depth: number; movetime?: number; multiPv: number; skillLevel: number },
    generation: number
  ): Promise<EngineEvaluation> {
    if (generation !== this.generation) return EMPTY_EVAL; // cancelled while queued
    await this.init();
    if (generation !== this.generation) return EMPTY_EVAL;

    const worker = this.ensureWorker();

    // Re-send options only when they actually change.
    if (this.applied.multiPv !== opts.multiPv) {
      worker.postMessage(`setoption name MultiPV value ${opts.multiPv}`);
      this.applied.multiPv = opts.multiPv;
    }
    if (this.applied.skillLevel !== opts.skillLevel) {
      worker.postMessage(`setoption name Skill Level value ${opts.skillLevel}`);
      this.applied.skillLevel = opts.skillLevel;
    }

    // Reset the per-search accumulator.
    this.lines = new Map();
    this.searchDepth = 0;
    this.turnIsWhite = fen.split(' ')[1] !== 'b';

    return new Promise<EngineEvaluation>((resolve) => {
      let settled = false;
      const finish = (evaluation: EngineEvaluation) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.pending = null;
        resolve(evaluation);
      };

      // Safety net: if the engine never returns a bestmove (e.g. it failed to
      // load, or chokes on a position), resolve with whatever we have so the
      // caller's loop can never hang forever.
      const timer = setTimeout(() => {
        try {
          worker.postMessage('stop');
        } catch {
          /* ignore */
        }
        finish(this.collect(null, true));
      }, EVAL_TIMEOUT_MS);

      this.pending = finish;
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(opts.movetime ? `go movetime ${opts.movetime}` : `go depth ${opts.depth}`);
    });
  }

  /**
   * Stops the current search and makes every queued search resolve immediately.
   * Used when the user cancels a review or navigates away mid-analysis.
   */
  cancelAll() {
    this.generation++;
    if (this.worker && this.pending) {
      try {
        this.worker.postMessage('stop');
      } catch {
        /* ignore */
      }
    }
  }

  clearCache() {
    this.cache.clear();
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.pending = null;
    this.generation++;
    this.applied = { multiPv: 1, skillLevel: 20 };
  }
}

// Single shared instance for the whole app.
let sharedEngine: StockfishEngine | null = null;

export function getStockfishEngine(): StockfishEngine {
  if (!sharedEngine) sharedEngine = new StockfishEngine();
  return sharedEngine;
}
