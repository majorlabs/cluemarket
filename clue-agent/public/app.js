/* Clue front end. Plain JS, no build step. All text from the network is inserted with textContent. */
"use strict";

const $ = (id) => document.getElementById(id);
const app = $("app");
const IMG_HOST = "polymarket-upload.s3.us-east-2.amazonaws.com";
const CATEGORIES = [
  ["Trending", ""], ["Politics", "politics"], ["Sports", "sports"], ["Crypto", "crypto"],
  ["Economy", "economy"], ["Finance", "finance"], ["Tech", "tech"], ["Culture", "culture"], ["World", "world"],
];
const EXAMPLES = [
  "Will the Fed cut rates at its next meeting?",
  "Who is likely to win the next UK general election?",
  "Will Bitcoin reach a new all-time high this year?",
  "How close is AGI, according to credible sources?",
];

let user = null;
let navToken = 0;

/* ---------- helpers ---------- */
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(kid));
  return n;
}
const kids = (...a) => a.flat().filter((x) => x != null && x !== false);
const pct = (p, d = 0) => (p == null || !Number.isFinite(Number(p)) ? "—" : `${(Number(p) * 100).toFixed(Number(p) > 0 && Number(p) < 0.01 ? 1 : d)}%`);
const money = (n) => (!n ? "$0" : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);
const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "unavailable");
const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "no end date");
const ended = (iso) => iso && new Date(iso).getTime() < Date.now();
function safeImg(url) { try { const u = new URL(url); return u.protocol === "https:" && u.hostname === IMG_HOST ? u.href : null; } catch { return null; } }
function safeLink(url, fallback = "https://polymarket.com/") { try { const u = new URL(url); return u.protocol === "https:" ? u.href : fallback; } catch { return fallback; } }
async function api(path, opts) {
  const r = await fetch(path, opts);
  let d = {};
  try { d = await r.json(); } catch { /* non-JSON error body */ }
  if (!r.ok) throw new Error(d.message || d.error || `Request failed (${r.status})`);
  return d;
}
const post = (path, body) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
function thumb(m, cls = "") {
  const src = safeImg(m.image);
  if (src) { const i = el("img", { class: `thumb ${cls}`, src, alt: "", loading: "lazy", width: 44, height: 44 }); i.onerror = () => i.replaceWith(el("div", { class: `thumb ph ${cls}`, text: (m.title || m.question || "?")[0] })); return i; }
  return el("div", { class: `thumb ph ${cls}`, text: (m.title || m.question || "?")[0] });
}
// The AI's answer arrives with light formatting marks (## headings, **bold**, - lists). Show them as formatting.
// Everything is built from text nodes and a few fixed elements: nothing the AI writes can become HTML, and only links the search returned are clickable.
function renderAnswer(target, text, allowed) {
  target.replaceChildren();
  const inline = (parent, line) => {
    line = line.replace(/\(?\[[^\]]*\]\((https?:\/\/[^)\s]+)\)\)?/g, "$1");               // "[site](address)" becomes just the address, shown as the site name
    line.split(/\*\*([^*\n]+)\*\*/).forEach((part, i) => {
      if (!part) return;
      if (i % 2) { const b = el("strong"); appendLinked(b, part, allowed, true); parent.append(b); } else appendLinked(parent, part, allowed, true);
    });
  };
  let para = [], list = null;
  const flushPara = () => { if (para.length) { const p = el("p"); inline(p, para.join(" ")); target.append(p); para = []; } };
  const flushList = () => { if (list) { target.append(list.node); list = null; } };
  for (const raw of String(text).replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    const heading = /^#{1,6}\s+(.*)$/.exec(line), item = /^([-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (!line) { flushPara(); flushList(); }
    else if (heading) { flushPara(); flushList(); const h = el("h4", { class: "ans-h" }); inline(h, heading[1].replace(/\*\*/g, "")); target.append(h); }
    else if (item) { flushPara(); const ordered = /\d/.test(item[1]); if (list && list.ordered !== ordered) flushList(); if (!list) list = { ordered, node: el(ordered ? "ol" : "ul", { class: "ans-list" }) }; const li = el("li"); inline(li, item[2]); list.node.append(li); }
    else { flushList(); para.push(line); }
  }
  flushPara(); flushList();
}
function linkify(target, text, allowed) { target.replaceChildren(); appendLinked(target, text, allowed); }
function appendLinked(target, text, allowed, short = false) {
  const ok = allowed ? new Set(allowed.map((u) => { try { const x = new URL(u); return (x.origin + x.pathname.replace(/\/+$/, '')).toLowerCase(); } catch { return ''; } })) : null;
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>)\]"']+/g)) {
    target.append(text.slice(last, m.index));
    let v = m[0], tail = "";
    while (/[.,;:]$/.test(v)) { tail = v.slice(-1) + tail; v = v.slice(0, -1); }
    try { const u = new URL(v); const k = (u.origin + u.pathname.replace(/\/+$/, '')).toLowerCase(); if (ok && !ok.has(k)) target.append(v); else target.append(el("a", { href: u.href, target: "_blank", rel: "noopener noreferrer", text: short ? `${u.hostname.replace(/^www\./, "")} ↗` : v })); } catch { target.append(v); }
    target.append(tail);
    last = m.index + m[0].length;
  }
  target.append(text.slice(last));
}
function sourceChips(urls) {
  const box = el("div", { class: "sources", "aria-label": "Sources" });
  for (const url of [...new Set(urls)].slice(0, 8)) {
    try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) continue; box.append(el("a", { href: u.href, target: "_blank", rel: "noopener noreferrer", text: u.hostname.replace(/^www\./, "") })); } catch { /* skip */ }
  }
  return box;
}
const errBox = (title, detail, retry) => el("div", { class: "err-box", role: "alert" }, el("strong", { text: title }), el("p", { text: detail }), retry && el("button", { class: "btn small", style: "margin-top:10px", onclick: retry, text: "Try again" }));

/* ---------- shell ---------- */
function buildCategories(active) {
  const nav = $("categories");
  nav.replaceChildren(...CATEGORIES.map(([label, tag]) => el("a", { href: tag ? `#/?tag=${tag}` : "#/", "aria-current": String(active === tag) }, label)));
}
function setNav(name) {
  document.querySelectorAll("[data-nav]").forEach((a) => (a.dataset.nav === name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  $("categories").hidden = name !== "board";
}
$("top-search").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("top-q").value.trim();
  if (q.length >= 2) location.hash = `#/markets?q=${encodeURIComponent(q)}`;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) { e.preventDefault(); $("top-q").focus(); }
});

/* ---------- account ---------- */
const dialog = $("account-dialog");
function openAccountDialog(message) {
  if (!user) { try { for (const k of Object.keys(localStorage)) if (k.startsWith("privy:") && k !== "privy:caid") localStorage.removeItem(k); } catch { /* storage blocked */ } loadPrivy().catch(() => {}); }
  dialog.replaceChildren(
    el("img", { class: "dlg-mark", src: document.documentElement.dataset.theme === "light" ? "/assets/clue-mark.svg" : "/assets/clue-mark-on-dark.svg", alt: "" }),
    el("h2", { text: "Sign in to Clue" }),
    el("p", { text: message || "Sign in to research, keep a private forecast journal and trade, all in one place. Your keys stay yours." }),
    el("p", { id: "account-status", class: "status err", role: "status" }),
    el("div", { class: "actions", style: "flex-direction:column;align-items:stretch" },
      el("button", { class: "btn primary", id: "privy-connect", type: "button", text: "Continue with email, Google or wallet", onclick: connectPrivy }),
      el("button", { class: "btn ghost", type: "button", text: "Not now", onclick: () => dialog.close() })),
  );
  if (!dialog.open) dialog.showModal();
}
async function connectWallet() {
  dialog.close();
  $("account-open").disabled = true;
  try { await window.clueConnect(); await refreshAccount(); }
  catch (e) { openAccountDialog(); $("account-status").textContent = e.message || "Connection cancelled. Try again."; }
  finally { $("account-open").disabled = false; }
}
let privyLoading = null;
let tradingLoading = null, tradingSetup = null;   // tradingSetup: the trading account for the signed-in user (balance null until read)
// Trading setup is remembered on this device so a refresh does not ask again. Only two public addresses are kept, never keys.
// Setting up again is harmless: the trading account's address comes from the user's wallet, so it is the same one, not a new one.
const setupKey = (id) => `clue-trading-setup:${id}`;
const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(String(a || ""));
function savedSetup(id) {
  try {
    const d = JSON.parse(localStorage.getItem(setupKey(id)) || "null");
    return d && isAddr(d.wallet) ? { signer: isAddr(d.signer) ? d.signer : null, wallet: d.wallet, approved: true, balance: null } : null;
  } catch { return null; }
}
function rememberSetup(id, t) {
  try { localStorage.setItem(setupKey(id), JSON.stringify({ signer: t.signer, wallet: t.wallet })); } catch { /* private window: the server still knows */ }
  post("/api/trading/account", { wallet: t.wallet, signer: t.signer }).catch(() => {});   // so a new phone or a cleared browser does not ask again
}
// Trading set up before the server kept it lives only on this device. Send it up once, so the person's AI and their other
// devices can see the same trading account. Only the two public addresses go, as when it was first set up.
let setupSynced = null;
function syncSavedSetup() {
  if (!user || setupSynced === user.id) return;
  setupSynced = user.id;
  const saved = savedSetup(user.id);
  if (saved) api("/api/trading/account").then((d) => { if (!d.account) post("/api/trading/account", { wallet: saved.wallet, signer: saved.signer }).catch(() => {}); }).catch(() => {});
}
let accountLookup = { id: null, state: null };
// A person's cash is the pUSD their trading account holds on Polygon. Anyone can read it from a public server: no sign-in step, so it shows at once.
const CHAIN_READERS = ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org", "https://1rpc.io/matic"];
async function readCashRaw(wallet) {
  const call = window.ClueTicket.cashCall(wallet); if (!call) return null;
  for (const url of CHAIN_READERS) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [call, "latest"] }), signal: AbortSignal.timeout(8000) });   // a server that stalls is skipped, not waited on
      const raw = (await r.json()).result;
      if (window.ClueTicket.cashParse(raw) !== null) return raw;
    } catch { /* try the next server */ }
  }
  return null;
}
const readCash = async (wallet) => window.ClueTicket.cashParse(await readCashRaw(wallet));
const readCashUnits = async (wallet) => window.ClueTicket.cashUnits(await readCashRaw(wallet));   // asking the server whether this person already set up trading
let tradingScript = null;
function loadTradingScript() {
  // Just the trading code, with no sign-in window. Enough for reading deposit addresses.
  tradingScript ||= new Promise((resolve, reject) => {
    const s = el("script", { src: "/trading.js" });
    s.onload = resolve; s.onerror = () => reject(new Error("Could not load trading. Check your connection and try again."));
    document.head.append(s);
  }).catch((e) => { tradingScript = null; throw e; });
  return tradingScript;
}
// The add-on that grants the one permission multi-outcome markets need (trading-extra-client.js).
let tradingExtra = null;
function loadTradingExtra() {
  tradingExtra ||= new Promise((resolve, reject) => { const s = el("script", { src: "/trading-extra.js" }); s.onload = resolve; s.onerror = () => reject(new Error("Could not load trading. Check your connection and try again.")); document.head.append(s); }).catch((e) => { tradingExtra = null; throw e; });
  return tradingExtra;
}
async function ensurePermissions(say = () => {}) {
  const wallet = await myTradingWallet().catch(() => null);
  if (!wallet) return { ok: true };
  await loadTradingExtra();
  return window.clueTradingExtra.ensureNegRisk(wallet, () => say("Adding a trading permission this market needs (one time)…"));
}
function loadTrading() {
  tradingLoading ||= (async () => { await loadPrivy(); await loadTradingScript(); })().catch((e) => { tradingLoading = null; throw e; });
  return tradingLoading;
}
function loadPrivy() {
  // The Privy bundle is large, so it loads only when someone chooses Privy.
  privyLoading ||= (async () => {
    const cfg = await api("/api/privy/config");
    if (!cfg.enabled) throw new Error("Privy sign-in is not available right now.");
    await new Promise((resolve, reject) => {
      const s = el("script", { src: "/privy.js" });
      s.onload = resolve; s.onerror = () => reject(new Error("Could not load Privy. Check your connection and try again."));
      document.head.append(s);
    });
    await window.cluePrivy.init(cfg.appId);
  })().catch((e) => { privyLoading = null; throw e; });
  return privyLoading;
}
// Privy keeps its own sign-in on this device. Clue forgets it whenever the person disconnects, and before they sign in again,
// so tapping email or Google always asks which account instead of quietly reusing the last one.
async function forgetPrivy() {
  try { if (window.cluePrivy) await window.cluePrivy.logout(); } catch { /* already signed out */ }
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("privy:") && k !== "privy:caid") localStorage.removeItem(k); } catch { /* storage blocked */ }
}
async function connectPrivy() {
  const status = $("account-status"), btn = $("privy-connect");
  btn.disabled = true; status.className = "status"; status.textContent = "Opening sign-in…";
  try {
    if (!user) await forgetPrivy();     // no one is signed in to Clue, so any Privy sign-in left on this device is stale
    await loadPrivy();
    dialog.close(); // Privy shows its own sign-in window
    const accessToken = await window.cluePrivy.login();
    await post("/api/privy/login", { accessToken });
    await refreshAccount();
  } catch (e) {
    openAccountDialog();
    $("account-status").className = "status err";
    $("account-status").textContent = e.message || "Sign-in was cancelled. Try again.";
  }
}
// Lets the Solana wallet code open sign-in (email, Google, Phantom or Solflare) when someone has no wallet yet.
window.clueSignIn = async () => {
  await loadPrivy();
  const accessToken = await window.cluePrivy.login();
  await post("/api/privy/login", { accessToken });
  await refreshAccount();
};
async function refreshAccount() {
  try { user = (await api("/api/wallet/session"))?.user || null; } catch { user = null; }
  drawAccountButton(); syncSavedSetup(); if (user) startBudgetRunner();
  document.dispatchEvent(new CustomEvent("clue:account"));
  if (user && String(user.id).startsWith("privy:")) { try { const d = await api("/api/privy/wallet"); if (d.solana || d.wallet) { myWallet = d.solana || d.wallet; drawAccountButton(); } } catch { /* the button says Account until it is known */ } }
  if (!user) myWallet = null;
}
// What the header shows for a signed-in person: a small avatar and a short address. Never an email.
let myWallet = null;
const avatarColor = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return `linear-gradient(135deg, hsl(${h} 80% 60%), hsl(${(h + 50) % 360} 80% 45%))`; };
function accountLabel() {
  if (!user) return "Sign in";
  if (String(user.id).startsWith("privy:")) return myWallet ? shortName(myWallet.address) : "Account";
  return shortName(user.name || "Account");
}
// Signed out: a "Sign in" button. Signed in: just a round profile icon. The address and the sign-out are inside the menu behind it.
const PROFILE_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>';
function drawAccountButton() {
  const b = $("account-open");
  if (!user) { b.classList.remove("profile-btn"); b.style.background = ""; b.replaceChildren("Sign in"); b.removeAttribute("aria-label"); b.title = ""; return; }
  b.classList.add("profile-btn");
  b.style.background = avatarColor(myWallet ? myWallet.address : user.id);
  const icon = el("span", { class: "profile-icon", "aria-hidden": "true" }); icon.innerHTML = PROFILE_ICON;
  b.replaceChildren(icon);
  b.setAttribute("aria-label", "Your account"); b.title = "Your account";
}
function openAccountMenu() {
  const addr = myWallet ? myWallet.address : (String(user.id).startsWith("near:") ? user.name : null);
  dialog.replaceChildren(
    el("h2", { text: "Your account" }),
    addr ? el("div", { class: "acct-addr" }, el("span", { class: "label", text: String(user.id).startsWith("near:") ? "Account" : myWallet?.madeForYou ? "Your Clue wallet" : "Your wallet" }), el("code", { text: addr }),
      el("button", { class: "btn small", type: "button", text: "Copy", onclick: async (ev) => { try { await navigator.clipboard.writeText(addr); ev.currentTarget.textContent = "Copied"; } catch { ev.currentTarget.textContent = "Select and copy"; } } })) : null,
    el("div", { class: "actions", style: "flex-direction:column;align-items:stretch;margin-top:14px" },
      el("a", { class: "btn", href: "#/portfolio", text: "Portfolio", onclick: () => dialog.close() }),
      el("a", { class: "btn", href: "#/saved", text: "Journal", onclick: () => dialog.close() }),
      el("a", { class: "btn", href: "#/agents", text: "Agents", onclick: () => dialog.close() }),
      el("a", { class: "btn", href: "#/docs", text: "Docs and help", onclick: () => dialog.close() }),
      el("button", { class: "btn", type: "button", style: "color:var(--no)", text: "Disconnect", onclick: signOut }),
      el("button", { class: "btn ghost", type: "button", text: "Close", onclick: () => dialog.close() })));
  if (!dialog.open) dialog.showModal();
}
// Lets a person use Clue from Claude, Codex, Cursor and other AI agents over MCP. A key reads markets, runs research within
// the free allowance and keeps the Journal. It cannot trade or move money. The key is shown once, when it is made.
const MCP_URL = `${location.origin}/api/mcp`;
const copyBtn = (text, label = "Copy") => el("button", { class: "btn small", type: "button", text: label, onclick: async (ev) => { try { await navigator.clipboard.writeText(text); ev.currentTarget.textContent = "Copied"; } catch { ev.currentTarget.textContent = "Select and copy"; } } });
const snippet = (title, text) => el("div", { class: "mcp-snip" }, el("div", { class: "mcp-snip-head" }, el("span", { class: "label", text: title }), copyBtn(text)), el("pre", {}, el("code", { text })));
// Where the agent panels draw: a section of the Agents page when it is open, or the dialog otherwise.
const agentHosts = { keys: null, wallet: null };
function agentShow(which, nodes) {
  const host = agentHosts[which];
  if (host && host.isConnected) { host.replaceChildren(...kids(nodes.filter((n) => !(n && n.classList && n.classList.contains("actions") && n.dataset.dialogOnly)))); return true; }
  dialog.replaceChildren(...kids(nodes)); if (!dialog.open) dialog.showModal(); return false;
}
async function openAssistants(fresh) {
  const list = el("div", { class: "mcp-keys" }, el("p", { class: "muted", text: "Loading…" }));
  const make = el("button", { class: "btn primary", type: "button", text: "Make a key" });
  const label = el("input", { type: "text", maxlength: "60", placeholder: "Name it, e.g. Claude", "aria-label": "Key name" });
  const trade = el("input", { type: "checkbox", "aria-label": "Can trade" });
  make.onclick = async () => {
    make.disabled = true;
    try { const k = await post("/api/agent-keys", { label: label.value.trim() || "My AI agent", canTrade: trade.checked }); openAssistants(k); }
    catch (e) { make.disabled = false; list.prepend(el("p", { class: "err", text: e.message })); }
  };
  const key = fresh?.token || "YOUR_KEY";
  const shown = fresh?.token ? el("div", { class: "mcp-new" },
    el("strong", { text: "Your new key. Copy it now: it will not be shown again." }),
    el("div", { class: "acct-addr" }, el("code", { text: fresh.token }), copyBtn(fresh.token))) : null;
  agentShow("keys", [
    el("h2", { text: "Connect your AI" }),
    el("p", { class: "muted", text: "In Claude or ChatGPT, add a custom connector with this address. A Clue sign-in opens: approve it and you are connected. No key to copy." }),
    el("div", { class: "acct-addr" }, el("span", { class: "label", text: "Connector address" }), el("code", { text: MCP_URL }), copyBtn(MCP_URL)),
    snippet("Claude Code", `claude mcp add --transport http clue ${MCP_URL}`),
    el("details", { class: "mcp-adv", open: Boolean(fresh?.token) }, el("summary", { text: "Advanced: connect with a key" }),
    el("p", { class: "muted", text: "Use Clue from Claude, ChatGPT, Codex, Cursor or any AI agent app that supports connectors. Your agent can search markets, run research with your free daily allowance, save calls to your Journal, read your Portfolio and make PnL cards. With trading allowed, it can prepare trades that you approve. It can never move money out." }),
    shown,
    snippet("Claude Code plugin (research and trading)", `export CLUE_KEY=${key}\nclaude plugin marketplace add majorlabs/cluemarket\nclaude plugin install clue@clue`),
    snippet("Claude Code (research only)", `claude mcp add --transport http clue ${MCP_URL} --header "Authorization: Bearer ${key}"`),
    snippet("Codex (~/.codex/config.toml)", `[mcp_servers.clue]\nurl = "${MCP_URL}"\nhttp_headers = { "Authorization" = "Bearer ${key}" }`),
    snippet("Cursor and others (mcp.json)", JSON.stringify({ mcpServers: { clue: { url: MCP_URL, headers: { Authorization: `Bearer ${key}` } } } }, null, 2)),
    ),
    el("h3", { text: "Connected AIs and keys" }), list,
    el("div", { class: "mcp-make" }, label, make),
    el("label", { class: "mcp-trade" }, trade, el("span", { text: "Can trade: lets this key ask for trades through Agent wallet, within your limits. Leave it off for research only." })),
    el("div", { class: "actions", "data-dialog-only": "1" }, el("button", { class: "btn ghost", type: "button", text: "Back", onclick: openAccountMenu }), el("button", { class: "btn ghost", type: "button", text: "Close", onclick: () => dialog.close() }))]);
  try {
    const { keys } = await api("/api/agent-keys");
    list.replaceChildren(...(keys.length ? keys.map((k) => el("div", { class: "mcp-key" },
      el("div", {}, el("strong", { text: k.label }), el("span", { class: `mcp-scope ${k.canTrade ? "trade" : ""}`, text: k.canTrade ? "Can trade" : "Read only" }), k.connected ? el("span", { class: "mcp-scope", text: "Connected" }) : null, el("div", { class: "muted small", text: `Made ${when(k.createdAt)}${k.lastUsedAt ? ` · last used ${when(k.lastUsedAt)}` : " · not used yet"}` })),
      el("button", { class: "btn small", type: "button", style: "color:var(--no)", text: k.connected ? "Disconnect" : "Remove", onclick: async (ev) => { ev.currentTarget.disabled = true; try { await api(`/api/agent-keys/${k.id}`, { method: "DELETE" }); } catch { /* already gone */ } openAssistants(); } })))
      : [el("p", { class: "muted", text: "Nothing connected yet." })]),
      keys.length ? el("button", { class: "btn small", type: "button", style: "color:var(--no)", text: "Disconnect all AIs", onclick: async (ev) => { if (!confirm("Disconnect every AI app and key from your account?")) return; ev.currentTarget.disabled = true; try { await api("/api/agent-keys", { method: "DELETE" }); } catch { /* try again */ } openAssistants(); } }) : null);
  } catch (e) { list.replaceChildren(el("p", { class: "err", text: e.message })); }
}
// Agent wallet: the person connects their own OutLayer agent wallet and sets their own limits. Their AI agent trades
// through the Clue plugin from their own computer; Clue checks each order against these limits before the wallet signs it.
async function openAgentWallet() {
  const msg = el("p", { class: "err", role: "alert" });
  const body = el("div", {}, el("p", { class: "loading", role: "status", text: "Loading…" }));
  agentShow("wallet", [el("h2", { text: "Agent wallet" }),
    el("p", { class: "muted", text: "Let your AI agent buy and sell on Polymarket with your own OutLayer agent wallet, within limits you set. Orders go from your own computer through the Clue plugin, and Clue checks every order against your limits before your wallet signs it." }),
    body, msg, el("div", { class: "actions", "data-dialog-only": "1" }, el("button", { class: "btn ghost", type: "button", text: "Back", onclick: openAccountMenu }), el("button", { class: "btn ghost", type: "button", text: "Close", onclick: () => dialog.close() }))]);
  const send = async (method, data) => { msg.textContent = ""; try { await api("/api/agent-wallet", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data || {}) }); openAgentWallet(); } catch (e) { msg.textContent = e.message; body.querySelectorAll("button").forEach((b) => { b.disabled = false; }); } };
  const limitInputs = (w) => {
    const per = el("input", { type: "number", min: "1", step: "1", inputmode: "decimal", value: w ? String(w.maxOrder) : "", placeholder: "e.g. 25", "aria-label": "Limit per order in dollars" });
    const day = el("input", { type: "number", min: "1", step: "1", inputmode: "decimal", value: w ? String(w.maxDay) : "", placeholder: "e.g. 100", "aria-label": "Limit per day in dollars" });
    return { per, day, node: el("div", { class: "aw-limits" }, el("label", { class: "field" }, el("span", { text: "Most per order ($)" }), per), el("label", { class: "field" }, el("span", { text: "Most per day ($)" }), day)) };
  };
  let w, log = [];
  try { ({ wallet: w, activity: log = [] } = await api("/api/agent-wallet")); } catch (e) { body.replaceChildren(el("p", { class: "err", text: e.message })); return; }
  if (!w) {
    const key = el("input", { type: "password", autocomplete: "off", placeholder: "wk_…", "aria-label": "OutLayer wallet key" });
    const L = limitInputs(null);
    body.replaceChildren(
      el("ol", { class: "aw-steps" },
        el("li", {}, "Create an agent wallet at ", el("a", { href: "https://app.outlayer.ai", target: "_blank", rel: "noopener", text: "app.outlayer.ai" }), " (Custody, Wallets). In its policy, allow evm_sign and save."),
        el("li", { text: "Paste the wallet key (it starts with wk_) and choose your limits." }),
        el("li", { text: "Make a key with Can trade ticked under Connect your AI, and install the Clue plugin." })),
      el("label", { class: "field" }, el("span", { text: "OutLayer wallet key" }), key), L.node,
      el("button", { class: "btn primary", type: "button", text: "Connect wallet", onclick: (ev) => { ev.currentTarget.disabled = true; send("POST", { key: key.value.trim(), maxOrder: Number(L.per.value), maxDay: Number(L.day.value) }); } }));
    return;
  }
  const L = limitInputs(w);
  body.replaceChildren(
    el("div", { class: "acct-addr" }, el("span", { class: "label", text: "Agent wallet (OutLayer)" }), el("code", { text: w.address }), copyBtn(w.address)),
    el("div", { class: `aw-state ${w.enabled ? "on" : ""}` }, el("b", { text: w.enabled ? "On: your AI agent can trade" : "Off: your AI agent cannot trade" }),
      el("span", { class: "muted small", text: `Used today: $${w.spentToday} of $${w.maxDay}` })),
    el("button", { class: `btn ${w.enabled ? "" : "primary"}`, type: "button", text: w.enabled ? "Switch off" : "Switch on", onclick: () => send("PATCH", { enabled: !w.enabled }) }),
    L.node,
    el("button", { class: "btn", type: "button", text: "Save limits", onclick: () => send("PATCH", { maxOrder: Number(L.per.value), maxDay: Number(L.day.value) }) }),
    el("p", { class: "muted small", text: "To fund it, ask your AI agent where to send money, or use Add money in your Portfolio." }),
    el("button", { class: "btn small", type: "button", style: "color:var(--no)", text: "Disconnect wallet", onclick: () => send("DELETE") }),
    el("h3", { text: "What your AI agent asked for" }),
    log.length ? el("div", { class: "aw-log" }, ...log.map((x) => el("div", { class: `aw-row ${x.status}` },
      el("span", { class: "num", text: new Date(x.at).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) }),
      el("span", { text: x.kind === "order" ? `${x.side === "SELL" ? "Sell" : "Buy"}${x.side === "BUY" ? ` $${Number(x.usd).toFixed(2)}` : ""}${x.price ? ` at ${Math.round(x.price * 100)}¢` : ""}` : x.kind === "signin" ? "Sign-in to Polymarket" : x.kind === "approval" ? "Trading permission" : `Request: ${x.kind}` }),
      el("b", { text: x.status === "signed" ? "Signed" : x.status === "refused" ? "Refused" : x.status === "pending" ? "Signing" : "Failed" }),
      x.reason ? el("small", { class: "muted", text: x.reason }) : null)))
      : el("p", { class: "muted small", text: "Nothing yet. Every request your AI agent makes shows here, signed or refused." }));
}
async function signOut() {
  dialog.close();
  try { await post("/api/wallet/disconnect", {}); } catch { /* session may already be gone */ }
  await forgetPrivy();
  tradingSetup = null;
  await refreshAccount();
  if (location.hash.startsWith("#/saved")) route();
}
const shortName = (s = "") => (s.length > 18 ? `${s.slice(0, 8)}…${s.slice(-6)}` : s);
$("account-open").addEventListener("click", async () => {
  if (!user) return openAccountDialog();
  openAccountMenu();
});
window.installClueTheme?.();
const topBar = document.querySelector(".top");
addEventListener("scroll", () => topBar.classList.toggle("scrolled", scrollY > 8), { passive: true });

