// Side panel: stays open at the right, logs while typing.
let items = []; // {word, path}
let board = null;

const $ = id => document.getElementById(id);
const logBox = () => $("log");
let logCount = 0;

function status(t) { $("status").textContent = t; }
function log(line, cls) {
  logCount++;
  const d = document.createElement("div");
  if (cls) d.className = cls;
  const time = new Date().toLocaleTimeString();
  const text = `[${time}] ${line}`;
  d.textContent = text;
  logBox().appendChild(d);
  // keep it light: last 200 lines only
  while (logBox().children.length > 200) logBox().removeChild(logBox().firstChild);
  logBox().scrollTop = logBox().scrollHeight;
  const s = $("logSummary");
  if (s) s.textContent = `✦ Log (${logCount}) — ${line.slice(0, 90)} — tap to fold`;
}

let dash = { rounds: 0, best: 0, totalAccepted: 0, totalTyped: 0, history: [] };
async function loadDash() {
  try {
    const s = await chrome.storage.local.get(["dash"]);
    if (s.dash) dash = { ...dash, ...s.dash };
  } catch (e) {}
  if (!Array.isArray(dash.history)) dash.history = [];
  renderDash(0);
  renderHistory();
}
function renderHistory() {
  const box = $("history");
  if (!box) return;
  const h = (dash.history || []).slice(-6).reverse();
  if (!h.length) { box.innerHTML = `<div class="hint" style="margin:0">No rounds yet. Turn Auto on.</div>`; return; }
  box.innerHTML = "";
  for (const r of h) {
    const d = document.createElement("div");
    d.className = "rrow";
    const when = r.end ? `${r.start} → ${r.end}` : `${r.start} → …`;
    const score = r.accepted != null ? `${r.accepted} ok` : "…";
    d.textContent = `R${r.round} ${score} · ${r.durSec != null ? r.durSec + "s" : "…"} · ${when}`;
    d.title = (r.board || "") + (r.timerStart ? ` · ${r.timerStart}` : "");
    box.appendChild(d);
  }
}
function renderDash(last) {
  const r = $("sRound"), b = $("sBest"), l = $("sLast"), rt = $("sRate");
  if (r) r.textContent = dash.rounds;
  if (b) b.textContent = dash.best;
  if (l) l.textContent = last;
  if (rt) rt.textContent = dash.totalTyped ? Math.round(dash.totalAccepted / dash.totalTyped * 100) + "%" : "–";
}
async function saveDash() {
  try { await chrome.storage.local.set({ dash }); } catch (e) {}
}
async function refreshRivals() {
  const box = $("rivals");
  const res = await send({ type: "READ_SCORES" });
  if (!res) return;
  if (res.timer) log(`Timer: ${res.timer}`);
  if (!res.entries || !res.entries.length) {
    if (box) box.innerHTML = `<div class="hint" style="margin:0">No rival table seen.${res.debug ? " Page says: " + res.debug.slice(0, 120) : " Scroll the leaderboard into view, then hit Rivals."}</div>`;
    if (res.own != null) log(`Your page score: ${res.own}`);
    return;
  }
  // add you as a row using best, so you see where you stand
  const rows = res.entries.map(e => ({ ...e, you: false }));
  rows.push({ rank: null, name: "you (best)", words: dash.best, score: dash.best, you: true });
  rows.sort((a, b) => b.score - a.score);
  rows.forEach((r, i) => { r.rank = i + 1; });
  box.innerHTML = "";
  for (const r of rows.slice(0, 10)) {
    const d = document.createElement("div");
    d.className = "rrow" + (r.you ? " me" : "");
    const w = r.words != null ? ` ${r.words} words` : "";
    d.textContent = `#${r.rank} ${r.name}${w} — ${r.score}`;
    box.appendChild(d);
  }
  const youRank = rows.findIndex(r => r.you) + 1;
  log(`Rivals: you rank #${youRank} of ${rows.length} (best ${dash.best}).`);
}

async function tab() {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  return t;
}

async function send(msg) {
  const t = await tab();
  if (!t || !t.url || !t.url.includes("medium.com/games/good-words")) {
    status("Open medium.com/games/good-words first.");
    log("Not on the game page.", "bad");
    return null;
  }
  try {
    return await chrome.tabs.sendMessage(t.id, msg);
  } catch (e) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["words.js", "solver.js", "content.js"] });
      await new Promise(r => setTimeout(r, 500));
      return await chrome.tabs.sendMessage(t.id, msg);
    } catch (e2) {
      status("Can't reach the page. Reload the Medium tab once.");
      log("Inject failed, reload the game tab. " + e2, "bad");
      return null;
    }
  }
}

