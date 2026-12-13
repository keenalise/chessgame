/**
 * A compact opening "book" used by the Game Review to tag moves as Book while
 * a game is still following known theory, and to name the opening that was
 * played. It is deliberately small - a handful of mainlines per common first
 * move - not a full ECO database. The moment a game leaves every line below,
 * book tagging stops, which is exactly the behaviour we want.
 *
 * Lines are written in THIS project's own SAN style (see formatNotation in
 * chessEngine.ts): castling is "O-O"/"O-O-O", captures use "x", and there is
 * no move-number prefix and no piece disambiguation (the engine never emits
 * "Nbd2"-style disambiguators, so neither do these lines).
 */
interface BookLine {
  name: string;
  moves: string;
}

const BOOK_LINES: BookLine[] = [
  // --- 1.e4 e5 ---
  { name: 'Italian Game', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6' },
  { name: 'Italian Game, Two Knights', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O' },
  { name: 'Ruy Lopez, Closed', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O' },
  { name: 'Ruy Lopez, Exchange', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O' },
  { name: 'Ruy Lopez, Berlin Defence', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4' },
  { name: "Petrov's Defence", moves: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5' },
  { name: 'Scotch Game', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4' },
  { name: 'Four Knights Game', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4' },
  { name: "Philidor's Defence", moves: 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7' },
  { name: 'Vienna Game', moves: 'e4 e5 Nc3 Nf6 f4 d5' },
  { name: "King's Gambit Accepted", moves: 'e4 e5 f4 exf4 Nf3 g5' },

  // --- 1.e4 c5 (Sicilian) ---
  { name: 'Sicilian Defence, Najdorf', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6' },
  { name: 'Sicilian Defence, Dragon', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6' },
  { name: 'Sicilian Defence, Sveshnikov', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5' },
  { name: 'Sicilian Defence, Accelerated Dragon', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6' },
  { name: 'Sicilian Defence, Taimanov', moves: 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6' },
  { name: 'Sicilian Defence, Rossolimo', moves: 'e4 c5 Nf3 Nc6 Bb5 g6' },
  { name: 'Sicilian Defence, Alapin', moves: 'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6' },
  { name: 'Sicilian Defence, Closed', moves: 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7' },

  // --- 1.e4 e6 (French) ---
  { name: 'French Defence, Classical', moves: 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7' },
  { name: 'French Defence, Winawer', moves: 'e4 e6 d4 d5 Nc3 Bb4' },
  { name: 'French Defence, Tarrasch', moves: 'e4 e6 d4 d5 Nd2 Nf6' },
  { name: 'French Defence, Advance', moves: 'e4 e6 d4 d5 e5 c5 c3 Nc6' },

  // --- 1.e4 c6 (Caro-Kann) ---
  { name: 'Caro-Kann Defence, Classical', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5' },
  { name: 'Caro-Kann Defence, Advance', moves: 'e4 c6 d4 d5 e5 Bf5' },
  { name: 'Caro-Kann Defence, Exchange', moves: 'e4 c6 d4 d5 exd5 cxd5' },

  // --- other 1.e4 ---
  { name: 'Scandinavian Defence', moves: 'e4 d5 exd5 Qxd5 Nc3 Qa5' },
  { name: 'Pirc Defence, Austrian Attack', moves: 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7' },
  { name: 'Modern Defence', moves: 'e4 g6 d4 Bg7 Nc3 d6' },
  { name: "Alekhine's Defence", moves: 'e4 Nf6 e5 Nd5 d4 d6' },

  // --- 1.d4 d5 ---
  { name: "Queen's Gambit Declined", moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7' },
  { name: "Queen's Gambit Declined, Exchange", moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5' },
  { name: "Queen's Gambit Accepted", moves: 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6' },
  { name: 'Slav Defence', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4' },
  { name: 'Semi-Slav Defence', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6' },
  { name: 'London System', moves: 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5' },

  // --- 1.d4 Nf6 ---
  { name: 'Nimzo-Indian Defence', moves: 'd4 Nf6 c4 e6 Nc3 Bb4' },
  { name: "Queen's Indian Defence", moves: 'd4 Nf6 c4 e6 Nf3 b6' },
  { name: 'Bogo-Indian Defence', moves: 'd4 Nf6 c4 e6 Nf3 Bb4' },
  { name: 'Catalan Opening', moves: 'd4 Nf6 c4 e6 g3 d5' },
  { name: "King's Indian Defence", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6' },
  { name: 'Grunfeld Defence', moves: 'd4 Nf6 c4 g6 Nc3 d5' },
  { name: 'Benoni Defence', moves: 'd4 Nf6 c4 c5 d5 e6' },
  { name: 'London System', moves: 'd4 Nf6 Bf4 g6 e3 Bg7' },

  // --- 1.c4 / 1.Nf3 ---
  { name: 'English Opening', moves: 'c4 e5 Nc3 Nf6 Nf3 Nc6' },
  { name: 'English Opening, Symmetrical', moves: 'c4 c5 Nc3 Nc6 g3 g6' },
  { name: 'English Opening, Anglo-Indian', moves: 'c4 Nf6 Nc3 e6 Nf3 d5' },
  { name: 'Reti Opening', moves: 'Nf3 d5 d4 Nf6 c4 e6' },
  { name: "Reti / King's Indian Attack", moves: 'Nf3 Nf6 c4 g6 Nc3 Bg7' },
  { name: 'Reti Opening', moves: 'Nf3 d5 c4 d4' },
];

/** Strips check/mate markers so book matching ignores them. */
function normalize(sans: string[]): string[] {
  return sans.map((s) => s.replace(/[+#]/g, ''));
}

// Every prefix of every line, so a game is "in book" for ply p whenever its
// first p+1 moves exactly begin one of the lines above. Built once at load.
const BOOK_PREFIXES: Set<string> = (() => {
  const set = new Set<string>();
  for (const { moves } of BOOK_LINES) {
    const sans = moves.split(' ');
    for (let i = 0; i < sans.length; i++) set.add(sans.slice(0, i + 1).join(' '));
  }
  return set;
})();

/** Longest book line length (in plies) - games past this are never in book. */
const MAX_BOOK_PLY = Math.max(...BOOK_LINES.map((l) => l.moves.split(' ').length));

/**
 * True if the move at `ply` (0-indexed) is still following book, given the
 * full game's SAN notations in order. A move is book only if every move up to
 * and including it forms the start of a known line.
 */
export function isBookMove(sanNotations: string[], ply: number): boolean {
  if (ply >= MAX_BOOK_PLY) return false;
  return BOOK_PREFIXES.has(normalize(sanNotations).slice(0, ply + 1).join(' '));
}

/**
 * Names the opening by finding the book line(s) the game follows furthest.
 *
 * Only reports a name when the match is unambiguous: at least 3 plies deep AND
 * every line tying for the deepest match carries the same name. "1.e4 e5 Nf3"
 * is shared by the Italian, Ruy Lopez, Scotch and others, so it stays unnamed
 * rather than guessing one of them.
 */
export function identifyOpening(sanNotations: string[]): { name: string; plies: number } | null {
  const game = normalize(sanNotations);
  let bestPlies = 0;
  let names = new Set<string>();

  for (const { name, moves } of BOOK_LINES) {
    const line = moves.split(' ');
    let matched = 0;
    while (matched < line.length && matched < game.length && line[matched] === game[matched]) matched++;
    if (matched === 0) continue;
    if (matched > bestPlies) {
      bestPlies = matched;
      names = new Set([name]);
    } else if (matched === bestPlies) {
      names.add(name);
    }
  }

  if (bestPlies < 3 || names.size !== 1) return null;
  return { name: [...names][0], plies: bestPlies };
}
