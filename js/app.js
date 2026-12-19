import { CONFIG } from "./config.js";
import { runAgent, testKey, callClaude, FriendlyError } from "./agent.js";
import { runTool } from "./tools.js";
import * as G from "./google.js";
import { demoClaude, demoTool, demoReset } from "./demo.js";

const $ = (id) => document.getElementById(id);
const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};

const state = {
  key: ls.get("claudeKey"),
  demo: ls.get("demo") === "1" || new URLSearchParams(location.search).has("demo"),
  messages: [],
  email: ls.get("gEmail"),
  busy: false,
  skill: "",
};

const CHIPS = [
  ["Morning brief", "Brief me"],
  ["Inbox", "Anything urgent in my inbox?"],
  ["Meetings", "Book a call with Sara next week"],
  ["Replies", "Reply to Sara"],
  ["First time?", "Set up my secretary"],
];

// The secretary's brain: the personal-secretary skill (github.com/nadeenfarid/personal-secretary)
// plus a short adapter that explains what this app can do.
const SKILL_DIR = "skills/personal-secretary/";
const GUIDES = ["setup-interview", "morning-brief", "inbox-triage", "scheduling", "writing-emails", "change-alerts", "automations"];
async function loadSkill() {
  const get = async (path) => (await fetch(path)).text();
  const skill = (await get(SKILL_DIR + "SKILL.md")).replace(/^---[\s\S]*?---\s*/, "");
  const guides = await Promise.all(GUIDES.map(async (g) => `## Guide: references/${g}.md\n\n${await get(`${SKILL_DIR}references/${g}.md`)}`));
  const adapter = await get("skills/app-adapter.md");
  return `${skill}\n\n# Guides\n\n${guides.join("\n\n")}\n\n${adapter}`;
}

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function md(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<i>$2</i>");
  return text.split(/\n{2,}/).map((block) => {
    const lines = block.split("\n");
    if (lines.every((l) => /^\s*([-•]|\d+\.)\s+/.test(l))) {
      const ordered = /^\s*\d+\./.test(lines[0]);
      const items = lines.map((l) => `<li>${inline(l.replace(/^\s*([-•]|\d+\.)\s+/, ""))}</li>`).join("");
      return ordered ? `<ol style="margin:4px 0 8px;padding-left:20px">${items}</ol>` : `<ul>${items}</ul>`;
    }
    return `<p>${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}
const fmtWhen = (start, end) => {
  const s = new Date(start), e = end ? new Date(end) : null;
  const d = s.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const t = (x) => x.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return `${d}, ${t(s)}${e ? "–" + t(e) : ""}`;
};
const toLocalInput = (iso) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fromLocalInput = (v) => {
  const d = new Date(v); const o = -d.getTimezoneOffset();
  const pad = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  return `${v}:00${o >= 0 ? "+" : "-"}${pad(o / 60)}:${pad(o % 60)}`;
};

// ---------- screens ----------
function show(screen) {
  $("onboard").hidden = screen !== "onboard";
  $("app").hidden = screen !== "app";
}
function obStep(id) {
  show("onboard");
  document.querySelectorAll(".ob").forEach((el) => (el.hidden = el.id !== id));
  window.scrollTo(0, 0);
}

function enterApp() {
  show("app");
  $("demoBanner").hidden = !state.demo;
  $("gBanner").hidden = state.demo || G.isConnected();
  $("sub").textContent = state.demo ? "Demo" : state.email || "";
  const h = new Date().getHours();
  $("greeting").textContent = `${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}! What can I do for you?`;
  $("chips").innerHTML = CHIPS.map(([k, t], i) => `<button class="chip" data-chip="${i}"><b>${esc(k)}</b>${esc(t)}</button>`).join("");
}

// ---------- chat rendering ----------
function addBubble(cls, html) {
  $("empty").hidden = true;
  const el = document.createElement("div");
  el.className = `msg ${cls}`;
  el.innerHTML = html;
  $("chat").appendChild(el);
  el.scrollIntoView({ behavior: "smooth", block: "end" });
  return el;
}
function setStatus(text) {
  $("status").hidden = !text;
  $("statusText").textContent = text || "";
}

// Approval card: resolves with { approved, input }
function approvalCard(tool, input) {
  return new Promise((resolve) => {
    $("empty").hidden = true;
    const card = document.createElement("div");
    card.className = "approve";
    let editing = false;
    const labels = {
      send_email: ["Email ready to send", "Send"],
      create_event: ["New calendar event", "Book it"],
      update_event: ["Change to an event", "Save"],
      delete_event: ["Cancel an event", "Yes, cancel"],
    }[tool];

    const view = () => {
      if (tool === "send_email") {
        return `<dl class="kv"><dt>To</dt><dd>${esc(input.to)}</dd>${input.cc ? `<dt>Cc</dt><dd>${esc(input.cc)}</dd>` : ""}<dt>Subject</dt><dd>${esc(input.subject)}</dd></dl>
          ${editing ? `<textarea class="edit" id="ed-body">${esc(input.body)}</textarea>` : `<div class="preview">${esc(input.body)}</div>`}`;
      }
      if (tool === "create_event" || tool === "update_event") {
        if (editing) {
          return `<label class="field"><span>Title</span><input class="edit" id="ed-title" value="${esc(input.title || "")}"></label>
            <label class="field"><span>Starts</span><input class="edit" id="ed-start" type="datetime-local" value="${input.start ? toLocalInput(input.start) : ""}"></label>`;
        }
        return `<h3>${esc(input.title || "Event")}</h3><dl class="kv">
          ${input.start ? `<dt>When</dt><dd>${esc(fmtWhen(input.start, input.end))}</dd>` : ""}
          ${input.attendees?.length ? `<dt>Guests</dt><dd>${esc(input.attendees.join(", "))}</dd>` : ""}
          ${input.add_video_call ? `<dt>Video</dt><dd>Google Meet link added</dd>` : ""}
          ${input.location ? `<dt>Where</dt><dd>${esc(input.location)}</dd>` : ""}</dl>
          ${input.attendees?.length ? `<p class="small" style="margin:0">Guests get an invitation email.</p>` : ""}`;
      }
      return `<h3>${esc(input.title || "This event")}</h3><p class="small" style="margin:0">Guests will be told it's cancelled.</p>`;
    };

    const draw = () => {
      card.innerHTML = `<div class="kind">${labels[0]}</div>${view()}
        <div class="row-btns">
          <button class="yes">${editing ? "Done" : labels[1]}</button>
          ${tool === "delete_event" ? "<span></span>" : `<button class="edit-btn">${editing ? "Back" : "Edit"}</button>`}
          <button class="no">${tool === "delete_event" ? "Keep it" : "Cancel"}</button>
        </div>`;
    };

    const finish = (approved, outcome) => {
      card.classList.add("done");
      card.innerHTML = `<div class="kind">${labels[0]}</div>${view()}<div class="outcome">${outcome}</div>`;
      resolve({ approved, input });
    };

    const readEdits = () => {
      if (tool === "send_email") input = { ...input, body: card.querySelector("#ed-body").value };
      else if (tool !== "delete_event") {
        const title = card.querySelector("#ed-title").value.trim();
        const startV = card.querySelector("#ed-start").value;
        const next = { ...input, title: title || input.title };
        if (startV && input.start) {
          const dur = input.end ? Date.parse(input.end) - Date.parse(input.start) : 30 * 60000;
          next.start = fromLocalInput(startV);
          next.end = new Date(Date.parse(next.start) + dur).toISOString();
        }
        input = next;
      }
    };

    card.addEventListener("click", (e) => {
      if (e.target.closest(".edit-btn")) { if (editing) readEdits(); editing = !editing; draw(); return; }
      if (e.target.closest(".yes")) {
        if (editing) { readEdits(); editing = false; draw(); return; }
        finish(true, tool === "send_email" ? "✓ Approved" : "✓ Approved");
        return;
      }
      if (e.target.closest(".no")) finish(false, "Cancelled. Nothing was done.");
    });

    draw();
    $("chat").appendChild(card);
    card.scrollIntoView({ behavior: "smooth", block: "end" });
  });
}