function tilesFromStringLocal(s) {
  const u = (s || "").toUpperCase().replace(/[^A-Z]/g, "");
  const tiles = [];
  for (let i = 0; i < u.length;) {
    if (u[i] === "Q" && u[i + 1] === "U") { tiles.push("QU"); i += 2; }
    else { tiles.push(u[i]); i += 1; }
  }
  return tiles;
}
function parseGridLocal(s) {
  const tiles = tilesFromStringLocal(s);
  if (tiles.length !== 25) return null;
  const b = [];
  for (let r = 0; r < 5; r++) b.push(tiles.slice(r * 5, r * 5 + 5));
  return b;
}

function showBoard(b) {
  board = b;
  $("board").textContent = b.map(r => r.join(" ")).join("\n");
  $("grid").value = b.map(r => r.join("")).join(",");
}

$("read").onclick = async () => {
  status("Reading...");
  const res = await send({ type: "READ_BOARD" });
  if (!res) return;
  if (res.debug && res.debug.length) {
    log(`Seen: ${res.debug.map(d => d.ch).join("") } (${res.count})`);
  }
  if (!res.board) {
    status(`Found ${res.count} letters, need 25.`);
    log(`Read found ${res.count} single letters, need 25. Fix grid by hand.`, "bad");
    if (res.debug && res.debug.length) {
      // show in row order so missing slot is clear
      const line = res.debug.map(d => d.ch).join(" ");
      log(`Order top-bottom: ${line}`);
      log(`Copy this into grid box, add the missing letter: ${res.debug.map(d => d.ch).join("")}`);
      // prefill grid box with what we have so user only adds 1
      $("grid").value = res.debug.map(d => d.ch).join("");
      $("grid").focus();
    }
    log("Tip: scroll so the full 5x5 is on screen, close popups, then Read again.");
    return;
  }
  showBoard(res.board);
  log(`Board read: ${res.board.map(r => r.join("")).join(" ")}`);
  const chk = await send({ type: "DIAGNOSE" });
  if (chk) {
    if (!chk.inputs.length) {
      status("Board ok, but no type box seen.");
      log("No input found. Click the game once, then hit check.", "bad");
    } else {
      const i = chk.inputs[0];
      status("Board ok. Hit Solve.");
      log(`Input: ${i.tag} id=${i.id} placeholder="${i.placeholder}" value="${i.value}"`);
    }
    if (chk.submitBtns && chk.submitBtns.length)
      log(`Submit buttons: ${chk.submitBtns.map(b => b.text).join(", ")}`);
  }
};

$("diag").onclick = async () => {
  const res = await send({ type: "DIAGNOSE" });
  if (!res) return;
  log("--- page check ---");
  if (!res.inputs.length) log("No inputs seen.", "bad");
  for (const i of res.inputs)
    log(`IN ${i.tag} type=${i.type} id=${i.id} ph="${i.placeholder}" val="${i.value}" ${i.rect.w}x${i.rect.h}@${i.rect.x},${i.rect.y}`);
  for (const b of res.submitBtns || [])
    log(`BTN "${b.text}"`);
};

$("solve").onclick = async () => {
  const g = $("grid").value.trim();
  if (g) {
    // QU counts as 1 tile but 2 letters: ONERQU = O N E R QU
    const b = parseGridLocal(g);
    if (!b) { status("Need 25 tiles (QU = 1 tile). Got " + tilesFromStringLocal(g).length + "."); return; }
    showBoard(b);
  }
  if (!board) { status("Read the board first."); return; }
  status("Solving...");
  const res = await send({ type: "SOLVE", board, minLen: 4 });
  if (!res) return;
  const rawMax = ($("maxw").value || "").trim();
  if (rawMax === "" || rawMax === "0") {
    items = res.items; // blank = all, go till it ends
  } else {
    const maxw = Math.max(1, Math.min(1000, parseInt(rawMax, 10) || res.items.length));
    items = res.items.slice(0, maxw);
  }
  status(`${res.items.length} found. Will do all ${items.length}.`);
  log(`${res.items.length} words, top: ${items.slice(0, 8).map(i => i.word).join(", ")}`);
  $("words").textContent = items.map(i => i.word).join("\n");
};

