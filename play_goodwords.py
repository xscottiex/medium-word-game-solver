#!/usr/bin/env python3
"""Play Medium good-words with Playwright + local solver.

Why this way:
- Reads the 25 letters straight from the page text (no photo OCR).
- Solves locally with solver.py.
- Types words into the real game box in your normal browser window.

Needs nothing new: uses playwright + chromium already on this machine,
plus solver.py in the same folder.

Typical use:
  python3 play_goodwords.py --dry-run
  python3 play_goodwords.py --grid "ERHRO,SRNDS,WLINI,JOERR,SACTL" --dry-run
  python3 play_goodwords.py --max-words 30 --delay 0.7

If the page layout changed, run with --dump-tiles to see what we found,
then pass --grid by hand.
"""
import argparse
import re
import sys
import time
from pathlib import Path

from solver import solve_board, parse_grid

URL = "https://medium.com/games/good-words"


def read_board_from_page(page):
    # Heuristic: tiles are single A-Z elements with a box position.
    # Grab every visible single-letter node plus its screen box,
    # then sort top-to-bottom, left-to-right into 5x5.
    data = page.evaluate("""() => {
      const out = [];
      const els = document.querySelectorAll('button, div, span');
      for (const el of els) {
        const t = (el.innerText || '').trim();
        // only leaf-ish single letters (skip containers like "ABC")
        if (!/^[A-Za-z]$/.test(t)) continue;
        const kids = el.querySelectorAll('button, div, span');
        let childLetter = false;
        for (const k of kids) {
          if (/^[A-Za-z]$/.test((k.innerText || '').trim())) { childLetter = true; break; }
        }
        if (childLetter) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 8 || r.height < 8 || r.width > 200 || r.height > 200) continue;
        if (r.top < 0 || r.left < 0) continue;
        out.push({ch: t.toUpperCase(), x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height});
      }
      return out;
    }""")
    if not data:
        return None, data
    # Cluster by Y into 5 rows.
    data.sort(key=lambda d: d["y"])
    # Simple k-split: sort by y, chunk into 5 groups of 5 nearest.
    # Board tiles should be similar size and close together; drop outliers
    # by keeping the densest 25 if we got extra single letters (nav, keys).
    if len(data) < 25:
        return None, data
    # If we have more than 25, keep the 25 with most grid-like size.
    # Tiles in this game are ~same size: filter to median size first.
    if len(data) > 40:
        ws = sorted(d["w"] for d in data)
        med = ws[len(ws)//2]
        data = [d for d in data if abs(d["w"] - med) < med * 0.6]
    if len(data) < 25:
        return None, data
    # Take the largest 5x5 cluster: sort by y, sliding window of 25 with min y-spread
    # that still spans in x. Fallback: just take middle 25.
    data.sort(key=lambda d: d["y"])
    best = None
    best_score = None
    if len(data) >= 25:
        for i in range(len(data) - 25 + 1):
            win = data[i:i+25]
            yspread = win[-1]["y"] - win[0]["y"]
            xspread = max(d["x"] for d in win) - min(d["x"] for d in win)
            # want roughly square spread, not a tall column of stray letters
            score = abs(yspread - xspread) + yspread * 0.05
            if best_score is None or score < best_score:
                best_score = score
                best = win
        data = best
    # Now split 25 sorted-by-y into 5 rows of 5 sorted-by-x.
    rows = []
    for r in range(5):
        row = sorted(data[r*5:(r+1)*5], key=lambda d: d["x"])
        rows.append([d["ch"] for d in row])
    # sanity: all A-Z
    if any(not re.fullmatch(r"[A-Z]", ch) for row in rows for ch in row):
        return None, data
    return rows, data


def find_input(page):
    # The game says "tap the letters, or type" - usually a textbox near bottom.
    for sel in [
        'input[type="text"]',
        'input:not([type])',
        '[role="textbox"]',
        'textarea',
        '[contenteditable="true"]',
    ]:
        try:
            loc = page.locator(sel).first
            if loc.count() > 0 and loc.is_visible():
                return loc
        except Exception:
            continue
    # fallback: textbox role via accessibility
    try:
        loc = page.get_by_role("textbox").first
        if loc.count() > 0:
            return loc
    except Exception:
        pass
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=URL)
    ap.add_argument("--grid", default=None, help='override, e.g. "ERHRO,SRNDS,WLINI,JOERR,SACTL"')
    ap.add_argument("--max-words", type=int, default=40)
    ap.add_argument("--delay", type=float, default=0.7, help="seconds between words")
    ap.add_argument("--dry-run", action="store_true", help="read + solve only, do not type")
    ap.add_argument("--headless", action="store_true")
    ap.add_argument("--dump-tiles", action="store_true")
    ap.add_argument("--wait-login", action="store_true", help="pause for manual login before reading")
    ap.add_argument("--start-delay", type=float, default=3.0, help="seconds to wait at start so you can open / focus the tab")
    ap.add_argument("--dict", default="/usr/share/dict/words")
    ap.add_argument("--min-len", type=int, default=4)
    ap.add_argument("--executable", default=None, help="path to chrome binary (auto-finds cached 1234/1243 if missing)")
    args = ap.parse_args()

    if args.start_delay > 0:
        print(f"Starting in {args.start_delay:g}s - open / focus your tab...")
        time.sleep(args.start_delay)

    if args.grid and args.dry_run:
        # Fast offline path: no browser needed.
        board = parse_grid(args.grid)
        print("Board:")
        for row in board:
            print(" ".join(row))
        words = solve_board(board, args.dict, args.min_len)
        print(f"\n{len(words)} words found, showing top {args.max_words}:")
        for w in words[:args.max_words]:
            print(w)
        return 0

    from playwright.sync_api import sync_playwright

    def find_cached_chrome(headless):
        base = Path.home() / ".cache" / "ms-playwright"
        if not base.exists():
            return None
        if headless:
            # headless shell is the stable headless binary
            cands = sorted(base.glob("chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell"))
            for c in reversed(cands):
                if c.exists():
                    return str(c)
        cands = sorted(base.glob("chromium-*/chrome-linux64/chrome"))
        for c in reversed(cands):
            if c.exists():
                return str(c)
        return None

    def launch_browser(p, headless, exe_override):
        args_list = ["--no-sandbox", "--disable-dev-shm-usage"]
        # 1. explicit path wins
        if exe_override:
            return p.chromium.launch(headless=headless, executable_path=exe_override, args=args_list)
        # 2. default (correct version if installed)
        try:
            return p.chromium.launch(headless=headless, args=args_list)
        except Exception:
            pass
        # 3. any cached 1234/1243 binary
        exe = find_cached_chrome(headless)
        if exe:
            print(f"Using cached browser: {exe}")
            return p.chromium.launch(headless=headless, executable_path=exe, args=args_list)
        raise RuntimeError("no cached browser found")

    with sync_playwright() as p:
        try:
            browser = launch_browser(p, args.headless, args.executable)
        except Exception as e:
            print(f"Could not launch browser: {e}", file=sys.stderr)
            print("", file=sys.stderr)
            print("Your Playwright wants chromium-1243 but cache has chromium-1234.", file=sys.stderr)
            print("Fix with one of these in your normal terminal:", file=sys.stderr)
            print("  playwright install chromium   # downloads ~170MB", file=sys.stderr)
            print(f"  python3 play_goodwords.py --executable {find_cached_chrome(args.headless) or '<path-to-chrome>'} ...", file=sys.stderr)
            return 1
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        page.goto(args.url, wait_until="domcontentloaded")
        page.wait_for_timeout(2500)

        if args.wait_login:
            print("Log in in the opened window, then press Enter here...")
            input()

        board = None
        if args.grid:
            board = parse_grid(args.grid)
        else:
            board, raw = read_board_from_page(page)
            if args.dump_tiles:
                print(f"tile candidates: {len(raw) if raw else 0}", file=sys.stderr)
                for d in (raw or [])[:60]:
                    print(d, file=sys.stderr)
            if board is None:
                page.screenshot(path="board-debug.png")
                print("Could not find 5x5 board. Saved board-debug.png.", file=sys.stderr)
                print("Pass --grid by hand, e.g.:", file=sys.stderr)
                print('  python3 play_goodwords.py --grid "ERHRO,SRNDS,WLINI,JOERR,SACTL" --dry-run', file=sys.stderr)
                browser.close()
                return 1

        print("Board:")
        for row in board:
            print(" ".join(row))
        words = solve_board(board, args.dict, args.min_len)
        print(f"\n{len(words)} words found, showing top {args.max_words}:")
        for w in words[:args.max_words]:
            print(w)

        if args.dry_run:
            browser.close()
            return 0

        box = find_input(page)
        if box is None:
            page.screenshot(path="input-debug.png")
            print("Could not find the type box. Saved input-debug.png.", file=sys.stderr)
            print("Click the game box once, then re-run. Nothing was typed.", file=sys.stderr)
            browser.close()
            return 1

        box.click()
        page.wait_for_timeout(400)
        for i, w in enumerate(words[:args.max_words]):
            # type lower-case; game input is case-insensitive
            box.fill("")
            box.type(w.lower(), delay=30)
            page.wait_for_timeout(120)
            page.keyboard.press("Enter")
            print(f"[{i+1}] {w}")
            time.sleep(args.delay)

        page.screenshot(path="done.png")
        print("Done. Saved done.png. Leave the window open to check score.")
        if not args.headless:
            print("Press Enter to close the browser...")
            input()
        browser.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
