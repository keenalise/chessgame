'use client';

import { useMemo } from 'react';
import type { GameState } from '@/lib/chessTypes';
import { uciLineToSan } from '@/lib/chessEngine';
import { formatEval } from '@/lib/reviewClassification';
import type { PositionAnalysis } from '@/hooks/usePositionAnalysis';
import styles from './EngineAnalysisPanel.module.css';

interface EngineAnalysisPanelProps {
  state: GameState;
  analysis: PositionAnalysis;
  /** Play one of the engine's candidate moves. Omit to make rows read-only. */
  onPlayMove?: (uci: string) => void;
}

/**
 * The engine's view of the current position: candidate moves with their
 * evaluation and principal variation. Kept separate from the historical panel
 * so a popular move is never presented as a strong one, or vice versa.
 */
export default function EngineAnalysisPanel({ state, analysis, onPlayMove }: EngineAnalysisPanelProps) {
  const rows = useMemo(
    () =>
      analysis.lines.map((line) => ({
        line,
        san: uciLineToSan(state, line.pv, 6),
      })),
    [analysis.lines, state]
  );

  return (
    <section className={styles.panel}>
      <header className={styles.head}>
        <h3>Engine analysis</h3>
        <span className={styles.depth}>
          {analysis.loading ? 'thinking…' : analysis.depth ? `depth ${analysis.depth}` : ''}
        </span>
      </header>

      {analysis.failed && (
        <div className={styles.state}>
          The engine could not analyse this position.
          <span className={styles.sub}>It may be finished (checkmate or stalemate).</span>
        </div>
      )}

      {!analysis.failed && rows.length === 0 && (
        <div className={styles.state}>{analysis.loading ? 'Starting Stockfish…' : 'No engine lines.'}</div>
      )}

      {rows.length > 0 && (
        <ol className={styles.lines}>
          {rows.map(({ line, san }, i) => (
            <li key={line.multipv}>
              <button
                className={styles.lineRow}
                onClick={() => line.pv[0] && onPlayMove?.(line.pv[0])}
                title={onPlayMove ? 'Play this move' : 'Return to your position to play moves'}
                disabled={!line.pv[0] || !onPlayMove}
              >
                <span className={`${styles.rank} ${i === 0 ? styles.rankBest : ''}`}>{i + 1}</span>
                <span className={styles.score}>{formatEval(line.cp, line.mate)}</span>
                <span className={styles.pv}>{san.join(' ') || '—'}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      <footer className={styles.note}>
        Evaluations are from White&apos;s perspective. Local Stockfish.
      </footer>
    </section>
  );
}
