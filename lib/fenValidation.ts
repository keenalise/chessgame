import { validateFen } from 'chess.js';
import { parseFEN } from './chessEngine';
import type { GameState } from './chessTypes';

/**
 * FEN validation for untrusted input (the ?fen= query parameter and the
 * workspace's FEN box).
 *
 * This project's own parseFEN is deliberately permissive - it was written for
 * known-good puzzle FENs and will throw or produce nonsense pieces on
 * malformed input. chess.js is already a dependency and is the reliable
 * validator, so we gate on it first and only then hand the string to our own
 * engine (the same split the puzzle loader uses).
 */
export type FenValidation = { ok: true; state: GameState; fen: string } | { ok: false; reason: string };

export function validatePositionFen(input: string): FenValidation {
  const fen = (input ?? '').trim();
  if (!fen) return { ok: false, reason: 'Enter a FEN position.' };

  const result = validateFen(fen);
  if (!result.ok) {
    // chess.js messages are already user-readable, e.g. "Invalid FEN: missing white king".
    return { ok: false, reason: result.error ?? 'Invalid FEN.' };
  }

  try {
    return { ok: true, state: parseFEN(fen), fen };
  } catch {
    return { ok: false, reason: 'This position could not be loaded.' };
  }
}
