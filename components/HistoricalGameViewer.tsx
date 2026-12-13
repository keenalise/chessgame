'use client';

import { useEffect, useMemo, useState } from 'react';
import { loadHistoricalGame, type HistoricalGame, type HistoricalGameResult } from '@/lib/historicalGame';
import styles from './HistoricalGameViewer.module.css';

interface HistoricalGameViewerProps {
  gameId: string;
  /** The position the user is studying - the game is lined up to this. */
  targetFen: string;
  /** Shows a position from the historical game on the main board. */
  onShowFen: (fen: string) => void;
  /** Restores the user's own preparation position and closes the viewer. */
  onClose: () => void;
}

/**
 * Replays one master game from the position being studied.
 *
 * The user's preparation position is never modified: this only asks the page
 * to *display* historical positions, and closing restores what they had.
 */
export default function HistoricalGameViewer({ gameId, targetFen, onShowFen, onClose }: HistoricalGameViewerProps) {
  const [result, setResult] = useState<HistoricalGameResult | null>(null);
  const [ply, setPly] = useState(0);

  useEffect(() => {
    let active = true;
    setResult(null);
    loadHistoricalGame(gameId, targetFen).then((r) => {
      if (!active) return;
      setResult(r);
      if (r.status === 'ok') setPly(r.game.matchIndex);
    });
    return () => {
      active = false;
    };
  }, [gameId, targetFen]);

  const game: HistoricalGame | null = result?.status === 'ok' ? result.game : null;

  // Drive the main board whenever the viewer's position changes.
  useEffect(() => {
    if (game) onShowFen(game.fens[ply]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, ply]);

  const continuation = useMemo(() => {
    if (!game) return [];
    return game.san.slice(game.matchIndex).map((san, i) => ({ san, ply: game.matchIndex + i + 1 }));
  }, [game]);

  const metaLine = game
    ? [game.event, game.date?.replace(/\./g, '-'), game.round ? `round ${game.round}` : null]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <section className={styles.panel}>
      <header className={styles.head}>
        <h3>Historical game</h3>
        <button className={styles.close} onClick={onClose} title="Return to your position">
          &times;
        </button>
      </header>

      {!result && <div className={styles.state}>Loading game…</div>}
      {result?.status === 'not-found' && (
        <div className={styles.state}>That game could not be downloaded from the explorer.</div>
      )}
      {result?.status === 'no-match' && (
        <div className={styles.state}>
          This game doesn&apos;t reach the position you&apos;re studying.
          <span className={styles.sub}>Nothing is shown rather than guessing a position.</span>
        </div>
      )}
      {result?.status === 'error' && <div className={styles.state}>{result.message}</div>}

      {game && (
        <>
          <div className={styles.players}>
            <strong>{game.white}</strong>
            {game.whiteElo ? ` (${game.whiteElo})` : ''} – <strong>{game.black}</strong>
            {game.blackElo ? ` (${game.blackElo})` : ''}
            <span className={styles.result}>{game.result}</span>
          </div>
          {metaLine && <div className={styles.meta}>{metaLine}</div>}

          <div className={styles.navRow}>
            <button
              className={styles.navBtn}
              onClick={() => setPly(game.matchIndex)}
              disabled={ply === game.matchIndex}
              title="Back to the studied position"
            >
              ⤺ position
            </button>
            <button className={styles.navBtn} onClick={() => setPly((p) => Math.max(0, p - 1))} disabled={ply === 0}>
              ◀
            </button>
            <button
              className={styles.navBtn}
              onClick={() => setPly((p) => Math.min(game.fens.length - 1, p + 1))}
              disabled={ply >= game.fens.length - 1}
            >
              ▶
            </button>
            <button
              className={styles.navBtn}
              onClick={() => setPly(game.fens.length - 1)}
              disabled={ply >= game.fens.length - 1}
            >
              ⏭
            </button>
          </div>

          <div className={styles.sectionTitle}>
            Continuation from this position ({continuation.length} {continuation.length === 1 ? 'move' : 'moves'})
          </div>
          <div className={styles.moves}>
            {continuation.length === 0 && (
              <span className={styles.sub}>The game ended at this position.</span>
            )}
            {continuation.map(({ san, ply: p }) => (
              <button
                key={p}
                className={`${styles.move} ${ply === p ? styles.moveActive : ''}`}
                onClick={() => setPly(p)}
              >
                {p % 2 === 1 ? `${Math.ceil(p / 2)}.` : ''}
                {san}
              </button>
            ))}
          </div>

          <button className={styles.backBtn} onClick={onClose}>
            Return to my position
          </button>
        </>
      )}
    </section>
  );
}
