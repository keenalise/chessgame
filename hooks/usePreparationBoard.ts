'use client';

import { useCallback, useMemo, useState } from 'react';
import type { GameState, MoveRecord, PieceKind, Pos } from '@/lib/chessTypes';
import { applyMove, generateFEN, getLegalDestinations, isMoveLegal } from '@/lib/chessEngine';

interface Entry {
  state: GameState;
  move: MoveRecord | null;
}

/**
 * A board rooted at an ARBITRARY position (not the initial one), used by the
 * preparation workspace to explore continuations.
 *
 * Deliberately separate from useChessGame: there is no opponent, no result
 * detection and no persistence here, and keeping it apart means the
 * preparation route cannot regress live gameplay.
 */
export function usePreparationBoard(rootState: GameState) {
  const [history, setHistory] = useState<Entry[]>(() => [{ state: rootState, move: null }]);
  const [cursor, setCursor] = useState(0);
  const [selected, setSelected] = useState<Pos | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Pos; to: Pos } | null>(null);

  const state = history[cursor].state;
  const fen = useMemo(() => generateFEN(state), [state]);
  const moves = useMemo(() => history.slice(1).map((e) => e.move as MoveRecord), [history]);
  const states = useMemo(() => history.map((e) => e.state), [history]);
  const atRoot = cursor === 0;
  const atTip = cursor === history.length - 1;

  const legalDestinations = useMemo(
    () => (selected ? getLegalDestinations(state, selected) : []),
    [state, selected]
  );

  /** Replaces the whole line with a new root position. */
  const resetTo = useCallback((next: GameState) => {
    setHistory([{ state: next, move: null }]);
    setCursor(0);
    setSelected(null);
    setPendingPromotion(null);
  }, []);

  const commitMove = useCallback(
    (from: Pos, to: Pos, promotion?: PieceKind) => {
      if (!isMoveLegal(state, from, to)) return false;
      const { state: nextState, move } = applyMove(state, from, to, { promotion });
      setHistory((prev) => [...prev.slice(0, cursor + 1), { state: nextState, move }]);
      setCursor((c) => c + 1);
      setSelected(null);
      setPendingPromotion(null);
      return true;
    },
    [state, cursor]
  );

  /** Plays a move given in UCI (used when clicking an engine or historical move). */
  const playUci = useCallback(
    (uci: string) => {
      if (!uci || uci.length < 4) return false;
      const from = { row: 8 - parseInt(uci[1], 10), col: uci.charCodeAt(0) - 97 };
      const to = { row: 8 - parseInt(uci[3], 10), col: uci.charCodeAt(2) - 97 };
      const promoByLetter: Record<string, PieceKind> = {
        q: 'queen',
        r: 'rook',
        b: 'bishop',
        n: 'knight',
      };
      return commitMove(from, to, promoByLetter[uci[4]]);
    },
    [commitMove]
  );

  const selectSquare = useCallback(
    (pos: Pos) => {
      if (pendingPromotion) return;
      // Browsing an earlier position? Jump to the tip before playing.
      const piece = state.board[pos.row][pos.col];

      if (selected && legalDestinations.some((d) => d.row === pos.row && d.col === pos.col)) {
        const moving = state.board[selected.row][selected.col];
        const isPromotion = moving?.endsWith('pawn') && (pos.row === 0 || pos.row === 7);
        if (isPromotion) {
          setPendingPromotion({ from: selected, to: pos });
          setSelected(null);
          return;
        }
        commitMove(selected, pos);
        return;
      }

      setSelected(piece && piece.startsWith(state.turn) ? pos : null);
    },
    [state, selected, legalDestinations, pendingPromotion, commitMove]
  );

  const resolvePromotion = useCallback(
    (kind: PieceKind) => {
      if (!pendingPromotion) return;
      commitMove(pendingPromotion.from, pendingPromotion.to, kind);
    },
    [pendingPromotion, commitMove]
  );

  const cancelPromotion = useCallback(() => setPendingPromotion(null), []);
  const back = useCallback(() => setCursor((c) => Math.max(0, c - 1)), []);
  const forward = useCallback(() => setCursor((c) => Math.min(history.length - 1, c + 1)), [history.length]);
  const toRoot = useCallback(() => setCursor(0), []);
  const toTip = useCallback(() => setCursor(history.length - 1), [history.length]);
  const goToIndex = useCallback(
    (i: number) => setCursor(Math.max(0, Math.min(history.length - 1, i))),
    [history.length]
  );
  /** Discards the explored line, returning to the position the user started from. */
  const clearLine = useCallback(() => {
    setHistory((prev) => [prev[0]]);
    setCursor(0);
    setSelected(null);
  }, []);

  return {
    state,
    fen,
    states,
    moves,
    cursor,
    atRoot,
    atTip,
    selected,
    legalDestinations,
    pendingPromotion,
    selectSquare,
    playUci,
    resolvePromotion,
    cancelPromotion,
    back,
    forward,
    toRoot,
    toTip,
    goToIndex,
    clearLine,
    resetTo,
  };
}