/* ---------- router ---------- */
function parse() {
  const raw = location.hash.slice(1) || "/";
  const [path, query = ""] = raw.split("?");
  return { parts: path.split("/").filter(Boolean), qs: new URLSearchParams(query) };
}
async function route() {
  const token = ++navToken;
  const { parts, qs } = parse();
  window.scrollTo(0, 0);
  app.focus({ preventScroll: true });
  const stale = () => token !== navToken;
  if (parts[0] === "event" && parts[1]) { setNav("event"); return eventView(parts[1], qs.get("m"), stale); }
  if (parts[0] === "ask") { setNav("ask"); return askView(qs, stale); }
  if (parts[0] === "saved") { setNav("saved"); return savedView(parts[1], stale); }
  if (parts[0] === "agents") { setNav("agents"); return agentsView(); }
  if (parts[0] === "connect") { setNav(""); return connectView(parts[1] || ""); }
  if (parts[0] === "approve") { setNav("agents"); return approveView(parts[1] || ""); }
  if (parts[0] === "budget") { setNav("agents"); return budgetView(parts[1] || ""); }
  if (parts[0] === "docs") { setNav(""); return docsView(parts[1]); }
  if (parts[0] === "portfolio" && parts[1] === "polymarket") { setNav("portfolio"); const r = await portfolioView(stale); if (!stale()) app.prepend(venueSwitch("portfolio", "polygon")); return r; }
  if (parts[0] === "portfolio") { setNav("portfolio"); return worldPortfolioView(stale); }
  if (parts[0] === "m" && parts[1]) { setNav("markets"); return marketPageView(decodeURIComponent(parts[1]), stale, qs); }
  if (parts[0] === "markets") { setNav("markets"); return marketsView(qs, stale); }
  if (parts[0] === "card") { setNav(""); return cardView(parts[1] || ""); }
  if (parts[0] === "takes") { setNav("takes"); return homeView(stale); }
  if (parts[0] === "take") { setNav("takes"); return takeView(qs, stale); }
  if (parts[0] === "t" && parts[1]) { setNav("takes"); return takePageView(parts[1], stale); }
  if (parts[0] === "leaders") { setNav("leaders"); return leadersView(stale); }
  if (parts[0] === "f" && parts[1]) { setNav("leaders"); return forecasterView(parts[1], stale); }
  if (parts[0] === "board" || qs.get("q") || qs.get("tag") || qs.get("sort")) {
    setNav("board");
    buildCategories(qs.get("q") ? null : qs.get("tag") || "");
    return boardView(qs.get("tag") || "", qs.get("q") || "", stale, qs.get("sort") || "trending");
  }
  setNav("markets");
  return marketsView(qs, stale);
}
window.addEventListener("hashchange", route);

/* ---------- takes: home, markets, a take, the leaderboard ---------- */
function payPicker(st, onChange) {
  const box = el("div", { class: "seg pay", role: "group", "aria-label": "Pay with" });
  const draw = () => box.replaceChildren(...[["usdc", "USDC"], ["sol", "SOL"]].map(([k, t]) => el("button", { type: "button", "aria-pressed": String(st.pay === k), text: `Pay with ${t}`, onclick: () => { st.pay = k; draw(); if (onChange) onChange(); } })));
  draw();
  return { box, draw };
}
const followed = () => { try { return JSON.parse(localStorage.getItem("clue:follows") || "[]").filter((x) => typeof x === "string"); } catch { return []; } };
const setFollowed = (list) => { try { localStorage.setItem("clue:follows", JSON.stringify([...new Set(list)].slice(0, 20))); } catch { /* storage blocked */ } };
function followButton(addr) {
  const b = el("button", { class: "btn small", type: "button" });
  const draw = () => { const on = followed().includes(addr); b.textContent = on ? "Following" : "Follow"; b.setAttribute("aria-pressed", String(on)); };
  b.addEventListener("click", () => { const l = followed(); setFollowed(l.includes(addr) ? l.filter((x) => x !== addr) : [...l, addr]); draw(); });
  draw();
  return b;
}
const sourceLinks = (urls) => (urls && urls.length ? el("div", { class: "take-sources" }, el("span", { class: "muted small", text: "Sources behind this take" }), ...urls.map((u) => { let h = u; try { h = new URL(u).hostname.replace(/^www\./, ""); } catch { /* keep the raw text */ } return el("a", { class: "src", href: u, target: "_blank", rel: "noopener noreferrer", text: h }); })) : null);
const shortAddr = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");
const onDay = (iso) => { try { return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); } catch { return ""; } };
const cents = (p) => `${Math.round(p * 100)}¢`;
const solscanTx = (sig) => `https://solscan.io/tx/${encodeURIComponent(sig)}`;
const mkErr = (e) => (/reject|denied|cancel|declin/i.test(String(e && e.message)) ? "You cancelled in your wallet." : (e && e.message) || "Something went wrong.");

function standingBadge(s, side) {
  if (!s || s.status !== "resolved") return el("span", { class: "pill open", text: "Open" });
  return el("span", { class: `pill ${s.right ? "right" : "wrong"}`, text: s.right ? "Called it" : "Missed" });
}

function takeCard(t) {
  const r = t.record;
  return el("a", { class: "card take-item", href: `#/t/${t.id}` },
    el("div", { class: "take-item-top" }, el("span", { class: "who", text: shortAddr(r.owner) }), standingBadge(t.standing), el("span", { class: "muted small", text: onDay(t.sealedAt || t.createdAt) })),
    el("p", { class: "take-item-text", text: `“${r.text}”` }),
    el("div", { class: "take-item-meta" }, el("span", { class: `side ${r.side}`, text: `${r.side === "yes" ? "Yes" : "No"} at ${r.priceCents}¢` }), el("span", { text: `${r.confidence}% sure` }), t.market ? el("span", { class: "muted", text: t.market.title }) : null, r.sources && r.sources.length ? el("span", { class: "muted", text: `${r.sources.length} source${r.sources.length === 1 ? "" : "s"}` }) : null));
}

function leaderRows(leaders) {
  if (!leaders.length) return el("p", { class: "muted", text: "No takes yet. The first sealed take starts the board." });
  return el("ol", { class: "leaders" }, ...leaders.map((l, i) => el("li", null,
    el("span", { class: "rk", text: String(i + 1) }), el("a", { class: "who", href: `#/f/${l.owner}`, text: shortAddr(l.owner) }),
    el("span", { class: "lead-stat" }, el("b", { text: l.hitRate === null ? "—" : `${l.hitRate}%` }), el("small", { class: "muted", text: l.resolved ? `${l.right} of ${l.resolved} called` : `${l.takes} open` })))));
}

async function homeView(stale) {
  document.title = "Clue — forecasters you can check";
  const feed = el("div", { class: "take-feed" }, el("p", { class: "loading", role: "status", text: "Loading…" }));
  const follows = followed();
  const board = el("div", { class: "card side-card" }, el("p", { class: "loading", role: "status", text: "Loading…" }));
  const hero = el("section", { class: "landing" },
    el("p", { class: "eyebrow", text: "Takes" }),
    el("h1", { text: "Follow forecasters who can prove they were right." }),
    el("p", { class: "lead", text: "Write your take, seal it on Solana before the event, and back it with real money. Every call is timestamped and checked against how the market resolves." }),
    el("div", { class: "landing-actions" }, el("a", { class: "btn primary", href: "#/", text: "Pick a market and make a take" }), el("a", { class: "btn", href: "#/leaders", text: "See the leaderboard" })));
  const how = el("ol", { class: "landing-how" },
    ...[["Ask", "Clue researches any question and shows its sources."], ["Take", "Say what you think and how sure you are."], ["Seal", "Your take is hashed and written to Solana by your own wallet."], ["Back it", "Put money behind it, or fade someone else’s take."]].map(([h, p], i) => el("li", null, el("b", { text: `${i + 1}. ${h}` }), el("span", { text: p }))));
  const mode = { v: follows.length ? "following" : "all" };
  const tabs = el("div", { class: "seg tabs", role: "group", "aria-label": "Which takes" });
  const drawTabs = () => tabs.replaceChildren(...[["following", `Following${follows.length ? ` (${follows.length})` : ""}`], ["all", "Everyone"]].map(([k, label]) => el("button", { type: "button", "aria-pressed": String(mode.v === k), text: label, onclick: () => { mode.v = k; drawTabs(); loadFeed(); } })));
  app.replaceChildren(hero, how, el("div", { class: "home-grid" }, el("section", null, el("div", { class: "feed-head" }, el("h2", { text: "Takes" }), tabs), feed), el("aside", null, el("h2", { text: "Top forecasters" }), board)));
  async function loadFeed() {
    feed.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading…" }));
    try {
      const d = await api(mode.v === "following" && follows.length ? `/api/takes?owners=${follows.map(encodeURIComponent).join(",")}` : "/api/takes");
      if (stale()) return;
      feed.replaceChildren(...(d.takes.length ? d.takes.slice(0, 10).map(takeCard) : [el("div", { class: "card empty" }, el("p", { text: mode.v === "following" ? "The wallets you follow have not posted a take yet." : "No takes yet. Be the first." }), el("a", { class: "btn primary", href: "#/", text: "Pick a market" }))]));
    } catch (e) { if (!stale()) feed.replaceChildren(errBox("Couldn’t load takes", e.message, route)); }
  }
  drawTabs(); loadFeed();
  const l = await api("/api/leaderboard").then((value) => ({ status: "fulfilled", value }), () => ({ status: "rejected" }));
  if (stale()) return;
  board.replaceChildren(l.status === "fulfilled" ? leaderRows(l.value.leaders.slice(0, 8)) : el("p", { class: "muted", text: "The leaderboard is unavailable right now." }), el("a", { class: "small", href: "#/leaders", text: "Full leaderboard →" }));
}

async function leadersView(stale) {
  document.title = "Leaderboard — Clue";
  const box = el("div", { class: "card side-card" }, el("p", { class: "loading", role: "status", text: "Loading…" }));
  app.replaceChildren(el("h1", { text: "Leaderboard" }), el("p", { class: "muted", text: "Ranked by how often a wallet’s sealed takes came true, once the markets resolve. Everyone on it proved their wallet by sealing on Solana." }), box);
  try { const d = await api("/api/leaderboard"); if (!stale()) box.replaceChildren(leaderRows(d.leaders)); }
  catch (e) { if (!stale()) box.replaceChildren(errBox("Couldn’t load the leaderboard", e.message, route)); }
}

async function forecasterView(addr, stale) {
  document.title = `${shortAddr(addr)} — Clue`;
  const box = el("div", { class: "take-feed" }, el("p", { class: "loading", role: "status", text: "Loading…" }));
  const copy = el("div", { class: "card copy-card", hidden: true });
  app.replaceChildren(el("a", { class: "crumb", href: "#/leaders", text: "← Leaderboard" }), el("div", { class: "who-head" }, el("h1", { text: shortAddr(addr) }), followButton(addr)), el("p", { class: "muted" }, "Wallet ", el("a", { href: `https://solscan.io/account/${encodeURIComponent(addr)}`, target: "_blank", rel: "noopener noreferrer", text: "view on Solscan ↗" })), copy, box);
  try {
    const d = await api(`/api/takes?owner=${encodeURIComponent(addr)}`);
    if (stale()) return;
    box.replaceChildren(...(d.takes.length ? d.takes.map(takeCard) : [el("p", { class: "muted", text: "No takes from this wallet." })]));
    const open = d.takes.filter((t) => t.standing.status === "open");
    if (open.length) {
      const pst = { pay: "usdc" };
      const S = window.clueSolana, amt = el("input", { type: "number", min: "1", step: "1", value: "5", "aria-label": "Dollars per take" });
      const msg = el("p", { class: "take-status", role: "status" }), go = el("button", { class: "btn primary", type: "button", text: `Back all ${open.length} open take${open.length === 1 ? "" : "s"}` });
      copy.hidden = false;
      copy.replaceChildren(el("h2", { text: "Trade with them" }), el("p", { class: "muted", text: "Back every open take at once. Your wallet asks you to approve once. Each order goes to World as its own trade." }), el("label", { class: "take-field" }, el("span", { text: "Dollars per take" }), amt), el("div", { class: "take-field" }, el("span", { text: "How you pay" }), payPicker(pst).box), go, msg);
      S.access().then((a) => { if (!a.allowed) { go.disabled = true; msg.textContent = "Trading is not available in your country."; } }).catch(() => {});
      go.addEventListener("click", async () => {
        go.disabled = true; msg.classList.remove("bad"); msg.textContent = "";
        try {
          await S.connect();
          const items = [];
          for (const t of open) { const m = await S.worldMarket(t.record.marketId); items.push({ market: m, isYes: t.record.side === "yes", usd: Number(amt.value) }); }
          await S.checkFunds(pst.pay, Number(amt.value), items.length);
          await S.worldOrders(items, pst.pay);
          msg.textContent = `Done. ${items.length} order${items.length === 1 ? "" : "s"} placed.`;
        } catch (e) { msg.classList.add("bad"); msg.textContent = mkErr(e); }
        go.disabled = false;
      });
    }
  }
  catch (e) { if (!stale()) box.replaceChildren(errBox("Couldn’t load takes", e.message, route)); }
}

/* ---------- markets: the board, a market page, and your positions ---------- */
const CAT_LABEL = { crypto: "Crypto", culture: "Culture", economics: "Economy", finance: "Finance", politics: "Politics", sports: "Sports", weather: "Weather" };
const usd2 = (n) => `$${Number(n || 0).toFixed(2)}`;
const signedUsd = (n) => `${n >= 0 ? "+" : "−"}$${Math.abs(n).toFixed(2)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function venueSwitch(where, cur) {
  const to = where === "portfolio" ? { solana: "#/portfolio", polygon: "#/portfolio/polymarket" } : { solana: "#/", polygon: "#/board" };
  return el("nav", { class: "venue", "aria-label": "Which markets" }, el("a", { href: to.solana, "aria-current": cur === "solana" ? "page" : null, text: "Solana · World" }), el("a", { href: to.polygon, "aria-current": cur === "polygon" ? "page" : null, text: "Polygon · Polymarket" }));
}
// The signed-in person's Solana address. Privy restores it a moment after the page opens, so wait a little.
async function solAddress(ms = 0) {
  if (user && String(user.id).startsWith("privy:")) { try { await loadPrivy(); } catch { /* sign-in unavailable */ } }
  const S = window.clueSolana;
  let a = S && S.address();
  for (const end = Date.now() + ms; !a && Date.now() < end; a = S.address()) await sleep(300);
  return a;
}

function marketRow(m, e) {
  return el("a", { class: "mk-row", href: `#/m/${encodeURIComponent(m.ticker)}` },
    el("span", { class: "mk-name", text: m.title || e.title }),
    el("span", { class: "mk-prices" }, el("b", { class: "yes", text: `Yes ${cents(m.yes)}` }), el("b", { class: "no", text: `No ${cents(m.no)}` })));
}

async function marketsView(qs, stale) {
  document.title = "Clue — prediction markets on Solana";
  const cat = qs.get("c") || "", q = (qs.get("q") || "").trim();
  const hero = !cat && !q ? el("section", { class: "landing" },
    el("p", { class: "eyebrow", text: "Prediction markets on Solana" }),
    el("h1", { text: "Buy Yes or No on what happens next." }),
    el("p", { class: "lead", text: "Crypto, politics, the economy, sports and more. Research any market, make your call, and follow forecasters who can prove they were right." }),
    el("div", { class: "landing-actions" }, el("a", { class: "btn primary", href: "#/ask", text: "Research a question" }), el("a", { class: "btn", href: "#/takes", text: "See takes" }), el("a", { class: "btn", href: "#/leaders", text: "Leaderboard" }))) : null;
  const chips = el("nav", { class: "chips", "aria-label": "Categories" });
  const drawChips = (cats) => chips.replaceChildren(...[["", "All"], ...cats.map((c) => [c, CAT_LABEL[c] || c[0].toUpperCase() + c.slice(1)])].map(([c, label]) => el("a", { class: "chipb", href: c ? `#/markets?c=${c}` : "#/", "aria-current": c === cat ? "page" : null, text: label })));
  drawChips(Object.keys(CAT_LABEL));
  const search = el("input", { type: "search", class: "take-search", placeholder: "Search markets", value: q, "aria-label": "Search markets" });
  search.addEventListener("keydown", (e) => { if (e.key === "Enter") location.hash = `#/markets?${cat ? `c=${cat}&` : ""}q=${encodeURIComponent(search.value.trim())}`; });
  const grid = el("div", { class: "mk-grid", "aria-busy": "true" }, Array.from({ length: 6 }, () => el("div", { class: "skeleton" })));
  const takes = el("section", { class: "mk-takes" });
  app.replaceChildren(...[hero, el("div", { class: "mk-bar" }, chips, search), grid, takes].filter(Boolean));
  api("/api/world/categories").then((d) => { if (!stale() && d.categories.length) drawChips(d.categories); }).catch(() => {});
  try {
    const d = await api(`/api/world/events?${cat ? `category=${encodeURIComponent(cat)}&` : ""}${q ? `q=${encodeURIComponent(q)}` : ""}`);
    if (stale()) return;
    grid.removeAttribute("aria-busy");
    if (!d.events.length) { grid.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "No open markets found" }), el("p", { class: "muted", text: "Try another word or category, or ask Clue to research the question." }), el("a", { class: "btn primary", href: `#/ask${q ? `?q=${encodeURIComponent(q)}` : ""}`, text: "Ask Clue" }))); return; }
    grid.replaceChildren(...d.events.map((e) => el("section", { class: "card mk-card" },
      el("div", { class: "mk-head" }, e.image ? el("img", { src: e.image, alt: "", width: 40, height: 40, loading: "lazy", onerror: (ev) => ev.currentTarget.remove() }) : null, el("div", null, el("h2", { text: e.title }), e.subtitle ? el("p", { class: "muted small", text: e.subtitle }) : null)),
      el("div", { class: "mk-rows" }, ...e.markets.slice(0, 4).map((m) => marketRow(m, e))),
      e.markets.length > 4 ? el("a", { class: "small", href: `#/m/${encodeURIComponent(e.markets[0].ticker)}`, text: `${e.markets.length - 4} more in this event →` }) : null)));
  } catch (e) { if (!stale()) grid.replaceWith(errBox("Couldn’t load markets", e.message, route)); return; }
  if (!cat && !q) {
    try {
      const t = await api("/api/takes");
      if (stale() || !t.takes.length) return;
      takes.replaceChildren(el("div", { class: "feed-head" }, el("h2", { text: "Latest takes" }), el("a", { class: "small", href: "#/takes", text: "All takes →" })), ...t.takes.slice(0, 3).map(takeCard));
    } catch { /* the board does not depend on takes */ }
  }
}

async function marketPageView(ticker, stale, qs = new URLSearchParams()) {
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading…" }));
  const S = window.clueSolana, crumb = el("a", { class: "crumb", href: "#/", text: "← Markets" });
  let m;
  try { m = await S.worldMarket(ticker); if (!m) throw new Error("This market was not found."); }
  catch (e) { if (!stale()) app.replaceChildren(crumb, errBox("Couldn’t load this market", e.message, route)); return; }
  if (stale()) return;
  document.title = `${m.title} — Clue`;
  const st = { side: qs.get("side") === "no" ? "no" : "yes", usd: Math.min(10000, Math.max(1, Number(qs.get("usd")) || 10)), pay: "usdc", busy: false, allowed: true, addr: null, positions: [] };
  const open = m.status === "active" && m.yes && m.no;
  const status = el("p", { class: "take-status", role: "status" }), say = (t, bad) => { status.textContent = t || ""; status.classList.toggle("bad", !!bad); };
  const funds = el("p", { class: "muted small", role: "status" });
  const geo = el("p", { class: "take-status bad" });
  const sideBox = el("div", { class: "seg buy-side", role: "group", "aria-label": "Which side to buy" });
  const amount = el("input", { type: "number", min: "1", step: "1", value: String(st.usd), "aria-label": "Amount in dollars", oninput: () => { st.usd = Number(amount.value); drawBuy(); } });
  const summary = el("p", { class: "take-stats", "aria-live": "polite" });
  const buyBtn = el("button", { class: "btn primary", type: "button" });
  const posBox = el("section", { class: "card pos-card", hidden: true });
  const resolved = m.result === "yes" || m.result === "no";
  function drawBuy() {
    sideBox.replaceChildren(...["yes", "no"].map((k) => el("button", { type: "button", "aria-pressed": String(st.side === k), class: k, text: `${k === "yes" ? "Yes" : "No"} ${cents(m[k])}`, onclick: () => { st.side = k; drawBuy(); } })));
    const px = m[st.side], pay = S.payoutIfRight(st.usd, px);
    summary.textContent = pay ? `$${st.usd} buys ${pay.shares.toFixed(2)} shares of ${st.side === "yes" ? "Yes" : "No"}. They pay $${pay.payout.toFixed(2)} if it comes true, nothing if not.` : "";
    buyBtn.textContent = st.busy ? "Working…" : st.addr ? `Buy ${st.side === "yes" ? "Yes" : "No"} for $${st.usd || 0}` : "Sign in to buy";
    buyBtn.disabled = st.busy || !st.allowed || !(st.usd >= 1);
  }
  buyBtn.addEventListener("click", async () => {
    if (st.busy) return; st.busy = true; say(""); drawBuy();
    try {
      st.addr = await S.connect(); await S.checkFunds(st.pay, st.usd);
      const r = await S.worldOrder({ market: m, isYes: st.side === "yes", usd: st.usd, pay: st.pay });
      say("Done. Your order went through."); status.append(" ", el("a", { href: solscanTx(r.signature), target: "_blank", rel: "noopener noreferrer", text: "See it on Solana ↗" }));
      setTimeout(loadPositions, 4000);
    } catch (e) { say(mkErr(e), true); }
    st.busy = false; drawBuy();
  });
  async function loadPositions() {
    if (!st.addr) return;
    try { st.positions = (await S.positions(st.addr)).filter((p) => p.ticker === m.ticker); } catch { st.positions = []; }
    if (stale()) return; drawPositions();
  }
  function drawPositions() {
    posBox.hidden = !st.positions.length;
    posBox.replaceChildren(...(st.positions.length ? [el("h2", { text: "Your position" }), ...st.positions.map((p) => positionBlock(p, { onSold: () => setTimeout(loadPositions, 4000) }))] : []));
  }
  const takesBox = el("section", { class: "mk-takes-col" }, el("h2", { text: "Takes on this market" }), el("p", { class: "loading", role: "status", text: "Loading…" }));
  const head = el("div", { class: "card mk-page" },
    el("p", { class: "muted small", text: m.eventTitle }), el("h1", { text: m.title }),
    el("div", { class: "mk-meta" }, el("span", { class: "tag " + (open ? "live" : "ended"), text: resolved ? `Resolved ${m.result.toUpperCase()}` : open ? "Open" : "Closed" }), m.closeTime ? el("span", { text: `Closes ${onDay(m.closeTime * 1000)}` }) : null, m.volume ? el("span", { text: `$${Math.round(m.volume).toLocaleString()} traded` }) : null),
    open ? el("div", { class: "chance" }, el("b", { text: `${Math.round(m.yes * 100)}% chance` }), el("div", { class: "bar", role: "img", "aria-label": `${Math.round(m.yes * 100)} percent chance of Yes` }, el("i", { style: `width:${Math.round(m.yes * 100)}%` }))) : null,
    m.rules ? el("details", { class: "muted small" }, el("summary", { text: "How it resolves" }), el("p", { text: m.rules })) : null);
  const buy = open ? el("section", { class: "card buy-card" }, el("h2", { text: "Buy" }), sideBox,
    el("label", { class: "take-field" }, el("span", { text: "Amount in dollars" }), amount), el("div", { class: "take-field" }, el("span", { text: "How you pay" }), payPicker(st, drawBuy).box),
    summary, funds, buyBtn, status, geo,
    el("div", { class: "take-actions" }, el("a", { class: "btn small", href: `#/take?m=${encodeURIComponent(m.ticker)}`, text: "Make a take on this" }), el("a", { class: "btn small", href: `#/ask?q=${encodeURIComponent(m.title)}`, text: "Research it" }))) : null;
  app.replaceChildren(crumb, head, el("div", { class: "mk-cols" }, el("div", null, ...kids(buy, posBox)), takesBox));
  drawBuy();
  S.access().then((a) => { st.allowed = !!a.allowed; if (!a.allowed) geo.textContent = a.reason === "unknown" ? "We could not confirm your country, so trading is off for this visit." : "Trading is not available in your country. You can still read, research and make takes."; drawBuy(); }).catch(() => {});
  api(`/api/takes?market=${encodeURIComponent(m.ticker)}`).then((d) => { if (!stale()) takesBox.replaceChildren(el("h2", { text: "Takes on this market" }), ...(d.takes.length ? d.takes.slice(0, 8).map(takeCard) : [el("p", { class: "muted", text: "No takes yet. Be the first to seal one." })])); }).catch(() => { takesBox.remove(); });
  st.addr = await solAddress(user ? 12000 : 0);
  if (stale()) return;
  drawBuy();
  if (st.addr) {
    S.balances().then((b) => { funds.textContent = `Your wallet holds $${b.usdc.toFixed(2)} USDC and ${b.sol.toFixed(3)} SOL.`; }).catch(() => {});
    loadPositions();
  }
}

// One position: numbers, Sell, Share.
function positionBlock(p, { onSold } = {}) {
  const S = window.clueSolana, st = { busy: false };
  const gain = p.pnl === null ? null : p.pnl;
  const msg = el("p", { class: "take-status", role: "status" }), share = el("div", { class: "share-panel" });
  const amount = el("input", { type: "number", min: "0.01", step: "0.01", max: String(p.shares), value: String(Math.floor(p.shares * 100) / 100), "aria-label": "Shares to sell" });
  const sell = el("button", { class: "btn", type: "button", text: "Sell" });
  sell.addEventListener("click", async () => {
    if (st.busy) return; st.busy = true; sell.disabled = true; msg.classList.remove("bad"); msg.textContent = "";
    try {
      await S.connect();
      const r = await S.worldSell({ position: p, shares: Number(amount.value) });
      msg.textContent = "Sold. The money is in your wallet as USDC."; msg.append(" ", el("a", { href: solscanTx(r.signature), target: "_blank", rel: "noopener noreferrer", text: "See it on Solana ↗" }));
      if (onSold) onSold();
    } catch (e) { msg.classList.add("bad"); msg.textContent = mkErr(e); }
    st.busy = false; sell.disabled = false;
  });
  const data = { kind: "open", question: p.question || p.title, side: p.side === "yes" ? "Yes" : "No", entry: p.entry, shares: p.shares, paid: p.paid, now: p.mark, path: `/#/m/${encodeURIComponent(p.ticker)}` };
  return el("div", { class: "pos" },
    el("div", { class: "pos-top" }, el("a", { class: "pos-title", href: `#/m/${encodeURIComponent(p.ticker)}`, text: p.title || p.question }), el("span", { class: `side ${p.side}`, text: p.side === "yes" ? "Yes" : "No" })),
    el("div", { class: "pos-nums" },
      el("span", null, el("small", { class: "muted", text: "Shares" }), el("b", { text: p.shares.toFixed(2) })),
      el("span", null, el("small", { class: "muted", text: "Bought at" }), el("b", { text: p.entry ? cents(p.entry) : "—" })),
      el("span", null, el("small", { class: "muted", text: "Now" }), el("b", { text: p.mark ? cents(p.mark) : "—" })),
      el("span", null, el("small", { class: "muted", text: "Worth" }), el("b", { text: p.value === null ? "—" : usd2(p.value) })),
      el("span", { class: gain === null ? "" : gain >= 0 ? "pos-up" : "pos-down" }, el("small", { class: "muted", text: "Profit" }), el("b", { text: gain === null ? "—" : signedUsd(gain) }))),
    el("div", { class: "pos-actions" }, el("label", { class: "pos-sell" }, el("span", { class: "muted small", text: "Shares to sell" }), amount), sell,
      el("button", { class: "btn small", type: "button", text: "Share", onclick: () => openShare(data, share) })),
    msg, share);
}