let running = false;
let paused = false;
let auto = false;
let autoRound = 0;
let lastBoardKey = "";

function setPauseUI(on) {
  paused = on;
  const b = $("pause");
  if (b) {
    b.textContent = on ? "▶ Resume" : "⏸ Pause";
    b.classList.toggle("on", on);
  }
}

async function togglePause() {
  if (!running) { status("Nothing running."); return; }
  if (!paused) {
    await send({ type: "PAUSE" });
    setPauseUI(true);
    status("Paused. Hit Resume to go on.");
    log("Paused.");
  } else {
    await send({ type: "RESUME" });
    setPauseUI(false);
    status("Resumed.");
    log("Resumed.");
  }
}

const pauseBtn = $("pause");
if (pauseBtn) pauseBtn.onclick = togglePause;

function boardKey(b) { return b.map(r => r.join("")).join("|"); }
function updateStats(last) {
  dash.rounds = autoRound;
  if (last > dash.best) dash.best = last;
  renderDash(last);
  saveDash();
}

async function doOneRound(board, gap, mode) {
  const res = await send({ type: "SOLVE", board, minLen: 4 });
  if (!res) return { accepted: 0, typed: 0 };
  const rawMax = (($("maxw").value || "").trim());
  let list = res.items;
  if (rawMax !== "" && rawMax !== "0") {
    const maxw = Math.max(1, Math.min(1000, parseInt(rawMax, 10) || res.items.length));
    list = res.items.slice(0, maxw);
  }
  items = list;
  $("words").textContent = items.map(i => i.word).join("\n");
  log(`Round ${autoRound}: ${res.items.length} found, typing ${items.length}.`);
  const r = await send({ type: "TYPE_WORDS", items, delayMs: gap, mode });
  if (!r) return { accepted: 0, typed: 0 };
  const accepted = (r.log || []).filter(e => e.ok).length;
  dash.totalTyped += (r.typed || 0);
  dash.totalAccepted += accepted;
  const denied = (r.log || []).filter(e => e.reason === "denied");
  if (denied.length) log(`Denied (${denied.length}): ${denied.map(e => e.word).join(", ")}`, "bad");
  return { accepted, typed: r.typed || 0, stopped: r.stopped };
}

