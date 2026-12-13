'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { usePreparationBoard } from '@/hooks/usePreparationBoard';
import { usePositionAnalysis } from '@/hooks/usePositionAnalysis';
import { validatePositionFen } from '@/lib/fenValidation';
import { createInitialState, generateFEN } from '@/lib/chessEngine';
import { pieceImageUrl } from '@/lib/chessTypes';
import type { GameState, Piece, PieceKind } from '@/lib/chessTypes';
import { playChessSound } from '@/lib/chessSounds';
import LiveEvalBar from '@/components/LiveEvalBar';
import HistoricalPanel from '@/components/HistoricalPanel';
import HistoricalGameViewer from '@/components/HistoricalGameViewer';
import EngineAnalysisPanel from '@/components/EngineAnalysisPanel';
import styles from './preparation.module.css';

const PROMOTION_CHOICES: PieceKind[] = ['queen', 'knight', 'rook', 'bishop'];
const START_FEN = generateFEN(createInitialState());

/** Reads ?fen= once on mount; invalid input falls back to the start position. */
function useInitialPosition(): { state: GameState; warning: string | null } {
  return useMemo(() => {
    if (typeof window === 'undefined') return { state: createInitialState(), warning: null };
    const raw = new URLSearchParams(window.location.search).get('fen');
    if (!raw) return { state: createInitialState(), warning: null };
    const result = validatePositionFen(raw);
    if (!result.ok) {
      return { state: createInitialState(), warning: `Ignored the position in the link — ${result.reason}` };
    }
    return { state: result.state, warning: null };
  }, []);
}

