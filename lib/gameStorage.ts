'use client';

import type { PieceColor, Pos, PieceKind } from './chessTypes';
import type { BotLevel } from './chessBots';

/**
 * Local game archive.
 *
 * The project has no backend and Firebase is wired up for Auth only (no
 * Firestore), so completed games are stored in localStorage, namespaced per
 * user id. That keeps the smallest footprint consistent with the current
 * architecture; moving this to Firestore later only requires swapping the four
 * functions below (and adding security rules so a user can only read/write
 * their own games).
 *
 * Only the move coordinates are stored - positions are rebuilt by replaying
 * them through the project's own engine, so a saved game can never contain an
 * inconsistent board.
 */

const KEY_PREFIX = 'keenchess:games:';
/** Keep the archive bounded so localStorage can't grow without limit. */
export const MAX_SAVED_GAMES = 30;

export interface SerializedMove {
  from: Pos;
  to: Pos;
  promotion: PieceKind | null;
}

export interface SavedGame {
  id: string;
  /** Epoch ms when the game finished. */
  savedAt: number;
  /** Who won, from the rules' point of view. */
  winner: PieceColor | 'draw';
  /** How it ended: "Checkmate", "Resignation", "Agreement", ... */
  method: string;
  vsComputer: boolean;
  botLevel?: BotLevel;
  /** Which colour the human played (meaningful for vs-computer games). */
  playerColor: PieceColor;
  /** SAN move list, for compact display without replaying. */
  san: string[];
  /** Move coordinates, used to rebuild every position. */
  moves: SerializedMove[];
}

function keyFor(userId: string | null | undefined): string {
  return `${KEY_PREFIX}${userId || 'anon'}`;
}

function readAll(userId: string | null | undefined): SavedGame[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Defensive: drop anything that doesn't look like a game we wrote.
    return parsed.filter(
      (g): g is SavedGame => !!g && typeof g.id === 'string' && Array.isArray(g.moves) && Array.isArray(g.san)
    );
  } catch {
    return [];
  }
}

/** Newest first. */
export function listSavedGames(userId: string | null | undefined): SavedGame[] {
  return readAll(userId).sort((a, b) => b.savedAt - a.savedAt);
}

export function getSavedGame(userId: string | null | undefined, id: string): SavedGame | null {
  return readAll(userId).find((g) => g.id === id) ?? null;
}

/** Saves a finished game and returns its id (null if storage is unavailable). */
export function saveGame(userId: string | null | undefined, game: Omit<SavedGame, 'id' | 'savedAt'>): string | null {
  if (typeof window === 'undefined') return null;
  const id = `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const entry: SavedGame = { ...game, id, savedAt: Date.now() };
  try {
    const next = [entry, ...readAll(userId)].slice(0, MAX_SAVED_GAMES);
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
    return id;
  } catch {
    // Quota exceeded or storage blocked - the game just isn't archived.
    return null;
  }
}

export function deleteSavedGame(userId: string | null | undefined, id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const next = readAll(userId).filter((g) => g.id !== id);
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

/** "Checkmate · 24 moves" style summary line. */
export function describeGame(game: SavedGame): string {
  const moveCount = Math.ceil(game.moves.length / 2);
  return `${game.method} · ${moveCount} move${moveCount === 1 ? '' : 's'}`;
}

export function resultLabel(game: SavedGame): string {
  if (game.winner === 'draw') return '½–½';
  return game.winner === 'white' ? '1–0' : '0–1';
}
