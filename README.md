# Good Words Helper

A small helper for the 5x5 letter box game at <https://medium.com/games/good-words>.

It reads the board from the page, finds words in the box, and types (or taps) them for you. The main way to use it is a Chrome side panel extension that stays open next to the game.

## Features

- Reads the 25 tiles from your open game tab. No screenshots or OCR needed.
- Handles `QU` as one tile with two letters.
- Uses a real-word list (filtered against the local hunspell en_US dictionary), so it does not suggest made-up words.
- Two input modes: type into the box, or tap tiles one by one.
- 3 second head start so you can click the game box before it starts.
- Pause and resume mid-run. Stop clears everything.
- Slow, human-ish pace: 1 to 5 seconds between words (default 2.5s).
- Side panel stays pinned to the right of the tab.
- Auto mode: watches for a new board, plays it, and tracks when the round ends.
- Scoreboard: rounds, best run, last run, accept rate, round history.
- Rivals list: reads the leaderboard from the page and shows where your best run would rank.
- Remembers words the game rejects and skips them next time.

## Install the extension

1. Open `chrome://extensions` in Chrome or any Chromium browser.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked**.
4. Pick the `extension/` folder from this repo.
5. Open <https://medium.com/games/good-words>.
6. Click the extension icon. The side panel opens on the right.

If the panel does not open from the icon, click the puzzle piece in the toolbar, find **Good Words Helper**, and pin it.

## Use it

1. **Read** pulls the board from the page. If it only sees 24 tiles, a `QU` tile may have been missed, or the board is partly scrolled off screen. Scroll it fully into view and hit Read again, or type the grid by hand in the box below the board, like:
   `ONERQU,LUUCF,SLOII,EGPEI,CHSTE`
   (`QU` counts as one tile.)
2. **Solve** finds every word in the box. Leave **Words** blank to play them all, or enter a number to cap it.
3. Pick **Type** or **Tap tiles**.
4. **Start (3s)** begins a countdown. Click the game's type box during the 3, 2, 1, then let it go.
5. **Pause** holds between words. **Resume** continues. **Stop** ends the run.
6. **Auto rounds: ON** keeps watching. When a new board appears it reads, solves and plays it. It also logs when a round ends, and updates the stats and history.
7. **Rivals** refreshes the leaderboard from the page. **reset** clears your local stats.

Settings on the panel:

- **Words**: blank means all found words.
- **Gap ms**: time between words. Minimum 1000, maximum 5000. Default 2500.
- **Type / Tap tiles**: how words are entered.

## What it stores

The extension uses `chrome.storage.local` for three things:

- your running stats and round history,
- a short list of words the game rejected,
- the last typed word for the live log.

Nothing leaves your browser. There are no accounts, no servers, no analytics, and no API keys. The source has no secrets or personal data.

## How it works

- `manifest.json` sets up a Manifest V3 extension with a side panel and a content script on `medium.com/games/good-words`.
- `content.js` runs in the game tab. It finds the letter tiles, scores input boxes, types or taps, sends Enter and clicks nearby submit buttons, reads the timer and leaderboard text, and tracks pause/stop.
- `solver.js` does the word search: 8-way neighbours, no square reused, 4+ letters, with paths saved for tap mode.
- `words.js` is the word list, 4 to 8 letters, filtered to real words from the local hunspell `en_US` dictionary.
- `panel.html` / `panel.js` are the pinned side panel: buttons, dashboard, rivals, history, and a collapsible log.
- `background.js` opens the side panel when you click the extension icon.
- `popup.html` is a tiny fallback that just opens the side panel.

## Command line tools

These are older helpers. The extension is the recommended path.

### `solver.py`

Finds words for a board you type in.

```sh
python3 solver.py --grid "ONERQU,LUUCF,SLOII,EGPEI,CHSTE"
```

`QU` counts as one tile. A board of `ERHRO,SRNDS,WLINI,JOERR,SACTL` gives 291 words including `INDIRECT`.

### `shot_grid.py`

Takes a screenshot region with `grim` + `slurp` on Wayland and splits it into 25 crops for reading by eye. Useful if you want to type the board by hand.

```sh
python3 shot_grid.py
```

### `play_goodwords.py`

Older Playwright driver. It launches a fresh browser and tries to read and type. The side panel extension replaced this because it uses the tab you already have open and keeps you logged in.

```sh
python3 play_goodwords.py --grid "ERHRO,SRNDS,WLINI,JOERR,SACTL" --dry-run
```

## Troubleshooting

- **"Can't reach the page"**: reload the Medium game tab, then try again. The content script only loads after a reload if the extension was installed later.
- **Wrong box selected**: click the game's text box during the 3 second countdown. The extension locks the focused box.
- **Words are denied**: the game has its own dictionary. Denied words are remembered and skipped next time. Send a short log line if you want the list trimmed further.
- **Rivals list empty**: scroll the leaderboard into view so the page renders it, then hit Rivals.
- **Auto misses a new round**: leave the game tab open and active. Auto checks every few seconds for the board and timer text.
- **`QU` missing on read**: scroll so the full 5x5 is visible, hit Read again, or enter the grid by hand.

## Notes

- This is a personal helper for a browser game. Check the site's rules before using automation, and use it at your own pace.
- Defaults are intentionally slow so the game can keep up. Raising the speed risks dropped keys.
- The word list is built from the system dictionary at `/usr/share/dict/words` and the local hunspell `en_US` dictionary. No new packages are needed to run the solver.