export default function PreparationPage() {
  const router = useRouter();
  const { loading } = useAuth({ requireAuth: true });
  const initial = useInitialPosition();
  const board = usePreparationBoard(initial.state);

  const [fenInput, setFenInput] = useState('');
  const [fenError, setFenError] = useState<string | null>(null);
  const [linkWarning, setLinkWarning] = useState<string | null>(initial.warning);

  // While a historical game is open we display ITS position; the user's own
  // board state is left untouched underneath and restored on close.
  const [viewerGameId, setViewerGameId] = useState<string | null>(null);
  const [viewerFen, setViewerFen] = useState<string | null>(null);
  const viewing = viewerGameId !== null;

  const viewerState = useMemo(() => {
    if (!viewerFen) return null;
    const v = validatePositionFen(viewerFen);
    return v.ok ? v.state : null;
  }, [viewerFen]);

  // Everything downstream (board, eval bar, engine, explorer) follows this.
  const shownState = viewerState ?? board.state;
  const shownFen = viewerState ? viewerFen! : board.fen;

  // One shared analysis drives both the eval bar and the candidate list.
  const analysis = usePositionAnalysis(shownFen, 3, 16);
  const best = analysis.lines[0];

  function closeViewer() {
    setViewerGameId(null);
    setViewerFen(null);
  }

  useEffect(() => {
    document.title = 'Chess Preparation — KeenChess';
  }, []);

  // Keep the FEN box in step with the board unless the user is mid-edit.
  const [fenDirty, setFenDirty] = useState(false);
  useEffect(() => {
    if (!fenDirty) setFenInput(shownFen);
  }, [shownFen, fenDirty]);

  function loadFen(raw: string) {
    const result = validatePositionFen(raw);
    if (!result.ok) {
      setFenError(result.reason);
      return;
    }
    setFenError(null);
    setFenDirty(false);
    setLinkWarning(null);
    closeViewer();
    board.resetTo(result.state);
  }

  function playUci(uci: string) {
    // Playing a move always acts on the user's own line, never the replay.
    closeViewer();
    if (board.playUci(uci)) playChessSound('move');
  }

  if (loading) return <div className={styles.loadingScreen}>Loading…</div>;

  const moveRows: { n: number; white?: string; whiteIdx: number; black?: string; blackIdx: number }[] = [];
  for (let i = 0; i < board.moves.length; i += 2) {
    moveRows.push({
      n: i / 2 + 1,
      white: board.moves[i]?.notation,
      whiteIdx: i + 1,
      black: board.moves[i + 1]?.notation,
      blackIdx: i + 2,
    });
  }

  const lastMove = board.cursor > 0 ? board.moves[board.cursor - 1] : null;

  return (
    <div className={styles.container}>
      <header className={styles.topBar}>
        <button className={styles.brand} onClick={() => router.push('/dashboard')}>
          Keen<span>Chess</span>
        </button>
        <span className={styles.pageTitle}>Chess Preparation</span>
        <button className={styles.ghostBtn} onClick={() => router.push('/dashboard')}>
          Home
        </button>
      </header>

      {linkWarning && <div className={styles.warning}>{linkWarning}</div>}

      <div className={styles.main}>
        <div className={styles.boardColumn}>
          <div className={styles.boardRow}>
            <LiveEvalBar
              fen={shownFen}
              cp={best?.cp ?? null}
              mate={best?.mate ?? null}
              externalLoading={analysis.loading}
            />
            <div className={styles.boardWrap}>
              <div className={styles.board}>
                {shownState.board.map((row, r) =>
                  row.map((piece, c) => {
                    const isDark = (r + c) % 2 === 1;
                    const isSelected = !viewing && board.selected?.row === r && board.selected?.col === c;
                    const isLegal = !viewing && board.legalDestinations.some((d) => d.row === r && d.col === c);
                    const isLast =
                      !viewing &&
                      lastMove &&
                      ((lastMove.from.row === r && lastMove.from.col === c) ||
                        (lastMove.to.row === r && lastMove.to.col === c));
                    return (
                      <div
                        key={`${r}-${c}`}
                        className={[
                          styles.square,
                          isDark ? styles.dark : styles.light,
                          isSelected ? styles.selected : '',
                          isLast ? styles.lastMove : '',
                        ].join(' ')}
                        onClick={() => !viewing && board.selectSquare({ row: r, col: c })}
                      >
                        {c === 0 && <span className={styles.rankLabel}>{8 - r}</span>}
                        {r === 7 && <span className={styles.fileLabel}>{String.fromCharCode(97 + c)}</span>}
                        {isLegal && <div className={piece ? styles.captureHint : styles.moveHint} />}
                        {piece && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={pieceImageUrl(piece as Piece)}
                            alt={piece}
                            className={styles.pieceImg}
                            draggable={false}
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {board.pendingPromotion && (
                <div className={styles.promotionOverlay} onClick={board.cancelPromotion}>
                  <div className={styles.promotionModal} onClick={(e) => e.stopPropagation()}>
                    {PROMOTION_CHOICES.map((kind) => (
                      <button
                        key={kind}
                        className={styles.promotionChoice}
                        onClick={() => board.resolvePromotion(kind)}
                        title={kind}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pieceImageUrl(`${board.state.turn}_${kind}` as Piece)}
                          alt={kind}
                          draggable={false}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className={styles.navRow}>
            <button className={styles.navBtn} onClick={board.toRoot} disabled={board.atRoot}>
              ⏮
            </button>
            <button className={styles.navBtn} onClick={board.back} disabled={board.atRoot}>
              ◀
            </button>
            <button className={styles.navBtn} onClick={board.forward} disabled={board.atTip}>
              ▶
            </button>
            <button className={styles.navBtn} onClick={board.toTip} disabled={board.atTip}>
              ⏭
            </button>
            <button
              className={styles.clearBtn}
              onClick={board.clearLine}
              disabled={board.moves.length === 0}
              title="Discard the moves you've explored and return to the starting position"
            >
              Clear line
            </button>
          </div>

          <div className={styles.fenBox}>
            <label className={styles.fenLabel} htmlFor="prep-fen">
              Position (FEN)
            </label>
            <div className={styles.fenRow}>
              <input
                id="prep-fen"
                className={styles.fenInput}
                value={fenInput}
                spellCheck={false}
                onChange={(e) => {
                  setFenInput(e.target.value);
                  setFenDirty(true);
                  setFenError(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && loadFen(fenInput)}
              />
              <button className={styles.fenBtn} onClick={() => loadFen(fenInput)}>
                Load
              </button>
              <button
                className={styles.fenBtn}
                onClick={() => loadFen(START_FEN)}
                title="Reset to the initial chess position"
              >
                Start
              </button>
            </div>
            {fenError && <span className={styles.fenError}>{fenError}</span>}
          </div>

          {moveRows.length > 0 && (
            <div className={styles.lineBox}>
              <div className={styles.lineTitle}>Your line</div>
              <div className={styles.lineMoves}>
                {moveRows.map((row) => (
                  <div key={row.n} className={styles.lineRow}>
                    <span className={styles.lineNum}>{row.n}.</span>
                    <button
                      className={`${styles.linePly} ${board.cursor === row.whiteIdx ? styles.linePlyActive : ''}`}
                      onClick={() => board.goToIndex(row.whiteIdx)}
                    >
                      {row.white}
                    </button>
                    {row.black ? (
                      <button
                        className={`${styles.linePly} ${board.cursor === row.blackIdx ? styles.linePlyActive : ''}`}
                        onClick={() => board.goToIndex(row.blackIdx)}
                      >
                        {row.black}
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <aside className={styles.sideColumn}>
          {viewing && viewerGameId && (
            <HistoricalGameViewer
              gameId={viewerGameId}
              targetFen={board.fen}
              onShowFen={setViewerFen}
              onClose={closeViewer}
            />
          )}
          <HistoricalPanel
            fen={shownFen}
            onPlayMove={viewing ? undefined : playUci}
            onOpenGame={(id) => {
              setViewerGameId(id);
              setViewerFen(null);
            }}
          />
          <EngineAnalysisPanel
            state={shownState}
            analysis={analysis}
            onPlayMove={viewing ? undefined : playUci}
          />
        </aside>
      </div>
    </div>
  );
}