async function autoLoop() {
  let failStreak = 0;
  let roundActive = false;
  let roundStart = 0;
  let roundBoardKey = "";
  let lastDebugKey = "";
  const fmtDur = ms => Math.round(ms / 1000) + "s";
  const endRound = (why) => {
    if (!roundActive) return null;
    const dur = Date.now() - roundStart;
    roundActive = false;
    const h = (dash.history && dash.history.length ? dash.history[dash.history.length - 1] : null);
    if (h && !h.end) { h.end = new Date().toLocaleTimeString(); h.durSec = Math.round(dur / 1000); h.why = why; }
    saveDash();
    renderHistory();
    log(`■ Round ${autoRound} ended (${why}) after ${fmtDur(dur)}.`, "bad");
    return dur;
  };
  while (auto) {
    try {
      while (paused && auto) {
        status("Auto paused. Hit Resume.");
        await new Promise(r => setTimeout(r, 1000));
      }
      if (!auto) break;
      const gap = Math.min(5000, Math.max(1000, parseInt($("gap").value || "2500", 10)));
      const mode = document.querySelector('input[name="mode"]:checked').value;
      status(roundActive ? `Auto round ${autoRound}: playing...` : "Auto: watching for new board...");
      const [res, st] = await Promise.all([
        send({ type: "READ_BOARD" }),
        send({ type: "GET_STATE" }).catch(() => null)
      ]);
      const timerTxt = st && st.timer ? ` (${st.timer})` : "";
      const roundOverFlag = !!(st && st.roundOver);
      if (res && res.board) {
        failStreak = 0;
        const key = boardKey(res.board);
        if (!roundActive && key !== lastBoardKey) {
          // NEW GAME
          autoRound++;
          lastBoardKey = key;
          roundBoardKey = key;
          roundActive = true;
          roundStart = Date.now();
          showBoard(res.board);
          log(`✦ Round ${autoRound} NEW GAME${timerTxt}: ${res.board.map(r => r.join("")).join(" ")}`);
          dash.rounds = autoRound;
          dash.history = dash.history || [];
          dash.history.push({ round: autoRound, board: res.board.map(r => r.join("")).join(" "), start: new Date().toLocaleTimeString(), end: null, durSec: null, accepted: 0, typed: 0, timerStart: (st && st.timer) || "" });
          saveDash(); renderHistory();
          if (autoRound === 1) {
            for (let i = 3; i >= 1; i--) {
              if (!auto) return;
              status(`Auto round 1 in ${i}... click the game box.`);
              await new Promise(r => setTimeout(r, 1000));
            }
            const locked = await send({ type: "LOCK_TARGET" });
            if (locked && locked.box) log(`Locked ${locked.box.tag} ${locked.box.rect.w}x${locked.box.rect.h}`);
          }
          running = true;
          status(`Auto round ${autoRound}: typing...`);
          const out = await doOneRound(res.board, gap, mode);
          running = false;
          if (!auto) break;
          const h = dash.history[dash.history.length - 1];
          if (h) { h.accepted = out.accepted; h.typed = out.typed; }
          if (out.accepted > dash.best) {
            dash.best = out.accepted;
            log(`★ New best! Round ${autoRound}: ${out.accepted} accepted.`, "ok");
          } else {
            log(`Round ${autoRound} typed: ${out.accepted} accepted. Best ${dash.best}. Waiting for round to end...`);
          }
          updateStats(out.accepted);
          renderDash(out.accepted); renderHistory(); saveDash();
          refreshRivals();
          status(`Auto round ${autoRound} played. Best ${dash.best}. Watching for end...`);
          continue;
        }
        if (roundActive && key !== roundBoardKey) {
          // board flipped mid-round = old ended, new started
          endRound("board changed");
          // loop again immediately so next iteration starts the new round
          continue;
        }
        if (roundActive && key === roundBoardKey) {
          // SAME ROUND still playing
          if (roundOverFlag || (st && st.timerSec !== null && st.timerSec <= 5)) {
            log(`Round ${autoRound} ending soon${timerTxt}.`);
          }
          await new Promise(r => setTimeout(r, 7000));
          continue;
        }
        if (!roundActive && key === lastBoardKey) {
          // same finished board showing results - wait for it to clear
          if (roundOverFlag) status(`Round ${autoRound} over. Waiting for next...`);
          await new Promise(r => setTimeout(r, 7000));
          continue;
        }
      } else {
        // no board visible
        const dbgKey = res && res.debug ? res.debug.map(d => d.ch).join("") : "none";
        if (roundActive) {
          // END OF OLD GAME: board gone
          endRound(st && st.timer ? "timer " + st.timer : "board gone");
          updateStats(0);
          refreshRivals();
          status(`Round ${autoRound} ended. Watching for next...`);
        } else {
          if (dbgKey !== lastDebugKey) {
            lastDebugKey = dbgKey;
            log(`Auto: no board (${res ? res.count : 0} tiles)${timerTxt}. Waiting for new game...`);
          }
          failStreak++;
        }
        await new Promise(r => setTimeout(r, 7000));
        continue;
      }
    } catch (e) {
      log("Auto error: " + e, "bad");
      await new Promise(r => setTimeout(r, 8000));
    }
  }
}
$("start").onclick = async () => {
  if (running) return;
  if (!items.length) { status("Hit Solve first."); return; }
  // slow on purpose: 1-5s between words so game keeps up
  const gap = Math.min(5000, Math.max(1000, parseInt($("gap").value || "2500", 10)));
  const mode = document.querySelector('input[name="mode"]:checked').value;
  running = true;
  setPauseUI(false);
  log(`Start ${mode}, ${items.length} words, gap ${gap}ms.`);
  for (let i = 3; i >= 1; i--) {
    status(`Starting in ${i}... click the game type box.`);
    log(`...${i} - click the game box now`);
    await new Promise(r => setTimeout(r, 1000));
  }
  // lock whatever the user just clicked, don't guess
  const locked = await send({ type: "LOCK_TARGET" });
  if (!locked || !locked.box) {
    status("No box locked. Click the game box, then Start.");
    log("Lock missed. No active box found.", "bad");
    running = false;
    return;
  }
  log(`Locked ${locked.box.tag} id=${locked.box.id} ph="${locked.box.placeholder}" ${locked.box.rect.w}x${locked.box.rect.h}@${locked.box.rect.x},${locked.box.rect.y}`);
  status(mode === "tap" ? "Tapping tiles... hit Stop to halt." : `Typing into locked box... hit Stop to halt.`);
  log("Go. Watch the game tab.");
  const res = await send({ type: "TYPE_WORDS", items, delayMs: gap, mode });
  running = false;
  setPauseUI(false);
  if (!res) { status("Lost contact with page."); log("No reply from page.", "bad"); return; }
  if (!res.ok) { status("No type box."); log("No type box: " + (res.reason || ""), "bad"); return; }
  status(res.stopped ? `Stopped after ${res.typed}.` : `Done. Did ${res.typed}.`);
  const denied = (res.log || []).filter(e => e.reason === "denied");
  if (denied.length) log(`Denied by game (${denied.length}): ${denied.map(e => e.word).join(", ")}`, "bad");
  const accepted = (res.log || []).filter(e => e.ok).length;
  // manual runs count too - this was why stats stayed 0
  dash.rounds += 1;
  dash.totalTyped += (res.typed || 0);
  dash.totalAccepted += accepted;
  if (accepted > dash.best) {
    dash.best = accepted;
    log(`★ New best! Manual round: ${accepted} accepted.`, "ok");
  }
  dash.history = dash.history || [];
  dash.history.push({ round: dash.rounds, board: board ? board.map(r => r.join("")).join(" ") : "", start: new Date().toLocaleTimeString(), end: new Date().toLocaleTimeString(), durSec: 0, accepted, typed: res.typed || 0 });
  if (dash.history.length > 20) dash.history = dash.history.slice(-20);
  renderDash(accepted); renderHistory(); saveDash();
  refreshRivals();
  for (const e of (res.log || []).slice(-20)) {
    const clickInfo = e.clicked && e.clicked.length ? ` click:${e.clicked.join(",")}` : " click:none";
    if (e.ok) log(`ok ${e.word} -> "${e.after || ""}"${clickInfo}`, "ok");
    else log(`miss ${e.word} (${e.reason || ""}) after="${e.after || ""}"${clickInfo}`, "bad");
  }
  if (res.log && res.log.some(e => !e.ok && e.reason === "no-input"))
    log("Tip: hit check, click the game box once, try Tap tiles mode.", "bad");
};

