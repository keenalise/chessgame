'use client';

import { useEffect, useRef, useState } from 'react';
import { getStockfishEngine, type EngineLine } from '@/lib/stockfishEngine';

export interface PositionAnalysis {
  lines: EngineLine[];
  depth: number;
  loading: boolean;
  /** True when the engine could not produce anything for this position. */
  failed: boolean;
}

/**
 * Runs the bundled Stockfish over a position with MultiPV, debounced so rapid
 * board changes don't queue up work, and discards results that arrive after
 * the position has moved on. One shared analysis feeds both the evaluation bar
 * and the candidate-move list, so we never search the same position twice.
 */
export function usePositionAnalysis(fen: string, multiPv = 3, depth = 16): PositionAnalysis {
  const [analysis, setAnalysis] = useState<PositionAnalysis>({
    lines: [],
    depth: 0,
    loading: true,
    failed: false,
  });
  const token = useRef(0);

  useEffect(() => {
    const id = ++token.current;
    setAnalysis((prev) => ({ ...prev, loading: true, failed: false }));

    const timer = setTimeout(async () => {
      try {
        // Abandon whatever the engine was doing for the previous position.
        getStockfishEngine().cancelAll();
        const result = await getStockfishEngine().evaluate(fen, { depth, multiPv });
        if (id !== token.current) return;
        setAnalysis({
          lines: result.lines,
          depth: result.depth,
          loading: false,
          failed: result.lines.length === 0 && result.bestMove == null,
        });
      } catch {
        if (id === token.current) setAnalysis({ lines: [], depth: 0, loading: false, failed: true });
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [fen, multiPv, depth]);

  return analysis;
}
