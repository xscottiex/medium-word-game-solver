// Boggle-style solver: 8-way moves, no re-use, 4+ letters.
// WORDS comes from words.js (global const).
function buildTrie(words) {
  const root = {};
  for (const w of words) {
    let node = root;
    for (const ch of w) {
      if (!node[ch]) node[ch] = {};
      node = node[ch];
    }
    node.$ = 1;
  }
  return root;
}

let _trie = null;
function getTrie() {
  if (!_trie) _trie = buildTrie(WORDS);
  return _trie;
}

function stepTile(node, tile) {
  let cur = node;
  for (const ch of tile) {
    if (!cur[ch]) return null;
    cur = cur[ch];
  }
  return cur;
}

function solveBoard(board, minLen = 4) {
  const R = 5, C = 5;
  const trie = getTrie();
  const found = new Set();
  const dirs = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];

  function dfs(r, c, node, prefix, seen) {
    const tile = board[r][c];
    const next = stepTile(node, tile);
    if (!next) return;
    prefix += tile;
    if (next.$ && prefix.length >= minLen) found.add(prefix);
    seen.add(r * 10 + c);
    for (const [dr, dc] of dirs) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= R || nc < 0 || nc >= C) continue;
      if (seen.has(nr * 10 + nc)) continue;
      dfs(nr, nc, next, prefix, seen);
    }
    seen.delete(r * 10 + c);
  }

  for (let r = 0; r < R; r++)
    for (let c = 0; c < C; c++)
      dfs(r, c, trie, "", new Set());

  return [...found].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
}

function solveBoardWithPaths(board, minLen = 4) {
  const R = 5, C = 5;
  const trie = getTrie();
  const best = new Map(); // word -> path
  const dirs = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];

  function dfs(r, c, node, prefix, seen, path) {
    const tile = board[r][c];
    const next = stepTile(node, tile);
    if (!next) return;
    prefix += tile;
    path.push([r, c]);
    seen.add(r * 10 + c);
    if (next.$ && prefix.length >= minLen && !best.has(prefix)) {
      best.set(prefix, path.slice());
    }
    for (const [dr, dc] of dirs) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= R || nc < 0 || nc >= C) continue;
      if (seen.has(nr * 10 + nc)) continue;
      dfs(nr, nc, next, prefix, seen, path);
    }
    seen.delete(r * 10 + c);
    path.pop();
  }

  for (let r = 0; r < R; r++)
    for (let c = 0; c < C; c++)
      dfs(r, c, trie, "", new Set(), []);

  const out = [...best.entries()].map(([word, path]) => ({ word, path }));
  out.sort((a, b) => b.word.length - a.word.length || (a.word < b.word ? -1 : 1));
  return out;
}

function tilesFromString(s) {
  const u = (s || "").toUpperCase().replace(/[^A-Z]/g, "");
  const tiles = [];
  for (let i = 0; i < u.length;) {
    if (u[i] === "Q" && u[i + 1] === "U") { tiles.push("QU"); i += 2; }
    else { tiles.push(u[i]); i += 1; }
  }
  return tiles;
}

function parseGrid(s) {
  const tiles = tilesFromString(s);
  if (tiles.length !== 25) return null;
  const board = [];
  for (let r = 0; r < 5; r++)
    board.push(tiles.slice(r * 5, r * 5 + 5));
  return board;
}