$("stop").onclick = async () => {
  auto = false;
  const b = $("auto");
  if (b) { b.textContent = "▶ Auto rounds: OFF"; b.style.background = ""; b.style.color = ""; }
  await send({ type: "STOP" });
  running = false;
  setPauseUI(false);
  status("Stop sent.");
  log("Stop sent. Auto off.");
};

const autoBtn = $("auto");
const rivalsBtn = $("rivalsBtn");
if (rivalsBtn) rivalsBtn.onclick = async () => {
  log("Checking rivals...");
  await refreshRivals();
};
const resetBtn = $("resetStats");
if (resetBtn) resetBtn.onclick = async () => {
  dash = { rounds: 0, best: 0, totalAccepted: 0, totalTyped: 0, history: [] };
  autoRound = 0;
  lastBoardKey = "";
  await saveDash();
  renderDash(0);
  renderHistory();
  log("Stats reset.");
};
loadDash();
if (autoBtn) autoBtn.onclick = async () => {
  auto = !auto;
  if (auto) {
    autoBtn.textContent = "⏸ Auto rounds: ON — tap to stop";
    autoBtn.style.background = "linear-gradient(90deg,#1F7A3A,#3ECF6E)";
    autoBtn.style.color = "#fff";
    setPauseUI(false);
    log("Auto ON. It will find new boards and beat its best.");
    updateStats(0);
    autoLoop();
  } else {
    autoBtn.textContent = "▶ Auto rounds: OFF";
    autoBtn.style.background = "";
    autoBtn.style.color = "";
    await send({ type: "STOP" });
    running = false;
    setPauseUI(false);
    log("Auto OFF.");
    status("Auto off.");
  }
};

// live progress from content.js
chrome.storage.onChanged.addListener((chg) => {
  if (chg.lastTyped) {
    const v = chg.lastTyped.newValue;
    if (v) log(`${v.n}. ${v.word}`, v.res && v.res.ok ? "ok" : "bad");
  }
});
