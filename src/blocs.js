// Règles du mini-jeu « Blocs en folie » (aucun affichage ici).

export const COLS = 9;
export const ROWS = 16;
export const LINES_PER_LEVEL = 8;
const LINE_POINTS = [0, 100, 300, 500, 800];

export const PIECES = [
  { color: "#F2716B", cells: [[1, 1, 1, 1]] },
  { color: "#F5A742", cells: [[1, 1, 1]] },
  { color: "#F7D154", cells: [[1, 1], [1, 1]] },
  { color: "#7CC36A", cells: [[1, 0], [1, 1]] },
  { color: "#4FB7A8", cells: [[0, 1, 0], [1, 1, 1]] },
  { color: "#5AA3E8", cells: [[0, 1, 1], [1, 1, 0]] },
  { color: "#7C82E6", cells: [[1, 1, 0], [0, 1, 1]] },
  { color: "#B57BD9", cells: [[1, 0, 0], [1, 1, 1]] },
  { color: "#EE86B4", cells: [[0, 0, 1], [1, 1, 1]] },
];
export const BOMB = { color: "#3B4248", cells: [[1]], bomb: true };

const emptyRow = () => Array(COLS).fill(null);

function draw(g) {
  g.count += 1;
  if (g.count % 13 === 0) return BOMB;
  if (!g.bag.length) {
    g.bag = PIECES.slice();
    for (let i = g.bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [g.bag[i], g.bag[j]] = [g.bag[j], g.bag[i]];
    }
  }
  return g.bag.pop();
}

export function createGame() {
  const g = { board: Array.from({ length: ROWS }, emptyRow), bag: [], count: 0, piece: null, next: null, score: 0, lines: 0, level: 1, combo: 0, best: 0, over: false };
  g.next = draw(g);
  spawn(g);
  return g;
}

export function fits(g, cells, x, y) {
  return cells.every((row, r) => row.every((v, c) => !v || (x + c >= 0 && x + c < COLS && y + r >= 0 && y + r < ROWS && !g.board[y + r][x + c])));
}

export function spawn(g) {
  const def = g.next;
  g.next = draw(g);
  g.piece = { def, cells: def.cells, x: Math.floor((COLS - def.cells[0].length) / 2), y: 0 };
  if (!fits(g, g.piece.cells, g.piece.x, g.piece.y)) g.over = true;
}

export function move(g, dx, dy) {
  const p = g.piece;
  if (!p || !fits(g, p.cells, p.x + dx, p.y + dy)) return false;
  p.x += dx;
  p.y += dy;
  return true;
}

export function rotate(g) {
  const p = g.piece;
  if (!p || p.def.bomb) return false;
  const h = p.cells.length;
  const w = p.cells[0].length;
  const cells = Array.from({ length: w }, (_, r) => Array.from({ length: h }, (_, c) => p.cells[h - 1 - c][r]));
  const cx = Math.floor((w - h) / 2);
  for (const dy of [0, -1, -2]) {
    for (const dx of [0, -1, 1, -2, 2]) {
      if (fits(g, cells, p.x + cx + dx, p.y + dy)) {
        Object.assign(p, { cells, x: p.x + cx + dx, y: p.y + dy });
        return true;
      }
    }
  }
  return false;
}

export function dropDistance(g) {
  let d = 0;
  while (fits(g, g.piece.cells, g.piece.x, g.piece.y + d + 1)) d += 1;
  return d;
}

// Pose la pièce. Renvoie ce qui s'est passé pour que l'affichage puisse l'animer.
export function lock(g) {
  const p = g.piece;
  const placed = [];
  const blown = [];
  g.piece = null;
  if (p.def.bomb) {
    for (let y = p.y - 1; y <= p.y + 1; y++) {
      for (let x = p.x - 1; x <= p.x + 1; x++) {
        if (g.board[y] && g.board[y][x]) {
          blown.push({ x, y, color: g.board[y][x].color });
          g.board[y][x] = null;
        }
      }
    }
    g.score += blown.length * 20 * g.level;
  } else {
    p.cells.forEach((row, r) =>
      row.forEach((v, c) => {
        if (!v) return;
        const cell = { color: p.def.color, off: 0, squash: 1, seed: Math.random() };
        g.board[p.y + r][p.x + c] = cell;
        placed.push(cell);
      })
    );
  }
  const rows = g.board.map((row, y) => (row.every(Boolean) ? y : -1)).filter((y) => y >= 0);
  let points = 0;
  const before = g.level;
  if (rows.length) {
    g.combo += 1;
    points = LINE_POINTS[rows.length] * g.level + (g.combo - 1) * 50 * g.level;
    g.score += points;
    g.lines += rows.length;
    g.best = Math.max(g.best, rows.length);
    g.level = 1 + Math.floor(g.lines / LINES_PER_LEVEL);
  } else if (!p.def.bomb) {
    g.combo = 0;
  }
  return { bomb: p.def.bomb ? { x: p.x, y: p.y } : null, blown, placed, rows, points, combo: g.combo, levelUp: g.level > before };
}

export function collapse(g, rows) {
  const kept = [];
  g.board.forEach((row, y) => {
    if (rows.includes(y)) return;
    const fall = rows.filter((r) => r > y).length;
    row.forEach((cell) => cell && (cell.off -= fall));
    kept.push(row);
  });
  while (kept.length < ROWS) kept.unshift(emptyRow());
  g.board = kept;
}

export const fallDelay = (level) => Math.max(90, 850 * Math.pow(0.84, level - 1));
export const stackHeight = (g) => {
  const top = g.board.findIndex((row) => row.some(Boolean));
  return top < 0 ? 0 : ROWS - top;
};
