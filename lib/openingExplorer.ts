'use client';

/**
 * Lichess Opening Explorer (masters database) client.
 *
 * Endpoint verified against the live service:
 *   GET https://explorer.lichess.ovh/masters?fen=<FEN>&moves=<n>&topGames=<n>
 *
 * Notes that drove this implementation:
 *  - The path is "/masters" (plural). "/master" returns 404 - that singular
 *    form was used here previously and silently broke the panel.
 *  - The service sends `access-control-allow-origin: *`, so the browser can
 *    call it directly; no server proxy is required (this app has no backend).
 *  - Position identity is handled by the service itself: halfmove/fullmove
 *    counters are ignored and transpositions match, while castling rights DO
 *    change the result. So we send the FEN unmodified and only normalize for
 *    our own cache key.
 *  - A position with no master games is a normal 200 with zero counts - that
 *    is NOT an error, and must not be reported as "never played".
 *
 * Data source: the Lichess masters database, exposed via the AGPL-3.0
 * lila-openingexplorer service. Coverage is a curated set of over-the-board
 * master games - it is not the complete history of chess, so the UI must say
 * "no match in this database" rather than implying a position is unique.
 */

export interface ExplorerMove {
  uci: string;
  san?: string;
  averageRating?: number;
  white: number;
  draws: number;
  black: number;
}

export interface ExplorerGame {
  /** The move THIS game played from the searched position. */
  uci?: string;
  /** Lichess masters game id, usable with fetchMasterGamePgn(). */
  id?: string;
  winner?: 'white' | 'black' | null;
  white?: { name?: string; rating?: number };
  black?: { name?: string; rating?: number };
  year?: number;
  month?: string;
}

export interface ExplorerData {
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  topGames: ExplorerGame[];
  opening: { eco: string; name: string } | null;
}

export type ExplorerResult =
  | { status: 'ok'; data: ExplorerData }
  | { status: 'rate-limited'; retryAfterMs: number }
  | { status: 'timeout' }
  | { status: 'error'; message: string };

const MASTERS_URL = 'https://explorer.lichess.ovh/masters';
const PGN_URL = 'https://explorer.lichess.ovh/masters/pgn';
const REQUEST_TIMEOUT_MS = 8000;
/** Lichess asks callers to wait a full minute after a 429. */
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const MAX_CACHE_ENTRIES = 200;

/** Human-readable label for the data source, shown in the UI. */
export const EXPLORER_SOURCE_LABEL = 'Lichess masters database';

/**
 * Position identity for caching: piece placement, side to move, castling
 * rights and en passant square. The halfmove clock and fullmove number are
 * deliberately dropped so transpositions share a cache entry; castling and en
 * passant are deliberately KEPT because they change the legal moves.
 *
 * Verified against the live service:
 *  - counters ignored, transpositions match;
 *  - castling rights change the position (KQkq vs - gave 47656/94334/30678 vs 0);
 *  - en passant changes it too WHEN a capture is actually legal (d6 vs - gave
 *    0 vs 14/23/35), but the service normalizes an en-passant square away when
 *    no pawn can take (e3 vs - gave byte-identical results after 1.e4).
 *
 * We keep the raw en-passant field rather than reproducing that "is the
 * capture legal?" normalization: getting it wrong would silently merge two
 * genuinely different positions into one cache entry. The cost is only a
 * missed cache hit after a double pawn push, which is cheap; correctness of
 * the lookup itself is unaffected because the full FEN is what we send.
 */
export function positionKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

const cache = new Map<string, ExplorerData>();

/** Set when the service returns 429; all calls short-circuit until it passes. */
let cooldownUntil = 0;
/** Lichess advises one request at a time - requests are chained, not parallel. */
let queue: Promise<unknown> = Promise.resolve();

function remember(key: string, data: ExplorerData) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, data);
}

/** Coerces the raw JSON into our shape so the UI never sees undefined arrays. */
function normalizeResponse(raw: unknown): ExplorerData {
  const r = (raw ?? {}) as Partial<ExplorerData>;
  return {
    white: typeof r.white === 'number' ? r.white : 0,
    draws: typeof r.draws === 'number' ? r.draws : 0,
    black: typeof r.black === 'number' ? r.black : 0,
    moves: Array.isArray(r.moves) ? r.moves : [],
    topGames: Array.isArray(r.topGames) ? r.topGames : [],
    opening: r.opening ?? null,
  };
}

export interface ExplorerQuery {
  /** How many continuation moves to return (default 10). */
  moves?: number;
  /** How many example games to return (default 8). */
  topGames?: number;
}

/**
 * Looks up a position in the masters database. Never throws - every failure
 * mode is returned as a status so the UI can show the right state.
 */
export async function fetchMastersExplorer(fen: string, query: ExplorerQuery = {}): Promise<ExplorerResult> {
  const moves = query.moves ?? 10;
  const topGames = query.topGames ?? 8;
  const key = `${positionKey(fen)}|m${moves}|g${topGames}`;

  const cached = cache.get(key);
  if (cached) return { status: 'ok', data: cached };

  const now = Date.now();
  if (now < cooldownUntil) {
    return { status: 'rate-limited', retryAfterMs: cooldownUntil - now };
  }

  const run = async (): Promise<ExplorerResult> => {
    // Re-check: an earlier queued request may have hit the limit meanwhile.
    const t = Date.now();
    if (t < cooldownUntil) return { status: 'rate-limited', retryAfterMs: cooldownUntil - t };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const url = `${MASTERS_URL}?fen=${encodeURIComponent(fen)}&moves=${moves}&topGames=${topGames}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });

      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('Retry-After'));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : RATE_LIMIT_COOLDOWN_MS;
        cooldownUntil = Date.now() + waitMs;
        // Deliberately no retry loop - we back off and let the user retry.
        return { status: 'rate-limited', retryAfterMs: waitMs };
      }
      if (!res.ok) return { status: 'error', message: `Explorer responded ${res.status}` };

      const data = normalizeResponse(await res.json());
      remember(key, data);
      return { status: 'ok', data };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return { status: 'timeout' };
      return { status: 'error', message: (err as Error)?.message || 'Explorer request failed' };
    } finally {
      clearTimeout(timer);
    }
  };

  const result = queue.then(run, run) as Promise<ExplorerResult>;
  queue = result.catch(() => undefined);
  return result;
}

/** True when the lookup succeeded but this database holds no such game. */
export function isNoMatch(data: ExplorerData): boolean {
  return data.white + data.draws + data.black === 0 && data.moves.length === 0;
}

/**
 * Fetches a master game's PGN by id (from ExplorerGame.id). Returns null on
 * any failure; callers show an error state rather than fabricating a game.
 */
export async function fetchMasterGamePgn(gameId: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${PGN_URL}/${encodeURIComponent(gameId)}`, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
