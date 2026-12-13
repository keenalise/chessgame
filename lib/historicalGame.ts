'use client';

import { Chess } from 'chess.js';
import { fetchMasterGamePgn, positionKey } from './openingExplorer';

/**
 * Loading a master game and lining it up with the position being studied.
 *
 * PGN parsing uses chess.js (the same split the puzzle loader uses): a real
 * historical game can contain every SAN edge case, and the library handles
 * that far better than hand-rolled parsing. Our own engine still owns the
 * board once positions are handed back.
 */

export interface HistoricalGame {
  id: string;
  white: string;
  black: string;
  event: string | null;
  site: string | null;
  date: string | null;
  round: string | null;
  result: string;
  whiteElo: string | null;
  blackElo: string | null;
  /** Every SAN move of the game, in order. */
  san: string[];
  /** FEN after each ply; fens[0] is the start, fens[i] is after san[i-1]. */
  fens: string[];
  /**
   * Index into fens where the game reached the studied position, or -1 when
   * it never did (which we treat as an error rather than guessing).
   */
  matchIndex: number;
}

export type HistoricalGameResult =
  | { status: 'ok'; game: HistoricalGame }
  | { status: 'not-found' }
  | { status: 'no-match' }
  | { status: 'error'; message: string };

function header(chess: Chess, key: string): string | null {
  const value = (chess.header() as Record<string, string>)[key];
  return value && value !== '?' ? value : null;
}

/**
 * Fetches a master game and finds where it reached `targetFen`.
 *
 * Matching uses the same position identity as the explorer lookup (placement,
 * side to move, castling rights, en passant) so transpositions line up and
 * halfmove/fullmove counters are ignored.
 */
export async function loadHistoricalGame(gameId: string, targetFen: string): Promise<HistoricalGameResult> {
  const pgn = await fetchMasterGamePgn(gameId);
  if (!pgn) return { status: 'not-found' };

  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const moves = chess.history({ verbose: true });
    if (!moves.length) return { status: 'error', message: 'That game had no moves.' };

    // Replay from the start, recording a FEN after every ply.
    const replay = new Chess();
    const fens: string[] = [replay.fen()];
    const san: string[] = [];
    for (const move of moves) {
      replay.move(move.san);
      san.push(move.san);
      fens.push(replay.fen());
    }

    const target = positionKey(targetFen);
    const matchIndex = fens.findIndex((f) => positionKey(f) === target);
    if (matchIndex === -1) return { status: 'no-match' };

    return {
      status: 'ok',
      game: {
        id: gameId,
        white: header(chess, 'White') ?? 'White',
        black: header(chess, 'Black') ?? 'Black',
        event: header(chess, 'Event'),
        site: header(chess, 'Site'),
        date: header(chess, 'Date'),
        round: header(chess, 'Round'),
        result: header(chess, 'Result') ?? '*',
        whiteElo: header(chess, 'WhiteElo'),
        blackElo: header(chess, 'BlackElo'),
        san,
        fens,
        matchIndex,
      },
    };
  } catch (err) {
    return { status: 'error', message: (err as Error)?.message || 'Could not read that game.' };
  }
}
