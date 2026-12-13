'use client';

import { useEffect, useRef, useState } from 'react';
import { getStockfishEngine } from '@/lib/stockfishEngine';
import { formatEval, whiteWinFraction } from '@/lib/reviewClassification';
import styles from './LiveEvalBar.module.css';

interface LiveEvalBarProps {
  /** FEN of the position to evaluate. */
  fen: string;
  /**
   * Pause analysis (e.g. while the bot is thinking) so the live bar never
   * competes with the bot for the single shared engine worker.
   */
  paused?: boolean;
  /** Thinking time per update, in ms. Kept short to stay responsive. */
  movetime?: number;
  /**
   * Render these scores instead of searching. Lets a caller that already has
   * an analysis (the preparation workspace) drive the bar without making the
   * engine search the same position twice.
   */
  cp?: number | null;
  mate?: number | null;
  externalLoading?: boolean;
}

type Status = 'idle' | 'thinking' | 'ready' | 'unavailable';

/**
 * Evaluation bar for the live game. Runs a short Stockfish search on the
 * current position, debounced so rapid moves don't queue up work, and shows
 * the score from White's perspective (chess.com-style: White fills from the
 * bottom). Mate scores render as M3 / -M2 rather than a centipawn number.
 */
export default function LiveEvalBar({
  fen,
  paused = false,
  movetime = 300,
  cp: cpProp,
  mate: mateProp,
  externalLoading,
}: LiveEvalBarProps) {
  const driven = cpProp !== undefined || mateProp !== undefined;
  const [cp, setCp] = useState<number | null>(null);
  const [mate, setMate] = useState<number | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  // Guards against a slow result landing after the position already changed.
  const requestId = useRef(0);

  useEffect(() => {
    if (paused || driven) return;
    const id = ++requestId.current;
    setStatus('thinking');

    const timer = setTimeout(async () => {
      try {
        const result = await getStockfishEngine().evaluate(fen, { movetime });
        if (id !== requestId.current) return; // a newer position superseded this
        if (result.cp == null && result.mate == null) {
          setStatus('unavailable');
          return;
        }
        setCp(result.cp);
        setMate(result.mate);
        setStatus('ready');
      } catch {
        if (id === requestId.current) setStatus('unavailable');
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [fen, paused, movetime, driven]);

  const shownCp = driven ? cpProp ?? null : cp;
  const shownMate = driven ? mateProp ?? null : mate;
  const hasScore = shownCp != null || shownMate != null;
  const thinking = driven ? !!externalLoading : status === 'thinking';
  const known = driven ? hasScore : status === 'ready' || status === 'thinking';
  const whiteFrac = known ? whiteWinFraction(shownCp, shownMate) : 0.5;
  const label =
    !driven && status === 'unavailable' ? '—' : hasScore ? formatEval(shownCp, shownMate) : '…';
  const favoursWhite = whiteFrac >= 0.5;

  return (
    <div
      className={styles.bar}
      title={!driven && status === 'unavailable' ? 'Engine unavailable' : `Evaluation ${label} (White's perspective)`}
      aria-label={`Evaluation ${label}`}
    >
      <div className={styles.black} style={{ height: `${(1 - whiteFrac) * 100}%` }} />
      <div className={styles.white} style={{ height: `${whiteFrac * 100}%` }} />
      <span className={`${styles.num} ${favoursWhite ? styles.numWhite : styles.numBlack}`}>{label}</span>
      {thinking && <span className={styles.pulse} aria-hidden />}
    </div>
  );
}