// ---------- sending a request ----------
async function send(text) {
  text = text.trim();
  if (!text || state.busy) return;
  state.busy = true;
  $("send").disabled = true;
  addBubble("me", esc(text));
  state.messages.push({ role: "user", content: text });

  const claude = state.demo ? demoClaude : async (key, body) => {
    const res = await callClaude(key, body);
    ls.set("requests", String(Number(ls.get("requests") || 0) + 1));
    return res;
  };

  try {
    state.messages = await runAgent({
      apiKey: state.key,
      skill: state.skill,
      userEmail: state.demo ? "you@example.com" : state.email,
      messages: state.messages,
      runTool: state.demo ? demoTool : runTool,
      claude,
      hooks: {
        onStatus: setStatus,
        onText: (t) => { setStatus(null); addBubble("ai", md(t)); },
        onApproval: (tool, input) => approvalCard(tool, input),
      },
    });
  } catch (e) {
    // Drop the unanswered turn so the conversation stays valid
    while (state.messages.length && state.messages[state.messages.length - 1].role !== "assistant") state.messages.pop();
    if (e.message === "GOOGLE_RECONNECT") {
      const el = addBubble("error", `Your Google connection needs a refresh. <button class="link" id="reG">Reconnect Google</button>`);
      el.querySelector("#reG").onclick = () => doConnectGoogle().then(() => el.remove());
    } else {
      addBubble("error", esc(e instanceof FriendlyError ? e.message : "Something went wrong. Please try again."));
      if (!(e instanceof FriendlyError)) console.error(e);
    }
  } finally {
    setStatus(null);
    state.busy = false;
    $("send").disabled = false;
  }
}

// ---------- Google ----------
async function doConnectGoogle() {
  await G.connectGoogle();
  try { state.email = await G.myEmail(); ls.set("gEmail", state.email); } catch {}
  $("gBanner").hidden = true;
  $("sub").textContent = state.email || "";
}