async function worldPortfolioView(stale) {
  document.title = "Portfolio — Clue";
  if (!user) {
    app.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "Your portfolio" }), el("p", { class: "muted", text: "Sign in to see what you hold and how it is doing." }), el("button", { class: "btn primary", type: "button", text: "Sign in", onclick: openAccountDialog })));
    document.addEventListener("clue:account", () => { if (location.hash.startsWith("#/portfolio")) route(); }, { once: true });
    return;
  }
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Opening your portfolio…" }));
  const S = window.clueSolana, addr = await solAddress(15000);
  if (stale()) return;
  if (!addr) { app.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "Your portfolio" }), el("p", { class: "muted", text: "Sign in with email, Google, Phantom or Solflare to see your Solana positions." }), el("button", { class: "btn primary", type: "button", text: "Sign in", onclick: () => S.connect().then(route).catch(() => {}) }))); return; }
  const box = el("div", { class: "pf-world" });
  const wallet = el("div", { class: "card copy-card" }, el("small", { class: "muted", text: "Your Solana wallet. Send SOL or USDC here to trade." }), el("code", { class: "addr", text: addr }), el("button", { class: "btn small", type: "button", text: "Copy", onclick: async (ev) => { try { await navigator.clipboard.writeText(addr); ev.currentTarget.textContent = "Copied"; } catch { /* clipboard blocked */ } } }));
  app.replaceChildren(el("h1", { text: "Portfolio" }), wallet, box);
  let positions = [];
  try { positions = await S.positions(addr); } catch (e) { if (!stale()) box.replaceChildren(errBox("Couldn’t load your positions", e.message, route)); return; }
  if (stale()) return;
  const value = positions.reduce((n, p) => n + (p.value || 0), 0), paid = positions.reduce((n, p) => n + (p.paid || 0), 0), pnl = positions.reduce((n, p) => n + (p.pnl || 0), 0);
  const stat = (label, v, tone = "") => el("div", { class: `card pf-stat ${tone}` }, el("small", { class: "muted", text: label }), el("b", { class: "num", text: v }));
  const bal = el("div", { class: "pf-summary" }, stat("In positions", usd2(value), "big"), stat("Paid", usd2(paid)), stat("Open profit", signedUsd(pnl), pnl > 0 ? "pos" : pnl < 0 ? "neg" : ""));
  S.balances().then((b) => { if (!stale()) bal.append(stat("USDC", usd2(b.usdc)), stat("SOL", b.sol.toFixed(3))); }).catch(() => {});
  if (!positions.length) { box.replaceChildren(bal, el("div", { class: "card empty" }, el("p", { class: "muted", text: "No open positions yet. Buy Yes or No on any market and it shows up here." }), el("a", { class: "btn primary", href: "#/", text: "Browse markets" }))); return; }
  box.replaceChildren(bal, el("div", { class: "card pos-list" }, ...positions.map((p) => positionBlock(p, { onSold: () => setTimeout(route, 4500) }))));
}

async function takeView(qs, stale) {
  const ticker = qs.get("m") || "";
  const back = el("a", { class: "crumb", href: "#/takes", text: "← All markets" });
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading…" }));
  const S = window.clueSolana;
  let m;
  try { m = await S.worldMarket(ticker); if (!m || !m.yes) throw new Error("This market is not open."); }
  catch (e) { if (!stale()) app.replaceChildren(back, errBox("Couldn’t load this market", e.message, route)); return; }
  if (stale()) return;
  document.title = "Make a take — Clue";
  const st = { side: qs.get("side") === "no" ? "no" : "yes", conf: Math.min(99, Math.max(1, Number(qs.get("conf")) || 60)), stake: 5, wallet: null, sealed: null, takeId: null, busy: false, allowed: true, sources: [], pay: "usdc" };
  const text = el("textarea", { class: "take-text", maxlength: "280", rows: "3", placeholder: "Your take, in a sentence", "aria-label": "Your take" });
  text.value = (qs.get("t") || "").slice(0, 280);
  const conf = el("input", { type: "range", min: "1", max: "99", value: String(st.conf), "aria-label": "How sure you are", oninput: () => { st.conf = Number(conf.value); draw(); } });
  const stake = el("input", { type: "number", min: "1", step: "1", value: String(st.stake), "aria-label": "Amount in dollars", oninput: () => { st.stake = Number(stake.value); draw(); } });
  const sideBox = el("div", { class: "seg", role: "group", "aria-label": "Your side" });
  const stats = el("p", { class: "take-stats", "aria-live": "polite" });
  const confLabel = el("strong");
  const actions = el("div", { class: "take-actions" });
  const status = el("p", { class: "take-status", role: "status" });
  const geo = el("p", { class: "take-status bad" });
  const funds = el("p", { class: "muted small", role: "status" });
  const say = (msg, bad) => { status.textContent = msg || ""; status.classList.toggle("bad", !!bad); };
  const price = () => m[st.side];
  const srcBox = el("div", { class: "take-sources-pick" });
  const rin = el("div");
  const rbox = el("details", { class: "take-research" }, el("summary", { text: "Research this market first (optional)" }), rin);
  let mounted = false;
  const drawSources = (urls) => srcBox.replaceChildren(...(urls.length ? [el("p", { class: "muted small", text: "Sources found. The ones you keep are sealed with your take." }), ...urls.map((u) => { let h = u; try { h = new URL(u).hostname.replace(/^www\./, "") + new URL(u).pathname.slice(0, 40); } catch { /* raw */ } return el("label", { class: "src-pick" }, el("input", { type: "checkbox", checked: st.sources.includes(u), disabled: !!st.sealed, onchange: (ev) => { st.sources = ev.target.checked ? [...st.sources, u] : st.sources.filter((x) => x !== u); } }), el("span", { text: h })); })] : []));
  rbox.addEventListener("toggle", () => {
    if (!rbox.open || mounted) return; mounted = true;
    mountWorkspace(rin, { question: `${m.eventTitle ? m.eventTitle + ": " : ""}${m.title}. ${m.rules || ""}`.slice(0, 600), onResult: (rep) => { const urls = [...new Set((rep.sources || []).map((s) => (typeof s === "string" ? s : s && s.url)).filter((u) => /^https:\/\//.test(u)))].slice(0, 6); st.sources = urls.slice(0, 4); drawSources(urls); } });
  });

  function draw() {
    confLabel.textContent = `${st.conf}% sure`;
    sideBox.replaceChildren(...["yes", "no"].map((k) => el("button", { type: "button", "aria-pressed": String(st.side === k), disabled: !!st.sealed, text: `${k === "yes" ? "Yes" : "No"} ${cents(m[k])}`, onclick: () => { st.side = k; draw(); } })));
    const px = price(), e = S.edge(st.conf, px), pay = S.payoutIfRight(st.stake, px);
    stats.textContent = `The market charges ${cents(px)} for ${st.side === "yes" ? "Yes" : "No"}. Your edge: ${e > 0 ? "+" : ""}${e} points.` + (pay ? ` $${st.stake} pays $${pay.payout.toFixed(2)} if you are right.` : "");
    actions.replaceChildren(...kids(
      !st.wallet ? el("button", { class: "btn primary", type: "button", disabled: st.busy, text: "Sign in to continue", onclick: connect }) : null,
      st.wallet && !st.sealed ? el("button", { class: "btn primary", type: "button", disabled: st.busy, text: st.busy ? "Sealing…" : "Seal my take", onclick: seal }) : null,
      st.sealed && !st.takeId ? el("button", { class: "btn primary", type: "button", disabled: st.busy, text: "Save my take page", onclick: save }) : null,
      st.takeId ? el("a", { class: "btn primary", href: `#/t/${st.takeId}`, text: "Open my take" }) : null,
      st.sealed ? el("a", { class: "btn", href: solscanTx(st.sealed.signature), target: "_blank", rel: "noopener noreferrer", text: "See it on Solana ↗" }) : null,
      st.sealed && st.allowed ? el("button", { class: "btn", type: "button", disabled: st.busy, text: `Back it with $${st.stake}`, onclick: order }) : null));
  }
  async function run(fn) { if (st.busy) return; st.busy = true; say(""); draw(); try { await fn(); } catch (e) { say(mkErr(e), true); } st.busy = false; draw(); }
  const connect = () => run(async () => { st.wallet = await S.connect(); say("Wallet connected."); try { const b = await S.balances(); funds.textContent = `Your wallet holds $${b.usdc.toFixed(2)} USDC and ${b.sol.toFixed(3)} SOL.`; } catch { /* balance is a convenience */ } });
  const save = async () => { const r = await S.saveTake({ record: st.sealed.record, signature: st.sealed.signature }); st.takeId = r.id; };
  const seal = () => run(async () => {
    st.sealed = await S.seal({ text: text.value, confidence: st.conf, marketId: m.ticker, side: st.side, priceCents: Math.round(price() * 100), owner: st.wallet, sources: st.sources });
    text.disabled = true; conf.disabled = true;
    say("Sealed on Solana. It can no longer be changed.");
    try { await save(); say("Sealed on Solana and saved. It can no longer be changed."); } catch (e) { say(`Sealed on Solana. Saving the page failed: ${mkErr(e)}`, true); }
  });
  const order = () => run(async () => {
    await S.checkFunds(st.pay, st.stake);
    const r = await S.worldOrder({ market: m, isYes: st.side === "yes", usd: st.stake, pay: st.pay });
    say("Order placed.");
    actions.append(el("a", { class: "btn", href: solscanTx(r.signature), target: "_blank", rel: "noopener noreferrer", text: "See the order ↗" }));
  });

  app.replaceChildren(back, el("section", { class: "card take-card" },
    el("h1", { text: "Make a take" }), el("p", { class: "muted", text: m.title }), m.rules ? el("p", { class: "muted small", text: m.rules }) : null,
    rbox, srcBox,
    el("label", { class: "take-field" }, el("span", { text: "What do you think will happen?" }), text),
    el("div", { class: "take-field" }, el("span", null, "How sure are you? ", confLabel), conf),
    el("div", { class: "take-field" }, el("span", { text: "Your side" }), sideBox),
    el("label", { class: "take-field" }, el("span", { text: "Amount to back it with, in dollars" }), stake),
    el("div", { class: "take-field" }, el("span", { text: "How you pay" }), payPicker(st).box),
    stats, funds, actions, status, geo));
  draw();
  try { const a = await S.access(); st.allowed = !!a.allowed; if (!a.allowed && !stale()) geo.textContent = "Trading is not available in your country. You can still seal a take."; } catch { st.allowed = true; }
  draw();
}

async function takePageView(id, stale) {
  const S = window.clueSolana;
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading…" }));
  let d;
  try { d = await api(`/api/takes/${encodeURIComponent(id)}`); } catch (e) { if (!stale()) app.replaceChildren(el("a", { class: "crumb", href: "#/", text: "← Home" }), errBox("Couldn’t find this take", e.message, route)); return; }
  if (stale()) return;
  const r = d.take.record, mk = d.market, s = d.standing;
  document.title = `“${r.text.slice(0, 60)}” — Clue`;
  const st = { stake: 5, wallet: null, busy: false, allowed: true, market: null, pay: "usdc" };
  const live = mk ? mk[r.side] : null;
  const verdict = s.status === "resolved" ? (s.right ? `Called it. A $100 stake at ${r.priceCents}¢ would have returned ${s.returnPct >= 0 ? "+" : ""}${s.returnPct}%.` : "The market went the other way.") : mk && mk.closeTime ? `Open. The market closes ${onDay(mk.closeTime * 1000)}.` : "Open.";
  const status = el("p", { class: "take-status", role: "status" });
  const say = (msg, bad) => { status.textContent = msg || ""; status.classList.toggle("bad", !!bad); };
  const actions = el("div", { class: "take-actions" });
  const stake = el("input", { type: "number", min: "1", step: "1", value: "5", "aria-label": "Amount in dollars", oninput: () => { st.stake = Number(stake.value); draw(); } });
  async function run(fn) { if (st.busy) return; st.busy = true; say(""); draw(); try { await fn(); } catch (e) { say(mkErr(e), true); } st.busy = false; draw(); }
  const trade = (same) => run(async () => {
    if (!st.wallet) st.wallet = await S.connect();
    if (!st.market) st.market = await S.worldMarket(r.marketId);
    const isYes = same ? r.side === "yes" : r.side !== "yes";
    await S.checkFunds(st.pay, st.stake);
    const out = await S.worldOrder({ market: st.market, isYes, usd: st.stake, pay: st.pay });
    say(same ? "You backed this take." : "You faded this take.");
    actions.append(el("a", { class: "btn", href: solscanTx(out.signature), target: "_blank", rel: "noopener noreferrer", text: "See the order ↗" }));
  });
  function draw() {
    const open = s.status === "open";
    actions.replaceChildren(...kids(open && st.allowed ? [
      el("button", { class: "btn primary", type: "button", disabled: st.busy, text: `Back it · ${r.side === "yes" ? "Yes" : "No"}${live ? ` ${cents(live)}` : ""}`, onclick: () => trade(true) }),
      el("button", { class: "btn", type: "button", disabled: st.busy, text: `Fade it · ${r.side === "yes" ? "No" : "Yes"}${mk ? ` ${cents(mk[r.side === "yes" ? "no" : "yes"])}` : ""}`, onclick: () => trade(false) })] : null));
  }

  const cardBox = el("div", { class: "share-panel" });
  const list = el("div", { class: "thread" });
  const drawComments = (cs) => list.replaceChildren(...(cs.length ? cs.map((c) => el("div", { class: "comment" }, el("a", { class: "who", href: `#/f/${c.owner}`, text: shortAddr(c.owner) }), el("span", { class: "muted small", text: onDay(c.createdAt) }), el("p", { text: c.text }))) : [el("p", { class: "muted", text: "No replies yet." })]));
  drawComments(d.comments);
  const cbox = el("textarea", { class: "take-text", rows: "2", maxlength: "400", placeholder: "Reply to this take", "aria-label": "Reply" });
  const cstatus = el("p", { class: "take-status", role: "status" });
  const post = el("button", { class: "btn", type: "button", text: "Reply", onclick: async () => {
    post.disabled = true; cstatus.textContent = ""; cstatus.classList.remove("bad");
    try { await S.comment(id, cbox.value); cbox.value = ""; const nd = await api(`/api/takes/${encodeURIComponent(id)}`); drawComments(nd.comments); }
    catch (e) { cstatus.textContent = mkErr(e); cstatus.classList.add("bad"); }
    post.disabled = false;
  } });

  app.replaceChildren(el("a", { class: "crumb", href: "#/", text: "← Home" }),
    el("article", { class: "card take-page" },
      el("div", { class: "take-item-top" }, el("a", { class: "who", href: `#/f/${r.owner}`, text: shortAddr(r.owner) }), standingBadge(s), el("span", { class: "muted small", text: `${d.authorTakes} take${d.authorTakes === 1 ? "" : "s"}` }), followButton(r.owner)),
      el("blockquote", { class: "take-quote", text: `“${r.text}”` }),
      el("div", { class: "take-item-meta" }, el("span", { class: `side ${r.side}`, text: `${r.side === "yes" ? "Yes" : "No"} at ${r.priceCents}¢` }), el("span", { text: `${r.confidence}% sure` }), live ? el("span", { class: "muted", text: `now ${cents(live)}` }) : null),
      mk ? el("p", { class: "muted" }, "On ", el("a", { href: `#/m/${encodeURIComponent(r.marketId)}`, text: mk.title })) : null,
      el("p", { class: "verdict", text: verdict }), sourceLinks(r.sources),
      el("div", { class: "take-actions" }, el("button", { class: "btn small", type: "button", text: "Share on X", onclick: () => {
        const link = `https://www.oncluemarket.xyz/#/t/${id}`;
        const words = `My take, sealed on Solana before the result: “${r.text.slice(0, 160)}” (${r.side === "yes" ? "Yes" : "No"} at ${r.priceCents}¢, ${r.confidence}% sure)`;
        window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(words)}&url=${encodeURIComponent(link)}`, "_blank", "noopener");
      } }), el("button", { class: "btn small", type: "button", text: "Make a card", onclick: () => openShare({ kind: "take", question: mk ? (mk.eventTitle && mk.eventTitle !== mk.title ? `${mk.eventTitle}: ${mk.title}` : mk.title) : r.marketId, side: r.side === "yes" ? "Yes" : "No", entry: r.priceCents / 100, confidence: r.confidence, when: onDay(d.take.sealedAt || d.take.createdAt), status: s.status === "resolved" ? (s.right ? "Called it" : "Missed") : "Open", path: `/#/t/${id}` }, cardBox) }), el("button", { class: "btn small", type: "button", text: "Copy link", onclick: async (ev) => { try { await navigator.clipboard.writeText(`https://www.oncluemarket.xyz/#/t/${id}`); ev.currentTarget.textContent = "Copied"; } catch { /* clipboard blocked */ } } })),
      el("div", { class: "seal" }, el("b", { text: "Sealed on Solana" }), el("span", { class: "muted small", text: `${onDay(d.take.sealedAt || d.take.createdAt)}, before the result. This text cannot be changed without breaking the seal.` }), el("a", { class: "small", href: solscanTx(d.take.signature), target: "_blank", rel: "noopener noreferrer", text: "Check the transaction on Solscan ↗" })),
      cardBox,
      s.status === "open" ? el("label", { class: "take-field" }, el("span", { text: "Amount in dollars" }), stake) : null, s.status === "open" ? el("div", { class: "take-field" }, el("span", { text: "How you pay" }), payPicker(st).box) : null, actions, status),
    el("section", { class: "card thread-card" }, el("h2", { text: "Replies" }), list, cbox, post, cstatus));
  draw();
  try { const a = await S.access(); st.allowed = !!a.allowed; if (!a.allowed && !stale()) say("Trading is not available in your country. You can still read and reply."); } catch { st.allowed = true; }
  draw();
}

/* ---------- a share card made by an AI agent: the link carries the call's numbers, the card is drawn here ---------- */
function cardFromLink(code) {
  let d; try { d = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)))); } catch { return null; }
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : undefined), t = (v, max) => (typeof v === "string" ? v.slice(0, max) : undefined);
  if (!d || !["won", "lost", "open", "placed"].includes(d.kind) || !t(d.question, 300) || !(n(d.entry) > 0 && n(d.entry) < 1)) return null;
  return { kind: d.kind, question: t(d.question, 300), side: t(d.side, 60) || "Yes", entry: n(d.entry), shares: n(d.shares) || 0, paid: n(d.paid), now: n(d.now), payout: n(d.payout), eventSlug: /^[a-z0-9-]{1,200}$/.test(d.eventSlug || "") ? d.eventSlug : undefined };
}
function cardView(code) {
  const data = cardFromLink(code);
  if (!data) { app.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "This card link does not work" }), el("p", { class: "muted", text: "Ask your AI agent to make the card again." }), el("a", { class: "btn primary", href: "#/", text: "Go to Clue" }))); return; }
  const into = el("div", { class: "share-panel" });
  app.replaceChildren(el("div", { class: "card card-page" }, el("h2", { text: "Your card" }), el("p", { class: "muted", text: data.question }), into,
    data.eventSlug ? el("a", { class: "btn small", href: `#/event/${encodeURIComponent(data.eventSlug)}`, text: "Open the market" }) : null));
  openShare(data, into);
}

/* ---------- docs: everything about Clue, in one place ---------- */
// Each section: [id, title, blocks]. A block is a paragraph (string), a list (["ul", ...items]), steps (["ol", ...items]),
// a command (["code", text]) or a link row (["links", [label, href], ...]). Plain text only: nothing here becomes HTML.
const DOCS = [
  ["start", "Getting started", [
    "Clue is a place to research any question about the future, make your own call on it, and trade it. Takes are sealed on Solana from your own wallet, and trades go to World's prediction markets.",
    ["ol", "Open oncluemarket.xyz on your phone or computer.", "Tap Sign in and choose email, Google or a wallet.", "With email or Google, Clue makes a wallet for you. There is nothing to install and no seed phrase to write down.", "Pick a market from Markets, or search for a topic."],
    "Prices on Clue are shown as chances. A Yes at 39¢ means traders put it at about 39%. If the call comes in, each share pays $1.",
  ]],
  ["research", "Research", [
    "Ask any question, with or without a market. Clue searches the web for the latest news and numbers and gives you a short answer you can take in at a glance.",
    ["ul", "The short answer", "The evidence for and against, each with a link to its source", "What to watch next", "How sure the answer is"],
    "Only links the search actually found are shown. Everyone gets 2 free researches a day, and they reset at midnight UTC. Open a market and tap Research, or go to Ask Clue.",
  ]],
  ["journal", "Your calls and the Journal", [
    "After research, save your own chance for the question, why you think so, and what would change your mind. Your Journal keeps every call next to the market price when you made it and the price now.",
    "When a market resolves, your call is scored against the market's price at the time, so you can see whether you are beating the crowd. You can add a note on what you learned. Everything in the Journal is private to you unless you choose to share it.",
  ]],
  ["trading", "Trading", [
    ["ol", "Open a market and choose a side.", "Set up trading the first time. It is gasless: you approve once in your wallet and Clue does the rest.", "Enter how much to spend. Clue shows the shares you get, the worst price it will accept, and what you get back if the call comes in.", "Place the order. It fills completely at your price or not at all, so you never end up with half an order you did not expect."],
    "Orders go from your own device straight to Polymarket. Orders still waiting on the market show in Portfolio, where you can cancel them.",
  ]],
  ["money", "Add money and withdraw", [
    "To trade on World you pay with USDC from your own Solana wallet, and Clue never holds it. Need USDC? Send it to your wallet address from an exchange, or buy it with a card in Phantom or Solflare. On the older Polymarket path, open Portfolio and tap Add money to send USDC from Solana or Polygon.",
    ["ol", "Choose what you are sending and how much. Clue shows what will arrive.", "Tap Get my deposit address and send to it from your wallet or exchange.", "The deposit stays at the top of Add money, with live status, until it lands. It stays there after a refresh too.", "If a deposit cannot finish, it goes back to your refund address. Clue shows when and where."],
    "A deposit sent earlier can be added by pasting its address. To take money out, tap Withdraw in Portfolio and choose the chain and address. Withdrawals go through Polymarket's own bridge.",
  ]],
  ["portfolio", "Portfolio and share cards", [
    "Portfolio shows your cash, every position with its profit or loss, your history, and orders still waiting. To close a call early, tap Sell on the position, choose how many shares, and confirm: they sell to the buyers on the market and the money goes to your cash. When a market ends in your favour, tap Claim to move the winnings into your cash.",
    "Tap Share on any position to make a 16:9 card of your call: live, won or lost. It comes with a post ready for X and a code that opens the same market, so people who see it can make their own call. Save the card, copy the post, or post it on X.",
  ]],
  ["agents", "Agents: use Clue from your AI", [
    "Clue works inside Claude, Codex, Cursor and other AI agents. You chat as you normally would, and your AI agent uses Clue for you.",
    ["ul", "“How is my portfolio doing?”", "“Research the Fed's December decision and save my call at 70%.”", "“Make a PnL card for my biggest position.” (the card arrives as a picture in the chat)", "“What changed since my calls?” and “How good are my calls?”", "“Buy $5 of Yes on this market.” (it prepares the trade; you approve it in Clue)"],
    ["ol", "In Claude or ChatGPT, open Settings, then Connectors, and add a custom connector with the address https://www.oncluemarket.xyz/api/mcp. In Claude Code, run: claude mcp add --transport http clue https://www.oncluemarket.xyz/api/mcp", "A Clue page opens. Sign in, choose whether it may also trade, and tap Approve.", "Ask away. It works as you: your Journal, your Portfolio, your limits. Disconnect it any time from Agents."],
    "There is no key to copy. Apps that cannot sign in this way can use a key instead: open Agents, then Advanced: connect with a key.",
    "For Claude Code, the Clue plugin adds everything in one install, with the commands /clue:research, /clue:portfolio, /clue:card, /clue:record, /clue:brief and /clue:trade:",
    ["code", "export CLUE_KEY=your_key\nclaude plugin marketplace add majorlabs/cluemarket\nclaude plugin install clue@clue"],
  ]],
  ["approve", "Trading from your AI: you approve every trade", [
    "Connect your AI with Also let it trade ticked. Then ask it to buy, for example \u201cPut $5 on Yes for the Fed hike.\u201d",
    ["ol", "Your AI finds the market, tells you the outcome, amount and worst price, and prepares the trade in Clue.", "It gives you a link. Open it on your phone or computer: Clue shows exactly what will be bought. Waiting trades also show at the top of Agents.", "Tap Approve. The order goes from your own device with your own trading account, just like a trade you place yourself. Or tap Decline.", "Your AI can see whether it filled. A trade nobody approves expires after 15 minutes."],
    "Your AI never places the order and never touches your money.",
    "Want it hands-free? Tell your AI your budget, for example \u201c$20 a day, at most $5 a trade\u201d, and confirm it once in Clue. Trades inside it then go from your device while Clue is open, with no tap. Your AI can lower or pause it from the chat; only you can raise it. See it, pause it or resume it on Agents.",
  ]],
  ["AI agent-trading", "Agent wallets (advanced)", [
    "Your AI agent can trade for you with an agent wallet on OutLayer, a secure custody service for AI agents. The wallet's keys stay in OutLayer's secure hardware, and you choose the limits.",
    ["ol", "At app.outlayer.ai, open Custody, then Wallets, and create a wallet. In its policy, allow evm_sign, leave the other capabilities off, and save.", "In Clue, open Agents, then Agent wallet. Paste the wallet key (it starts with wk_), set your most per order and most per day, and switch it on.", "Connect your AI with “Also let it trade” ticked, or make a key with Can trade ticked for the Clue plugin.", "Ask your AI agent for trading_status, fund the trading account it shows (or use Add money), and run setup_trading once.", "Ask for a trade. Your AI agent shows you the market, the amount and the worst price, and waits for your yes."],
    "Every order is checked by Clue before your wallet signs it: it must fit your limits and be close to the live market price, or it is refused. Clue signs only Polymarket sign-in, orders and Polymarket's trading permissions. It never signs transfers or withdrawals. Orders are sent to Polymarket from your own computer.",
    "Everything your AI agent asks for shows under Agent wallet, signed or refused, with the reason. Switch it off there at any time, remove the key, or freeze the wallet on OutLayer.",
  ]],
  ["safety", "How your money and keys are kept safe", [
    ["ul", "Your trading wallet is yours. Clue never holds your money.", "Orders go from your own device or computer to Polymarket.", "Connecting an AI is a sign-in you approve. Nothing to copy, and you can disconnect any app from Agents, or all of them at once.", "A connected AI is read-only unless you tick Also let it trade.", "An OutLayer wallet key is stored sealed and is never shown again. Clue checks your limits and the live price on every order, and refuses anything else.", "Every request from your AI agent is logged where you can see it."],
  ]],
  ["faq", "Questions people ask", [
    ["ul", "Do I need crypto to start? No. Sign in with email or Google and add money from any of the supported chains.", "What does 39¢ mean? Traders put the outcome at about 39%. Each share pays $1 if it comes in.", "Why did my research take a while? Clue searches for the latest news first. Most answers take under a minute.", "My deposit has not arrived. It stays at the top of Add money with its status. If it cannot finish, it goes back to your refund address automatically.", "Can my AI spend more than I allow? No. Your limits per order and per day are checked by Clue before anything is signed, and your wallet only holds what you put in it."],
  ]],
  ["help", "Get help", [
    "Stuck, found a bug, or have an idea? Open an issue on GitHub and we will get back to you.",
    ["links", ["Open an issue on GitHub", "https://github.com/majorlabs/cluemarket/issues"], ["Read the code", "https://github.com/majorlabs/cluemarket"]],
  ]],
];
function docsView(section) {
  const block = (b) => {
    if (typeof b === "string") return el("p", { text: b });
    const [kind, ...rest] = b;
    if (kind === "ul" || kind === "ol") return el(kind, {}, ...rest.map((t) => el("li", { text: t })));
    if (kind === "code") return el("div", { class: "mcp-snip" }, el("div", { class: "mcp-snip-head" }, el("span", { class: "label", text: "Command" }), copyBtn(rest[0])), el("pre", {}, el("code", { text: rest[0] })));
    if (kind === "links") return el("div", { class: "docs-links" }, ...rest.map(([label, href]) => el("a", { class: "btn small", href, target: "_blank", rel: "noopener", text: label })));
    return null;
  };
  const toc = el("nav", { class: "docs-toc card", "aria-label": "Docs contents" }, el("b", { text: "Contents" }), ...DOCS.map(([id, title]) => el("a", { href: `#/docs/${id}`, text: title })));
  const body = el("div", { class: "docs-body" },
    el("section", { class: "card docs-sec docs-intro" }, el("h1", { text: "Clue docs" }), el("p", { class: "muted", text: "Everything about Clue: research, your calls, trading, money in and out, and using Clue from your AI." })),
    ...DOCS.map(([id, title, blocks]) => el("section", { class: "card docs-sec", id: `docs-${id}` }, el("h2", { text: title }), ...blocks.map(block))));
  app.replaceChildren(el("div", { class: "docs-page" }, toc, body));
  if (section) { const t = document.getElementById(`docs-${section}`); if (t) requestAnimationFrame(() => t.scrollIntoView({ block: "start" })); }
}

