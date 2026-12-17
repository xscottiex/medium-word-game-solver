#!/usr/bin/env python3
"""Solve 5x5 letter box (Boggle-style: 8-way adjacent, no reuse)."""
import argparse
import sys

DEFAULT_BOARD = [
    list("ERHRO"),
    list("SRNDS"),
    list("WLINI"),
    list("JOERR"),
    list("SACTL"),
]

def load_words(path="/usr/share/dict/words", min_len=4):
    # Only keep entries that were lowercase in the source file.
    # This drops abbreviations like DNHR / NDIS.
    words = set()
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            raw = line.strip()
            if len(raw) >= min_len and raw.isalpha() and raw == raw.lower():
                words.add(raw.upper())
    return words

def build_trie(words):
    root = {}
    for w in words:
        node = root
        for ch in w:
            node = node.setdefault(ch, {})
        node["$"] = True
    return root

def step_tile(node, tile):
    cur = node
    for ch in tile:
        if ch not in cur:
            return None
        cur = cur[ch]
    return cur

def solve(board, trie, min_len=4):
    R, C = len(board), len(board[0])
    found = set()
    dirs = [(-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)]

    sys.setrecursionlimit(10000)
    def dfs(r, c, node, prefix, visited):
        tile = board[r][c]
        nxt = step_tile(node, tile)
        if nxt is None:
            return
        node = nxt
        prefix = prefix + tile
        if "$" in node and len(prefix) >= min_len:
            found.add(prefix)
        visited.add((r,c))
        for dr, dc in dirs:
            nr, nc = r+dr, c+dc
            if 0 <= nr < R and 0 <= nc < C and (nr,nc) not in visited:
                dfs(nr, nc, node, prefix, visited)
        visited.remove((r,c))

    for r in range(R):
        for c in range(C):
            dfs(r, c, trie, "", set())
    return found

def solve_board(board, dict_path="/usr/share/dict/words", min_len=4):
    words = load_words(dict_path, min_len)
    trie = build_trie(words)
    found = solve(board, trie, min_len)
    return sorted(found, key=lambda w: (-len(w), w))

def tiles_from_string(s):
    # QU is 1 tile, not 2. O N E R QU = 5 tiles.
    u = "".join(ch for ch in s.upper() if "A" <= ch <= "Z")
    tiles = []
    i = 0
    while i < len(u):
        if u[i] == "Q" and i + 1 < len(u) and u[i+1] == "U":
            tiles.append("QU"); i += 2
        else:
            tiles.append(u[i]); i += 1
    return tiles

def parse_grid(s):
    # Accept "ERHRO,SRNDS,WLINI,JOERR,SACTL" or "ONERQU,LUUCF,..." (QU = 1 tile)
    tiles = tiles_from_string(s)
    if len(tiles) != 25:
        raise ValueError(f"need 25 tiles (QU counts as 1), got {len(tiles)} from {s!r}")
    return [tiles[i*5:(i+1)*5] for i in range(5)]

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--grid", default=None,
        help='5 rows, e.g. "ERHRO,SRNDS,WLINI,JOERR,SACTL"')
    ap.add_argument("--dict", default="/usr/share/dict/words")
    ap.add_argument("--min-len", type=int, default=4)
    args = ap.parse_args()

    board = parse_grid(args.grid) if args.grid else DEFAULT_BOARD
    for row in board:
        print(" ".join(row), file=sys.stderr)
    for w in solve_board(board, args.dict, args.min_len):
        print(w)