// ---------- settings ----------
function openSettings() {
  $("keyState").textContent = state.demo ? "Demo mode (no key)" : state.key ? `Saved on this phone · …${state.key.slice(-4)}` : "Not set";
  const g = !state.demo && G.isConnected();
  $("gState").textContent = state.demo ? "Demo mode" : g ? `Connected${state.email ? " · " + state.email : ""}` : "Not connected";
  $("toggleG").textContent = g ? "Disconnect" : "Connect";
  $("toggleG").hidden = state.demo;
  $("usage").textContent = state.demo ? "Demo requests are free" : `${ls.get("requests") || 0} requests sent from this phone`;
  $("helpLink").href = CONFIG.HELP_URL;
  $("wipe").textContent = "Delete everything from this phone";
  $("wipe").dataset.armed = "";
  $("settings").hidden = false;
}

// ---------- wiring ----------
document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]");
  if (go) obStep(go.dataset.go);
  const chip = e.target.closest("[data-chip]");
  if (chip) send(CHIPS[chip.dataset.chip][1]);
});

$("startDemo").onclick = () => { state.demo = true; ls.set("demo", "1"); demoReset(); enterApp(); };
$("leaveDemo").onclick = () => { state.demo = false; ls.del("demo"); state.messages = []; resetChat(); obStep("ob-2"); };

$("saveKey").onclick = async () => {
  const key = $("keyInput").value.trim();
  $("keyErr").hidden = true;
  if (!key.startsWith("sk-ant-")) { $("keyErr").textContent = "That doesn't look like a Claude key. It starts with sk-ant-"; $("keyErr").hidden = false; return; }
  $("saveKey").disabled = true; $("saveKey").textContent = "Checking…";
  try {
    await testKey(key);
    state.key = key; ls.set("claudeKey", key); $("keyInput").value = "";
    if (G.isConnected()) enterApp(); else obStep("ob-3");
  } catch (err) {
    const m = err instanceof FriendlyError ? err.message : "Couldn't check the key. Try again.";
    $("keyErr").textContent = /key isn't working/.test(m) ? "This key isn't working. Check that you copied all of it, then paste it again." : m;
    $("keyErr").hidden = false;
  } finally {
    $("saveKey").disabled = false; $("saveKey").textContent = "Check my key";
  }
};

$("connectG").onclick = async () => {
  $("gErr").hidden = true;
  try { await doConnectGoogle(); enterApp(); }
  catch (err) { $("gErr").textContent = err.message; $("gErr").hidden = false; }
};
$("skipG").onclick = () => enterApp();
$("reconnectG").onclick = () => doConnectGoogle().catch((err) => addBubble("error", esc(err.message)));

$("composer").addEventListener("submit", (e) => { e.preventDefault(); const t = $("input").value; $("input").value = ""; autosize(); send(t); });
$("input").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer:coarse)").matches) { e.preventDefault(); $("composer").requestSubmit(); } });
const autosize = () => { const t = $("input"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 140) + "px"; };
$("input").addEventListener("input", autosize);

$("openSettings").onclick = openSettings;
$("closeSettings").onclick = () => ($("settings").hidden = true);
$("settings").addEventListener("click", (e) => { if (e.target.id === "settings") $("settings").hidden = true; });
$("changeKey").onclick = () => { $("settings").hidden = true; obStep("ob-2"); };
$("toggleG").onclick = async () => {
  if (G.isConnected()) { G.disconnectGoogle(); state.email = null; ls.del("gEmail"); $("gBanner").hidden = false; $("sub").textContent = ""; }
  else { try { await doConnectGoogle(); } catch (err) { alert(err.message); } }
  openSettings();
};
$("wipe").onclick = () => {
  if (!$("wipe").dataset.armed) { $("wipe").dataset.armed = "1"; $("wipe").textContent = "Tap again to delete everything"; return; }
  G.disconnectGoogle();
  ["claudeKey", "gEmail", "demo", "requests"].forEach(ls.del);
  location.replace(location.pathname);
};

function resetChat() {
  $("chat").querySelectorAll(".msg,.approve").forEach((n) => n.remove());
  $("empty").hidden = false;
}

// Voice input where the phone supports it
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  $("mic").hidden = false;
  let rec = null;
  $("mic").onclick = () => {
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = true;
    rec.onresult = (ev) => { $("input").value = Array.from(ev.results).map((r) => r[0].transcript).join(""); autosize(); };
    rec.onend = () => { $("mic").classList.remove("on"); rec = null; };
    rec.onerror = () => { $("mic").classList.remove("on"); rec = null; };
    $("mic").classList.add("on");
    rec.start();
  };
}

// ---------- start ----------
(async function boot() {
  document.title = CONFIG.APP_NAME;
  document.querySelectorAll(".app-name").forEach((el) => (el.textContent = CONFIG.APP_NAME));
  try { state.skill = await loadSkill(); } catch { state.skill = "You are the user's personal secretary. Never send or change anything without the user's approval."; }
  if (state.demo) { if (new URLSearchParams(location.search).has("demo")) ls.set("demo", "1"); enterApp(); }
  else if (state.key) enterApp();
  else obStep("ob-1");
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