/* ---------- connect: an AI app asks to use Clue for this person ---------- */
async function connectView(id) {
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Opening the request…" }));
  let r;
  try { r = await api(`/api/oauth/request/${encodeURIComponent(id)}`); }
  catch (e) { app.replaceChildren(el("div", { class: "card empty connect-card" }, el("h2", { text: "This request has expired" }), el("p", { class: "muted", text: "Go back to your AI app and connect Clue again." }))); return; }
  const card = el("section", { class: "card connect-card" });
  const head = [el("img", { src: "/assets/clue-mark.svg", alt: "", width: "48", height: "48" }), el("h1", { text: `Connect ${r.app} to Clue` }),
    el("p", { class: "muted", text: `${r.app} is asking to use your Clue account. It will send you back to ${r.returnsTo} when you are done.` }),
    r.mismatch ? el("p", { class: "connect-warn", role: "alert", text: r.mismatch }) : null];
  if (!user) {
    card.replaceChildren(...kids(head), el("button", { class: "btn primary", type: "button", text: "Sign in to continue", onclick: () => openAccountDialog(`Sign in to connect ${r.app}.`) }));
    app.replaceChildren(card);
    document.addEventListener("clue:account", () => { if (location.hash.startsWith("#/connect/")) route(); }, { once: true });
    return;
  }
  const trade = el("input", { type: "checkbox", "aria-label": "Also let it trade" });   // off unless the person ticks it, whatever the app asked for
  const msg = el("p", { class: "err", role: "alert" });
  const go = async (approve, ev) => {
    card.querySelectorAll("button").forEach((b) => { b.disabled = true; }); ev.currentTarget.textContent = approve ? "Connecting…" : "Going back…";
    try { const d = await post("/api/oauth/approve", { id, approve, canTrade: trade.checked }); location.href = d.redirect; }
    catch (e) { msg.textContent = e.message; card.querySelectorAll("button").forEach((b) => { b.disabled = false; }); }
  };
  card.replaceChildren(...kids(head),
    el("div", { class: "connect-can" }, el("b", { text: `${r.app} will be able to` }),
      el("ul", {}, ...["Search markets and read their chances", "Run research with your free daily allowance", "Save calls to your Journal and read it", "Read your Portfolio and make PnL cards"].map((t) => el("li", { text: t })))),
    el("label", { class: "connect-trade" }, trade, el("span", {}, el("b", { text: "Also let it trade" }), el("small", { class: "muted", text: " Orders only within the limits you set under Agents, Agent wallet. It can never move money out." }))),
    el("div", { class: "connect-actions" }, el("button", { class: "btn primary", type: "button", text: "Approve", onclick: (ev) => go(true, ev) }), el("button", { class: "btn", type: "button", text: "Cancel", onclick: (ev) => go(false, ev) })),
    msg, el("p", { class: "muted small", text: "You can disconnect it at any time from Agents." }));
  app.replaceChildren(card);
}

/* ---------- sending an AI's trade from this device: the same checks and order as a trade placed by hand ---------- */
async function sendAgentTrade(t, say = () => {}) {
  say("Checking you can trade from here…");
  const geo = await window.ClueTicket.checkGeoblock().catch(() => ({ state: "unknown" }));
  if (geo.state === "blocked") return { status: "blocked", error: "Polymarket does not take orders from where you are right now, so nothing was sent." };
  const wallet = await myTradingWallet().catch(() => null);
  if (!wallet) return { status: "setup", error: "Set up trading on this account first: open any market and follow the steps." };
  try { await post(`/api/agent-trades/${t.id}/start`, {}); } catch (e) { return { status: "gone", error: e.message }; }
  let res;
  try {
    const cfg = await api("/api/pm/config").catch(() => ({ ordersLive: false, builderCode: null }));
    say("Opening your trading account…"); await loadTrading();
    if (cfg.ordersLive) { const perm = await ensurePermissions(say); if (!perm.ok) { res = { ok: false, sent: false, error: perm.error, detail: perm.detail }; } }
    if (!res) res = await window.clueTrading.order({ assetId: t.tokenId, spend: t.amount, maxPrice: t.maxPrice, builderCode: cfg.builderCode, send: cfg.ordersLive, onStep: (st) => say({ account: "Opening your trading account…", sign: "Signing with your wallet…", send: "Sending your order…", match: "Matching with sellers…" }[st] || "Working…") });
  } catch (e) { res = { ok: false, sent: false, error: e.message || "The order could not be placed." }; }
  const status = !res.ok ? "failed" : !res.sent ? "checked" : res.filled ? "filled" : "unfilled";
  const why = [res.error || res.note, res.detail ? `(${res.detail})` : ''].filter(Boolean).join(' ');
  try { await post(`/api/agent-trades/${t.id}/result`, { status, shares: res.shares, paid: res.paid, avgPrice: res.avgPrice, orderId: res.orderId, message: why }); } catch { /* the result still shows here */ }
  return { status, ...res, why };
}

// While Clue is open, trades the AI queued inside the person's confirmed budget go from this device, one at a time, with no tap.
let budgetRunner = null, budgetActive = false, budgetCheckedAt = 0;
function startBudgetRunner() {
  if (budgetRunner) return;
  budgetRunner = setInterval(async () => {
    if (!user || document.hidden) return;
    try {
      if (Date.now() - budgetCheckedAt > 60000) { budgetCheckedAt = Date.now(); budgetActive = Boolean((await api("/api/agent-budget")).budget?.active); }
      if (!budgetActive) return;
      const { trades } = await api("/api/agent-trades");
      const next = trades.find((x) => x.status === "auto");
      if (!next) return;
      clearInterval(budgetRunner); budgetRunner = null;                     // one at a time
      const toast = el("div", { class: "agent-toast", role: "status", "aria-live": "polite" }, el("b", { text: `Your AI: buying ${next.outcome}, $${Number(next.amount).toFixed(2)}` }), el("span", { class: "muted small", text: next.question || "" }));
      document.body.append(toast);
      const r = await sendAgentTrade(next, (m) => { toast.lastChild.textContent = m; });
      if (r.status === "blocked" || r.status === "setup") { budgetActive = false; budgetCheckedAt = Date.now() + 9 * 60000; }   // say it once, then wait ten minutes
      toast.lastChild.textContent = r.status === "filled" ? `Filled: ${Number(r.shares).toFixed(2)} shares for $${Number(r.paid).toFixed(2)}.` : r.error || r.note || "Not filled. Nothing was bought.";
      setTimeout(() => toast.remove(), 9000);
    } catch { /* try again on the next tick */ }
    finally { if (!budgetRunner) startBudgetRunner(); }
  }, 5000);
}

/* ---------- budget: confirm the trading budget the person asked their AI for ---------- */
async function budgetView(id) {
  const card = el("section", { class: "card connect-card" });
  app.replaceChildren(card);
  if (!user) {
    card.replaceChildren(el("h1", { text: "Confirm your budget" }), el("button", { class: "btn primary", type: "button", text: "Sign in", onclick: () => openAccountDialog("Sign in to confirm your budget.") }));
    document.addEventListener("clue:account", () => { if (location.hash.startsWith("#/budget/")) route(); }, { once: true });
    return;
  }
  let d; try { d = await api("/api/agent-budget"); } catch (e) { card.replaceChildren(el("p", { class: "err", text: e.message })); return; }
  const p = d.budget?.pending;
  if (!p || p.id !== id) { card.replaceChildren(el("h1", { text: "Nothing to confirm" }), el("p", { class: "muted", text: "This budget request was already confirmed, dropped or replaced. Ask your AI again if you want to change it." }), el("a", { class: "btn small", href: "#/agents", text: "Open Agents" })); return; }
  const row = (k, v) => el("div", { class: "tk-row" }, el("span", { class: "muted", text: k }), el("b", { class: "num", text: v }));
  const msg = el("p", { class: "err", role: "alert" });
  const act = async (path, ev) => { card.querySelectorAll("button").forEach((b) => { b.disabled = true; }); try { await post(path, { id }); location.hash = "#/agents"; } catch (e) { msg.textContent = e.message; card.querySelectorAll("button").forEach((b) => { b.disabled = false; }); } };
  card.replaceChildren(el("h1", { text: "Confirm your AI's budget" }),
    el("p", { class: "muted", text: "You asked your AI for this budget. Once you confirm, trades inside it go from your own device while Clue is open, without asking each time. Anything outside it still needs your Approve." }),
    el("div", { class: "approve-box" }, row("Most per trade", `$${Number(p.perTrade).toFixed(2)}`), row("Most per day", `$${Number(p.perDay).toFixed(2)}`), p.note ? row("Your note", p.note) : null),
    el("div", { class: "connect-actions" }, el("button", { class: "btn primary", type: "button", text: "Confirm budget", onclick: (ev) => act("/api/agent-budget/confirm", ev) }), el("button", { class: "btn", type: "button", text: "Not now", onclick: (ev) => act("/api/agent-budget/drop", ev) })),
    msg, el("p", { class: "muted small", text: "Your AI can lower or pause the budget from the chat. Only you can raise it, here." }));
}

/* ---------- approve: a trade an AI prepared, approved here and sent from this device ---------- */
async function approveView(id) {
  const card = el("section", { class: "card connect-card" });
  app.replaceChildren(card);
  if (!user) {
    card.replaceChildren(el("h1", { text: "Approve a trade" }), el("p", { class: "muted", text: "Sign in to see the trade your AI prepared." }), el("button", { class: "btn primary", type: "button", text: "Sign in", onclick: () => openAccountDialog("Sign in to approve your trade.") }));
    document.addEventListener("clue:account", () => { if (location.hash.startsWith("#/approve/")) route(); }, { once: true });
    return;
  }
  card.replaceChildren(el("p", { class: "loading", role: "status", text: "Opening the trade…" }));
  let t;
  try { t = await api(`/api/agent-trades/${encodeURIComponent(id)}`); } catch (e) { card.replaceChildren(el("h1", { text: "Trade not found" }), el("p", { class: "muted", text: e.message })); return; }
  const usd = (n) => `$${Number(n).toFixed(2)}`, cents = (p) => `${(p * 100).toFixed(1).replace(/\.0$/, "")}¢`;
  const row = (k, v) => el("div", { class: "tk-row" }, el("span", { class: "muted", text: k }), el("b", { class: "num", text: v }));
  const out = el("div", { class: "approve-out", role: "status", "aria-live": "polite" });
  const summary = [el("h1", { text: "Approve this trade?" }), el("p", { class: "muted", text: "Your AI prepared this trade. Nothing is bought until you approve it here. The order goes from this device, with your own trading account." }),
    el("div", { class: "approve-box" }, row("Buy", t.outcome || "—"), el("p", { class: "approve-q", text: t.question || "" }), row("Spend", usd(t.amount)), row("Worst price", `${cents(t.maxPrice)} a share`), row("You get, at least", `${(t.amount / t.maxPrice).toFixed(2)} shares`)),
    el("p", { class: "muted small", text: "All or nothing: if it cannot fill completely at that price, nothing is bought and no money is spent." })];
  const ended = { filled: "Done. It filled.", unfilled: "It did not fill at that price. Nothing was bought.", failed: "It did not go through. Nothing was bought.", declined: "You declined this trade.", expired: "This trade expired before it was approved.", checked: "Checked. Real orders are not switched on for this account, so nothing was sent.", sending: "This trade is being sent." };
  if (t.status !== "pending" && t.status !== "auto") { card.replaceChildren(...summary.slice(0, 1), el("div", { class: "approve-box" }, row("Buy", t.outcome || "—"), el("p", { class: "approve-q", text: t.question || "" }), row("Spend", usd(t.amount))), el("p", { text: ended[t.status] || t.status }), t.eventSlug ? el("a", { class: "btn small", href: `#/event/${encodeURIComponent(t.eventSlug)}`, text: "Open the market" }) : null); return; }
  const approveBtn = el("button", { class: "btn primary", type: "button", text: `Approve ${usd(t.amount)}` });
  const declineBtn = el("button", { class: "btn", type: "button", text: "Decline" });
  const say = (cls, text, ...more) => { out.className = `approve-out ${cls}`; out.replaceChildren(el("p", { text }), ...more); };
  declineBtn.onclick = async () => { approveBtn.disabled = declineBtn.disabled = true; try { await post(`/api/agent-trades/${t.id}/decline`, {}); say("muted", "Declined. Nothing was bought. You can tell your AI."); } catch (e) { say("err", e.message); } };
  approveBtn.onclick = async () => {
    approveBtn.disabled = declineBtn.disabled = true;
    const r = await sendAgentTrade(t, (m) => say("muted", m));
    if (r.status === "blocked" || r.status === "setup") { say("err", r.error, r.status === "setup" && t.eventSlug ? el("a", { class: "btn small", href: `#/event/${encodeURIComponent(t.eventSlug)}`, text: "Open the market" }) : null); approveBtn.disabled = declineBtn.disabled = false; return; }
    if (r.status === "filled") say("ok", `Done. You bought ${Number(r.shares).toFixed(2)} shares for ${usd(r.paid)}. Your AI can see it now.`, el("a", { class: "btn small", href: "#/portfolio", text: "See your Portfolio" }));
    else if (r.status === "checked") say("muted", ended.checked);
    else say("err", r.error || (r.status === "unfilled" ? r.note || ended.unfilled : ended.failed), r.detail ? el("small", { class: "err-detail", text: `(${r.detail})` }) : null);
  };
  card.replaceChildren(...summary, el("div", { class: "connect-actions" }, approveBtn, declineBtn), out, el("p", { class: "muted small", text: `Expires ${new Date(t.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` }));
}

/* ---------- agents: use Clue from an AI agent, and let it trade within your limits ---------- */
function agentsView() {
  const intro = el("section", { class: "card agents-hero" },
    el("h1", { text: "Agents" }),
    el("p", { class: "muted", text: "Use Clue from Claude, Codex, Cursor or any AI agent. Ask it to research a market, save your call, check your Portfolio, make a PnL card, and, if you switch it on, trade within limits you set." }),
    el("div", { class: "agents-try" }, ...["How is my portfolio doing?", "Research the Fed's December decision", "Make a PnL card for my biggest position", "What changed since my calls?"].map((t) => el("span", { class: "chip", text: `“${t}”` }))));
  if (!user) {
    app.replaceChildren(intro, el("div", { class: "card empty" }, el("h2", { text: "Sign in to connect your AI" }), el("p", { class: "muted", text: "Your AI agent works as you: your Journal, your Portfolio, your limits." }), el("button", { class: "btn primary", type: "button", text: "Sign in", onclick: () => openAccountDialog("Sign in to connect your AI.") })));
    document.addEventListener("clue:account", () => { if (location.hash.startsWith("#/agents")) route(); }, { once: true });
    return;
  }
  agentHosts.keys = el("section", { class: "card agents-sec" });
  agentHosts.wallet = el("section", { class: "card agents-sec" });
  const plugin = el("section", { class: "card agents-sec" },
    el("h2", { text: "The Clue plugin for Claude Code" }),
    el("p", { class: "muted", text: "One install adds research, your Journal, your Portfolio, PnL cards and trading to Claude Code, with commands like /clue:research, /clue:portfolio, /clue:card, /clue:brief and /clue:trade." }),
    snippet("Install", "export CLUE_KEY=YOUR_KEY\nclaude plugin marketplace add majorlabs/cluemarket\nclaude plugin install clue@clue"),
    el("p", { class: "muted small" }, "Make a key above first. For trading, tick Can trade and set up Agent wallet below. ", el("a", { href: "#/docs/agents", text: "Read the guide" })));
  const waiting = el("div", { class: "agents-waiting" });
  api("/api/agent-trades").then(({ trades }) => { if (!trades.length || !waiting.isConnected) return; waiting.replaceChildren(el("section", { class: "card agents-sec" }, el("h2", { text: "Waiting for your approval" }), ...trades.map((x) => el("a", { class: "aw-row", href: `#/approve/${x.id}` }, el("span", { text: `Buy ${x.outcome}` }), el("span", { class: "muted", text: (x.question || "").slice(0, 60) }), el("b", { text: `$${Number(x.amount).toFixed(2)}` }))))); }).catch(() => {});
  const budget = el("section", { class: "card agents-sec" });
  const drawBudget = async () => {
    let d; try { d = await api("/api/agent-budget"); } catch { return; }
    const b = d.budget, row = (k, v) => el("div", { class: "tk-row" }, el("span", { class: "muted", text: k }), el("b", { class: "num", text: v }));
    const btn = (text, path, cls = "btn small") => el("button", { class: cls, type: "button", text, onclick: async (ev) => { ev.currentTarget.disabled = true; try { await post(path, {}); } catch { /* shown on redraw */ } drawBudget(); } });
    budget.replaceChildren(el("h2", { text: "Your AI's budget" }),
      el("p", { class: "muted", text: "Tell your AI your budget in the chat, for example \u201c$20 a day, at most $5 a trade\u201d, and confirm it here. Trades inside it then go from this device while Clue is open, with no tap." }),
      b && (b.active || b.paused) ? el("div", { class: "approve-box" }, row("Most per trade", `$${Number(b.perTrade).toFixed(2)}`), row("Most per day", `$${Number(b.perDay).toFixed(2)}`), row("Used today", `$${Number(d.usedToday).toFixed(2)}`), b.note ? row("Note", b.note) : null, row("Status", b.active ? "On" : "Paused")) : el("p", { class: "muted small", text: "No budget yet, so every trade needs your Approve." }),
      b?.pending ? el("a", { class: "btn primary small", href: `#/budget/${b.pending.id}`, text: `Confirm new budget: $${b.pending.perTrade} a trade, $${b.pending.perDay} a day` }) : null,
      b?.active ? btn("Pause", "/api/agent-budget/pause") : b?.paused ? btn("Resume", "/api/agent-budget/resume", "btn primary small") : null);
  };
  drawBudget();
  app.replaceChildren(el("div", { class: "agents-page" }, intro, waiting, budget, agentHosts.keys, plugin, agentHosts.wallet));
  openAssistants(); openAgentWallet();
}

