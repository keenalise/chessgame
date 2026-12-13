'use client';

import type { GameState } from './chessTypes';
import { getStockfishEngine } from './stockfishEngine';
import { fetchBestMove } from './engineApi';

export type BotLevel = 'beginner' | 'intermediate' | 'advanced';

export interface BotProfile {
  id: BotLevel;
  name: string;
  icon: string;
  /** One-line description shown in the UI. */
  blurb: string;
  /** Stockfish "Skill Level" UCI option, 0-20 (20 = full strength). */
  skillLevel: number;
  /** Fixed thinking time per move, in ms. */
  movetime: number;
  /** How many candidate lines to ask the engine for. */
  multiPv: number;
  /**
   * Probability of picking the 1st, 2nd, 3rd ... candidate line. Always sums to
   * 1 over the lines the engine actually returns (renormalized if fewer).
   */
  pickWeights: number[];
}

/**
 * Difficulty is built from real engine settings, not cosmetic labels:
 *
 *  - Stockfish's own `Skill Level` option (verified present in the bundled
 *    2019-08-15 Multi-Variant build) weakens search quality and adds move
 *    noise. The build does NOT support UCI_Elo / UCI_LimitStrength, so we
 *    cannot advertise a specific Elo - the names below are deliberately
 *    descriptive rather than rating claims.
 *  - Thinking time per move (`go movetime`).
 *  - A documented top-N selection strategy: we request several candidate lines
 *    with MultiPV and sometimes play the 2nd/3rd best. Every candidate is a
 *    real engine move, so weaker bots play understandable moves rather than
 *    nonsense - and never illegal ones.
 */
export const BOT_PROFILES: Record<BotLevel, BotProfile> = {
  beginner: {
    id: 'beginner',
    name: 'Beginner',
    icon: '🙂',
    blurb: 'Plays quickly and often picks a second- or third-choice move.',
    skillLevel: 1,
    movetime: 200,
    multiPv: 3,
    pickWeights: [0.4, 0.35, 0.25],
  },
  intermediate: {
    id: 'intermediate',
    name: 'Intermediate',
    icon: '🧐',
    blurb: 'Thinks longer and usually finds a solid move.',
    skillLevel: 8,
    movetime: 600,
    multiPv: 2,
    pickWeights: [0.78, 0.22],
  },
  advanced: {
    id: 'advanced',
    name: 'Advanced',
    icon: '🤖',
    blurb: 'Full engine strength with a deeper search.',
    skillLevel: 20,
    movetime: 1400,
    multiPv: 1,
    pickWeights: [1],
  },
};

export const BOT_LEVELS: BotLevel[] = ['beginner', 'intermediate', 'advanced'];

export function isBotLevel(value: unknown): value is BotLevel {
  return typeof value === 'string' && (BOT_LEVELS as string[]).includes(value);
}

/** Weighted pick over however many candidates the engine actually returned. */
function chooseCandidate(candidates: string[], weights: number[]): string {
  const usable = weights.slice(0, candidates.length);
  const total = usable.reduce((a, b) => a + b, 0);
  if (!total) return candidates[0];
  let r = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= usable[i] ?? 0;
    if (r <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

/**
 * Picks the bot's move for a position, as a UCI string.
 *
 * Primary path is the bundled local Stockfish (works offline, no API calls).
 * If the engine can't be used at all, we fall back to the existing network
 * lookup in engineApi, which itself ends in a random legal move - so the game
 * can never get stuck. That fallback plays at whatever strength it can and does
 * not honour the difficulty setting; `usedFallback` reports when it happened.
 */
export async function pickBotMove(
  fen: string,
  state: GameState,
  level: BotLevel
): Promise<{ uci: string | null; usedFallback: boolean }> {
  const profile = BOT_PROFILES[level] ?? BOT_PROFILES.intermediate;

  try {
    const engine = getStockfishEngine();
    const evaluation = await engine.evaluate(fen, {
      movetime: profile.movetime,
      multiPv: profile.multiPv,
      skillLevel: profile.skillLevel,
    });

    const candidates = evaluation.lines.map((line) => line.pv[0]).filter((m): m is string => !!m);
    if (candidates.length) return { uci: chooseCandidate(candidates, profile.pickWeights), usedFallback: false };
    if (evaluation.bestMove) return { uci: evaluation.bestMove, usedFallback: false };
  } catch {
    /* fall through to the network path below */
  }

  const fallback = await fetchBestMove(fen, state);
  return { uci: fallback, usedFallback: true };
}
