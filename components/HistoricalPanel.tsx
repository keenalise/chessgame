'use client';

import { useEffect, useState } from 'react';
import {
  fetchMastersExplorer,
  isNoMatch,
  EXPLORER_SOURCE_LABEL,
  type ExplorerData,
  type ExplorerResult,
} from '@/lib/openingExplorer';
import styles from './HistoricalPanel.module.css';

interface HistoricalPanelProps {
  fen: string;
  /** Play one of the historical continuations. Omit to make rows read-only. */
  onPlayMove?: (uci: string) => void;
  /** Open a master game for replay (only games with an id are selectable). */
  onOpenGame?: (gameId: string) => void;
}

function resultLabel(winner?: 'white' | 'black' | null): string {
  if (winner === 'white') return '1-0';
  if (winner === 'black') return '0-1';
  return '½-½';
}

/**
 * Historical evidence for the current position, from the masters database.
 * Deliberately shows only what strong players actually played - engine
 * opinions live in a separate panel so frequency is never confused with
 * strength.
 */
export default function HistoricalPanel({ fen, onPlayMove, onOpenGame }: HistoricalPanelProps) {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<ExplorerResult['status']>('ok');
  const [retryAfterMs, setRetryAfterMs] = useState(0);
  const [data, setData] = useState<ExplorerData | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      const result = await fetchMastersExplorer(fen);
      if (!active) return;
      setLoading(false);
      setStatus(result.status);
      setRetryAfterMs(result.status === 'rate-limited' ? result.retryAfterMs : 0);
      setData(result.status === 'ok' ? result.data : null);
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [fen]);

  const total = (data?.white ?? 0) + (data?.draws ?? 0) + (data?.black ?? 0);
  const noMatch = !!data && isNoMatch(data);

  return (
    <section className={styles.panel}>
      <header className={styles.head}>
        <h3>Historical evidence</h3>
        {data?.opening && (
          <span className={styles.opening}>
            <span className={styles.eco}>{data.opening.eco}</span>
            {data.opening.name}
          </span>
        )}
      </header>

      {loading && <div className={styles.state}>Searching the masters database…</div>}

      {!loading && status === 'rate-limited' && (
        <div className={styles.state}>
          Rate limited by the explorer.
          <span className={styles.sub}>Try again in about {Math.max(1, Math.round(retryAfterMs / 1000))}s.</span>
        </div>
      )}
      {!loading && status === 'timeout' && (
        <div className={styles.state}>
          The explorer timed out.<span className={styles.sub}>Engine analysis is unaffected.</span>
        </div>
      )}
      {!loading && status === 'error' && (
        <div className={styles.state}>
          Could not reach the explorer.<span className={styles.sub}>Check your connection.</span>
        </div>
      )}

      {!loading && status === 'ok' && noMatch && (
        <div className={styles.state}>
          No matching games in the {EXPLORER_SOURCE_LABEL}.
          <span className={styles.sub}>
            This does not prove the position has never occurred — the database covers a curated set
            of master games. Engine analysis is shown alongside.
          </span>
        </div>
      )}

      {!loading && status === 'ok' && data && !noMatch && (
        <>
          <div className={styles.totals}>
            <span className={styles.totalGames}>{total.toLocaleString()} games</span>
            <div className={styles.totalBar} title={`White ${data.white} / Draw ${data.draws} / Black ${data.black}`}>
              <div className={styles.barWhite} style={{ width: `${(data.white / total) * 100}%` }} />
              <div className={styles.barDraw} style={{ width: `${(data.draws / total) * 100}%` }} />
              <div className={styles.barBlack} style={{ width: `${(data.black / total) * 100}%` }} />
            </div>
          </div>

          <div className={styles.sectionTitle}>Continuations played</div>
          <ul className={styles.moves}>
            {data.moves.map((m) => {
              const n = m.white + m.draws + m.black;
              const pct = total ? Math.round((n / total) * 100) : 0;
              return (
                <li key={m.uci}>
                  <button
                    className={styles.moveRow}
                    onClick={() => onPlayMove?.(m.uci)}
                    disabled={!onPlayMove}
                    title={onPlayMove ? 'Play this move' : 'Return to your position to play moves'}
                  >
                    <span className={styles.moveSan}>{m.san ?? m.uci}</span>
                    <span className={styles.moveShare}>{pct}%</span>
                    <span className={styles.moveCount}>{n.toLocaleString()}</span>
                    {m.averageRating ? <span className={styles.moveRating}>avg {m.averageRating}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>

          {data.topGames.length > 0 && (
            <>
              <div className={styles.sectionTitle}>Games from this position</div>
              <ul className={styles.games}>
                {data.topGames.map((g, i) => {
                  const body = (
                    <>
                      <span className={styles.players}>
                        {g.white?.name ?? 'White'} ({g.white?.rating ?? '?'}) – {g.black?.name ?? 'Black'} (
                        {g.black?.rating ?? '?'})
                      </span>
                      <span className={styles.gameMeta}>
                        {g.year ?? ''} · {resultLabel(g.winner)}
                        {g.uci ? ` · played ${g.uci}` : ''}
                      </span>
                    </>
                  );
                  return (
                    <li key={g.id ?? i}>
                      {g.id && onOpenGame ? (
                        <button
                          className={`${styles.gameRow} ${styles.gameRowButton}`}
                          onClick={() => onOpenGame(g.id as string)}
                          title="Replay this game from here"
                        >
                          {body}
                        </button>
                      ) : (
                        <div className={styles.gameRow}>{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}

      <footer className={styles.attribution}>Source: {EXPLORER_SOURCE_LABEL}</footer>
    </section>
  );
}