/* ---------- portfolio: what a person holds, and how it is doing ---------- */
// Everything here is read from Polymarket's public data service for the person's own trading account (no sign-in step, so it is quick),
// and the cash from the chain. Nothing is sent anywhere and nothing is changed by looking.
const DATA_API = "https://data-api.polymarket.com/v2";
const pfUsd = (n) => `${n < 0 ? "−" : ""}$${Math.abs(n).toFixed(2)}`;
const pfSigned = (n) => `${n >= 0 ? "+" : "−"}$${Math.abs(n).toFixed(2)}`;
const pfPct = (n) => `${n >= 0 ? "+" : "−"}${Math.abs(n * 100).toFixed(1)}%`;
const pfCents = (p) => `${(p * 100).toFixed(1).replace(/\.0$/, "")}¢`;
async function dataGet(path) {
  const r = await fetch(`${DATA_API}${path}`, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error("Polymarket's data is not answering right now. Try again in a minute.");
  return r.json();
}
async function myTradingWallet() {
  if (tradingSetup && isAddr(tradingSetup.wallet)) return tradingSetup.wallet;
  const saved = user ? savedSetup(user.id) : null; if (saved) return saved.wallet;
  try { const d = await api("/api/trading/account"); return d.account && isAddr(d.account.wallet) ? d.account.wallet : null; } catch { return null; }
}
// Waiting orders need the person's wallet to sign in to Polymarket, so they are read only when asked, and kept for the visit.
let ordersCache = null;   // { user, orders, titles, at }
async function portfolioView(stale) {
  const T = window.ClueTicket;
  if (!user) {
    app.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "Your portfolio" }), el("p", { class: "muted", text: "Sign in to see what you hold and how it is doing." }), el("button", { class: "btn primary", type: "button", text: "Sign in", onclick: () => openAccountDialog("Sign in to see your portfolio.") })));
    document.addEventListener("clue:account", () => { if (location.hash.startsWith("#/portfolio")) route(); }, { once: true });
    return;
  }
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Opening your portfolio…" }));
  const wallet = await myTradingWallet();
  if (stale()) return;
  if (!wallet) {
    app.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "Your portfolio" }), el("p", { class: "muted", text: "Set up trading on any market and make your first call. Your positions show up here." }), el("a", { class: "btn primary", href: "#/", text: "Find a market" })));
    return;
  }
  const root = el("div", { class: "pf-root" });
  const summary = el("div", { class: "pf-summary" });
  const claimAll = el("div", { class: "pf-claimall" }), claimAllPanel = el("div", { class: "claim-panel" });
  const body = el("div", { class: "pf-body" });
  let tab = "positions", positions = null, history = null, cash = null, failed = "";
  let orders = null, ordersError = null, titles = {}, ordersLoading = false;           // open orders are read only when the tab is opened

  const stat = (label, value, tone = "", note) => el("div", { class: `card pf-stat ${tone}` }, el("small", { class: "muted", text: label }), el("b", { class: "num", text: value }), note ? el("small", { class: "muted", text: note }) : null);
  function drawSummary() {
    const t = T.portfolioTotals(positions || []);
    const total = (cash || 0) + t.value + t.toClaim;
    summary.replaceChildren(
      stat("Total", positions || cash !== null ? pfUsd(total) : "…", "big"),
      stat("Cash", cash === null ? "…" : pfUsd(cash)),
      stat("In calls", pfUsd(t.value), "", `${t.open} position${t.open === 1 ? "" : "s"}`),
      stat("Open profit", pfSigned(t.openPnl), t.openPnl > 0 ? "pos" : t.openPnl < 0 ? "neg" : ""),
      ...(t.toClaim > 0 ? [stat("Waiting for you", pfUsd(t.toClaim), "pos")] : []));
    const claimable = (positions || []).filter((p) => ["won", "partial"].includes(T.positionState(p)) && T.claimId(p));
    claimAll.replaceChildren(...(claimable.length > 1 ? [el("button", { class: "btn primary", type: "button", text: `Claim all · ${pfUsd(claimable.reduce((s, p) => s + T.positionNumbers(p).value, 0))}`, onclick: (ev) => { ev.currentTarget.hidden = true; claimPositions(claimable, claimAllPanel); } }), claimAllPanel] : []));
  }

  // Claims one or more ended markets, one after the other, with live steps. Ends with a plain result, then the page reloads its numbers.
  async function claimPositions(list, into) {
    const ids = [...new Set(list.map((p) => T.claimId(p)).filter(Boolean))];
    const total = list.reduce((sum, p) => sum + T.positionNumbers(p).value, 0);
    if (!ids.length) { into.replaceChildren(el("p", { class: "status err", text: "That call cannot be claimed." })); return; }
    const pr = progress([{ id: "load", label: "Getting ready" }, { id: "account", label: "Opening your trading account" }, { id: "sign", label: "Signing with your wallet" }, { id: "confirm", label: ids.length > 1 ? "Collecting your winnings…" : "Collecting your winnings" }]);
    into.replaceChildren(pr.node); pr.advance("load");
    try { await loadTrading(); } catch (e) { pr.fail("load"); into.append(el("p", { class: "status err", text: e.message })); return; }
    for (let i = 0; i < ids.length; i++) {
      const r = await window.clueTrading.claim({ conditionId: ids[i], onStep: (s) => pr.advance(s) });
      if (!r.ok) { pr.fail(); into.append(el("div", { class: "ending bad" }, el("span", { class: "ending-i", "aria-hidden": "true", text: "✕" }), el("b", { text: i ? `Claimed ${i} of ${ids.length}, then stopped` : "Not claimed" })), el("p", { text: r.error }), r.detail ? el("small", { class: "err-detail", text: `(${r.detail})` }) : null); return; }
      if (i < ids.length - 1) pr.advance("account");
    }
    pr.finish();
    into.append(el("div", { class: "ending ok" }, el("span", { class: "ending-i", "aria-hidden": "true", text: "✓" }), el("b", { text: `Done. ${pfUsd(total)} is in your cash.` })));
    setTimeout(() => load(true), 6000);                                              // the data service and the chain catch up a moment later
  }

  // Sell a call before it ends: pick how many shares, see what you get, confirm. All-or-nothing at no less than the price floor shown.
  function openSell(p, into) {
    const n = T.positionNumbers(p), owned = Math.floor(n.shares * 100) / 100;
    const amount = el("input", { class: "tk-input num", type: "number", inputmode: "decimal", min: "0.01", step: "0.01", max: String(owned), value: String(owned), "aria-label": "Shares to sell" });
    const est = el("div"), go = el("button", { class: "btn primary", type: "button", text: "Sell" });
    let book = null, plan = null;                                                    // book: the buyers waiting now; plan: what this sale would get
    const shares = () => Math.min(owned, Math.floor(Number(amount.value || 0) * 100) / 100);
    // Walk down the buyers, best price first, the way the sale fills. The floor sits 2¢ under the last price it reaches.
    const walk = (k) => {
      let left = k, got = 0, last = 0;
      for (const lv of book.bids) { if (left <= 0) break; const take = Math.min(left, lv.size); got += take * lv.price; left -= take; last = lv.price; }
      return left > 1e-9 ? null : { got, floor: Math.max(0.01, Math.round((last - 0.02) * 100) / 100) };
    };
    const row = (label, value, tone = "") => el("div", { class: "tk-row" }, el("span", { class: "muted", text: label }), el("b", { class: `num ${tone}`, text: value }));
    const draw = () => {
      const k = shares(); plan = null; go.disabled = true; go.textContent = k > 0 ? `Sell ${k.toFixed(2)} shares` : "Sell";
      if (!book) { est.replaceChildren(el("p", { class: "muted small", text: "Reading the buyers' prices…" })); return; }
      if (!book.available || !book.bids.length) { est.replaceChildren(el("p", { class: "status err", text: "Nobody is buying this outcome right now, so it cannot be sold yet. Try again later." })); return; }
      const min = Number(book.minOrderSize) || 0;
      if (k > 0 && min && k < min && owned >= min) { est.replaceChildren(el("p", { class: "status err", text: `The smallest sale on this market is ${min} shares.` })); return; }
      const w = k > 0 ? walk(k) : null;
      if (k > 0 && !w) { est.replaceChildren(el("p", { class: "status err", text: "There are not enough buyers right now for that many shares. Try fewer." })); return; }
      const part = n.shares > 0 ? k / n.shares : 0, got = w ? w.got : 0, pnl = got - n.paid * part;
      plan = w && { shares: k, floor: w.floor }; go.disabled = !plan;
      est.replaceChildren(
        row("Best buyer now", pfCents(book.bids[0].price)),
        row("You get about", pfUsd(got)),
        w ? row("At least", `${pfUsd(k * w.floor)} · ${pfCents(w.floor)} a share`) : null,
        row("Profit on these shares", pfSigned(pnl), pnl > 0 ? "pos" : pnl < 0 ? "neg" : ""));
    };
    amount.addEventListener("input", draw);
    go.onclick = () => plan && sellShares(p, plan.shares, plan.floor, into);
    into.replaceChildren(el("div", { class: "review" },
      el("b", { text: "Sell this call" }),
      el("p", { class: "muted small", text: `You hold ${owned.toFixed(2)} ${p.outcome} shares. Sell some or all of them now to the buyers on the market. The money goes to your cash.` }),
      el("label", { class: "tk-label" }, "Shares to sell ", el("span", { class: "share-row" }, amount, el("button", { class: "btn small", type: "button", text: "All shares", onclick: () => { amount.value = String(owned); draw(); } }))),
      est,
      el("p", { class: "muted small", text: "All or nothing: every share sells at the price floor or better, or nothing sells." }),
      el("div", { class: "share-row" }, go, el("button", { class: "btn", type: "button", text: "Cancel", onclick: () => into.replaceChildren() }))));
    draw();
    api(`/api/book?token=${encodeURIComponent(p.token_id)}&depth=60`).then((b) => { book = b; draw(); }).catch(() => { est.replaceChildren(el("p", { class: "status err", text: "Could not read the buyers' prices. Try again in a moment." })); });
  }

  async function sellShares(p, shares, floor, into) {
    const pr = progress([{ id: "load", label: "Getting ready" }, { id: "account", label: "Opening your trading account" }, { id: "sign", label: "Signing with your wallet" }, { id: "send", label: "Sending your sale" }, { id: "match", label: "Matching with buyers" }]);
    into.replaceChildren(pr.node); pr.advance("load");
    const bad = (title, text, detail) => { pr.fail(); into.append(el("div", { class: "ending bad" }, el("span", { class: "ending-i", "aria-hidden": "true", text: "✕" }), el("b", { text: title })), el("p", { text }), detail ? el("small", { class: "err-detail", text: `(${detail})` }) : null); };
    const geo = await window.ClueTicket.checkGeoblock().catch(() => ({ state: "unknown" }));
    if (geo.state === "blocked") return bad("Not sold", "Polymarket does not take orders from where you are right now, so nothing was sent.");
    try { await loadTrading(); } catch (e) { return bad("Not sold", e.message); }
    const cfg = await ordersConfigFor();
    const r = await window.clueTrading.sell({ assetId: p.token_id, shares, minPrice: floor, builderCode: cfg.builderCode, onStep: (s) => pr.advance(s) });
    if (!r.ok) return bad("Not sold", r.error, r.detail);
    pr.finish();
    into.append(el("div", { class: "ending ok" }, el("span", { class: "ending-i", "aria-hidden": "true", text: "✓" }),
      el("b", { text: r.filled ? `Sold ${r.shares.toFixed(2)} shares for ${pfUsd(r.received)}. It is in your cash.` : r.note })));
    setTimeout(() => load(true), 6000);
  }

  function positionRow(p) {
    const s = T.positionState(p), n = T.positionNumbers(p), sharePanel = el("div", { class: "share-panel" }), claimPanel = el("div", { class: "claim-panel" });
    const tone = n.pnl > 0 ? "pos" : n.pnl < 0 ? "neg" : "";
    const share = () => {
      const data = s === "won" ? { kind: "won", payout: n.value } : s === "lost" ? { kind: "lost" } : { kind: "open", now: n.now };
      openShare({ ...data, question: p.title, side: p.outcome, entry: n.avg, shares: n.shares, paid: n.paid, eventSlug: p.event_slug }, sharePanel);
    };
    return el("div", { class: "card pf-row" },
      el("div", { class: "pf-top" },
        p.icon ? el("img", { class: "pf-icon", src: p.icon, alt: "", loading: "lazy", width: "40", height: "40" }) : null,
        el("div", { class: "pf-title" }, el("a", { href: `#/event/${encodeURIComponent(p.event_slug || p.slug)}`, text: p.title }),
          el("div", { class: "pf-sub" }, el("span", { class: "pf-side", text: p.outcome }), el("span", { class: "muted", text: `${n.shares.toFixed(2)} shares · ${pfCents(n.avg)}${s === "open" ? ` → ${pfCents(n.now)}` : ""}` }))),
        el("div", { class: "pf-val" }, el("b", { class: "num", text: pfUsd(n.value) }), el("small", { class: `num ${tone}`, text: `${pfSigned(n.pnl)} · ${pfPct(n.pct)}` }))),
      s !== "open" ? el("p", { class: `pf-end ${s === "lost" ? "neg" : "pos"}`, text: s === "won" ? `Ended: you called it. ${pfUsd(n.value)} is waiting for you.` : s === "partial" ? `Ended: this market paid out part. ${pfUsd(n.value)} is waiting for you.` : "Ended: it went the other way." }) : null,
      el("div", { class: "pf-actions" },
        s === "won" || s === "partial" ? el("button", { class: "btn primary small", type: "button", text: `Claim ${pfUsd(n.value)}`, onclick: (ev) => { ev.currentTarget.hidden = true; claimPositions([p], claimPanel); } }) : null,
        s === "open" && p.token_id && n.shares >= 0.01 ? el("button", { class: "btn small", type: "button", text: "Sell", onclick: () => openSell(p, claimPanel) }) : null,
        s !== "partial" ? el("button", { class: "btn small", type: "button", text: "Share", onclick: (ev) => { ev.currentTarget.hidden = true; share(); } }) : null,
        el("a", { class: "btn small", href: `#/event/${encodeURIComponent(p.event_slug || p.slug)}`, text: "View market" })),
      claimPanel, sharePanel);
  }

  // ---- open orders: what is still waiting on the market, with a way to cancel it ----
  async function loadOrders() {
    if (ordersLoading) return;
    ordersLoading = true; ordersError = null; orders = null; drawBody();
    const pr = progress([{ id: "load", label: "Getting ready" }, { id: "account", label: "Opening your trading account" }, { id: "read", label: "Reading your open orders" }]);
    body.replaceChildren(pr.node); pr.advance("load");
    try {
      await loadTrading(); pr.advance("account");
      const r = await window.clueTrading.openOrders();
      if (!r.ok) { ordersError = r; return; }
      pr.advance("read"); orders = r.orders; ordersCache = { user: user && user.id, orders: r.orders, titles: null, at: Date.now() };
      const ids = [...new Set(orders.map((o) => o.conditionId).filter(Boolean))];
      if (ids.length) { try { titles = { ...titles, ...(await api(`/api/markets/by-condition?ids=${ids.join(",")}`)).markets }; } catch { /* the order still shows, without a name */ } }
      if (ordersCache) ordersCache.titles = titles;
    } catch (e) { ordersError = { error: e.message }; }
    finally { ordersLoading = false; if (stale() || !root.isConnected) return; drawBody(); }
  }

  async function cancelThese(list, into, all) {
    const pr = progress([{ id: "load", label: "Getting ready" }, { id: "account", label: "Opening your trading account" }, { id: "cancel", label: list.length > 1 || all ? "Cancelling your orders" : "Cancelling your order" }]);
    into.replaceChildren(pr.node); pr.advance("load");
    try { await loadTrading(); } catch (e) { pr.fail("load"); into.append(el("p", { class: "status err", text: e.message })); return; }
    const r = await window.clueTrading.cancelOrders({ orderIds: list.map((o) => o.id), all, onStep: (s) => pr.advance(s) });
    const bad = (title, ...more) => { pr.fail(); into.append(el("div", { class: "ending bad" }, el("span", { class: "ending-i", "aria-hidden": "true", text: "✕" }), el("b", { text: title })), ...more); };
    if (!r.ok) { bad("Not cancelled", el("p", { text: r.error }), r.detail ? el("small", { class: "err-detail", text: `(${r.detail})` }) : null); return; }
    const done = new Set(r.canceled), missed = Object.entries(r.notCanceled || {});
    const freed = list.filter((o) => done.has(o.id)).reduce((s, o) => s + T.orderNumbers(o).held, 0);
    if (!done.size && missed.length) { bad("Not cancelled", el("p", { text: "It may have just been filled, or was already cancelled. Check your positions." })); return; }
    pr.finish();
    into.append(el("div", { class: "ending ok" }, el("span", { class: "ending-i", "aria-hidden": "true", text: "✓" }), el("b", { text: `${done.size} cancelled${freed > 0 ? `. ${pfUsd(freed)} is free again.` : "."}${missed.length ? ` ${missed.length} could not be (probably filled).` : ""}` })));
    setTimeout(() => { orders = (orders || []).filter((o) => !done.has(o.id)); drawBody(); load(true); }, 1800);   // the cancelled order leaves the list after a moment
  }

  function orderRow(o) {
    const n = T.orderNumbers(o), ti = titles[String(o.conditionId || "").toLowerCase()], cancelPanel = el("div", { class: "cancel-panel" });
    const when = o.createdAt ? new Date(o.createdAt) : null;
    return el("div", { class: "card pf-row" },
      el("div", { class: "pf-top" },
        el("div", { class: "pf-title" }, ti && ti.eventSlug ? el("a", { href: `#/event/${encodeURIComponent(ti.eventSlug)}`, text: ti.question || ti.group || "Open market" }) : el("span", { class: "muted", text: ti ? ti.question : "An order on a market" }),
          el("div", { class: "pf-sub" }, el("span", { class: "pf-side", text: `${o.side === "SELL" ? "Sell" : "Buy"} ${o.outcome || ""}`.trim() }), el("span", { class: "muted", text: `${n.size.toFixed(2)} shares at ${pfCents(n.price)}${n.matched > 0 ? ` · ${n.matched.toFixed(2)} filled` : ""}` }))),
        el("div", { class: "pf-val" }, el("b", { class: "num", text: n.held > 0 ? pfUsd(n.held) : `${n.remaining.toFixed(2)} sh` }), el("small", { class: "muted", text: n.held > 0 ? "held for it" : "left to sell" }))),
      when && Number.isFinite(when.getTime()) ? el("p", { class: "muted small", style: "margin:0", text: `Placed ${when.toLocaleDateString([], { day: "numeric", month: "short" })} ${when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. It waits until someone takes it, or you cancel.` }) : null,
      el("div", { class: "pf-actions" }, el("button", { class: "btn small", type: "button", text: "Cancel order", onclick: (ev) => { ev.currentTarget.hidden = true; cancelThese([o], cancelPanel, false); } })),
      cancelPanel);
  }

  function ordersBody() {
    if (ordersLoading) return null;
    if (ordersError) return [errBox("Couldn’t load your open orders", ordersError.error, loadOrders), ordersError.detail ? el("small", { class: "err-detail", text: `(${ordersError.detail})` }) : null];
    if (!orders) return [el("div", { class: "card empty" }, el("h2", { text: "Waiting orders" }),
      el("p", { class: "muted", text: "Trades placed with Clue fill completely or not at all, so they never wait here. Your bought shares are under Positions. This tab shows orders still waiting on a market, for example one placed on Polymarket itself. Checking asks your wallet to sign in to Polymarket once." }),
      el("button", { class: "btn small", type: "button", text: "Check for waiting orders", onclick: loadOrders }))];
    if (!orders.length) return [el("div", { class: "card empty" }, el("h2", { text: "No waiting orders" }), el("p", { class: "muted", text: "Orders placed with Clue fill completely or not at all, so they never wait. An order shows here only if one is waiting on a market, for example one placed on Polymarket itself." }), el("button", { class: "btn small", type: "button", text: "Check again", onclick: loadOrders }))];
    const top = orders.length > 1 ? [el("div", { class: "pf-claimall" }, el("button", { class: "btn", type: "button", text: `Cancel all ${orders.length} orders`, onclick: (ev) => { ev.currentTarget.hidden = true; cancelThese(orders, allPanel, true); } }), allPanel)] : [];
    return [...top, ...orders.map(orderRow)];
  }
  const allPanel = el("div", { class: "cancel-panel" });

  // ---- Withdraw: cash out as USDC on a chain the person uses ----
  // Only these USDC contracts can be chosen (the well-known ones); the smallest amount for each is read live from Polymarket.
  const WD_CHAINS = [
    { id: "8453", name: "Base", logo: "base", token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
    { id: "1", name: "Ethereum", logo: "eth", token: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
    { id: "42161", name: "Arbitrum", logo: "arb", token: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831" },
    { id: "10", name: "Optimism", logo: "op", token: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85" },
    { id: "137", name: "Polygon", logo: "pol", token: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359" },
  ];
  let wdNode = null;
  function withdrawPanel() {
    if (wdNode) return wdNode;
    const out = el("div", { class: "card pad withdraw-panel" });
    let chain = WD_CHAINS[0], mins = {}, cashUnitsNow = null, timer = null;
    const msg = el("p", { class: "status", role: "status", "aria-live": "polite" });
    const say = (t, cls = "") => { msg.className = `status ${cls}`; msg.textContent = t; };
    const amount = el("input", { type: "text", inputmode: "decimal", placeholder: "5.00", autocomplete: "off", "aria-label": "How much to withdraw, in dollars" });
    const recipient = el("input", { type: "text", placeholder: "0x…", autocomplete: "off", spellcheck: "false", "aria-label": "The address to send it to" });
    const hint = el("small", { class: "muted" });
    const result = el("div", { class: "wd-result" });
    const chainBtns = el("div", { class: "seg wd-chains", role: "group", "aria-label": "Which chain to receive it on" }, WD_CHAINS.map((c) => el("button", { type: "button", "aria-pressed": String(c === chain), onclick: (ev) => { chain = c; chainBtns.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false")); ev.currentTarget.setAttribute("aria-pressed", "true"); result.replaceChildren(); drawHint(); } },
      el("img", { src: `/assets/coins/chain-${c.logo}.svg`, alt: "", width: "18", height: "18" }), ` ${c.name}`)));
    const minOf = () => mins[chain.id] || 2;
    function drawHint() { hint.textContent = `You receive USDC on ${chain.name}. Polymarket charges no fee. The smallest withdrawal is about $${minOf().toFixed(2)}.`; }
    const ownNow = () => (tradingSetup && tradingSetup.signer) || "";
    const useMine = el("button", { class: "btn small", type: "button", text: "Use my Clue wallet", onclick: () => { if (!ownNow()) { say("Set up trading first, so your Clue wallet is ready.", "err"); return; } recipient.value = ownNow(); result.replaceChildren(); } });
    const maxBtn = el("button", { class: "btn small", type: "button", text: "Max", onclick: async () => {
      say("Reading your cash…"); const u = await readCashUnits(wallet); say("");
      if (u === null) { say("Could not read your cash right now. Try again.", "err"); return; }
      cashUnitsNow = u; const n = BigInt(u); amount.value = `${n / 1000000n}.${String(n % 1000000n).padStart(6, "0")}`.replace(/0+$/, "").replace(/\.$/, "") || "0";
    } });
    // the supported minimums, read live
    fetch("https://bridge.polymarket.com/supported-assets").then((r) => r.json()).then((d) => { for (const c of WD_CHAINS) { const m = (d.supportedAssets || []).find((x) => String(x.chainId) === c.id && String(x.token && x.token.address).toLowerCase() === c.token.toLowerCase()); if (m && Number(m.minCheckoutUsd) > 0) mins[c.id] = Number(m.minCheckoutUsd); } drawHint(); }).catch(() => {});

    async function review() {
      result.replaceChildren(); say("Checking…");
      const u = await readCashUnits(wallet); say(""); cashUnitsNow = u;
      const chk = window.ClueTicket.withdrawCheck({ amount: amount.value, balanceUnits: u, minUsd: minOf(), recipient: recipient.value });
      if (!chk.ok) { say(chk.reason, "err"); return; }
      const mine = ownNow() && chk.recipient.toLowerCase() === ownNow().toLowerCase();
      const sure = el("input", { type: "checkbox", id: "wd-sure" });
      const go = el("button", { class: "btn primary", type: "button", disabled: !mine, text: `Withdraw ${pfUsd(chk.usd)}`, onclick: () => send(chk) });
      sure.addEventListener("change", () => { go.disabled = !sure.checked; });
      result.replaceChildren(el("div", { class: "review" },
        el("b", { text: "Review your withdrawal" }),
        el("div", { class: "tk-row" }, el("span", { class: "muted", text: "You send" }), el("b", { class: "num", text: pfUsd(chk.usd) })),
        el("div", { class: "tk-row" }, el("span", { class: "muted", text: "You receive" }), el("b", { class: "num", text: `about ${pfUsd(chk.usd)} in USDC on ${chain.name}` })),
        el("div", { class: "wd-to" }, el("span", { class: "muted", text: "To this address" }), el("code", { text: chk.recipient })),
        el("p", { class: "tk-warn warn", text: `This cannot be undone. It must be an address you control on ${chain.name}. If it is wrong, or it is on a different chain, the money is lost.` }),
        mine ? el("p", { class: "muted small", text: "This is your own Clue wallet." }) : el("label", { class: "wd-sure" }, sure, " I checked the address and the chain."),
        el("div", { class: "share-row" }, go, el("button", { class: "btn", type: "button", text: "Cancel", onclick: () => result.replaceChildren() }))));
    }

    async function send(chk) {
      const pr = progress([{ id: "load", label: "Getting ready" }, { id: "account", label: "Opening your trading account" }, { id: "prepare", label: "Preparing the withdrawal" }, { id: "sign", label: "Signing with your wallet" }, { id: "confirm", label: "Sending your cash" }, { id: "deliver", label: `Delivering USDC on ${chain.name}` }]);
      result.replaceChildren(pr.node); pr.advance("load");
      try { await loadTrading(); } catch (e) { pr.fail("load"); result.append(el("p", { class: "status err", text: e.message })); return; }
      const cfg = await ordersConfigFor();
      const r = await window.clueTrading.withdraw({ units: chk.units, chainId: chain.id, tokenAddress: chain.token, recipient: chk.recipient, builderCode: cfg.builderCode, onStep: (s) => pr.advance(s) });
      if (!r.ok) { pr.fail(); result.append(el("div", { class: "ending bad" }, el("span", { class: "ending-i", "aria-hidden": "true", text: "✕" }), el("b", { text: "Not withdrawn" })), el("p", { text: r.error }), r.detail ? el("small", { class: "err-detail", text: `(${r.detail})` }) : null); return; }
      pr.advance("deliver"); setTimeout(() => load(true), 4000);
      const finish = (kind, title, note) => { pr.finish(); result.append(el("div", { class: `ending ${kind}` }, el("span", { class: "ending-i", "aria-hidden": "true", text: kind === "ok" ? "✓" : "…" }), el("b", { text: title })), note ? el("p", { class: "muted small", text: note }) : null); };
      let tries = 0;
      clearInterval(timer);
      timer = setInterval(async () => {
        tries++;
        try {
          const st = window.ClueTicket.bridgeState(await (await fetch(`https://bridge.polymarket.com/status/${r.bridgeAddress}`)).json());
          if (st.state === "done") { clearInterval(timer); finish("ok", `Done. ${pfUsd(chk.usd)} in USDC is on ${chain.name}.`); setTimeout(() => load(true), 1500); }
          else if (st.state === "failed") { clearInterval(timer); pr.fail("deliver"); result.append(el("div", { class: "ending bad" }, el("span", { class: "ending-i", "aria-hidden": "true", text: "✕" }), el("b", { text: "The bridge could not deliver it" })), el("p", { text: "Your cash left your account. Polymarket's bridge holds it; contact Polymarket support with this address." }), el("code", { text: r.bridgeAddress }));
          }
        } catch { /* ask again */ }
        if (tries >= 40) { clearInterval(timer); finish("wait", "Still on its way", `It can take a few minutes. Your cash has left your account and will arrive on ${chain.name}. Bridge address, for support if needed: ${r.bridgeAddress}`); }
      }, 6000);
    }

    drawHint();
    out.append(el("div", { class: "fund-title" }, el("h2", { text: "Withdraw" }), el("button", { class: "btn small", type: "button", text: "Close", onclick: () => { out.hidden = true; } })),
      el("p", { class: "small", text: "Take cash out of your trading account as USDC, on a chain you use. Polymarket's bridge does the swap and charges no fee." }),
      el("div", { class: "field" }, el("span", { text: "Which chain?" }), chainBtns),
      el("label", { class: "field" }, el("span", { text: "How much? ($)" }), el("div", { class: "wd-amt" }, amount, maxBtn), hint),
      el("label", { class: "field" }, el("span", { text: "Send it to" }), recipient, useMine),
      el("button", { class: "btn primary", type: "button", text: "Review withdrawal", onclick: review }), msg, result);
    wdNode = out; return out;
  }

  function historyRow(a) {
    const when = new Date(Number(a.timestamp) * 1000);
    const what = a.type === "TRADE" ? `${a.side === "SELL" ? "Sold" : "Bought"} ${Number(a.size).toFixed(2)} ${a.outcome || ""} at ${pfCents(Number(a.price))}` : a.type === "REDEEM" ? "Claimed winnings" : String(a.type || "").toLowerCase();
    return el("div", { class: "card pf-hist" }, el("div", null, el("a", { href: `#/event/${encodeURIComponent(a.event_slug || a.slug || "")}`, text: a.title || "—" }), el("div", { class: "muted small", text: `${what} · ${when.toLocaleDateString([], { day: "numeric", month: "short" })} ${when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` })),
      a.usdc_size != null ? el("b", { class: "num", text: pfUsd(Number(a.usdc_size)) }) : null);
  }

  function drawBody() {
    if (failed && tab !== "orders") { body.replaceChildren(errBox("Couldn’t load your portfolio", failed, load)); return; }
    if (tab === "orders") { const nodes = ordersBody(); if (nodes) body.replaceChildren(...kids(nodes)); return; }
    if (tab === "positions") {
      if (!positions) { body.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading your calls…" })); return; }
      if (!positions.length) { body.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "No calls yet" }), el("p", { class: "muted", text: "When you place an order, it shows up here with its profit or loss." }), el("a", { class: "btn primary", href: "#/", text: "Find a market" }))); return; }
      const order = (p) => ({ won: 0, open: 1, lost: 2 })[T.positionState(p)];
      body.replaceChildren(...[...positions].sort((x, y) => order(x) - order(y) || T.positionNumbers(y).value - T.positionNumbers(x).value).map(positionRow));
    } else {
      if (!history) { body.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading your history…" })); return; }
      body.replaceChildren(...(history.length ? history.map(historyRow) : [el("div", { class: "card empty" }, el("p", { class: "muted", text: "Nothing yet." }))]));
    }
  }

  // Something is in progress on the page (a claim running or its result, or a share panel the person opened): leave the page alone.
  const busy = () => [...root.querySelectorAll(".claim-panel, .share-panel, .cancel-panel, .wd-result")].some((n) => n.childElementCount > 0) || ordersLoading;
  let lastSig = "";
  async function load(force) {
    failed = "";
    try {
      const [pos, act, c] = await Promise.all([dataGet(`/positions?user=${wallet}&limit=100`), dataGet(`/activity?user=${wallet}&limit=50`), readCash(wallet)]);
      if (stale() || !root.isConnected) return;
      const sig = JSON.stringify([pos.data, act.data, c]);
      if (!force && (sig === lastSig || busy())) return;                  // nothing new, or the person is in the middle of something
      lastSig = sig;
      positions = pos.data || []; history = (act.data || []).filter((x) => x.type === "TRADE" || x.type === "REDEEM"); cash = c;
    } catch (e) { if (stale()) return; if (!force && busy()) return; failed = e.message; }
    drawSummary(); drawBody();
  }
  const seg = el("div", { class: "seg", role: "group", "aria-label": "Portfolio sections" }, [["positions", "Positions"], ["orders", "Waiting orders"], ["history", "History"]].map(([id, text], i) =>
    el("button", { type: "button", text, "aria-pressed": String(i === 0), onclick: (ev) => { tab = id; seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false")); ev.currentTarget.setAttribute("aria-pressed", "true"); if (id === "orders" && orders === null && ordersCache && ordersCache.user === (user && user.id) && Date.now() - ordersCache.at < 10 * 60000) { orders = ordersCache.orders; titles = { ...titles, ...(ordersCache.titles || {}) }; } drawBody(); } })));
  const withdrawBtn = el("button", { class: "btn", type: "button", text: "Withdraw", onclick: () => { const p = withdrawPanel(); p.hidden = !p.hidden; if (!p.hidden) p.scrollIntoView({ block: "nearest", behavior: "smooth" }); } });
  root.append(el("h1", { class: "pf-h1", text: "Portfolio" }), summary, el("div", { class: "pf-actions" }, withdrawBtn), withdrawPanel(), claimAll, seg, body);
  withdrawPanel().hidden = true;
  app.replaceChildren(root);
  drawSummary(); drawBody(); load();
  // Stays fresh while it is open, and when the person comes back to the tab. Never in the middle of something (see busy above).
  const timer = setInterval(() => { if (!root.isConnected || stale()) { clearInterval(timer); return; } if (!busy()) load(); }, 30000);
  const onVisible = () => { if (!root.isConnected || stale()) { document.removeEventListener("visibilitychange", onVisible); return; } if (!document.hidden && !busy()) load(); };
  document.addEventListener("visibilitychange", onVisible);
}

/* ---------- board ---------- */
function marketCard(ev) {
  const ms = ev.markets;
  const multi = ev.marketCount > 1 && ms.length > 1;
  const body = el("div", { class: "rows" });
  if (multi) {
    for (const m of [...ms].sort((a, b) => (b.outcomePrices[0] || 0) - (a.outcomePrices[0] || 0)).slice(0, 3)) {
      body.append(el("div", { class: "orow3" },
        el("span", { class: "name", text: m.groupItemTitle || m.question }),
        el("span", { class: "val", text: pct(m.outcomePrices[0]) }),
        el("span", { class: "pills", "aria-hidden": "true" }, el("span", { class: "pillb y", text: "Yes" }), el("span", { class: "pillb n", text: "No" }))));
    }
  } else {
    const m = ms[0];
    const [a = "Yes", b = "No"] = m.outcomes;
    body.append(
      el("div", { class: "bigp" }, el("b", { text: pct(m.outcomePrices[0]) }), el("span", { text: `chance · ${a}` })),
      el("div", { class: "ybtns", "aria-hidden": "true" }, el("span", { class: "y", text: `${a} ${pct(m.outcomePrices[0])}` }), el("span", { class: "n", text: `${b} ${pct(m.outcomePrices[1])}` })));
  }
  return el("a", { class: "mcard", href: `#/event/${encodeURIComponent(ev.slug)}` },
    el("div", { class: "mcard-head" }, thumb(ev), el("h3", { text: ev.title })),
    body,
    el("div", { class: "mfoot" },
      el("span", { class: "num", text: `${money(ev.volume24hr)} today` }),
      ended(ev.endDate) ? el("span", { class: "tag ended", text: "Ended · awaiting result" }) : el("span", { text: `Ends ${day(ev.endDate)}` })));
}

function askHero() {
  const input = el("input", { type: "text", id: "hero-q", placeholder: "Ask anything: “Will inflation fall below 3%?”", "aria-label": "Your question", maxlength: 2000 });
  const form = el("form", { onsubmit: (e) => { e.preventDefault(); const q = input.value.trim(); if (q.length >= 5) location.hash = `#/ask?q=${encodeURIComponent(q)}`; else input.focus(); } },
    input, el("button", { class: "btn primary", type: "submit", text: "Research it" }));
  return el("section", { class: "ask-hero" },
    el("span", { class: "hero-kicker", text: "Live markets · real evidence" }),
    el("h1", null, "A clearer view of ", el("em", { text: "what comes next." })),
    el("p", { text: "Ask any question. Clue finds sources for and against, shows where real markets stand, and keeps your own forecast so you can learn from what happens." }),
    form,
    el("div", { class: "chips" }, EXAMPLES.map((q) => el("a", { class: "chip", href: `#/ask?q=${encodeURIComponent(q)}`, text: q }))));
}

const SORTS = [["Trending", "trending"], ["Volume", "volume"], ["New", "new"], ["Ending soon", "ending"]];
async function boardView(tag, q, stale, sort = "trending") {
  const head = el("div", { class: "section-head" }, el("h2", { text: q ? `Results for “${q}”` : tag ? CATEGORIES.find((c) => c[1] === tag)?.[0] || "Markets" : "Trending markets" }), el("span", { class: "live", id: "board-meta" }));
  const sortbar = q ? null : el("nav", { class: "sortbar", "aria-label": "Sort markets" }, SORTS.map(([label, v]) => el("a", { class: "chipb", href: `#/?${tag ? "tag=" + tag + "&" : ""}sort=${v}`, "aria-current": String(v === sort), text: label })));
  const grid = el("div", { class: "grid-board", "aria-busy": "true" }, Array.from({ length: 8 }, () => el("div", { class: "skeleton" })));
  const rail = el("aside", { class: "card rail" }, el("h2", { text: "Most traded today" }), el("ol", { id: "rail-list" }));
  const top = !q && !tag ? el("div", { class: "landing" }, askHero(), rail) : null;
  app.replaceChildren(...[top, head, sortbar, grid].filter(Boolean));
  try {
    const d = await api(`/api/events?${q ? "q=" + encodeURIComponent(q) : "tag=" + encodeURIComponent(tag) + "&sort=" + sort}`);
    if (stale()) return;
    grid.removeAttribute("aria-busy");
    $("board-meta").textContent = `Live prices · ${new Date(d.retrievedAt).toLocaleTimeString()}`;
    if (!d.events.length) { grid.replaceWith(el("div", { class: "card empty" }, el("h2", { text: "No open markets found" }), el("p", { class: "muted", text: "Try a broader word, another category, or ask Clue to research it directly." }), el("a", { class: "btn primary", style: "margin-top:16px", href: `#/ask${q ? "?q=" + encodeURIComponent(q) : ""}`, text: "Ask Clue instead" }))); return; }
    const live = d.events.filter((e) => !ended(e.endDate)), over = d.events.filter((e) => ended(e.endDate));
    grid.replaceChildren(...[...live, ...over].map(marketCard));
    const list = $("rail-list");
    if (list) for (const ev of [...d.events].filter((e) => !ended(e.endDate)).sort((a, b) => b.volume24hr - a.volume24hr).slice(0, 5)) {
      const m = [...ev.markets].sort((a, b) => b.volume - a.volume)[0];
      list.append(el("li", null, el("a", { href: `#/event/${encodeURIComponent(ev.slug)}` }, el("span", { text: ev.title }), el("span", { class: "pct", text: pct(m.outcomePrices[0]) }))));
    }
  } catch (e) {
    if (!stale()) grid.replaceWith(errBox("Couldn’t load markets", e.message, route));
  }
}

/* ---------- event page ---------- */
async function eventView(slug, marketId, stale) {
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading market…" }));
  let d;
  try { d = await api(`/api/events/${encodeURIComponent(slug)}`); }
  catch (e) { if (!stale()) app.replaceChildren(el("a", { class: "crumb", href: "#/", text: "← Markets" }), errBox("Couldn’t load this market", e.message, route)); return; }
  if (stale()) return;
  const ev = d.event;
  document.title = `${ev.title} — Clue`;
  const open = [...ev.markets].sort((x, y) => (Number(y.outcomePrices[0]) || 0) - (Number(x.outcomePrices[0]) || 0));
  if (!open.length) { app.replaceChildren(el("a", { class: "crumb", href: "#/", text: "← Markets" }), errBox("No open question in this event", "Every market here has closed. Check the venue for the result.")); return; }
  let sel = open.find((m) => m.id === marketId) || open[0];
  let outcomeIdx = 0;
  let interval = "1w";

  const optsBox = el("div", { class: "card opts", role: "group", "aria-label": "Questions in this event" });
  const stage = el("div", { id: "stage" });
  const workspaceBox = el("section", { class: "card" });
  const ticketBox = el("section", { class: "card ticket", "aria-label": "Trade ticket" });
  const rightCol = el("aside", { class: "rightcol" }, ticketBox, workspaceBox);
  const left = el("div", null, stage);

  const header = el("div", { class: "ev-head" }, thumb(ev),
    el("div", null,
      el("h1", { text: ev.title }),
      el("div", { class: "meta" },
        ended(ev.endDate) ? el("span", { class: "tag ended", text: "Ended · awaiting result" }) : el("span", { class: "tag live", text: "Open" }),
        el("span", { text: `${money(ev.volume)} volume` }),
        el("span", { text: `${money(ev.volume24hr)} in 24h` }),
        el("button", { class: "btn small jump-trade", type: "button", text: "Trade ↓", onclick: () => ticketBox.scrollIntoView({ behavior: "smooth", block: "start" }) }),
        el("span", { text: `Closes ${day(ev.endDate)}` }),
        el("a", { href: safeLink(ev.sourceUrl), target: "_blank", rel: "noopener noreferrer", text: "View source ↗" }))));
  app.replaceChildren(el("a", { class: "crumb", href: "#/", text: "← Markets" }), header, el("div", { class: "layout" }, left, rightCol));

  let showAllOpts = false;
  function renderOptions() {
    if (open.length < 2) { optsBox.remove(); return; }
    const LIMIT = 8;
    let list = open.slice(0, 40);
    let hidden = 0;
    if (!showAllOpts && list.length > LIMIT) {
      const head = list.slice(0, LIMIT);
      if (!head.includes(sel)) head.push(sel); // the selected question always stays visible
      hidden = list.length - head.length;
      list = head;
    }
    optsBox.replaceChildren(...kids(list.map((m) => {
      const p = Number(m.outcomePrices[0]);
      return el("button", { class: "opt", type: "button", "aria-pressed": String(m.id === sel.id), onclick: () => { sel = m; outcomeIdx = 0; history.replaceState(null, "", `#/event/${encodeURIComponent(slug)}?m=${m.id}`); renderAll(); } },
        el("span", { class: "name", text: m.groupItemTitle || m.question }),
        el("span", { class: "val", text: pct(p) }),
        el("small", { text: `${money(m.volume)} volume` }),
        el("div", { class: "bar", "aria-hidden": "true" }, el("i", { style: `width:${Math.max(1, Math.min(100, p * 100))}%` })));
    }), hidden > 0 || showAllOpts ? el("button", { class: "opts-more", type: "button", text: showAllOpts ? "Show fewer" : `Show all ${Math.min(open.length, 40)} questions`, onclick: () => { showAllOpts = !showAllOpts; renderOptions(); } }) : null));
  }

  function renderStage() {
    const outcomes = sel.outcomes.length ? sel.outcomes : ["Yes", "No"];
    const token = sel.tokenIds[outcomeIdx];
    const price = Number(sel.outcomePrices[outcomeIdx]);
    const chartBox = el("div", { class: "chart" }, el("div", { class: "chart-empty", text: "Loading price history…" }));
    const seg = el("div", { class: "seg", role: "group", "aria-label": "Chart range" }, [["1d", "1D"], ["1w", "1W"], ["1m", "1M"], ["max", "All"]].map(([v, l]) =>
      el("button", { type: "button", "aria-pressed": String(v === interval), text: l, onclick: () => { interval = v; renderStage(); } })));
    const outcomeSeg = outcomes.length > 1 ? el("div", { class: "seg", role: "group", "aria-label": "Outcome" }, outcomes.slice(0, 4).map((o, i) =>
      el("button", { type: "button", "aria-pressed": String(i === outcomeIdx), text: `${o} ${pct(sel.outcomePrices[i])}`, onclick: () => { outcomeIdx = i; renderAll(); } }))) : null;

    const tabs = ["Rules", "Live orders"];
    let tab = "Rules";
    const panel = el("div", { class: "tabpanel", role: "tabpanel" });
    const tabBar = el("div", { class: "tabs", role: "tablist" });
    const drawTabs = () => {
      tabBar.replaceChildren(...tabs.map((t) => el("button", { role: "tab", type: "button", "aria-selected": String(t === tab), text: t, onclick: () => { tab = t; drawTabs(); } })));
      panel.replaceChildren();
      if (tab === "Rules") drawRules(panel); else drawBook(panel, token, outcomes[outcomeIdx]);
    };

    stage.replaceChildren(
      optsBox,
      el("section", { class: "card chart-card" },
        el("div", { class: "chart-top" },
          el("div", null,
            el("p", { class: "muted small", text: sel.question }),
            el("div", { class: "big", text: pct(price) }),
            el("p", { class: "muted small", text: `${outcomes[outcomeIdx]} · live market price` })),
          el("div", { style: "display:grid;gap:8px;justify-items:end" }, outcomeSeg, seg)),
        chartBox),
      el("div", { class: "stats" },
        stat("Best bid", pct(sel.bestBid, 1)), stat("Best ask", pct(sel.bestAsk, 1)),
        stat("Last trade", pct(sel.lastTradePrice, 1)), stat("Liquidity", money(sel.liquidity))),
      el("section", { class: "card" }, tabBar, panel));
    renderOptions();
    drawTabs();
    drawChart(chartBox, token, interval);
  }
  const stat = (k, v) => el("div", { class: "stat" }, el("small", { text: k }), el("b", { text: v }));

  function drawRules(box) {
    const rules = sel.rules || ev.description;
    const text = el("div", { class: "rules" });
    linkify(text, rules || "No rules were published for this market.");
    box.append(...kids(
      el("p", { class: "muted small", style: "margin-bottom:10px", text: "The market’s own rules, which decide how this question settles." }),
      text,
      rules && rules.length > 700 ? el("button", { class: "btn small ghost", type: "button", text: "Show all", onclick: (e) => { text.classList.toggle("open"); e.target.textContent = text.classList.contains("open") ? "Show less" : "Show all"; } }) : null,
      el("dl", { class: "facts" },
        fact("Decided by", sel.resolutionSource || ev.resolutionSource || "Not stated"),
        fact("Status", sel.resolutionStatus || "Not decided yet"),
        fact("Closes", when(sel.endDate)))));
  }
  const fact = (k, v) => el("div", null, el("dt", { text: k }), el("dd", { text: v }));

  async function drawBook(box, token, name) {
    if (!token) { box.append(el("p", { class: "muted", text: "No live orders are available for this outcome." })); return; }
    box.append(el("p", { class: "muted", role: "status", text: "Loading live orders…" }));
    try {
      const b = await api(`/api/book?token=${encodeURIComponent(token)}`);
      if (!box.isConnected) return;
      if (b.available === false) { box.replaceChildren(el("p", { class: "muted", text: "Nobody is buying or selling this outcome right now." })); return; }
      const max = Math.max(1, ...b.bids.map((x) => x.size), ...b.asks.map((x) => x.size));
      const col = (title, rows, cls) => el("div", null, el("h3", { text: title }), rows.length ? rows.slice(0, 6).map((l) =>
        el("div", { class: `lvl ${cls}` }, el("i", { style: `width:${(l.size / max) * 100}%` }), el("span", { text: pct(l.price, 1) }), el("span", { text: `${Math.round(l.size).toLocaleString()} shares` }))) : el("p", { class: "muted small", text: "No orders" }));
      const spread = b.bids[0] && b.asks[0] ? b.asks[0].price - b.bids[0].price : null;
      box.replaceChildren(
        el("div", { class: "book" }, col(`Buyers · ${name}`, b.bids, "b"), col(`Sellers · ${name}`, b.asks, "a")),
        el("p", { class: "muted small", style: "margin-top:12px", text: `Spread ${spread == null ? "unavailable" : (spread * 100).toFixed(1) + " pts"}. This is the resting order book, not trading volume. Book time ${when(b.bookTime)}.` }));
    } catch (e) { box.replaceChildren(errBox("Live orders unavailable", e.message)); }
  }

  async function drawChart(box, token, iv) {
    if (!token) { box.replaceChildren(el("div", { class: "chart-empty", text: "No price history for this outcome." })); return; }
    try {
      const h = await api(`/api/history?token=${encodeURIComponent(token)}&interval=${iv}`);
      if (!box.isConnected) return;
      if (h.points.length < 2) { box.replaceChildren(el("div", { class: "chart-empty", text: "Not enough trading history to chart yet." })); return; }
      lineChart(box, h.points);
    } catch (e) { box.replaceChildren(el("div", { class: "chart-empty", text: `Chart unavailable: ${e.message}` })); }
  }

  function renderAll() { renderStage(); mountTicket(ticketBox, { market: sel, outcome: sel.outcomes[outcomeIdx] || "Yes", token: sel.tokenIds[outcomeIdx], eventTitle: ev.title, outcomes: sel.outcomes.length ? sel.outcomes : ["Yes", "No"], prices: sel.outcomePrices, outcomeIdx, pick: (i) => { outcomeIdx = i; renderAll(); } }); mountWorkspace(workspaceBox, { market: sel, event: ev, outcome: () => (sel.outcomes[outcomeIdx] || "Yes"), outcomeIdx: () => outcomeIdx }); }
  renderAll();
}


/* ---------- progress: what is happening now, what is done ---------- */
// A short list of steps. The one in progress shows a spinner, finished ones a tick, a failed one a cross.
// advance(id) marks everything before it done and starts it; finish() ticks all; fail(id) crosses one.
function progress(defs) {
  const items = defs.map((d) => ({ ...d, node: el("li", { class: "pstep pending" }, el("span", { class: "pstep-i", "aria-hidden": "true" }), el("span", { class: "pstep-t", text: d.label })) }));
  const node = el("ol", { class: "prog", role: "status", "aria-live": "polite" }, ...items.map((i) => i.node));
  const set = (i, state) => { i.node.className = `pstep ${state}`; };
  return {
    node,
    advance(id) { const at = items.findIndex((i) => i.id === id); if (at < 0) return; items.forEach((i, n) => { if (n < at) set(i, "done"); else if (n === at) set(i, "active"); }); },
    finish() { items.forEach((i) => set(i, "done")); },
    fail(id) { const i = items.find((x) => x.id === id) || items.find((x) => x.node.className.includes("active")) || items[0]; set(i, "failed"); },
  };
}

/* ---------- sharing a call: a 16:9 picture of it, drawn on the person's own phone ---------- */
let cardLoading = null;
function loadCard() {
  cardLoading ||= new Promise((resolve, reject) => {
    const s = el("script", { src: "/card.js" });
    s.onload = resolve; s.onerror = () => reject(new Error("Could not make the card. Check your connection and try again."));
    document.head.append(s);
  }).catch((e) => { cardLoading = null; throw e; });
  return cardLoading;
}
// data: { kind, question, side, entry, shares, paid, now?, payout? }. Only numbers the person already saw go on it.
// Opens a small panel: the picture, the post (editable), and a way to send it anywhere.
async function openShare(data, into) {
  const status = el("p", { class: "status", role: "status", "aria-live": "polite" });
  const say = (t, cls = "") => { status.className = `status ${cls}`; status.textContent = t; };
  into.replaceChildren(el("p", { class: "muted small", text: "Making your card…" }));
  let blob, post, imgUrl;
  const home = /^(localhost|127\.|\[::1\])/.test(location.hostname) ? location.origin : "https://www.oncluemarket.xyz";   // shared links always point at the real site
  const url = data.path ? `${home}${data.path}` : data.eventSlug ? `${home}/#/event/${encodeURIComponent(data.eventSlug)}` : `${home}${location.pathname}${location.hash}`;
  try {
    await loadCard();
    blob = await window.ClueCard.toBlob({ ...data, url });
    post = window.ClueCard.postText(data, url);
    imgUrl = URL.createObjectURL(blob);
  } catch (e) { into.replaceChildren(el("p", { class: "status err", text: e.message || "Could not make the card." })); return; }
  const file = new File([blob], "my-call-on-clue.png", { type: "image/png" });
  const box = el("textarea", { class: "post-text", rows: "9", "aria-label": "What your post will say" }); box.value = post.full;
  const text = () => box.value.trim();
  const saveCard = () => { const a = el("a", { href: imgUrl, download: "my-call-on-clue.png" }); document.body.append(a); a.click(); a.remove(); };
  const copy = async () => { try { await navigator.clipboard.writeText(text()); say("Post text copied.", "ok"); } catch { box.select(); say("Select the text and copy it.", ""); } };
  const canShareFile = navigator.canShare && navigator.canShare({ files: [file] });
  const buttons = [];
  if (canShareFile) buttons.push(el("button", { class: "btn primary small", type: "button", text: "Share…", onclick: async () => {
    try { await navigator.share({ files: [file], text: text() }); say(""); } catch (e) { if (!e || e.name !== "AbortError") say("Could not open the share sheet. Use Post on X or Save card.", "err"); }
  } }));
  buttons.push(el("button", { class: `btn ${canShareFile ? "" : "primary "}small`, type: "button", text: "Post on X", onclick: async () => {
    // X fills in the text and link; it cannot attach a picture, so on a computer the card is copied (or saved) to add by hand.
    const lines = text().split("\n"), link = lines[lines.length - 1].startsWith("http") ? lines.pop() : url;
    window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(lines.join("\n").trim())}&url=${encodeURIComponent(link)}`, "_blank", "noopener");
    if (canShareFile) return;
    // On a computer: put the card on the clipboard so it can be pasted into the post; if that is not allowed, save it instead.
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); say("Card copied. In your X post, paste it (Ctrl+V, or Cmd+V on a Mac).", "ok"); }
    catch { saveCard(); say("Card saved. Add it to your X post.", "ok"); }
  } }));
  buttons.push(el("button", { class: "btn small", type: "button", text: "Copy text", onclick: copy }));
  buttons.push(el("button", { class: "btn small", type: "button", text: "Save card", onclick: () => { saveCard(); say("Card saved.", "ok"); } }));
  into.replaceChildren(el("img", { class: "card-preview", src: imgUrl, alt: "Your share card" }), box, el("div", { class: "share-row" }, ...buttons),
    canShareFile ? null : el("p", { class: "muted small", text: "Post on X opens X with your words and copies the card. Paste the card into your post." }), status);
}

/* ---------- trade ticket: preview, and an order check that sends nothing unless real orders are switched on ---------- */
const ordersConfigFor = () => api("/api/pm/config").catch(() => ({ ordersLive: false, builderCode: null }));
let geoPromise = null, ordersConfigCache = null, lastSpend = "50";   // lastSpend: what was typed, kept when the side is switched
const geoOnce = () => (geoPromise ||= window.ClueTicket.checkGeoblock());
async function mountTicket(box, ctx) {
  const m = ctx.market, T = window.ClueTicket;
  let mode = "market", book = null, bookErr = "", lastPreview = null, lastGeo = null, depositOpen = false;
  const usd = (n) => `$${Number.isFinite(n) ? n.toFixed(2) : "0.00"}`;
  const cents = (p) => (p == null ? "—" : `${(p * 100).toFixed(1)}¢`);
  // The side to buy: the market's own two words (Yes and No, Up and Down, a team's name ...), each with its price.
  const sideSeg = (ctx.outcomes || []).length > 1 ? el("div", { class: "seg side-seg", role: "group", "aria-label": "Which side to buy" }, ctx.outcomes.slice(0, 4).map((o, i) =>
    el("button", { type: "button", "aria-pressed": String(i === ctx.outcomeIdx), text: `${o} ${cents(Number(ctx.prices && ctx.prices[i]))}`, onclick: () => ctx.pick(i) }))) : null;
  const spend = el("input", { type: "number", min: "0", step: "1", value: lastSpend, inputmode: "decimal", "aria-label": "Amount to spend in dollars" });
  const limitPrice = el("input", { type: "number", min: "0", max: "100", step: "0.1", inputmode: "decimal", "aria-label": "Limit price in cents" });
  const shares = el("input", { type: "number", min: "0", step: "1", value: "10", inputmode: "decimal", "aria-label": "Number of shares" });
  const geoBox = el("div", { class: "geo", role: "status" }, el("span", { class: "muted small", text: "Checking your location…" }));
  const preview = el("div", { class: "tk-preview", "aria-live": "polite" });
  const fields = el("div");

  function drawFields() {
    const f = (label, input, hint) => el("label", { class: "field" }, el("span", { text: label }), hint && el("small", { text: hint }), input);
    fields.replaceChildren(f("Amount to spend ($)", spend, "Buys from the cheapest sellers first."));
  }

  function drawPreview() {
    if (bookErr) { preview.replaceChildren(el("p", { class: "status err", text: bookErr })); return; }
    if (!book) { preview.replaceChildren(el("p", { class: "muted small", text: "Loading live orders…" })); return; }
    if (book.available === false) { preview.replaceChildren(el("p", { class: "tk-warn block", text: "Nobody is buying or selling this outcome right now, so it can’t be traded. Pick another question above." })); return; }
    const r = T.previewBuy({
      mode, asks: book.asks, bestBid: book.bids[0]?.price ?? null,
      spend: Number(spend.value), shares: Number(shares.value), limitPrice: Number(limitPrice.value) / 100,
      feesEnabled: m.feesEnabled, feeRate: m.feeRate, ...rulesOf(book), accepting: m.acceptingOrders, builderFeeBps: 0,
    });
    lastPreview = r; syncOrder();
    const row = (k, v) => el("div", { class: "tk-row" }, el("span", { class: "muted", text: k }), el("b", { class: "num", text: v }));
    const total = r.sharesFilled + r.restingShares;
    preview.replaceChildren(...[
      ...(total > 0 ? [
        r.sharesFilled > 0 ? row("You'd get", `${r.sharesFilled.toFixed(2)} shares · ${cents(r.avgPrice)} each`) : null,
        r.restingShares > 0 ? row("Waiting for a seller", `${r.restingShares.toFixed(2)} shares at ${cents(r.restingPrice)}`) : null,
        row("You pay", usd(r.cost)),
        row("Fee", m.feesEnabled ? `${usd(r.platformFee)} · none from Clue` : "none"),
        el("div", { class: "tk-outcomes" },
          el("div", { class: "tk-win" }, el("small", { text: `If "${ctx.outcome}" happens` }), el("b", { class: "num", text: `+${usd(r.profitIfWin ?? 0)}` }), el("small", { text: `you receive ${usd(total)}` })),
          el("div", { class: "tk-lose" }, el("small", { text: "If it doesn't" }), el("b", { class: "num", text: `−${usd(r.cost + r.platformFee)}` }), el("small", { text: "you lose what you paid" }))),
      ] : []),
      ...r.warnings.map((w) => el("p", { class: `tk-warn ${w.level}`, text: w.text })),
      el("p", { class: "muted small", style: "margin-top:8px", text: `Live prices${book.bookTime ? ` at ${new Date(book.bookTime).toLocaleTimeString()}` : ""}. The final price and fee are confirmed when you order.` }),
    ].filter(Boolean));
  }

  // The Add money panel holds what the person is typing, a price, a deposit address and a running status. It is built once and put back
  // as it was whenever the account line is redrawn (a balance refresh redraws it every 30 seconds), never rebuilt.
  let depositNode = null, depositWallet = null;
  function depositNodeFor(geo, wallet) {
    if (!depositNode || depositWallet !== wallet) { depositNode = depositPanel(geo); depositWallet = wallet; }
    return depositNode;
  }

  // Reads the balance and redraws the account line. Safe to call often: one read at a time.
  // There is no timer. The balance is read when the card opens, after an order fills, after a deposit finishes, when the person taps the balance,
  // and when they come back to the tab. It never reads in the background while someone is adding money.
  let cashAsking = false;
  const onVisible = () => {
    if (!box.isConnected) { document.removeEventListener("visibilitychange", onVisible); return; }
    if (!document.hidden && tradingSetup && !depositOpen) refreshCash();
  };
  document.addEventListener("visibilitychange", onVisible);
  async function refreshCash(asked) {
    if (!tradingSetup || cashAsking) return;
    cashAsking = true;
    try {
      const wallet = tradingSetup.wallet, cash = await readCash(wallet);
      if (tradingSetup && tradingSetup.wallet === wallet) {
        const before = `${tradingSetup.balance}|${tradingSetup.cashFailed}`;
        tradingSetup = cash === null ? { ...tradingSetup, cashFailed: tradingSetup.balance == null } : { ...tradingSetup, balance: cash, cashFailed: false };
        if (lastGeo && before !== `${tradingSetup.balance}|${tradingSetup.cashFailed}`) drawChecklist(lastGeo);   // only when something changed
      }
    } finally { cashAsking = false; }
  }

  // ---- ordering: every check is repeated on a fresh book at the moment of ordering ----
  // Every market has its own minimum size and price step. The live book reports the real ones; the listing is only a fallback.
  const rulesOf = (b) => ({ minSize: Number(b && b.minOrderSize) || m.minOrderSize, tickSize: Number(b && b.tickSize) || m.tickSize });
  const orderOut = el("div", { class: "order-out", role: "status", "aria-live": "polite" });
  const orderNote = el("p", { class: "order-note muted small" });
  const placeBtn = el("button", { class: "btn dark tk-submit", type: "button", disabled: true, text: "Review my order", onclick: () => submitOrder() });
  // asked again when a different person signs in, because real orders can be switched on for one account only
  const ordersConfig = () => {
    const id = user ? user.id : "";
    if (!ordersConfigCache || ordersConfigCache.id !== id) ordersConfigCache = { id, promise: api("/api/pm/config").catch(() => ({ ordersLive: false, builderCode: null })) };
    return ordersConfigCache.promise;
  };
  const planFor = (preview) => T.orderPlan({
    preview: mode === "market" ? preview : null, signedIn: Boolean(user), geo: lastGeo, setUp: Boolean(tradingSetup), balance: tradingSetup ? (tradingSetup.balance == null ? Number.MAX_SAFE_INTEGER : tradingSetup.balance) : null,
    accepting: m.acceptingOrders, ...rulesOf(book),
  });
  const previewOn = (b) => T.previewBuy({ mode: "market", asks: b.asks, bestBid: b.bids[0]?.price ?? null, spend: Number(spend.value), feesEnabled: m.feesEnabled, feeRate: m.feeRate, ...rulesOf(b), accepting: m.acceptingOrders, builderFeeBps: 0 });
  async function syncOrder() {
    const cfg = await ordersConfig();
    placeBtn.textContent = cfg.ordersLive ? "Place order" : "Review my order";
    const p = planFor(lastPreview);
    placeBtn.disabled = !p.ok; placeBtn.title = p.ok ? "" : p.reason;
    orderNote.textContent = p.ok ? "" : p.reason;   // on a phone there is no hover, so the reason is written out
  }
  // The last look before real money moves, on the page itself (not the browser's pop-up): what is bought, what it costs, the worst price.
  function reviewOrder(plan) {
    return new Promise((resolve) => {
      const row = (k, v) => el("div", { class: "tk-row" }, el("span", { class: "muted", text: k }), el("b", { class: "num", text: v }));
      const done = (yes) => { box.removeEventListener("keydown", esc); resolve(yes); };
      const esc = (ev) => { if (ev.key === "Escape") done(false); };
      const go = el("button", { class: "btn primary", type: "button", text: `Confirm · ${usd(plan.expectedCost)}`, onclick: () => done(true) });
      orderOut.className = "order-out review";
      orderOut.replaceChildren(
        el("b", { text: "Review your order" }),
        row("Buy", `${ctx.outcome} · ${m.groupItemTitle || m.question}`.slice(0, 60)),
        row("Shares", plan.shares.toFixed(2)),
        row("You pay, at most", usd(plan.expectedCost)),
        row("Worst price", `${cents(plan.maxPrice)} a share`),
        el("p", { class: "muted small", text: "All or nothing. If it cannot fill completely at that price, nothing is bought and no money is spent." }),
        el("div", { class: "share-row" }, go, el("button", { class: "btn", type: "button", text: "Cancel", onclick: () => done(false) })));
      box.addEventListener("keydown", esc); go.focus();
    });
  }

  async function submitOrder() {
    placeBtn.disabled = true;
    const show = (cls, ...nodes) => { orderOut.className = `order-out ${cls}`; orderOut.replaceChildren(...nodes); };
    const line = (k, v) => el("div", { class: "tk-row" }, el("span", { class: "muted", text: k }), el("b", { class: "num", text: v }));
    const ending = (kind, title, ...more) => el("div", { class: `ending ${kind}` }, el("span", { class: "ending-i", "aria-hidden": "true", text: kind === "ok" ? "✓" : kind === "bad" ? "✕" : "…" }), el("b", { text: title }), ...more);
    try {
      const cfg = await ordersConfig();
      const live = cfg.ordersLive;
      const steps = progress([{ id: "prices", label: "Checking the live prices" }, ...(live ? [{ id: "confirm", label: "Your confirmation" }] : []), { id: "account", label: "Opening your trading account" }, { id: "sign", label: "Signing with your wallet" },
        ...(live ? [{ id: "send", label: "Sending your order" }, { id: "match", label: "Matching with sellers" }] : [])]);
      show("working", steps.node); steps.advance("prices");
      if (tradingSetup && tradingSetup.balance == null) {
        await loadTrading();
        const b = await window.clueTrading.balance();
        if (!b.ok) { show("err", el("p", { text: b.error })); return; }
        tradingSetup = { ...tradingSetup, balance: b.balance }; drawChecklist(lastGeo);
      }
      const fresh = await api(`/api/book?token=${encodeURIComponent(ctx.token)}&depth=60`);
      book = fresh; const plan = planFor(previewOn(fresh));
      if (!plan.ok) { show("err", el("p", { text: plan.reason })); return; }
      if (live) {
        steps.advance("confirm");
        if (!(await reviewOrder(plan))) { show("", el("p", { text: "Cancelled. Nothing was sent." })); return; }
        show("working", steps.node); steps.advance("account");
      } else steps.advance("account");
      await loadTrading();
      if (live) { const perm = await ensurePermissions(); if (!perm.ok) { steps.fail("account"); show("err", el("p", { text: perm.error }), perm.detail ? el("small", { class: "err-detail", text: `(${perm.detail})` }) : null); return; } }
      const res = await window.clueTrading.order({ assetId: ctx.token, spend: plan.spend, maxPrice: plan.maxPrice, builderCode: cfg.builderCode, send: live, onStep: (s) => steps.advance(s) });
      if (!res.ok) { steps.fail(); show("err", steps.node, ending("bad", res.sent ? "Not filled" : "Not placed"), el("p", { text: res.error }), res.detail ? el("small", { class: "err-detail", text: `(${res.detail})` }) : null); }
      else if (!res.sent) { steps.finish(); show("test", steps.node, ending("ok", "Checked. Your order is ready, and it was NOT sent."), line("Would spend", usd(plan.spend)), line("Worst price accepted", cents(plan.maxPrice)), line("Fills", "completely or not at all"),
        el("p", { class: "muted small", text: "Real orders are not switched on for this account, so no money moved." })); }
      else if (res.filled) {
        steps.finish();
        const sharePanel = el("div", { class: "share-panel" });
        setTimeout(refreshCash, 4000); setTimeout(refreshCash, 15000);                  // the spent money leaves the balance a moment after the fill
        show("ok", steps.node, ending("ok", "Done. Your order was filled."), line("Shares bought", res.shares.toFixed(2)), line("You paid", usd(res.paid)), line("Average price", cents(res.avgPrice)),
          el("button", { class: "btn primary small", type: "button", style: "margin-top:10px", text: "Share this call", onclick: (ev) => { ev.currentTarget.hidden = true; openShare({ kind: "placed", question: m.question, side: ctx.outcome, entry: res.avgPrice, shares: res.shares, paid: res.paid }, sharePanel); } }), sharePanel);
      } else { setTimeout(refreshCash, 5000); show("warn", steps.node, ending("wait", "Accepted, still matching"), el("p", { text: res.note })); }
    } catch (e) { show("err", el("p", { text: e.message || "Could not check the order. Nothing was sent." })); }
    finally { syncOrder(); }
  }

  // Putting money into the trading account: Polymarket gives the account its own address for each chain.
  function directPanel(geo) {
    const out = el("div", { class: "deposit" });
    const status = el("p", { class: "status", role: "status", "aria-live": "polite" });
    const copy = (text) => el("button", { class: "btn small", type: "button", text: "Copy", onclick: async (ev) => { try { await navigator.clipboard.writeText(text); ev.currentTarget.textContent = "Copied"; } catch { ev.currentTarget.textContent = "Select and copy"; } } });
    const refresh = el("button", { class: "btn small", type: "button", text: "Refresh my balance", onclick: async () => {
      refresh.disabled = true; status.className = "status"; status.textContent = "Checking your balance…";
      try { await loadTrading(); } catch (e) { status.className = "status err"; status.textContent = e.message; refresh.disabled = false; return; }
      const r = await window.clueTrading.balance(); refresh.disabled = false;
      if (r.ok) { tradingSetup = { ...tradingSetup, balance: r.balance }; drawChecklist(geo); } else { status.className = "status err"; status.textContent = r.error; }
    } });
    const show = el("button", { class: "btn small", type: "button", text: "Show my deposit address", onclick: async () => {
      show.disabled = true; status.className = "status"; status.textContent = "Getting your deposit address…";
      try { await confirmAccount((t) => { status.textContent = t; }); } catch (e) { status.className = "status err"; status.textContent = e.message; show.disabled = false; return; }
      const cfg = await ordersConfig();
      const [a, mins] = await Promise.all([window.clueTrading.depositAddresses(tradingSetup.wallet, cfg.builderCode), window.clueTrading.depositMinimums()]);
      if (!a.ok) { status.className = "status err"; status.textContent = a.error; show.disabled = false; return; }
      const choices = [
        { id: "svm", label: "Solana", token: "USDC", addr: a.svm, min: mins.solana },
        { id: "evm", label: "Polygon", token: "USDC", addr: a.evm, min: mins.polygon },
      ].filter((c) => T.validDepositAddress(c.id, c.addr));
      if (!choices.length) { status.className = "status err"; status.textContent = "Polymarket returned an address Clue could not check, so it is not shown. Try again in a minute."; show.disabled = false; return; }
      const detail = el("div");
      const pick = (c) => detail.replaceChildren(
        el("p", { class: "small" }, "Send ", el("b", { text: `${c.token} on ${c.label}` }), c.min ? ` (at least $${c.min})` : "", " to:"),
        el("div", { class: "acct-addr" }, el("code", { text: c.addr }), copy(c.addr)),
        el("p", { class: "tk-warn warn", text: `Send only ${c.token} on ${c.label}. Other coins, or the same coin on another chain, can be lost for good. Anything under the minimum is not processed.` }),
        el("p", { class: "muted small", text: "This address belongs to your trading account only. It can take a few minutes to arrive. Tap Refresh my balance to check." }));
      const seg2 = el("div", { class: "seg", role: "group", "aria-label": "Where is your money" }, choices.map((c, i) => el("button", { type: "button", text: c.label, "aria-pressed": String(i === 0), onclick: (ev) => { seg2.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false")); ev.currentTarget.setAttribute("aria-pressed", "true"); pick(c); } })));
      status.textContent = ""; out.replaceChildren(seg2, detail, refresh, status); pick(choices[0]);
    } });
    out.append(show, refresh, status);
    return out;
  }

  // Before a deposit address is shown, read the real trading account from the wallet and fix the saved one if it differs.
  // This is the one place a wrong address would cost money, so it is checked, not trusted.
  async function confirmAccount(say) {
    if (tradingSetup && tradingSetup.confirmedFor === user.id) return;                  // already checked on this page, so a second tap is quick
    say("Checking your trading account. This can take a few seconds…");
    await loadTrading();
    const r = await window.clueTrading.balance();
    if (!r.ok) throw new Error(r.detail ? `${r.error} (${r.detail})` : r.error);
    if (isAddr(r.wallet) && r.wallet.toLowerCase() !== String(tradingSetup.wallet || "").toLowerCase()) tradingSetup = { ...tradingSetup, wallet: r.wallet, signer: r.signer };
    tradingSetup = { ...tradingSetup, balance: r.balance, confirmedFor: user.id }; rememberSetup(user.id, tradingSetup);
  }

  // ---- Adding money from NEAR or any other chain, carried by NEAR Intents ----
  // The person picks a coin they hold; Clue asks NEAR Intents for the price, then for a one-time deposit address. Whatever is sent there
  // arrives as USDC at the person's own Polymarket deposit address. Clue never holds the money.
  const WORDS = { waiting: "Waiting for your deposit…", seen: "Deposit seen. Swapping it now…", swapping: "Swapping it now…", short: "You sent less than the amount. Send the rest, or it will be returned.", refunded: "The swap could not finish, so your money was returned to your refund address.", failed: "The swap failed. If you sent money, it will be returned to your refund address." };
  function intentsPanel(geo) {
    const out = el("div", { class: "intents" });
    let assets = null, quoteInfo = null, timer = null, edited = false;
    const status = el("p", { class: "status", role: "status", "aria-live": "polite" });
    const say = (t, cls = "") => { status.className = `status ${cls}`; status.textContent = t; };
    const copy = (text) => el("button", { class: "btn small", type: "button", text: "Copy", onclick: async (ev) => { try { await navigator.clipboard.writeText(text); ev.currentTarget.textContent = "Copied"; } catch { ev.currentTarget.textContent = "Select and copy"; } } });
    let picked = null;                                                       // the coin chosen, by its id
    const amount = el("input", { type: "text", inputmode: "decimal", placeholder: "2", "aria-label": "How much you will send", autocomplete: "off" });
    const refund = el("input", { type: "text", placeholder: "", "aria-label": "Where to return your money if the swap cannot finish", autocomplete: "off", spellcheck: "false" });
    const hint = el("small", { class: "muted" });
    const refundHint = el("small", { class: "muted" });
    const result = el("div", { class: "intents-result" });
    const chosen = () => (assets || []).find((x) => x.assetId === picked);
    // A coin with its logo, and the logo of the chain it is on in the corner. The logos ship with Clue (public/assets/coins).
    const LOGO = { wNEAR: "near", USDC: "usdc", USDT: "usdt", ETH: "eth", SOL: "sol" };
    const coinOf = (x) => el("span", { class: "coin" }, el("img", { class: "coin-main", src: `/assets/coins/${LOGO[x.symbol] || "near"}.svg`, alt: "", width: "34", height: "34" }), el("img", { class: "coin-chain", src: `/assets/coins/chain-${x.chain}.svg`, alt: "", width: "16", height: "16" }));
    const coinText = (x) => el("span", { class: "coin-text" }, el("b", { text: x.symbol }), el("small", { class: "muted", text: x.symbol === "wNEAR" ? "wrapped NEAR, on NEAR" : `on ${x.chainName}` }));
    const coinList = el("div", { class: "coin-list", role: "listbox", "aria-label": "Coins you can send", hidden: true });
    const coinBtn = el("button", { class: "coin-btn", type: "button", "aria-haspopup": "listbox", "aria-expanded": "false", onclick: () => { coinList.hidden = !coinList.hidden; coinBtn.setAttribute("aria-expanded", String(!coinList.hidden)); } });
    const picker = el("div", { class: "coin-picker" }, coinBtn, coinList);
    function drawPicker() {
      const x = chosen(); if (!x) return;
      coinBtn.replaceChildren(coinOf(x), coinText(x), el("span", { class: "coin-chev", "aria-hidden": "true", text: "▾" }));
      coinList.replaceChildren(...assets.map((o) => el("button", { type: "button", class: "coin-opt", role: "option", "aria-selected": String(o.assetId === picked), onclick: () => choose(o.assetId) }, coinOf(o), coinText(o))));
    }
    function choose(id) { picked = id; coinList.hidden = true; coinBtn.setAttribute("aria-expanded", "false"); edited = false; quoteInfo = null; result.replaceChildren(); setRefundDefault(); drawHint(); drawPicker(); }
    const usdOf = () => { const x = chosen(), n = Number(amount.value); return x && Number.isFinite(n) ? n * x.price : 0; };
    function setRefundDefault() {
      const x = chosen(); if (!x || edited) return;
      refund.value = x.refundKind === "near" ? (user && String(user.id).startsWith("near:") ? user.name : "") : x.refundKind === "evm" ? ((tradingSetup && tradingSetup.signer) || "") : "";
      refund.placeholder = x.refundKind === "near" ? "yourname.near" : x.refundKind === "sol" ? "Your Solana address" : "0x…";
      refundHint.textContent = x.refundKind === "near" ? "Your NEAR account. It has to exist." : x.refundKind === "evm" ? "Your wallet. It is filled in for you." : "A Solana address you control.";
    }
    let lim = { minUsd: 2.5, maxUsd: 50000 };
    function drawHint() { const u = usdOf(), floor = `The smallest amount is about $${lim.minUsd.toFixed(2)}.`; hint.textContent = u > 0 ? `About $${u.toFixed(2)}. ${floor}` : floor; }
    const stop = () => { if (timer) { clearInterval(timer); timer = null; } };

    async function ask(dry) {
      const x = chosen();
      return post("/api/fund/intents/quote", { assetId: x.assetId, amount: amount.value.trim(), refundTo: refund.value.trim(), wallet: tradingSetup.wallet, dry });
    }
    const price = el("button", { class: "btn primary small", type: "button", text: "See what I’d get", onclick: async () => {
      price.disabled = true; stop(); result.replaceChildren(); say("Getting the price…");
      try { quoteInfo = await ask(true); } catch (e) { say(e.message, "err"); price.disabled = false; return; }
      price.disabled = false; say("");
      const q = quoteInfo;
      result.replaceChildren(el("div", { class: "receipt" },
        el("dl", { class: "fund-dl" },
          el("dt", { text: "You send" }), el("dd", { class: "num", text: `${q.send.amount} ${q.send.symbol} on ${q.send.chain} (about $${q.send.usd.toFixed(2)})` }),
          el("dt", { text: "You get about" }), el("dd", { class: "num", text: `${q.receive.amount} USDC in your trading account` }),
          q.receive.minimum ? el("dt", { text: "At worst" }) : null, q.receive.minimum ? el("dd", { class: "num", text: `${q.receive.minimum} USDC` }) : null,
          q.seconds != null ? el("dt", { text: "Takes" }) : null, q.seconds != null ? el("dd", { class: "num", text: `about ${q.seconds} seconds, plus a minute or two for your trading account` }) : null)),
        el("button", { class: "btn dark small", type: "button", text: "Get my deposit address", onclick: (ev) => deposit(ev.currentTarget) }));
    } });

    async function deposit(btn) {
      btn.disabled = true;
      let q;
      try { await confirmAccount(say); say("Getting your deposit address…"); q = await ask(false); } catch (e) { say(e.message, "err"); btn.disabled = false; return; }
      loadMine();
      say("");
      const until = new Date(q.deadline);
      result.replaceChildren(...kids(
        el("p", { class: "small" }, "Send exactly ", el("b", { text: `${q.send.amount} ${q.send.symbol}` }), " on ", el("b", { text: q.send.chain }), " to:"),
        el("div", { class: "acct-addr" }, el("code", { text: q.depositAddress }), copy(q.depositAddress)),
        q.depositMemo ? el("p", { class: "small" }, "Memo: ", el("code", { text: q.depositMemo })) : null,
        el("p", { class: "tk-warn warn", text: `Send only ${q.send.symbol} on ${q.send.chain}, from a wallet you control, before ${Number.isFinite(until.getTime()) ? until.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "the deadline"}. This address is for this one swap. If it cannot finish, your money is returned to ${q.refundTo}.` }),
        el("p", { class: "muted small", text: "Swapped by NEAR Intents. Clue never holds your money." })));
      const live = el("p", { class: "status working", role: "status", "aria-live": "polite", text: WORDS.waiting });
      const after = el("div");
      result.append(live, after);
      const poll = async () => {
        if (!out.isConnected) { stop(); return; }
        let s; try { s = await api(`/api/fund/intents/status?deposit=${encodeURIComponent(q.depositAddress)}`); } catch { return; }
        if (s.state === "done") {
          stop(); setTimeout(refreshCash, 5000); setTimeout(refreshCash, 30000);
          live.className = "status ok"; live.textContent = `Done. ${s.delivered && s.delivered.amount ? `${s.delivered.amount} USDC` : "Your money"} is on its way to your trading account.`;
          after.replaceChildren(el("p", { class: "muted small", text: "Polymarket turns it into trading money in a minute or two. Then your balance shows it." }), refreshBtn());
        } else if (s.state === "refunded" || s.state === "failed") { stop(); live.className = "status err"; live.textContent = WORDS[s.state]; }
        else { live.className = "status working"; live.textContent = WORDS[s.state] || WORDS.swapping; }
      };
      timer = setInterval(poll, 6000); poll();
    }
    function refreshBtn() {
      const b = el("button", { class: "btn small", type: "button", text: "Refresh my balance", onclick: async () => {
        b.disabled = true;
        try { await loadTrading(); const r = await window.clueTrading.balance(); if (r.ok) { tradingSetup = { ...tradingSetup, balance: r.balance }; drawChecklist(geo); return; } say(r.error, "err"); } catch (e) { say(e.message, "err"); }
        b.disabled = false;
      } });
      return b;
    }

    // ---- Every deposit, and where it is. It is read from the server, so it is still here after a refresh. ----
    const mine = el("div", { class: "my-deposits" });
    const ago = (iso) => { const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)); return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };
    const minsSince = (iso) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    const lineFor = (d) => {
      if (d.state === "done") return { cls: "ok", text: `Done. ${d.delivered ? `${d.delivered} USDC` : "Your money"} is on its way to your trading account. Your balance shows it in a minute or two.` };
      if (d.state === "refunded") return { cls: "err", text: "The swap could not finish, so your money was returned to your refund address." };
      if (d.state === "failed") return { cls: "err", text: "The swap failed. If you sent money, it is returned to your refund address." };
      if (d.state === "short") return { cls: "err", text: "You sent less than the amount. Send the rest, or it will be returned." };
      if (d.expired) return { cls: "", text: "No deposit arrived before the deadline, so nothing was swapped. You can ignore this one." };
      if (d.state === "waiting") return { cls: "working", text: "Waiting for your deposit to arrive…" };
      const m = minsSince(d.createdAt);
      return { cls: "working", text: m >= 5 ? `Still swapping, ${m} minutes so far. This is taking longer than usual, but your money is safe: it will arrive or be returned to your refund address.` : "Swapping it now. This usually takes a minute or two." };
    };
    // What is still on its way goes at the top, where a person waiting will look. Finished ones go below.
    const minePending = el("div", { class: "my-deposits pending" });
    const rowFor = (d) => {
      const l = lineFor(d), pending = !(d.final || d.expired);
      const by = pending && d.deadline && Date.parse(d.deadline) > Date.now() ? new Date(d.deadline).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null;
      return el("div", { class: "md-row" },
        el("div", { class: "md-top" }, el("b", { text: `${d.send.amount} ${d.send.symbol} on ${d.send.chain}` }), el("small", { class: "muted", text: `${d.send.usd ? `about $${Number(d.send.usd).toFixed(2)} · ` : ""}${ago(d.createdAt)}` })),
        el("p", { class: `status ${l.cls}`, text: l.text }),
        ...kids(
          by ? el("p", { class: "small muted", text: `If it is not finished by ${by}, it is returned${d.refundTo ? ` to ${d.refundTo}` : " to your refund address"}.` }) : null,
          pending ? el("div", { class: "acct-addr" }, el("code", { text: d.depositAddress }), copy(d.depositAddress)) : null,
          pending ? el("a", { class: "small", href: `https://explorer.near-intents.org/transactions/${encodeURIComponent(d.depositAddress)}?referral=clue`, target: "_blank", rel: "noopener noreferrer", text: "See it on NEAR Intents ↗" }) : null));
    };
    function drawMine(list) {
      const onItsWay = list.filter((x) => !x.final && !x.expired), rest = list.filter((x) => x.final || x.expired).slice(0, 3);
      minePending.replaceChildren(...(onItsWay.length ? [el("h4", { class: "md-title", text: onItsWay.length === 1 ? "Your deposit is on its way" : "Your deposits are on their way" }), ...onItsWay.map(rowFor)] : []));
      mine.replaceChildren(...(rest.length ? [el("h4", { class: "md-title", text: "Recent deposits" }), ...rest.map(rowFor)] : []), oldBox);
    }
    // Sent one before this list existed, or from elsewhere? Paste its address and see where it is.
    const oldIn = el("input", { type: "text", placeholder: "Paste the deposit address you sent to", "aria-label": "Deposit address", autocomplete: "off", spellcheck: "false" });
    const oldOut = el("p", { class: "status", role: "status", "aria-live": "polite" });
    const oldBtn = el("button", { class: "btn small", type: "button", text: "Check", onclick: async () => {
      const a = oldIn.value.trim();
      if (a.length < 10) { oldOut.className = "status err"; oldOut.textContent = "Paste the whole address you sent to."; return; }
      oldBtn.disabled = true; oldOut.className = "status working"; oldOut.textContent = "Checking…";
      try {
        const s = await api(`/api/fund/intents/status?deposit=${encodeURIComponent(a)}`);
        if (s.state === "waiting") { oldOut.className = "status"; oldOut.textContent = "Nothing seen at this address yet. Check that you pasted the whole address, and that the money was sent to it."; }
        else { const l = lineFor({ state: s.state, delivered: s.delivered && s.delivered.amount, createdAt: (s.quote && s.quote.createdAt) || new Date().toISOString(), expired: false }); oldOut.className = `status ${l.cls}`; oldOut.textContent = l.text;
          // Keep it: it joins the list above, so it is still there after a refresh.
          try { const t = await post("/api/fund/deposits/track", { depositAddress: a }); if (t && t.tracked) { oldOut.textContent += " It is now in your deposits above."; oldIn.value = ""; loadMine(); } } catch { /* the status above is still shown */ }
        }
      } catch (e) { oldOut.className = "status err"; oldOut.textContent = e.message || "Could not check right now. Try again in a minute."; }
      oldBtn.disabled = false;
    } });
    const oldBox = el("details", { class: "md-old" }, el("summary", { text: "Sent one earlier? Check it by its address" }), el("div", { class: "md-old-row" }, oldIn, oldBtn), oldOut);
    const seen = new Map(); let mineTimer = null;
    async function loadMine() {
      clearTimeout(mineTimer);
      let d; try { d = await api("/api/fund/deposits"); } catch { return; }
      const list = d.deposits || []; drawMine(list);
      for (const x of list) { if (x.state === "done" && seen.has(x.id) && seen.get(x.id) !== "done") { setTimeout(refreshCash, 5000); setTimeout(refreshCash, 30000); } seen.set(x.id, x.state); }
      if (list.some((x) => !x.final && !x.expired)) mineTimer = setTimeout(loadMine, 10000);       // keep looking while one is on its way
    }

    amount.addEventListener("input", () => { quoteInfo = null; result.replaceChildren(); drawHint(); });
    refund.addEventListener("input", () => { edited = true; quoteInfo = null; result.replaceChildren(); });

    out.replaceChildren(el("p", { class: "muted small", text: "Loading what you can send…" }));
    api("/api/fund/intents/assets").then((d) => {
      assets = d.assets || []; if (d.limits) lim = d.limits;
      if (!assets.length) { out.replaceChildren(el("p", { class: "status err", text: "Adding money from other chains is not available right now. Try again in a minute." })); return; }
      picked = assets[0].assetId;
      const field = (title, input, ...extra) => el("label", { class: "field" }, el("span", { text: title }), input, ...extra);
      out.replaceChildren(
        minePending,
        el("p", { class: "small" }, "Send NEAR or a coin from another chain. ", el("b", { text: "NEAR Intents" }), " swaps it and delivers it to your trading account."),
        el("div", { class: "field" }, el("span", { text: "Where is your money?" }), picker), field("How much?", amount, hint), field("If it can’t finish, return it to", refund, refundHint), price, result, status, mine);
      setRefundDefault(); drawHint(); drawPicker(); loadMine();
    }).catch((e) => out.replaceChildren(el("p", { class: "status err", text: e.message || "Adding money from other chains is not available right now." })));
    return out;
  }

  // The panel under "Add money": direct deposit addresses for Solana or Polygon.
  function depositPanel(geo) {
    const box = el("div", { class: "deposit-choice" });
    const body = el("div");
    const modes = [["direct", "Solana or Polygon", () => directPanel(geo)]];
    const seg = el("div", { class: "seg", role: "group", "aria-label": "How to add money" }, modes.map(([id, text], i) => el("button", { type: "button", text, "aria-pressed": String(i === 0), onclick: (ev) => {
      seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false")); ev.currentTarget.setAttribute("aria-pressed", "true");
      body.replaceChildren(modes.find((m) => m[0] === id)[2]());
    } })));
    body.replaceChildren(modes[0][2]());
    if (modes.length > 1) box.append(seg);
    box.append(body);
    return box;
  }

  // After a refresh, a deposit that is still on its way opens Add money by itself, so the person sees where it is.
  let depositsAsked = false;
  function watchDeposits() {
    if (depositsAsked || !user) return; depositsAsked = true;
    api("/api/fund/deposits").then((d) => { if ((d.deposits || []).some((x) => !x.final && !x.expired) && !depositOpen) { depositOpen = true; if (lastGeo) drawChecklist(lastGeo); } }).catch(() => {});
  }
  function drawChecklist(geo) {
    const isPrivy = user && String(user.id || "").startsWith("privy:"), isNear = user && String(user.id || "").startsWith("near:");
    if (isPrivy && !tradingSetup) tradingSetup = savedSetup(user.id);
    if (isPrivy && !tradingSetup && accountLookup.id !== user.id) {
      accountLookup = { id: user.id, state: "pending" };
      api("/api/trading/account").then((d) => {
        accountLookup.state = d.account ? "found" : "none";
        if (d.account && isAddr(d.account.wallet) && user && !tradingSetup) { tradingSetup = { signer: isAddr(d.account.signer) ? d.account.signer : null, wallet: d.account.wallet, approved: true, balance: null }; try { localStorage.setItem(setupKey(user.id), JSON.stringify({ signer: tradingSetup.signer, wallet: tradingSetup.wallet })); } catch { /* fine */ } }
        drawChecklist(geo);
      }).catch(() => { accountLookup.state = "none"; drawChecklist(geo); });
    }
    lastGeo = geo; syncOrder();
    const t = tradingSetup;
    const status = el("p", { class: "status", role: "status", "aria-live": "polite" });
    const strip = (text, action, tone = "") => el("div", { class: `acct-strip ${tone}` }, typeof text === "string" ? el("span", { class: "as-text", text }) : text, action);
    let line;
    if (geo.state === "blocked") line = strip(`Trading isn't available in ${[geo.region, geo.country].filter(Boolean).join(", ") || "your location"}.`, null, "bad");
    else if (geo.state !== "ok") line = strip("Couldn't check your location, so trading is off.", null, "bad");
    else if (!user) line = strip("Sign in to trade.", el("button", { class: "btn small", type: "button", text: "Sign in", onclick: () => openAccountDialog("Sign in to trade.") }));
    else if (isNear) line = strip("Trading needs an email or Ethereum sign-in.", null);
    else if (isPrivy && !t && accountLookup.state === "pending") line = strip("Checking your trading account…", null);
    else if (isPrivy && !t) {
      const go = el("button", { class: "btn primary small", type: "button", text: "Set up trading", onclick: async () => {
        go.disabled = true; status.className = "status";
        const pr = progress([{ id: "load", label: "Getting ready" }, { id: "wallet", label: "Setting up your trading account" }, { id: "permissions", label: "Setting permission to trade" }, { id: "balance", label: "Checking your balance" }]);
        status.className = "status"; status.replaceChildren(pr.node, el("small", { class: "muted", text: "Approve it in your wallet if it asks." })); pr.advance("load");
        try { await loadTrading(); } catch (e) { pr.fail("load"); status.className = "status err"; status.append(el("p", { text: e.message })); go.disabled = false; return; }
        const r = await window.clueTrading.setup((step) => pr.advance(step));
        if (r.ok) { pr.finish(); tradingSetup = r; rememberSetup(user.id, r); setTimeout(() => drawChecklist(geo), 700); } else { pr.fail(); status.className = "status err"; status.append(el("p", { text: r.error }), r.detail ? el("small", { class: "err-detail", text: ` (${r.detail})` }) : null); go.disabled = false; }
      } });
      line = strip("Trading isn't set up yet.", go);
    } else if (t) {
      watchDeposits();
      if (t.balance == null && !t.cashFailed && !cashAsking) refreshCash();
      line = strip(t.balance != null ? el("button", { class: "as-text as-cash", type: "button", title: "Tap to refresh your balance", "aria-label": `Balance $${t.balance.toFixed(2)}. Tap to refresh.`, onclick: () => refreshCash(true) }, el("small", { class: "muted", text: "Balance ↻" }), el("b", { class: "num", text: `$${t.balance.toFixed(2)}` }))
        : t.cashFailed ? "Ready to trade" : "Checking your balance…", el("button", { class: "btn small", type: "button", text: depositOpen ? "Hide" : "Add money", onclick: () => { depositOpen = !depositOpen; drawChecklist(geo); } }), "ok");
    }
    geoBox.replaceChildren(...kids(line, t && depositOpen ? depositNodeFor(geo, t.wallet) : null, status));
  }

  function draw() { drawFields(); drawPreview(); }
  box.replaceChildren(
    el("div", { class: "panel-head tk-head" }, el("h2", { text: "Trade" })),
    el("div", { class: "pad" },
      geoBox,
      sideSeg ? el("p", { class: "muted small", style: "margin:12px 0 6px" }, "Pick a side") : null,
      sideSeg,
      el("p", { class: "small", style: "margin-top:10px" }, el("b", { text: `Buy "${ctx.outcome}"` }), el("span", { class: "muted", text: ` · ${m.groupItemTitle || m.question}` })),
      fields, preview,
      placeBtn, orderNote, orderOut));
  [spend, limitPrice, shares].forEach((i) => i.addEventListener("input", drawPreview));
  spend.addEventListener("input", () => { lastSpend = spend.value; });
  draw();
  geoOnce().then(drawChecklist);
  if (!ctx.token) { bookErr = "No live orders for this outcome."; drawPreview(); return; }
  try {
    book = await api(`/api/book?token=${encodeURIComponent(ctx.token)}&depth=60`);
    if (!box.isConnected) return;
    if (!limitPrice.value && book.asks[0]) limitPrice.value = (book.asks[0].price * 100).toFixed(1);
    draw();
  } catch (e) { bookErr = `Couldn't load live orders: ${e.message}`; drawPreview(); }
}

/* SVG line chart with hover read-out */
function lineChart(box, pts) {
  const W = 760, H = 240, padL = 8, padR = 44, padT = 10, padB = 22;
  const ps = pts.map((x) => x.p);
  const lo = Math.max(0, Math.floor((Math.min(...ps) - 0.03) * 20) / 20), hi = Math.min(1, Math.ceil((Math.max(...ps) + 0.03) * 20) / 20);
  const t0 = pts[0].t, t1 = pts.at(-1).t;
  const X = (t) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - padR);
  const Y = (p) => padT + (1 - (p - lo) / (hi - lo || 1)) * (H - padT - padB);
  const ns = "http://www.w3.org/2000/svg";
  const s = (tag, a) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); return n; };
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Price history from ${pct(pts[0].p)} to ${pct(pts.at(-1).p)}` });
  for (let i = 0; i <= 3; i++) {
    const v = lo + ((hi - lo) * i) / 3, y = Y(v);
    svg.append(s("line", { x1: padL, x2: W - padR, y1: y, y2: y, stroke: "var(--line)", "stroke-width": 1 }));
    const t = s("text", { x: W - padR + 6, y: y + 4, fill: "var(--faint)", "font-size": 12 }); t.textContent = pct(v); svg.append(t);
  }
  const d = pts.map((x, i) => `${i ? "L" : "M"}${X(x.t).toFixed(1)},${Y(x.p).toFixed(1)}`).join("");
  svg.append(s("path", { d: `${d}L${X(t1)},${H - padB}L${X(t0)},${H - padB}Z`, fill: "var(--brand)", opacity: 0.08 }));
  svg.append(s("path", { d, fill: "none", stroke: "var(--brand)", "stroke-width": 2.2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
  const dot = s("circle", { r: 5, fill: "var(--brand)", stroke: "var(--surface)", "stroke-width": 2, visibility: "hidden" });
  svg.append(dot);
  const tip = el("div", { class: "tip", hidden: true });
  box.replaceChildren(svg, tip);
  svg.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const t = t0 + (((e.clientX - r.left) / r.width) * W - padL) / (W - padL - padR) * (t1 - t0);
    let best = pts[0]; for (const x of pts) if (Math.abs(x.t - t) < Math.abs(best.t - t)) best = x;
    dot.setAttribute("cx", X(best.t)); dot.setAttribute("cy", Y(best.p)); dot.setAttribute("visibility", "visible");
    tip.hidden = false; tip.textContent = `${pct(best.p, 1)} · ${new Date(best.t * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;
    tip.style.left = `${Math.min(Math.max((X(best.t) / W) * 100, 12), 88)}%`;
  });
  svg.addEventListener("pointerleave", () => { dot.setAttribute("visibility", "hidden"); tip.hidden = true; });
}

/* ---------- workspace: research + forecast (used on event page and Ask page) ---------- */
function mountWorkspace(container, ctx) {
  // ctx: { market?: normalizedMarket, event?, outcome?: ()=>string, question?: string, threadId?: string, revision?, forecasts? }
  const state = { threadId: ctx.threadId || null, report: ctx.report || null };
  const market = ctx.market || null;
  const marketRef = market ? { question: market.question, rules: (market.rules || "").slice(0, 8000), id: market.id, outcomes: market.outcomes, bestBid: market.bestBid, bestAsk: market.bestAsk, lastTradePrice: market.lastTradePrice, observedAt: market.observedAt, sourceUrl: market.sourceUrl, eventSlug: market.eventSlug } : ctx.savedMarket || null;
  const defaultQ = ctx.question || (market ? market.question : "");

  const q = el("textarea", { id: "ws-q", rows: 2, maxlength: 2000, placeholder: market ? "Ask something specific, or research this market’s question" : "What do you want to understand?" }); q.value = defaultQ;
  const rStatus = el("p", { class: "status", role: "status", "aria-live": "polite" });
  const reportBox = el("div", { class: "report", hidden: true });
  const allowLine = el("p", { class: "muted small", role: "status", "aria-live": "polite" });
  const researchBtn = el("button", { class: "btn dark", type: "button", text: "Research with sources", onclick: runResearch });

  const prior = ctx.forecasts?.[0];
  const startP = Math.min(99, Math.max(1, Math.round(prior ? prior.probability : market ? (Number(market.outcomePrices[0]) || 0.5) * 100 : 50)));
  const range = el("input", { type: "range", min: 1, max: 99, value: startP, "aria-label": "Your probability" });
  const out = el("output", { text: `${startP}%` });
  range.addEventListener("input", () => (out.textContent = `${range.value}%`));
  const ta = (id, ph, rows = 3) => el("textarea", { id, rows, maxlength: 5000, placeholder: ph });
  const why = ta("f-why", "The base rate is… The key driver is…");
  const pro = ta("f-pro", "Strongest evidence for. Paste links if you have them.", 2);
  const con = ta("f-con", "Strongest evidence against.", 2);
  const flip = ta("f-flip", "If the next report shows…, I would move to…", 2);
  const fStatus = el("p", { class: "status", role: "status", "aria-live": "polite" });
  const histBox = el("div", { class: "hist" });
  const field = (label, hint, input) => el("label", { class: "field" }, el("span", { text: label }), hint && el("small", { text: hint }), input);

  const refLine = market ? el("p", { class: "ref" }, `The market is at ${pct(market.lastTradePrice, 0)}.`) : null;

  const step1 = el("section", { class: "step active" },
    el("div", { class: "step-title" }, el("span", { class: "step-n", text: "1" }), "Research it"),
    el("p", { class: "muted small", text: market ? "Clue searches the web for evidence for and against." : "Clue searches the web for evidence for and against, and says when evidence is thin." }),
    el("label", { class: "field" }, el("span", { text: "Your question" }), q),
    el("div", { class: "actions" }, researchBtn), allowLine, rStatus, reportBox);

  const step2 = el("section", { class: "step" },
    el("div", { class: "step-title" }, el("span", { class: "step-n", text: "2" }), "What do you think?"),
    el("p", { class: "muted small", text: "Private to you." }),
    el("div", { class: "field" }, el("span", { text: `Chance that ${market ? `“${(ctx.outcome ? ctx.outcome() : "Yes")}”` : "it"} happens` }), el("div", { class: "prob" }, range, out), refLine),
    field("Why do you think so?", null, why),
    field("Evidence for", null, pro),
    field("Evidence against", null, con),
    field("What would change your mind?", "A concrete event, number or report. This makes your forecast testable.", flip),
    el("div", { class: "actions" }, el("button", { class: "btn primary", type: "button", text: "Save forecast", onclick: saveForecast })),
    fStatus, histBox);

  container.replaceChildren(el("div", { class: "panel-head" }, el("h2", { text: "Your read" })), el("div", { class: "how" }, step1, step2));
  if (state.report) showReport(state.report);
  if (ctx.forecasts?.length) renderForecasts(ctx.forecasts);
  const showAllowance = (a) => { allowLine.textContent = !a ? "" : a.paused ? "Research is paused for today to keep costs under control." : `${a.remaining} of ${a.freePerDay} free researches left today. They reset at midnight UTC.`; };
  if (user) api("/api/research/allowance").then(showAllowance).catch(() => {});
  const markDone = () => { step1.classList.add("done"); step1.classList.remove("active"); step2.classList.add("active"); };
  if (state.report) markDone();

  function showReport(r) {
    const readable = String(r.content || "").replace(/\(?\[[^\]]*\]\([^)]*\)\)?|https?:\/\/\S+/g, "x");   // a link counts as one character, since it shows as a short site name
    const long = readable.length > 2200;                                    // a short answer is shown whole, a long one is folded
    const text = el("div", { class: long ? "report-text clamp" : "report-text" });
    renderAnswer(text, r.content, r.sources || []);
    const more = long ? el("button", { class: "btn small ghost", type: "button", text: "Read full research", onclick: () => { const c = text.classList.toggle("clamp"); more.textContent = c ? "Read full research" : "Show less"; } }) : null;
    reportBox.replaceChildren(
      el("span", { class: "label" }, "Sources"),
      sourceChips(r.sources || []), text, ...(more ? [more] : []),
      el("p", { class: "muted small", style: "margin-top:8px", title: `Written by ${r.model}`, text: `Researched ${when(r.retrievedAt)}.` }));
    reportBox.hidden = false;
  }

  async function runResearch() {
    const question = q.value.trim();
    if (question.length < 5) { rStatus.className = "status err"; rStatus.textContent = "Write a question of at least 5 characters."; q.focus(); return; }
    if (!user) { openAccountDialog("Sign in to run research. It keeps your work private to you."); return; }
    researchBtn.disabled = true; rStatus.className = "status";
    // A clock, so a longer wait still shows that it is working and how long it has been.
    const began = Date.now();
    const tick = () => { const s = Math.round((Date.now() - began) / 1000); rStatus.textContent = `Searching sources… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}. This usually takes one to two minutes.`; };
    tick(); const clock = setInterval(tick, 1000);
    try {
      const start = await post("/api/research", { question, market: marketRef && marketRef.id ? { id: marketRef.id } : null });
      let d = null, hiccups = 0;
      for (let i = 0; i < 180 && !d; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        try {
          const j = await api(`/api/research/${encodeURIComponent(start.researchId)}`);
          if (j.status === "done") d = j;
          else if (j.status === "failed") throw Object.assign(new Error(j.error || "Research failed. Please try again."), { final: true });
        } catch (e) { if (e.final || ++hiccups > 5) throw e; }
      }
      if (!d) throw new Error("This is taking longer than expected. Check your Journal in a minute.");
      state.report = { question, market: marketRef, content: d.content, sources: d.sources, model: d.model, retrievedAt: d.retrievedAt, researchId: d.researchId };
      showReport(state.report); markDone(); showAllowance(d.allowance);
      if (ctx.onResult) { try { ctx.onResult(state.report); } catch { /* the page that asked can ignore it */ } }
      rStatus.className = "status ok"; rStatus.textContent = "Research complete. Save it with your forecast below.";
      if (state.threadId) { try { await ensureThread(true); } catch { /* user can save manually */ } }
    } catch (e) { rStatus.className = "status err"; rStatus.textContent = e.message; }
    finally { clearInterval(clock); researchBtn.disabled = false; }
  }

  async function ensureThread(newRevision = false) {
    const r = state.report;
    const body = r?.researchId
      ? { threadId: state.threadId || undefined, researchId: r.researchId }
      : { threadId: state.threadId || undefined, question: (q.value.trim() || defaultQ).slice(0, 2000), content: "Started from a forecast. No research has been run yet.", sources: [], model: "none", market: marketRef || null };
    if (!body.researchId && body.question.length < 5) throw new Error("Write your question first (at least 5 characters).");
    if (state.threadId && !newRevision) return state.threadId;
    const d = await post("/api/threads", body);
    state.threadId = d.id;
    return d.id;
  }

  async function saveForecast() {
    if (!user) { openAccountDialog("Sign in so your forecast is saved privately to you."); return; }
    if (!why.value.trim()) { fStatus.className = "status err"; fStatus.textContent = "Write a line on why you think so."; why.focus(); return; }
    if (!flip.value.trim()) { fStatus.className = "status err"; fStatus.textContent = "Say what would change your mind. It is what makes this forecast testable."; flip.focus(); return; }
    fStatus.className = "status"; fStatus.textContent = "Saving…";
    try {
      const id = await ensureThread();
      await post(`/api/threads/${encodeURIComponent(id)}/forecasts`, { probability: Number(range.value), outcomeIndex: ctx.outcomeIdx ? ctx.outcomeIdx() : 0, reasoning: why.value, supportingEvidence: pro.value, opposingEvidence: con.value, changeCondition: flip.value });
      const d = await api(`/api/threads/${encodeURIComponent(id)}`);
      renderForecasts(d.forecasts);
      why.value = ""; pro.value = ""; con.value = "";
      fStatus.className = "status ok"; fStatus.textContent = market ? "Saved privately. Clue will compare it with the market in your Journal." : "Saved privately. Each save adds a dated revision; older ones are kept.";
    } catch (e) { fStatus.className = "status err"; fStatus.textContent = e.message; }
  }

  function renderForecasts(rows) {
    histBox.replaceChildren();
    if (!rows?.length) return;
    histBox.append(el("h3", { style: "font-size:14px", text: `Forecast history (${rows.length})` }));
    for (const f of rows) histBox.append(el("div", { class: "hist-item" },
      el("b", { text: `${f.probability}%` }), " ", el("span", { class: "muted small", text: when(f.created_at) }),
      el("p", { text: f.reasoning || "No reasoning recorded" }),
      f.change_condition && el("p", { class: "muted small", text: `Would change my mind: ${f.change_condition}` })));
  }
  state.recheck = (text) => { q.value = text.slice(0, 2000); q.scrollIntoView({ behavior: "smooth", block: "center" }); return runResearch(); };
  container.__state = state;
  return state;
}

/* ---------- ask page ---------- */
async function askView(qs, stale) {
  const presetQ = qs.get("q") || "";
  const holder = el("aside", { class: "card" });
  let linked = null;
  const linkedBox = el("div");
  const pickBox = el("div", { class: "pick" });
  const searchIn = el("input", { type: "text", placeholder: "Search for a market to connect (optional)", "aria-label": "Search for a market", style: "width:100%;height:42px;border:1px solid var(--line-strong);border-radius:10px;padding:0 12px;background:var(--surface)" });
  searchIn.addEventListener("keydown", async (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const v = searchIn.value.trim(); if (v.length < 2) return;
    pickBox.replaceChildren(el("p", { class: "muted small", text: "Searching markets…" }));
    try {
      const d = await api(`/api/events?q=${encodeURIComponent(v)}`);
      pickBox.replaceChildren(d.events.length ? el("div", { class: "pick-list" }, d.events.slice(0, 6).map((ev) => el("button", { type: "button", onclick: () => connect(ev.markets[0]) }, el("span", { text: ev.markets[0].question }), el("b", { class: "num", text: pct(ev.markets[0].outcomePrices[0]) })))) : el("p", { class: "muted small", text: "No open markets found. You can still research the question on its own." }));
    } catch (er) { pickBox.replaceChildren(errBox("Search failed", er.message)); }
  });
  function connect(m) {
    linked = m; pickBox.replaceChildren();
    linkedBox.replaceChildren(el("div", { class: "linked" }, el("span", null, el("strong", { text: "Connected market: " }), m.question), el("button", { class: "btn small", type: "button", text: "Remove", onclick: () => { linked = null; linkedBox.replaceChildren(); remount(); } })));
    remount();
  }
  function remount() { mountWorkspace(holder, { market: linked, question: linked ? linked.question : presetQ }); }
  app.replaceChildren(el("div", { class: "ask-page" },
    el("h1", { text: "What do you want to understand?" }),
    el("p", { text: "Ask about anything. Clue looks for sources on both sides, tells you where the evidence is thin, and lets you record your own forecast to revisit later. A market is optional context." }),
    el("section", { class: "card ask-box" },
      el("strong", { text: "Optional: connect a real market" }),
      el("p", { class: "muted small", style: "margin:2px 0 10px", text: "Pulls in the exact question, rules and current price. Press Enter to search." }),
      searchIn, pickBox, linkedBox),
    holder));
  remount();
}



/* ---------- journal: the memory loop ---------- */
const signed = (n, unit = "") => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}${unit}`;
const pts = (p) => (p == null ? "—" : `${Math.round(p * 100)}%`);
const FLAG_TEXT = {
  moved: (w) => `Market moved ${signed(w.movePoints, " pts")} since you forecast`,
  gap: (w) => `You are ${Math.abs(w.gapPoints)} pts ${w.gapPoints > 0 ? "above" : "below"} the market`,
  "closing-soon": (w) => `Closes in ${Math.max(0, Math.ceil(w.daysToClose))} day${Math.ceil(w.daysToClose) === 1 ? "" : "s"}`,
  "awaiting-resolution": () => "Closed, waiting for the result",
  resolved: (w) => (w.happened ? "Resolved: it happened" : "Resolved: it did not happen"),
};
function flagChips(w) {
  if (!w) return [];
  return (w.flags || []).filter((f) => FLAG_TEXT[f]).map((f) => el("span", { class: `jchip ${f}`, text: FLAG_TEXT[f](w) }));
}
function scoreLine(w) {
  if (w?.state !== "resolved") return null;
  const mine = (w.score.you).toFixed(2);
  if (w.score.market == null) return `Your score ${mine} (lower is better). No market price was recorded when you forecast.`;
  return `Your score ${mine} vs the market's ${w.score.market.toFixed(2)} (lower is better). ${w.score.beatMarket ? "You were closer than the market." : "The market was closer."}`;
}
function trackRecord(s) {
  const lines = {
    none: "Your track record starts when a market you forecast resolves.",
    "too-few": `${s.resolved} resolved so far. That is too few to say how good your forecasts are. Clue starts to compare you with the market at 5.`,
    "no-market": `${s.resolved} resolved. No market prices were recorded for them, so there is nothing to compare against.`,
    better: `Across ${s.resolved} resolved forecasts you were closer to what happened than the market's price at the time.`,
    worse: `Across ${s.resolved} resolved forecasts the market's price at the time was closer than you. That is useful to know.`,
    same: `Across ${s.resolved} resolved forecasts you and the market did about equally well.`,
  };
  const stat = (n, label) => el("div", { class: "jstat" }, el("b", { class: "num", text: n }), el("span", { text: label }));
  return el("section", { class: "card pad track", "aria-label": "Your track record" },
    el("div", { class: "jstats" },
      stat(String(s.resolved), "resolved"), stat(String(s.open), "still open"),
      stat(s.resolved ? `${s.rightSide}/${s.resolved}` : "—", "on the right side of 50%"),
      stat(s.brier == null ? "—" : s.brier.toFixed(2), "your score"),
      stat(s.marketBrier == null ? "—" : s.marketBrier.toFixed(2), "market's score")),
    el("p", { class: "muted", text: lines[s.verdict] }),
    el("p", { class: "muted small", text: "Score is the squared gap between a forecast and what happened, averaged. Lower is better; always saying 50% scores 0.25. The market's score uses its price when you saved the forecast." }));
}
function journalRow(e) {
  const w = e.watch, f = e.forecast;
  const now = w && w.marketNow != null ? `Market now ${pts(w.marketNow)}${w.marketAtForecast != null ? ` (was ${pts(w.marketAtForecast)})` : ""}` : w && !w.reachable ? "Market unavailable right now" : "No market connected";
  return el("a", { class: "card jrow", href: `#/saved/${e.thread.id}` },
    el("strong", { text: e.thread.question }),
    el("div", { class: "jmeta" },
      el("span", { class: "num", text: `You ${f.probability}%` }), el("span", { class: "muted", text: now }),
      el("span", { class: "muted small", text: `saved ${day(f.created_at)}${f.revisions > 1 ? ` · updated ${f.revisions - 1} time${f.revisions > 2 ? "s" : ""}` : ""}` })),
    el("div", { class: "jchips" }, flagChips(w)));
}
const needsAttention = (e) => e.watch && (e.watch.flags || []).some((f) => ["moved", "closing-soon", "awaiting-resolution"].includes(f) || (f === "resolved" && !e.thread.lesson));

async function journalView(stale) {
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Checking your markets…" }));
  try {
    const d = await api("/api/journal");
    if (stale()) return;
    const attention = d.entries.filter(needsAttention), rest = d.entries.filter((e) => !needsAttention(e));
    const head = el("div", { class: "section-head" }, el("h1", { style: "font-size:28px;letter-spacing:-.03em", text: "Your journal" }), el("a", { class: "btn primary", href: "#/ask", text: "New research" }));
    const empty = !d.entries.length && !d.withoutForecast.length;
    app.replaceChildren(...kids(head,
      el("p", { class: "muted", style: "margin-top:6px;max-width:62ch", text: "Private to you. Clue remembers why you made each forecast, compares it with the market every time you visit, and scores it when the market resolves." }),
      empty ? el("div", { class: "card empty" }, el("h2", { text: "Nothing here yet" }), el("p", { class: "muted", text: "Pick a market, research it, and save a forecast with what would change your mind." }), el("a", { class: "btn primary", style: "margin-top:16px", href: "#/", text: "Browse markets" })) : trackRecord(d.summary),
      attention.length ? el("h2", { class: "jhead", text: "Worth a look" }) : null, attention.length ? el("div", { class: "saved-list" }, attention.map(journalRow)) : null,
      rest.length ? el("h2", { class: "jhead", text: attention.length ? "Everything else" : "Your forecasts" }) : null, rest.length ? el("div", { class: "saved-list" }, rest.map(journalRow)) : null,
      d.withoutForecast.length ? el("h2", { class: "jhead", text: "Research without a forecast yet" }) : null,
      d.withoutForecast.length ? el("div", { class: "saved-list" }, d.withoutForecast.map((t) => el("a", { class: "card saved-row", href: `#/saved/${t.id}` }, el("strong", { text: t.question }), el("span", { class: "muted small", text: `Updated ${when(t.updated_at)}` })))) : null));
  } catch (e) { if (!stale()) app.replaceChildren(errBox("Couldn’t load your journal", e.message, route)); }
}

// Shown at the top of a saved thread: what has happened to the market since the forecast, and what to do about it.
function watchCard(d, state) {
  const f = d.forecasts[0], w = d.watch;
  if (!f) return null;
  const box = el("section", { class: "card pad watch", "aria-label": "Since you forecast" });
  box.append(el("h2", { text: w?.state === "resolved" ? "What happened" : "Since you forecast" }));
  box.append(el("p", {}, "You said ", el("b", { class: "num", text: `${f.probability}%` }), el("span", { class: "muted", text: ` on ${day(f.created_at)}${f.outcome_label ? ` for “${f.outcome_label}”` : ""}.` })));
  if (!w) { box.append(el("p", { class: "muted", text: "No market is connected to this forecast, so there is nothing to compare it with. Connect a market on the Ask page next time to have Clue watch it." })); }
  else if (!w.reachable) { box.append(el("p", { class: "muted", text: "Clue couldn’t reach the market just now. Your forecast is safe; open this page again in a minute." })); }
  else {
    box.append(el("p", { class: "muted", text: `Market then ${pts(w.marketAtForecast)}, now ${pts(w.marketNow)}${w.movePoints != null ? ` (${signed(w.movePoints, " pts")})` : ""}.${w.marketAtForecast == null ? " The market’s price wasn’t recorded when this was saved." : ""}` }));
    const chips = flagChips(w); if (chips.length) box.append(el("div", { class: "jchips" }, chips));
    const sl = scoreLine(w); if (sl) box.append(el("p", { text: sl }));
  }
  if (f.change_condition) box.append(el("p", { class: "mind" }, el("span", { class: "label", text: "You said this would change your mind" }), el("span", { text: f.change_condition })));
  if (w?.state !== "resolved") {
    box.append(el("div", { class: "actions" }, el("button", { class: "btn", type: "button", text: "Check what’s new", onclick: (ev) => {
      ev.currentTarget.disabled = true;
      state.recheck(`What has changed since ${day(f.created_at)} on this question: ${d.thread.question} In particular: ${f.change_condition}`).finally(() => { ev.currentTarget.disabled = false; });
    } })));
  } else {
    const note = el("textarea", { rows: 3, maxlength: 2000, placeholder: "What did you miss, or get right for the wrong reason? One honest line helps most.", "aria-label": "What you learned" }); note.value = d.thread.lesson || "";
    const st = el("p", { class: "status", role: "status", "aria-live": "polite" });
    box.append(el("label", { class: "field" }, el("span", { text: "What you learned" }), note),
      el("div", { class: "actions" }, el("button", { class: "btn primary", type: "button", text: "Save note", onclick: async () => {
        st.className = "status"; st.textContent = "Saving…";
        try { await api(`/api/threads/${encodeURIComponent(d.thread.id)}/lesson`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lesson: note.value }) }); st.className = "status ok"; st.textContent = "Saved."; }
        catch (e) { st.className = "status err"; st.textContent = e.message; }
      } })), st);
  }
  return box;
}

