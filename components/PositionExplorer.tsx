'use client';

import { useEffect, useRef, useState } from 'react';
import {
  fetchMastersExplorer,
  isNoMatch,
  positionKey,
  EXPLORER_SOURCE_LABEL,
  type ExplorerData,
  type ExplorerResult,
} from '@/lib/openingExplorer';
import { getStockfishEngine } from '@/lib/stockfishEngine';
import { parseFEN, uciLineToSan } from '@/lib/chessEngine';
import { formatEval } from '@/lib/reviewClassification';
import styles from './PositionExplorer.module.css';

/** Local-engine view of the position (our bundled Stockfish, not cloud eval). */
interface EngineMove {
  san: string | null;
  cp: number | null;
  mate: number | null;
  depth: number;
}

const ENGINE_DEPTH = 14;

function resultLabel(winner?: 'white' | 'black' | null): string {
  if (winner === 'white') return '1-0';
  if (winner === 'black') return '0-1';
  return '\u00bd-\u00bd';
}

/** Runs the bundled Stockfish on the position and renders its pick as SAN. */
async function analyseLocally(fen: string): Promise<EngineMove | null> {
  try {
    const result = await getStockfishEngine().evaluate(fen, { depth: ENGINE_DEPTH });
    if (!result.bestMove && result.cp == null && result.mate == null) return null;
    let san: string | null = null;
    try {
      san = uciLineToSan(parseFEN(fen), result.pv.length ? result.pv : [result.bestMove ?? ''], 1)[0] ?? null;
    } catch {
      san = result.bestMove ?? null;
    }
    return { san: san ?? result.bestMove, cp: result.cp, mate: result.mate, depth: result.depth };
  } catch {
    return null;
  }
}

interface PositionExplorerProps {
  fen: string;
  onClose?: () => void;
}

// Explorer responses are cached inside lib/openingExplorer; this caches the
// local engine's verdict per position so reopening the panel is instant.
const evalCache = new Map<string, EngineMove | null>();

