// Runs in your open Medium tab. Stays logged in.
let stopTyping = true;
let paused = false;
let lastTileGrid = null; // 5x5 of elements
let lastBoard = null;
let lockedBox = null;
let lastSeenBox = null;

// track what the user actually clicks, so we type where they clicked
// and not into Medium search or some other box
document.addEventListener("focusin", (e) => {
  const t = e.target;
  if (!t) return;
  const tag = (t.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA") lastSeenBox = t;
  else if (t.getAttribute && (t.getAttribute("contenteditable") === "true" || t.getAttribute("role") === "textbox")) lastSeenBox = t;
});

function describeEl(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return {
    tag: el.tagName,
    type: el.getAttribute ? (el.getAttribute("type") || "") : "",
    id: el.id || "",
    cls: ((el.className || "").toString()).slice(0, 80),
    placeholder: (el.getAttribute && el.getAttribute("placeholder")) || "",
    value: ((el.value !== undefined ? el.value : el.textContent) || "").slice(0, 40),
    rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
  };
}

function readBoard() {
  const cands = [];
  // check every leaf element. Tiles are 1 letter, except QU which is 1 box with 2 letters.
  const els = document.querySelectorAll("*");
  for (const el of els) {
    if (el.childElementCount > 0) continue;
    const raw = el.textContent || "";
    const t = raw.trim().toUpperCase();
    let tile = null;
    if (/^[A-Z]$/.test(t)) tile = t;
    else if (t === "QU") tile = "QU";
    else continue;
    const r = el.getBoundingClientRect();
    if (r.width < 5 || r.height < 5 || r.width > 350 || r.height > 350) continue;
    if (r.top < -50 || r.left < -50) continue;
    // skip invisible
    const style = window.getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none") continue;
    if (style.opacity === "0") continue;
    cands.push({ ch: tile, x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, el });
  }
  const dbg = cands.map(d => ({ ch: d.ch, x: Math.round(d.x), y: Math.round(d.y), w: Math.round(d.w) }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  if (cands.length < 25) return { board: null, count: cands.length, debug: dbg };
  cands.sort((a, b) => a.y - b.y);
  let list = cands;
  if (list.length > 40) {
    const ws = list.map(d => d.w).sort((a, b) => a - b);
    const med = ws[Math.floor(ws.length / 2)];
    const filtered = list.filter(d => Math.abs(d.w - med) < med * 0.8);
    if (filtered.length >= 25) list = filtered;
  }
  if (list.length < 25) return { board: null, count: cands.length, debug: dbg };
  let best = null, bestScore = 1e9;
  for (let i = 0; i <= list.length - 25; i++) {
    const win = list.slice(i, i + 25);
    const ys = win[win.length - 1].y - win[0].y;
    const xs = Math.max(...win.map(d => d.x)) - Math.min(...win.map(d => d.x));
    const score = Math.abs(ys - xs) + ys * 0.05;
    if (score < bestScore) { bestScore = score; best = win; }
  }
  list = best;
  const board = [];
  const grid = [];
  for (let r = 0; r < 5; r++) {
    const row = list.slice(r * 5, r * 5 + 5).sort((a, b) => a.x - b.x);
    board.push(row.map(d => d.ch));
    grid.push(row.map(d => d.el));
  }
  lastTileGrid = grid;
  lastBoard = board;
  return { board, count: cands.length, debug: dbg };
}

function describeInput() {
  const sels = [
    'input[type="text"]', 'input:not([type])', 'input',
    '[role="textbox"]', 'textarea', '[contenteditable="true"]',
    '[placeholder*="tap" i]', '[placeholder*="type" i]'
  ];
  const out = [];
  for (const s of sels) {
    const nodes = document.querySelectorAll(s);
    for (const el of nodes) {
      if (el.offsetParent === null && el !== document.activeElement) continue;
      out.push({
        tag: el.tagName,
        type: el.getAttribute("type") || "",
        id: el.id || "",
        cls: (el.className || "").toString().slice(0, 120),
        placeholder: el.getAttribute("placeholder") || "",
        value: (el.value || "").slice(0, 40),
        text: (el.innerText || "").slice(0, 80),
        rect: (() => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })()
      });
      if (out.length >= 6) break;
    }
    if (out.length >= 6) break;
  }
  // buttons that might submit
  const btns = [];
  for (const b of document.querySelectorAll("button")) {
    const t = (b.innerText || "").trim().slice(0, 30);
    if (/submit|enter|go|play|check|✓|done/i.test(t) && t.length < 30) {
      const r = b.getBoundingClientRect();
      btns.push({ text: t, x: Math.round(r.x), y: Math.round(r.y) });
    }
  }
  return { inputs: out, submitBtns: btns.slice(0, 8) };
}

function scoreInput(el) {
  const r = el.getBoundingClientRect();
  const ph = ((el.getAttribute && el.getAttribute("placeholder")) || "").toLowerCase();
  const type = ((el.getAttribute && el.getAttribute("type")) || "").toLowerCase();
  if (type === "hidden" || type === "submit" || type === "checkbox" || type === "radio") return -1000;
  if (r.width < 20 || r.height < 10) return -1000;
  let s = 0;
  if (/tap|type|letters|word|guess/.test(ph)) s += 50;
  const midY = r.y + r.height / 2;
  // game box sits low on the page, search sits top
  if (midY > window.innerHeight * 0.45) s += 20;
  else s -= 20;
  if (r.width > 200) s += 5;
  if (el === document.activeElement) s += 15;
  if (el === lastSeenBox) s += 15;
  if (el === lockedBox) s += 100;
  return s;
}

function findInput() {
  // locked box wins if still on page
  if (lockedBox && document.contains(lockedBox) && lockedBox.offsetParent !== null) return lockedBox;
  const all = [...document.querySelectorAll('input, textarea, [role="textbox"], [contenteditable="true"]')]
    .filter(el => el.offsetParent !== null);
  if (!all.length) return null;
  all.sort((a, b) => scoreInput(b) - scoreInput(a));
  return all[0];
}

function lockTarget() {
  // called right after the 3s countdown, when user has clicked the game box
  const cand = (document.activeElement && document.activeElement.tagName &&
    /INPUT|TEXTAREA/.test(document.activeElement.tagName)) ? document.activeElement
    : lastSeenBox && document.contains(lastSeenBox) ? lastSeenBox
    : findInput();
  if (cand) {
    lockedBox = cand;
    // flash it so user sees which box we locked
    const prev = cand.style.outline;
    cand.style.outline = "3px solid #0a0";
    setTimeout(() => { try { cand.style.outline = prev; } catch (e) {} }, 900);
  }
  return { box: describeEl(cand), locked: !!cand };
}

function getTargetBox() {
  // type wherever the browser is: active element wins
  const a = document.activeElement;
  if (a) {
    const tag = (a.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA") return a;
    if (a.getAttribute && (a.getAttribute("contenteditable") === "true" || a.getAttribute("role") === "textbox")) return a;
  }
  if (lockedBox && document.contains(lockedBox) && lockedBox.offsetParent !== null) return lockedBox;
  if (lastSeenBox && document.contains(lastSeenBox) && lastSeenBox.offsetParent !== null) return lastSeenBox;
  return findInput();
}

function findSubmitBtn() {
  for (const b of document.querySelectorAll("button")) {
    const t = (b.innerText || "").trim();
    if (/^(submit|enter|go)$/i.test(t)) return b;
  }
  return null;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitIfPaused() {
  while (paused && !stopTyping) await sleep(500);
}

function setReactValue(el, text) {
  // works for React controlled inputs
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  setter.call(el, text);
  el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function pressEnter(el) {
  // synthetic Enter that React still hears: patch keyCode/which, send to box + doc
  const targets = [el];
  try { if (document.activeElement && document.activeElement !== el) targets.push(document.activeElement); } catch (e) {}
  try { targets.push(document.body); } catch (e) {}
  try { targets.push(document); } catch (e) {}
  let sent = 0;
  for (const t of targets) {
    for (const type of ["keydown", "keypress", "keyup"]) {
      try {
        const evt = new KeyboardEvent(type, { key: "Enter", code: "Enter", bubbles: true, cancelable: true, composed: true });
        try { Object.defineProperty(evt, "keyCode", { value: 13 }); } catch (e) {}
        try { Object.defineProperty(evt, "which", { value: 13 }); } catch (e) {}
        try { Object.defineProperty(evt, "charCode", { value: 13 }); } catch (e) {}
        t.dispatchEvent(evt);
        sent++;
      } catch (e) {}
    }
  }
  return sent;
}

function clickNearbySubmit(box) {
  // game often has no text button - look for form submit, then any button close below input
  const clicked = [];
  try {
    const form = box.closest("form");
    if (form) {
      const btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.click(); clicked.push("form-submit"); }
      try {
        if (form.requestSubmit) form.requestSubmit();
        else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        clicked.push("form-submit-event");
      } catch (e) {}
    }
  } catch (e) {}
  try {
    const br = box.getBoundingClientRect();
    let best = null, bestD = 1e9;
    for (const b of document.querySelectorAll("button")) {
      if (b.offsetParent === null) continue;
      const t = (b.innerText || "").trim();
      if (/^(submit|enter|go|play|check)$/i.test(t)) { b.click(); clicked.push(t || "btn"); }
      const r = b.getBoundingClientRect();
      const dx = r.x - br.x, dy = r.y - br.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < bestD && d < 500 && r.y >= br.y - 50) { bestD = d; best = b; }
    }
    // last resort: click closest button below input (arrow / check icon with no text)
    if (!clicked.length && best) {
      const txt = (best.innerText || "").trim();
      if (txt.length <= 3) { best.click(); clicked.push("nearby:" + (txt || best.getAttribute("aria-label") || "icon")); }
    }
  } catch (e) {}
  const sub = findSubmitBtn();
  if (sub) { try { sub.click(); clicked.push("text-btn"); } catch (e) {} }
  return clicked;
}

async function typeOneWord(word) {
  // simple: type where focus is right now, one word, one Enter
  const box = getTargetBox();
  if (!box) return { ok: false, reason: "no-input" };
  try { box.scrollIntoView({ block: "center" }); } catch (e) {}
  box.focus();
  await sleep(150);

  const lower = word.toLowerCase();
  try {
    if (box.select) box.select();
    if (box.value !== undefined) setReactValue(box, "");
    await sleep(80);
    let inserted = false;
    try { inserted = document.execCommand("insertText", false, lower); } catch (e) {}
    if (!inserted && box.value !== undefined) setReactValue(box, lower);
  } catch (e) {
    try { if (box.value !== undefined) setReactValue(box, lower); } catch (e2) {}
  }
  await sleep(250);

  pressEnter(box);
  const clicked = clickNearbySubmit(box);

  // give game time to accept or reject
  await sleep(800);
  let after = "";
  try { after = (box.value !== undefined ? box.value : box.textContent || "").slice(0, 40); } catch (e) {}
  // if game says not a word, catch it
  let denied = false;
  try {
    const bodyTxt = (document.body.innerText || "").slice(-2000).toLowerCase();
    if (/not (a|in) (word|dictionary)|invalid word|unknown word|try again|not valid/.test(bodyTxt)) {
      // only count if it appeared right after our word - check toast area
      const toasts = [...document.querySelectorAll('[role="alert"],[role="status"')] 
        .map(el => (el.innerText || "").toLowerCase()).join(" ");
      if (/not |invalid|unknown|try again/.test(toasts)) denied = true;
    }
    // strongest signal: box still holds our word (game did not clear it)
    if (after.toLowerCase() === lower) denied = true;
  } catch (e) {}
  if (denied) return { ok: false, reason: "denied", after, clicked };
  return { ok: true, after, clicked };
}

async function tapOneWord(path, gapMs) {
  if (!lastTileGrid) {
    const r = readBoard();
    if (!r.board) return { ok: false, reason: "no-tiles" };
  }
  for (const [r, c] of path) {
    if (stopTyping) return { ok: false, reason: "stopped" };
    await waitIfPaused();
    if (stopTyping) return { ok: false, reason: "stopped" };
    const el = lastTileGrid[r][c];
    el.scrollIntoView({ block: "center" });
    // real mouse sequence - React listens to these, not just click()
    for (const t of ["pointerdown", "mousedown"]) el.dispatchEvent(new PointerEvent(t, { bubbles: true }));
    el.click();
    for (const t of ["pointerup", "mouseup"]) el.dispatchEvent(new PointerEvent(t, { bubbles: true }));
    await sleep(gapMs);
  }
  await sleep(150);
  // submit same as typing
  const clicked = clickNearbySubmit(getTargetBox() || document.body);
  const box = getTargetBox();
  if (box) pressEnter(box);
  return { ok: true, clicked };
}

function readState() {
  let timer = "";
  let timerSec = null;
  let roundOver = false;
  let phase = "unknown";
  try {
    const txt = document.body.innerText || "";
    const m = txt.match(/(\d+):(\d+).*?left in this round/i);
    if (m) {
      timer = m[0].slice(0, 60);
      timerSec = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
      phase = timerSec > 0 ? "playing" : "ended";
      if (timerSec <= 0) roundOver = true;
    }
    if (/round over|time'?s up|times up|game over|round ended|no time left/i.test(txt)) {
      roundOver = true;
      phase = "ended";
    }
    if (/play again|new game|new round|next round|results/i.test(txt)) {
      // results / lobby showing - board likely gone
      if (!timer) phase = "lobby";
      if (/results|play again|next round/i.test(txt)) roundOver = true;
    }
    if (timer && !roundOver) phase = "playing";
  } catch (e) {}
  return { timer, timerSec, roundOver, phase };
}

function readScores() {
  const out = { entries: [], timer: "", own: null, debug: "" };
  try { out.timer = readState().timer; } catch (e) {}
  try {
    const txt = document.body.innerText || "";
    const mOwn = txt.match(/(?:your score|you|score)\s*[:\-]?\s*(\d{1,6})/i);
    if (mOwn) out.own = parseInt(mOwn[1], 10);
  } catch (e) {}
  try {
    // real leaderboard rows look like: "alice 4 words found — 40"
    // only take rows with "words found" so game words (kneecap — 8) are ignored
    const rows = [];
    const els = document.querySelectorAll("table tr, ul li, ol li, [role=listitem], div");
    for (const el of els) {
      if (el.children.length > 3) continue; // leaf-ish rows only
      const t = (el.innerText || "").replace(/\s+/g, " ").trim();
      if (!t || t.length > 90) continue;
      if (!/words?\s+found/i.test(t)) continue;
      // "bob 13 words found — 30" or "1. alice 4 words found 40"
      const m = t.match(/^(?:(\d{1,3})[\.\s]+)?(.+?)\s+(\d{1,4})\s+words?\s+found\s*[\—\-–:]*\s*(\d{1,6})?\s*(pts|points)?$/i);
      if (!m) continue;
      const name = (m[2] || "").trim().replace(/^[\d.\s]+/, "").slice(0, 30);
      if (!name || /tap the letters|left in this round/i.test(name)) continue;
      const words = parseInt(m[3], 10);
      const score = m[4] ? parseInt(m[4], 10) : words;
      if (!name || isNaN(words)) continue;
      rows.push({ rank: m[1] ? parseInt(m[1], 10) : null, name, words, score });
      if (rows.length >= 20) break;
    }
    // de-dupe by name (page repeats rows in hidden copies)
    const seen = new Set();
    const uniq = [];
    for (const r of rows) {
      const k = r.name.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      uniq.push(r);
    }
    uniq.sort((a, b) => b.score - a.score);
    uniq.forEach((r, i) => { if (!r.rank) r.rank = i + 1; });
    out.entries = uniq.slice(0, 12);
    if (!out.entries.length) {
      const hits = (txt.match(/.{0,30}words?\s+found.{0,30}/gi) || []).slice(0, 3);
      out.debug = hits.join(" | ").slice(0, 300);
    }
  } catch (e) {}
  return out;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg.type === "GET_STATE") {
      sendResponse(readState());
    } else if (msg.type === "READ_SCORES") {
      sendResponse(readScores());
    } else if (msg.type === "LOCK_TARGET") {
      sendResponse(lockTarget());
    } else if (msg.type === "READ_BOARD") {
      sendResponse(readBoard());
    } else if (msg.type === "DIAGNOSE") {
      sendResponse(describeInput());
    } else if (msg.type === "SOLVE" && msg.board) {
      const items = solveBoardWithPaths(msg.board, msg.minLen || 4);
      sendResponse({ items, words: items.map(i => i.word) });
    } else if (msg.type === "TYPE_WORDS") {
      stopTyping = false;
      paused = false;
      const log = [];
      let typed = 0;
      let accepted = 0;
      let deniedList = [];
      try {
        const stored = await chrome.storage.local.get(["denied"]);
        if (stored.denied) deniedList = stored.denied;
      } catch (e) {}
      const deniedSet = new Set(deniedList);
      // slow human pace: 1-5s between words
      const baseGap = Math.min(5000, Math.max(1000, msg.delayMs || 2500));
      for (const item of msg.items) {
        if (stopTyping) break;
        await waitIfPaused();
        if (stopTyping) break;
        const word = typeof item === "string" ? item : item.word;
        if (deniedSet.has(word)) continue;
        const path = typeof item === "string" ? null : item.path;
        let res;
        if (msg.mode === "tap" && path) {
          res = await tapOneWord(path, 300);
        } else {
          res = await typeOneWord(word);
        }
        typed++;
        if (res.ok) accepted++;
        else if (res.reason === "denied") {
          deniedSet.add(word);
          try { await chrome.storage.local.set({ denied: [...deniedSet].slice(-200) }); } catch (e) {}
        }
        log.push({ word, ...res });
        try { await chrome.storage.local.set({ lastTyped: { word, n: typed, res } }); } catch (e) {}
        if (stopTyping) break;
        // wait 1-5s before next word so game can keep up (pausable)
        const jitter = Math.floor(Math.random() * 1000);
        const wait = Math.min(5000, baseGap + jitter);
        let waited = 0;
        while (waited < wait && !stopTyping) {
          if (paused) { await waitIfPaused(); }
          else { await sleep(500); waited += 500; }
        }
      }
      const stopped = stopTyping;
      stopTyping = true;
      sendResponse({ ok: true, typed, stopped, log });
    } else if (msg.type === "STOP") {
      stopTyping = true;
      paused = false;
      sendResponse({ ok: true });
    } else if (msg.type === "PAUSE") {
      paused = true;
      sendResponse({ ok: true, paused: true });
    } else if (msg.type === "RESUME") {
      paused = false;
      sendResponse({ ok: true, paused: false });
    } else if (msg.type === "PING") {
      sendResponse({ ok: true });
    }
  })();
  return true;
});