/* ---------- saved ---------- */
async function savedView(id, stale) {
  if (!user) {
    app.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "Your research is private to you" }), el("p", { class: "muted", text: "Sign in to see saved research and forecasts." }), el("button", { class: "btn primary", style: "margin-top:16px", type: "button", text: "Sign in", onclick: () => openAccountDialog() })));
    document.addEventListener("clue:account", () => { if (location.hash.startsWith("#/saved")) route(); }, { once: true });
    return;
  }
  if (id) return savedThread(id, stale);
  return journalView(stale);
}

async function savedThread(id, stale) {
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Opening…" }));
  try {
    const d = await api(`/api/threads/${encodeURIComponent(id)}`);
    if (stale()) return;
    const rev = d.revisions[0];
    const market = rev?.market || null;
    const holder = el("aside", { class: "card" });
    const state = mountWorkspace(holder, {
      threadId: id, question: rev?.question || d.thread.question, savedMarket: market, forecasts: d.forecasts,
      report: rev && rev.model !== "none" ? { question: rev.question, market, content: rev.content, sources: rev.sources, model: rev.model, retrievedAt: rev.retrieved_at } : null,
    });
    const msg = el("p", { class: "status", role: "status" });
    const shares = el("div");
    const drawShares = (items) => shares.replaceChildren(...(items || []).map((p) => el("p", { class: "small" }, el("a", { href: `/?share=${encodeURIComponent(p.id)}`, target: "_blank", rel: "noopener", text: `Shared research · ${day(p.created_at)}` }), " · ", el("button", { class: "btn small ghost", type: "button", text: "Remove", onclick: async () => { if (!confirm("Remove this shared snapshot?")) return; try { await api(`/api/threads/${encodeURIComponent(id)}/publications/${encodeURIComponent(p.id)}`, { method: "DELETE" }); drawShares((await api(`/api/threads/${encodeURIComponent(id)}`)).publications); } catch (e) { msg.className = "status err"; msg.textContent = e.message; } } }))));
    drawShares(d.publications);
    const actions = el("div", { class: "actions" },
      el("button", { class: "btn", type: "button", text: "Export", onclick: async () => { const full = await api(`/api/threads/${encodeURIComponent(id)}`); const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(full, null, 2)], { type: "application/json" })), download: "clue-research.json" }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); } }),
      el("button", { class: "btn", type: "button", text: "Share this research", onclick: async () => { if (!confirm("Publish the latest saved question, answer, sources and connected market? Your private forecast and notes are NOT included.")) return; try { await post(`/api/threads/${encodeURIComponent(id)}/publish`, {}); drawShares((await api(`/api/threads/${encodeURIComponent(id)}`)).publications); msg.className = "status ok"; msg.textContent = "Shared. This is a snapshot, not a full track record."; } catch (e) { msg.className = "status err"; msg.textContent = e.message; } } }),
      el("button", { class: "btn", type: "button", style: "color:var(--no)", text: "Delete", onclick: async () => { if (!confirm("Delete this research and everything saved with it?")) return; try { await api(`/api/threads/${encodeURIComponent(id)}`, { method: "DELETE" }); location.hash = "#/saved"; } catch (e) { msg.className = "status err"; msg.textContent = e.message; } } }));
    const older = d.revisions.slice(1).map((r) => el("details", { class: "card pad", style: "margin-top:10px" }, el("summary", { text: `Earlier research · ${when(r.created_at)}` }), el("p", { class: "report-text", text: r.content })));
    app.replaceChildren(
      el("a", { class: "crumb", href: "#/saved", text: "← Journal" }),
      el("h1", { style: "font-size:26px;letter-spacing:-.03em;margin-bottom:6px", text: d.thread.question }),
      ...(market ? [el("p", { class: "muted", text: `Connected market: ${market.question}` })] : []),
      actions, msg, shares, watchCard(d, state), el("div", { style: "margin-top:20px", class: "ask-page" }, holder), older);
  } catch (e) { if (!stale()) app.replaceChildren(el("a", { class: "crumb", href: "#/saved", text: "← Journal" }), errBox("Couldn’t open this research", e.message, route)); }
}

/* ---------- public shared snapshot ---------- */
async function sharedView(shareId) {
  setNav("ask");
  try {
    const d = await api(`/api/public/${encodeURIComponent(shareId)}`);
    const text = el("div", { class: "report-text" }); renderAnswer(text, d.snapshot.content, d.snapshot.sources || []);
    app.replaceChildren(el("div", { class: "ask-page" },
      el("p", { class: "muted small", text: `Shared research · ${when(d.publishedAt)}` }),
      el("h1", { text: d.snapshot.question }),
      el("div", { class: "card pad", style: "margin-top:20px" }, el("span", { class: "label", style: "color:var(--brand-text);font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase", text: "Sources" }), sourceChips(d.snapshot.sources || []), text),
      el("p", { class: "note", text: "Shared by its author. Their private forecasts stay private." })));
  } catch (e) { app.replaceChildren(errBox("Shared research unavailable", e.message)); }
}

/* ---------- boot ---------- */
(async () => {
  const share = new URLSearchParams(location.search).get("share");
  await refreshAccount();
  if (share) return sharedView(share);
  route();
})();
