export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'forced'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

/** Fixed display order (best → worst), used by legends and summaries. */
export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'forced',
  'inaccuracy',
  'mistake',
  'blunder',
];

export interface ReviewedMove {
  ply: number;
  notation: string;
  classification: MoveClassification;
  cpBefore: number | null;
  cpAfter: number | null;
  mateBefore: number | null;
  mateAfter: number | null;
  /** Engine's best move in the position before this move (UCI). */
  bestMove: string | null;
  /** Engine's recommended continuation from before this move (UCI moves). */
  bestPv: string[];
  /** How much win% the mover gave up (0 = nothing). */
  winPercentDrop: number;
}

/**
 * Converts a centipawn score (White's perspective) into a 0-100 "win
 * percentage" for White, using the same logistic curve Lichess uses. This
 * matters because a swing from +900 to +700 is nearly meaningless (both are
 * "completely winning"), while +50 to -150 is a real turning point - a flat
 * centipawn-difference comparison (like the original project used) treats
 * both swings as equally significant, which is misleading.
 */
export function cpToWinPercent(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

function evalToWinPercent(cp: number | null, mate: number | null): number {
  if (mate != null) return mate > 0 ? 100 : 0;
  return cpToWinPercent(cp ?? 0);
}

/** White's win probability (0..1) for an eval - drives the evaluation bar. */
export function whiteWinFraction(cp: number | null, mate: number | null): number {
  return evalToWinPercent(cp, mate) / 100;
}

/**
 * Human-readable evaluation from White's perspective, chess.com style:
 * "+1.3", "-0.8", "M3" (White mates), "-M2" (Black mates), "0.0" when unknown.
 */
export function formatEval(cp: number | null, mate: number | null): string {
  if (mate != null) return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  if (cp == null) return '0.0';
  const pawns = cp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

// Base thresholds for the six "quality" tiers, by how much win% the move lost.
const CLASSIFICATION_THRESHOLDS: Array<{ maxDrop: number; label: MoveClassification }> = [
  { maxDrop: 0.5, label: 'best' },
  { maxDrop: 2, label: 'excellent' },
  { maxDrop: 5, label: 'good' },
  { maxDrop: 10, label: 'inaccuracy' },
  { maxDrop: 20, label: 'mistake' },
  { maxDrop: Infinity, label: 'blunder' },
];

export function classifyMove(
  moverColor: 'white' | 'black',
  cpBefore: number | null,
  mateBefore: number | null,
  cpAfter: number | null,
  mateAfter: number | null
): { classification: MoveClassification; winPercentDrop: number } {
  const winBefore = evalToWinPercent(cpBefore, mateBefore);
  const winAfter = evalToWinPercent(cpAfter, mateAfter);

  // Both percentages are "White's win %" - flip to "mover's win %" so a drop
  // always means the move hurt the person who just played it.
  const moverWinBefore = moverColor === 'white' ? winBefore : 100 - winBefore;
  const moverWinAfter = moverColor === 'white' ? winAfter : 100 - winAfter;

  const drop = Math.max(0, moverWinBefore - moverWinAfter);
  const match = CLASSIFICATION_THRESHOLDS.find((t) => drop <= t.maxDrop)!;
  return { classification: match.label, winPercentDrop: drop };
}

export interface DetailedClassificationInput {
  moverColor: 'white' | 'black';
  cpBefore: number | null;
  mateBefore: number | null;
  cpAfter: number | null;
  mateAfter: number | null;
  /** UCI of the move actually played. */
  playedUci: string | null;
  /** UCI of the engine's best move in the position before this move. */
  bestUci: string | null;
  /**
   * Material (in pawns) the mover gave up around this move - measured as the
   * drop in the mover's material balance once the opponent has replied.
   * Positive means a sacrifice; <= 0 means they didn't lose material.
   */
  sacrifice: number;
  /** Whether this move is still following the opening book. */
  isBook: boolean;
  /** Second-best line's score before the move (MultiPV 2), White's perspective. */
  secondCp?: number | null;
  secondMate?: number | null;
  /** How many legal moves the mover had. 1 means the move was forced. */
  legalMoveCount?: number;
}

/**
 * How much better the best move must be than the second-best (in win%) before
 * we call finding it "Great" - i.e. it was effectively the only good move.
 */
const GREAT_ONLY_MOVE_GAP = 10;

/**
 * Full classification. Starts from the six quality tiers (by win% lost), then
 * layers on the "special" labels, in precedence order:
 *
 *  - forced:    the mover had exactly one legal move, so the move says nothing
 *               about their play - never penalise it, even if the eval fell.
 *  - book:      the move is known opening theory (see lib/openingBook.ts).
 *  - brilliant: a top move that sacrifices real material (>= an exchange) while
 *               keeping the position sound, from a position that wasn't already
 *               completely winning.
 *  - great:     the player found the best move when it was effectively the ONLY
 *               good move - the second-best line (MultiPV 2) is at least
 *               GREAT_ONLY_MOVE_GAP win% worse.
 *
 * This is our own transparent scheme driven by engine evaluations; it is not
 * and does not claim to be chess.com's proprietary algorithm. Where MultiPV
 * data is unavailable, "great" simply never fires (we do not guess).
 */
export function classifyMoveDetailed(input: DetailedClassificationInput): {
  classification: MoveClassification;
  winPercentDrop: number;
} {
  const {
    moverColor,
    cpBefore,
    mateBefore,
    cpAfter,
    mateAfter,
    playedUci,
    bestUci,
    sacrifice,
    isBook,
    secondCp,
    secondMate,
    legalMoveCount,
  } = input;
  const base = classifyMove(moverColor, cpBefore, mateBefore, cpAfter, mateAfter);

  // A move you had no choice about is neither good nor bad.
  if (legalMoveCount === 1) return { classification: 'forced', winPercentDrop: 0 };

  if (isBook) return { classification: 'book', winPercentDrop: base.winPercentDrop };

  const toMoverWin = (cp: number | null, mate: number | null) => {
    const w = evalToWinPercent(cp, mate);
    return moverColor === 'white' ? w : 100 - w;
  };
  const moverWinBefore = toMoverWin(cpBefore, mateBefore);
  const moverWinAfter = toMoverWin(cpAfter, mateAfter);

  const playedBest = !!playedUci && !!bestUci && playedUci === bestUci;
  const topTier = base.classification === 'best' || base.classification === 'excellent';

  // Brilliant: a strong move that sacrifices >= an exchange yet keeps the mover
  // at least equal, and wasn't played from an already-crushing position.
  if (topTier && sacrifice >= 1.5 && moverWinAfter >= 48 && moverWinBefore <= 88) {
    return { classification: 'brilliant', winPercentDrop: base.winPercentDrop };
  }

  // Great: the only good move. Requires real second-line data - the gap between
  // best and second-best must be big enough that everything else throws away
  // a meaningful chunk of the position.
  const hasSecond = secondCp != null || secondMate != null;
  if (playedBest && base.classification === 'best' && hasSecond && sacrifice < 1.5) {
    const moverWinSecond = toMoverWin(secondCp ?? null, secondMate ?? null);
    if (moverWinBefore - moverWinSecond >= GREAT_ONLY_MOVE_GAP) {
      return { classification: 'great', winPercentDrop: base.winPercentDrop };
    }
  }

  return base;
}

/**
 * Aggregate accuracy score (0-100) for one side across a full game, using
 * the same exponential mapping Lichess uses to turn average win% loss into
 * a single "accuracy" number.
 */
export function calculateAccuracy(winPercentDrops: number[]): number {
  if (!winPercentDrops.length) return 100;
  const avgDrop = winPercentDrops.reduce((a, b) => a + b, 0) / winPercentDrops.length;
  const accuracy = 103.1668 * Math.exp(-0.04354 * avgDrop) - 3.1669;
  return Math.max(0, Math.min(100, Math.round(accuracy * 10) / 10));
}