export default function PositionExplorer({ fen, onClose }: PositionExplorerProps) {
  // Collapsed by default - it's an optional study aid, not a core control, and
  // we only hit the network once the user actually opens it.
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<ExplorerResult['status'] | null>(null);
  const [retryAfterMs, setRetryAfterMs] = useState(0);
  const [data, setData] = useState<ExplorerData | null>(null);
  const [engineMove, setEngineMove] = useState<EngineMove | null>(null);
  const requestToken = useRef(0);

  useEffect(() => {
    if (!fen || !open) return;
    const key = positionKey(fen);
    const myToken = ++requestToken.current;

    const timer = setTimeout(async () => {
      setLoading(true);

      // Historical lookup and engine analysis are independent sources - one
      // failing must never suppress the other.
      const [explorerResult, engineResult] = await Promise.all([
        fetchMastersExplorer(fen),
        evalCache.has(key) ? Promise.resolve(evalCache.get(key) ?? null) : analyseLocally(fen),
      ]);
      evalCache.set(key, engineResult);

      if (myToken !== requestToken.current) return; // stale response, a newer FEN came in

      setLoading(false);
      setStatus(explorerResult.status);
      setRetryAfterMs(explorerResult.status === 'rate-limited' ? explorerResult.retryAfterMs : 0);
      setData(explorerResult.status === 'ok' ? explorerResult.data : null);
      setEngineMove(engineResult);
    }, 300);

    return () => clearTimeout(timer);
  }, [fen, open]);

  const totalGames = (data?.white ?? 0) + (data?.draws ?? 0) + (data?.black ?? 0);
  const hasMoves = !!data?.moves?.length;
  const noMatch = !loading && !!data && isNoMatch(data);

  // Collapsed: just a small pill in the corner.
  if (!open) {
    return (
      <button
        type="button"
        className={styles.collapsedToggle}
        onClick={() => setOpen(true)}
        title="Opening explorer: master games & engine preference for this position"
      >
        🔍 Explorer
      </button>
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>Opening Explorer</span>
        <button
          type="button"
          className={styles.close}
          onClick={() => {
            setOpen(false);
            onClose?.();
          }}
          title="Hide panel"
        >
          &times;
        </button>
      </div>

      <div className={styles.body}>
        <p className={styles.hint}>Master-game stats &amp; the engine&apos;s pick for the current position.</p>

        {!loading && status === 'ok' && data?.opening && (
          <div className={styles.openingTag}>
            <span className={styles.openingEco}>{data.opening.eco}</span>
            {data.opening.name}
          </div>
        )}

        {loading && <div className={styles.loading}>Looking up position…</div>}

        {!loading && status === 'rate-limited' && (
          <div className={styles.empty}>
            The explorer is rate-limiting requests.
            <br />
            <span className={styles.emptySub}>
              Try again in about {Math.max(1, Math.round(retryAfterMs / 1000))}s.
            </span>
          </div>
        )}

        {!loading && status === 'timeout' && (
          <div className={styles.empty}>
            The explorer took too long to respond.
            <br />
            <span className={styles.emptySub}>Engine analysis below is unaffected.</span>
          </div>
        )}

        {!loading && status === 'error' && (
          <div className={styles.empty}>
            Could not reach the opening explorer.
            <br />
            <span className={styles.emptySub}>Check your connection and try again.</span>
          </div>
        )}

        {!loading && noMatch && (
          <div className={styles.empty}>
            No matching games in the {EXPLORER_SOURCE_LABEL}.
            <br />
            <span className={styles.emptySub}>
              That doesn&apos;t mean the position has never occurred — this database covers a
              curated set of master games.
            </span>
          </div>
        )}

        {!loading && engineMove?.san && (
          <div className={styles.section}>
            <div className={styles.sectionTitle}>Engine analysis (Stockfish)</div>
            <div className={styles.engineMove}>
              <span className={styles.moveTag}>{engineMove.san}</span>
              <span className={styles.eval}>
                {formatEval(engineMove.cp, engineMove.mate)}
                {engineMove.depth ? ` · depth ${engineMove.depth}` : ''}
              </span>
            </div>
          </div>
        )}

        {!loading && status === 'ok' && data && (hasMoves || totalGames > 0) && (
          <>
            {hasMoves && (
              <div className={styles.section}>
                <div className={styles.sectionTitle}>Master continuations ({totalGames} games)</div>
                <div className={styles.movesList}>
                  {data.moves!.slice(0, 8).map((m) => {
                    const total = (m.white || 0) + (m.draws || 0) + (m.black || 0);
                    const whitePct = total ? Math.round((m.white / total) * 100) : 0;
                    const drawPct = total ? Math.round((m.draws / total) * 100) : 0;
                    const blackPct = Math.max(0, 100 - whitePct - drawPct);
                    return (
                      <div key={m.uci} className={styles.moveRow}>
                        <span className={styles.moveName}>{m.san || m.uci}</span>
                        <span className={styles.moveCount}>{total} games</span>
                        <div
                          className={styles.bar}
                          title={`White ${whitePct}% / Draw ${drawPct}% / Black ${blackPct}%`}
                        >
                          <div className={styles.barWhite} style={{ width: `${whitePct}%` }} />
                          <div className={styles.barDraw} style={{ width: `${drawPct}%` }} />
                          <div className={styles.barBlack} style={{ width: `${blackPct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!!data.topGames?.length && (
              <div className={styles.section}>
                <div className={styles.sectionTitle}>Games from this position</div>
                <div className={styles.gamesList}>
                  {data.topGames.map((g, i) => {
                    const year = g.year ?? (g.month ? g.month.split('-')[0] : '');
                    return (
                      <div key={i} className={styles.gameRow}>
                        <div className={styles.gamePlayers}>
                          {g.white?.name || 'White'} ({g.white?.rating ?? '?'}) – {g.black?.name || 'Black'} (
                          {g.black?.rating ?? '?'})
                        </div>
                        <div className={styles.gameMeta}>
                          {year ? `${year} · ` : ''}
                          {resultLabel(g.winner)}
                          {g.uci ? ` · played ${g.uci}` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        <div className={styles.attribution}>
          Historical data: {EXPLORER_SOURCE_LABEL} · engine: local Stockfish
        </div>
      </div>
    </div>
  );
}
