# KeenChess

KeenChess is a browser-based chess application built with a polished dark UI, full game logic, puzzle modes, authentication, and engine-assisted play. It combines a modern interface with interactive chess features, including standard gameplay, board review, tactical puzzles, and a VS Computer mode.

## Features

- Full chess gameplay with legal move handling, castling, promotion, en passant, undo, redo, and move history
- VS Computer mode with three difficulty levels (Beginner / Intermediate / Advanced)
- Live evaluation bar beside the board, driven by the local Stockfish build
- Game Review with a side-by-side board, evaluation bar, principal variation,
  move classifications, accuracy, opening detection and key moments
- Local game history: finished games are archived and can be re-opened for review
- 8 Queens puzzle with solution browsing
- Knight Tour puzzle with interactive board solving
- Lichess Daily Puzzle integration
- Random Lichess puzzle mode
- Firebase-powered authentication with email/password and Google sign-in
- Responsive, animated, dark-themed interface
- Modular board rendering and reusable UI components

## Tech Stack

- Next.js 14 (App Router) + React 18 + TypeScript
- CSS Modules
- Firebase Authentication (email/password + Google)
- Lichess puzzle / cloud-eval / opening-explorer APIs (public, no key required)
- Stockfish (WASM, bundled in `public/stockfish/`) for local engine analysis

## Project Structure

- `app/page.tsx` - sign-in, registration, and password-reset page
- `app/dashboard/page.tsx` - puzzle and dashboard interface
- `app/play/page.tsx` - main chess gameplay interface
- `lib/firebase.ts` - Firebase initialization and auth helpers
- `lib/chessEngine.ts`, `lib/chessTypes.ts` - core chess logic and types
- `lib/stockfishEngine.ts`, `lib/engineApi.ts` - engine wrappers and cloud eval
- `hooks/` - `useAuth`, `useChessGame`, `useGameReview`, `useLichessPuzzle`
- `components/` - board rendering, puzzles, and reusable UI

## Getting Started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create your local environment file and fill in your Firebase config:

   ```bash
   cp .env.example .env.local
   ```

   Open `.env.local` and set each `NEXT_PUBLIC_FIREBASE_*` value from your
   Firebase project (Firebase Console → Project settings → General → Your apps
   → Web app → "SDK setup and configuration" → Config). Without these values,
   authentication will not work and sign-in shows a configuration error.

3. In the Firebase Console, enable the sign-in methods you want under
   **Authentication → Sign-in method** (Email/Password and Google), and make
   sure your dev domain (`localhost`) is listed under **Authentication →
   Settings → Authorized domains**.

4. Start the dev server:

   ```bash
   npm run dev
   ```

   Then open http://localhost:3000 to sign in or register.

## Main Modes

### Standard Game
Play a full chess match with supported chess rules and move history.

### VS Computer
Enable computer play to challenge the engine and test your strategy.

### Review Mode
Analyze completed games with move classifications, accuracy indicators, and board replay controls.

### Puzzle Mode
Solve interactive puzzles such as:

- 8 Queens
- Knight Tour
- Daily Puzzle
- Random Puzzle

## Authentication

KeenChess includes Firebase authentication with:

- Email and password sign-in
- Google sign-in
- Account registration
- Password reset

## Game Review

Open it from the end-of-game card ("Game Review") or the side panel, or from
**Game History** on the dashboard. It opens in its own window (`/review`).

- **Side-by-side layout:** large board + vertical evaluation bar on the left,
  analysis on the right.
- **Move classifications:** Brilliant, Great, Best, Excellent, Good, Book,
  Forced, Inaccuracy, Mistake, Blunder.
- **Navigation:** click any move, use the nav buttons, or the arrow keys
  (left/right step, up/down jump to start/end).
- **Annotations:** right-drag to draw arrows, right-click to highlight a square
  (shift = red, alt = blue, ctrl = yellow). Annotations are kept per position.
- **Sounds:** Lichess move/capture/check sounds play as you step through.

### How moves are classified

Each position is searched with Stockfish at depth 14 using MultiPV 2. Each
evaluation is converted to a win percentage with the standard logistic curve,
and a move is scored by how much win% the mover gave up:

| Win% lost | Label |
|---|---|
| <= 0.5 | Best |
| <= 2 | Excellent |
| <= 5 | Good |
| <= 10 | Inaccuracy |
| <= 20 | Mistake |
| > 20 | Blunder |

On top of that:

- **Forced** - the mover had exactly one legal move, so it is never scored as a
  mistake and contributes no win% loss.
- **Book** - the move still follows a line in `lib/openingBook.ts`.
- **Brilliant** - a top move that sacrifices at least an exchange while keeping
  the position sound, from a position that was not already winning.
- **Great** - the played move was the engine's best AND the second-best line
  (from MultiPV) is at least 10 win% worse, i.e. it was effectively the only
  good move. Without MultiPV data this label never fires.

**Accuracy** maps the average win% lost per move onto a 0-100 score using the
same exponential formula Lichess uses. It is a defined measure of win
probability preserved - not an official or standardised chess rating, and not
chess.com's proprietary algorithm.

## Chess Preparation

A study workspace at `/preparation`, opened from the **Chess Preparation** card
on the dashboard, or from **Explore Historical Position** on the play board and
in Game Review (which sends whichever position you are currently looking at, in
a new tab, without altering the game).

- Interactive board, FEN input with validation, explored-line navigation.
- **Historical evidence** - opening name/ECO, total master games, continuations
  with frequency and average rating, and example games. Click a game to replay
  it from the studied position and step through its continuation.
- **Engine analysis** - Stockfish candidate moves with evaluation, principal
  variation and depth.

Historical frequency and engine evaluation are shown separately and never
combined: a popular move is not necessarily a strong one.

Data source: the Lichess masters opening explorer
(`explorer.lichess.ovh/masters`). Coverage is a curated set of over-the-board
master games, **not** the complete history of chess - when nothing matches, the
app says there is no match in that database rather than claiming the position
has never occurred. The explorer service is AGPL-3.0; the licence of the
underlying masters database is not stated by the project, so confirm terms with
Lichess before any commercial use.

## Chess bots

Three levels, all playing legal moves from the bundled local Stockfish. The
build is `Stockfish 2019-08-15 64 POPCNT Multi-Variant`, which supports
`Skill Level` and `MultiPV` but **not** `UCI_Elo`/`UCI_LimitStrength` - so the
levels are described by behaviour rather than an Elo claim.

| Level | Skill Level | Time/move | Candidate lines | Selection |
|---|---|---|---|---|
| Beginner | 1 | 200 ms | 3 | 40 / 35 / 25 % |
| Intermediate | 8 | 600 ms | 2 | 78 / 22 % |
| Advanced | 20 | 1400 ms | 1 | always best |

Weaker bots pick a real engine candidate line more often, so they play
understandable moves rather than nonsense. If the local engine cannot start,
the bot falls back to the online lookup in `lib/engineApi.ts`; the UI says so,
because that fallback does not honour the difficulty setting.

## Design Notes

The interface uses a light blue and white, Chess.com-inspired theme with
animated background effects and a clean board presentation. All colours are CSS
custom properties in `app/globals.css`.

## Status

This project is actively designed as a feature-rich chess platform for gameplay, puzzles, and analysis.

