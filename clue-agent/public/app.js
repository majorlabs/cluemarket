/* Clue front end. Plain JS, no build step. All text from the network is inserted with textContent. */
"use strict";

const $ = (id) => document.getElementById(id);
const app = $("app");




let user = null;
let navToken = 0;

/* ---------- helpers ---------- */
// Empty slots (null, undefined, false) never show up on the page as text.
for (const k of ["append", "prepend", "replaceChildren"]) {
  const orig = Element.prototype[k];
  Element.prototype[k] = function (...a) { return orig.apply(this, a.filter((x) => x != null && x !== false)); };
}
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

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "unavailable");
const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "no end date");



async function api(path, opts) {
  const r = await fetch(path, opts);
  let d = {};
  try { d = await r.json(); } catch { /* non-JSON error body */ }
  if (!r.ok) throw new Error(d.message || d.error || `Request failed (${r.status})`);
  return d;
}
const post = (path, body) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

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
let privyLoading = null;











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
  drawAccountButton();
  document.dispatchEvent(new CustomEvent("clue:account"));
  if (user && String(user.id).startsWith("privy:")) { try { const d = await api("/api/privy/wallet"); if (d.solana || d.wallet) { myWallet = d.solana || d.wallet; drawAccountButton(); } } catch { /* the button says Account until it is known */ } }
  if (!user) myWallet = null;
}
// What the header shows for a signed-in person: a small avatar and a short address. Never an email.
let myWallet = null;
const avatarColor = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return `linear-gradient(135deg, hsl(${h} 80% 60%), hsl(${(h + 50) % 360} 80% 45%))`; };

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
  const addr = myWallet ? myWallet.address : null;
  dialog.replaceChildren(
    el("h2", { text: "Your account" }),
    addr ? el("div", { class: "acct-addr" }, el("span", { class: "label", text: myWallet?.madeForYou ? "Your Clue wallet" : "Your wallet" }), el("code", { text: addr }),
      el("button", { class: "btn small", type: "button", text: "Copy", onclick: async (ev) => { try { await navigator.clipboard.writeText(addr); ev.currentTarget.textContent = "Copied"; } catch { ev.currentTarget.textContent = "Select and copy"; } } })) : null,
    el("div", { class: "actions", style: "flex-direction:column;align-items:stretch;margin-top:14px" },
      el("a", { class: "btn", href: "#/portfolio", text: "Portfolio", onclick: () => dialog.close() }),
      el("a", { class: "btn", href: "#/saved", text: "Journal", onclick: () => dialog.close() }),
      el("a", { class: "btn", href: "#/agents", text: "Connect your AI", onclick: () => dialog.close() }),
      el("a", { class: "btn", href: "#/docs", text: "Docs and help", onclick: () => dialog.close() }),
      el("button", { class: "btn", type: "button", style: "color:var(--no)", text: "Disconnect", onclick: signOut }),
      el("button", { class: "btn ghost", type: "button", text: "Close", onclick: () => dialog.close() })));
  if (!dialog.open) dialog.showModal();
}
// Lets a person use Clue from Claude, ChatGPT, Grok, Antigravity, Codex, Cursor and other AI agents over MCP. A key reads markets, runs research within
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
  const allow = tradingState && tradingState.enabled ? el("input", { type: "checkbox", id: "key-trade" }) : null;
  const label = el("input", { type: "text", maxlength: "60", placeholder: "Name it, e.g. Cursor", "aria-label": "Key name" });
  make.onclick = async () => {
    make.disabled = true;
    try { const k = await post("/api/agent-keys", { label: label.value.trim() || "My AI agent", canTrade: Boolean(allow && allow.checked) }); openAssistants(k); }
    catch (e) { make.disabled = false; list.prepend(el("p", { class: "err", text: e.message })); }
  };
  const key = fresh?.token || "YOUR_KEY";
  const shown = fresh?.token ? el("div", { class: "mcp-new" },
    el("strong", { text: "Your new key. Copy it now: it will not be shown again." }),
    el("div", { class: "acct-addr" }, el("code", { text: fresh.token }), copyBtn(fresh.token))) : null;
  agentShow("keys", [
    el("h2", { text: "Connect your AI" }),
    el("p", { class: "muted", text: "In Claude or ChatGPT, open Settings, then Connectors, and add a custom connector. Paste this address. A Clue page opens: approve it and you are connected." }),
    el("div", { class: "acct-addr" }, el("span", { class: "label", text: "Address to paste" }), el("code", { text: MCP_URL }), copyBtn(MCP_URL)),
    el("details", { class: "mcp-adv", open: Boolean(fresh?.token) }, el("summary", { text: "Grok, Antigravity, Cursor, Codex, Claude Code and the Clue plugin" }),
    el("p", { class: "muted", text: "These apps connect with a personal key instead. Make one below, then copy the lines for your app. Keep the key private: it lets that app use your Clue account for research, your Journal and preparing links. It can never move money." }),
    shown,
    snippet("Clue plugin for Claude Code", `export CLUE_KEY=${key}\nclaude plugin marketplace add majorlabs/cluemarket\nclaude plugin install clue@clue`),
    snippet("Claude Code, without the plugin", `claude mcp add --transport http clue ${MCP_URL} --header "Authorization: Bearer ${key}"`),
    snippet("Codex", `[mcp_servers.clue]\nurl = "${MCP_URL}"\nhttp_headers = { "Authorization" = "Bearer ${key}" }`),
    snippet("Antigravity (Agent panel, MCP Servers, Manage, View raw config)", JSON.stringify({ mcpServers: { clue: { serverUrl: MCP_URL, headers: { Authorization: `Bearer ${key}` } } } }, null, 2)),
    snippet("Grok (xAI API, remote MCP tool)", JSON.stringify({ type: "mcp", server_url: MCP_URL, server_label: "clue", authorization: key }, null, 2)),
    snippet("Cursor and similar apps", JSON.stringify({ mcpServers: { clue: { url: MCP_URL, headers: { Authorization: `Bearer ${key}` } } } }, null, 2)),
    ),
    el("h3", { text: "Connected AIs and keys" }), list,
    el("div", { class: "mcp-make" }, label, make),
    allow ? el("label", { class: "connect-trade" }, allow, el("span", { text: " Let this key buy and sell for me, inside my limits." })) : null,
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
async function signOut() {
  dialog.close();
  try { await post("/api/wallet/disconnect", {}); } catch { /* session may already be gone */ }
  await forgetPrivy();
  await refreshAccount();
  if (location.hash.startsWith("#/saved")) route();
}

$("account-open").addEventListener("click", async () => {
  if (!user) return openAccountDialog();
  openAccountMenu();
});
window.installClueTheme?.();
const topBar = document.querySelector(".top");
addEventListener("scroll", () => topBar.classList.toggle("scrolled", scrollY > 8), { passive: true });

/* ---------- router ---------- */
if (/^\/r\/[a-f0-9]{10}$/.test(location.pathname) && !location.hash) location.replace("/#/r/" + location.pathname.slice(3));   // a shared room link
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
  // Pages of the earlier version of Clue are retired. Old links go to the matching page of the product.
  if ((parts[0] === "event" && parts[1]) || parts[0] === "board") { location.replace("#/markets"); return; }
  if (parts[0] === "portfolio" && parts[1] === "polymarket") { location.replace("#/portfolio"); return; }
  if (parts[0] === "approve" || parts[0] === "budget") { location.replace("#/agents"); return; }
  if (parts[0] === "ask") { setNav("ask"); return askView(qs, stale); }
  if (parts[0] === "saved") { setNav("saved"); return savedView(parts[1], stale); }
  if (parts[0] === "agents") { setNav("agents"); return agentsView(); }
  if (parts[0] === "duel") { setNav(""); return duelLink(decodeURIComponent(parts[1] || ""), qs); }
  if (parts[0] === "connect") { setNav(""); return connectView(parts[1] || ""); }
  if (parts[0] === "docs") { setNav(""); return docsView(parts[1]); }
  if (parts[0] === "practice") { setNav(""); return practiceView(stale); }
  if (parts[0] === "r" && /^[a-f0-9]{10}$/.test(parts[1] || "")) { setNav(""); return roomView(parts[1], stale, qs); }
  if (!parts.length || parts[0] === "calls") { setNav("calls"); return callsView(stale); }
  if (parts[0] === "portfolio") { setNav("portfolio"); return worldPortfolioView(stale); }
  if (parts[0] === "m" && parts[1]) { setNav("markets"); return marketPageView(decodeURIComponent(parts[1]), stale, qs); }
  if (parts[0] === "markets") { setNav("markets"); return marketsView(qs, stale); }
  if (parts[0] === "card") { setNav(""); return cardView(parts[1] || ""); }
  if (parts[0] === "takes") { setNav("takes"); return homeView(stale); }
  if (parts[0] === "take") { setNav("takes"); return takeView(qs, stale); }
  if (parts[0] === "t" && parts[1]) { setNav("takes"); return takePageView(parts[1], stale); }
  if (parts[0] === "leaders") { setNav("leaders"); return leadersView(stale); }
  if (parts[0] === "f" && parts[1]) { setNav("leaders"); return forecasterView(parts[1], stale); }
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
  if (!leaders.length) return el("p", { class: "muted", text: "No calls yet. The first sealed call starts the board." });
  return el("ol", { class: "leaders" }, ...leaders.map((l, i) => el("li", null,
    el("span", { class: "rk", text: String(i + 1) }), el("a", { class: "who", href: `#/f/${l.owner}`, text: shortAddr(l.owner) }),
    l.streak >= 2 ? el("span", { class: "pill won", title: "Right calls in a row", text: `${l.streak} in a row` }) : null,
    el("span", { class: "lead-stat" }, el("b", { text: l.hitRate === null ? "—" : `${l.hitRate}%` }), el("small", { class: "muted", text: l.resolved ? `${l.right} of ${l.resolved} called` : `${l.takes} open` })))));
}

async function homeView(stale) {
  document.title = "Clue · forecasters you can check";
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

async function leadersView(stale, period = "day") {
  document.title = "Leaderboard · Clue";
  const box = el("div", { class: "card side-card" }, el("p", { class: "loading", role: "status", text: "Loading…" }));
  const tabs = el("div", { class: "seg", role: "group", "aria-label": "Period" }, ...[["day", "Today"], ["all", "All time"]].map(([k, t]) => el("button", { type: "button", "aria-pressed": String(period === k), text: t, onclick: () => leadersView(stale, k) })));
  app.replaceChildren(el("h1", { text: "Leaderboard" }), el("p", { class: "muted", text: "Ranked by how often a wallet’s sealed calls came true, once the markets end. Every call on it was sealed on Solana before the result, so nobody can fake a record." }), tabs, box);
  try { const d = await api(`/api/leaderboard${period === "day" ? "?period=day" : ""}`); if (!stale()) box.replaceChildren(leaderRows(d.leaders)); }
  catch (e) { if (!stale()) box.replaceChildren(errBox("Couldn’t load the leaderboard", e.message, route)); }
}

async function forecasterView(addr, stale) {
  document.title = `${shortAddr(addr)} · Clue`;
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
      S.access().then((a) => { if (!a.allowed) { go.disabled = true; msg.textContent = "Free calls and practice are ready here. Real trading follows World's country list."; } }).catch(() => {});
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

// Loads the 3D table only when it scrolls into view, and stops it when the page changes.
let tableJs = null, tableStop = null;
function mountTable(sec, getMarket, stale) {
  if (tableStop) { tableStop(); tableStop = null; }
  const stage = sec.firstChild;
  if (!window.WebGLRenderingContext) { sec.remove(); return; }
  const io = new IntersectionObserver(async ([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    try {
      tableJs ||= new Promise((ok, no) => document.head.append(el("script", { src: "/table.js", onload: ok, onerror: no })));
      await tableJs;
      if (stale()) return;
      tableStop = window.clueTable.mount(stage, getMarket);
      const off = setInterval(() => { if (stale() || !stage.isConnected) { clearInterval(off); if (tableStop) { tableStop(); tableStop = null; } } }, 1000);
    } catch { tableJs = null; sec.remove(); }
  });
  io.observe(sec);
}

let statsP = null;
const worldStats = () => (statsP ||= api("/api/world/stats").catch((e) => { statsP = null; throw e; }));

async function marketsView(qs, stale) {
  document.title = "Clue Markets · all markets";
  const cat = qs.get("c") || "", q = (qs.get("q") || "").trim();
  const hero = !cat && !q ? el("section", { class: "landing" },
    el("p", { class: "eyebrow", text: "All markets" }),
    el("h1", { text: "Every market you can call." }),
    el("p", { class: "lead", text: "Crypto, politics, the economy, sports, weather and more. Open one to see the chance, research it, make your call or put real money on it. Markets that end soon are on the Calls page." }),
    el("div", { class: "landing-actions" }, el("a", { class: "btn primary", href: "#/", text: "Calls that end soon" }), el("a", { class: "btn", href: "#/ask", text: "Research a question" }), el("a", { class: "btn", href: "#/practice", text: "Practice money" }), el("a", { class: "btn", href: "#/leaders", text: "Leaderboard" }))) : null;
  const chips = el("nav", { class: "chips", "aria-label": "Categories" });
  const drawChips = (cats) => chips.replaceChildren(...[["", "All"], ...cats.map((c) => [c, CAT_LABEL[c] || c[0].toUpperCase() + c.slice(1)])].map(([c, label]) => el("a", { class: "chipb", href: c ? `#/markets?c=${c}` : "#/markets", "aria-current": c === cat ? "page" : null, text: label }, counts[c] ? el("span", { class: "n", text: counts[c].toLocaleString() }) : null)));
  let counts = {};
  drawChips(Object.keys(CAT_LABEL));
  const search = el("input", { type: "search", class: "take-search", placeholder: "Search markets", value: q, "aria-label": "Search markets" });
  search.addEventListener("keydown", (e) => { if (e.key === "Enter") location.hash = `#/markets?${cat ? `c=${cat}&` : ""}q=${encodeURIComponent(search.value.trim())}`; });
  const grid = el("div", { class: "mk-grid", "aria-busy": "true" }, Array.from({ length: 6 }, () => el("div", { class: "skeleton" })));
  const takes = el("section", { class: "mk-takes" });
  app.replaceChildren(...[hero, el("div", { class: "mk-bar" }, chips, search), grid, takes].filter(Boolean));
  let catList = Object.keys(CAT_LABEL);
  api("/api/world/categories").then((d) => { if (!stale() && d.categories.length) drawChips(catList = d.categories); }).catch(() => {});
  worldStats().then((d) => { if (stale() || !d.total) return; counts = { ...d.counts, "": d.total }; drawChips(catList); }).catch(() => {});
  try {
    const d = await api(`/api/world/events?${cat ? `category=${encodeURIComponent(cat)}&` : ""}${q ? `q=${encodeURIComponent(q)}` : ""}`);
    if (stale()) return;
    grid.removeAttribute("aria-busy");
    if (!d.events.length) { grid.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "No open markets found" }), el("p", { class: "muted", text: "Try another word or category, or ask Clue to research the question." }), el("a", { class: "btn primary", href: `#/ask${q ? `?q=${encodeURIComponent(q)}` : ""}`, text: "Ask Clue" }))); return; }
    const seen = new Set(), more = el("div", { class: "mk-more" });
    const card = (e) => el("section", { class: "card mk-card" },
      el("div", { class: "mk-head" }, e.image ? el("img", { src: e.image, alt: "", width: 40, height: 40, loading: "lazy", onerror: (ev) => ev.currentTarget.remove() }) : null, el("div", null, el("h2", { text: e.title }), e.subtitle ? el("p", { class: "muted small", text: e.subtitle }) : null)),
      el("div", { class: "mk-rows" }, ...e.markets.slice(0, 4).map((m) => marketRow(m, e))),
      e.markets.length > 4 ? el("a", { class: "small", href: `#/m/${encodeURIComponent(e.markets[0].ticker)}`, text: `${e.markets.length - 4} more in this event →` }) : null);
    const add = (evs) => evs.filter((e) => !seen.has(e.ticker) && seen.add(e.ticker)).map(card);
    grid.replaceChildren(...add(d.events));
    const showMore = (cur) => {
      if (cur == null) { more.replaceChildren(); return; }
      const b = el("button", { class: "btn", type: "button", text: "Show more", onclick: async () => {
        b.disabled = true; b.textContent = "Loading…";
        try {
          const n = await api(`/api/world/events?${cat ? `category=${encodeURIComponent(cat)}&` : ""}cursor=${cur}`);
          if (stale()) return;
          grid.append(...add(n.events)); showMore(n.cursor);
        } catch { b.disabled = false; b.textContent = "Show more"; }
      } });
      more.replaceChildren(b);
    };
    grid.after(more); showMore(q ? null : d.cursor);
  } catch (e) { if (!stale()) grid.replaceWith(errBox("Couldn’t load markets", e.message, route)); return; }
  if (!cat && !q) {
    try {
      const t = await api("/api/takes");
      if (stale() || !t.takes.length) return;
      takes.replaceChildren(el("div", { class: "feed-head" }, el("h2", { text: "Latest takes" }), el("a", { class: "small", href: "#/takes", text: "All takes →" })), ...t.takes.slice(0, 3).map(takeCard));
    } catch { /* the board does not depend on takes */ }
  }
}

// Chance over time, from World's price history, with a range picker.
function marketChart(m) {
  const S = window.clueSolana, box = el("div", { class: "chart", "aria-live": "polite" }), bar = el("div", { class: "seg chart-range", role: "group", "aria-label": "Time range" });
  const left = m.closeTime ? m.closeTime - Date.now() / 1000 : Infinity;
  let range = left < 3 * 3600 ? "1h" : left < 3 * 86400 ? "1d" : "1w";
  const live = [];
  async function load(quiet) {
    bar.replaceChildren(...[["1h", "1H"], ["1d", "1D"], ["1w", "1W"], ["1m", "1M"], ["3m", "3M"]].map(([k, t]) => el("button", { type: "button", "aria-pressed": String(range === k), text: t, onclick: () => { range = k; load(); } })));
    if (!quiet) box.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading…" }));
    try {
      let pts = (await S.worldChart(m.ticker, range)).map((x) => ({ t: x.t, p: x.p }));
      if (!box.isConnected) return;
      if (pts.length && typeof m.yes === "number") pts = [...pts, { t: Math.floor(Date.now() / 1000), p: m.yes }];
      if (pts.length < 2 && (range === "1h" || range === "1d")) {
        try { const now = await S.worldMarket(m.ticker); if (typeof now.yes === "number") live.push({ t: Math.floor(Date.now() / 1000), p: now.yes }); } catch { /* keep what we have */ }
        if (!box.isConnected) return;
        if (live.length >= 2) { lineChart(box, live.slice(-200)); return; }
        box.replaceChildren(el("div", { class: "chart-empty", text: "Watching live. The line starts in a few seconds." })); return;
      }
      if (pts.length < 2) { box.replaceChildren(el("div", { class: "chart-empty", text: "The chart fills in as people trade. Try a longer range." })); return; }
      lineChart(box, pts);
    } catch (e) { if (!quiet) box.replaceChildren(el("div", { class: "chart-empty", text: "The chart is not available right now." })); }
  }
  load();
  const timer = setInterval(() => { if (!box.isConnected) clearInterval(timer); else if (range === "1h" || range === "1d") load(true); }, 10000);
  return el("section", { class: "card mk-chart" }, el("div", { class: "mk-chart-top" }, el("h2", { text: "Chance of Yes over time" }), bar), box);
}

// For coin markets (up or down in the next few minutes): the coin's own price since the window opened, against where it started.
const COINS = { BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana", XRP: "XRP" };
function spotCard(m) {
  const sym = (/^WX(BTC|ETH|SOL|XRP)\d/.exec(m.ticker || "") || [])[1];
  const ts = [...String(m.rules || "").matchAll(/at (\d{10})/g)].map((x) => Number(x[1]));
  if (!sym || ts.length < 2) return null;
  const start = Math.min(...ts), S = window.clueSolana;
  const box = el("div", { class: "chart", "aria-live": "polite" }, el("p", { class: "loading", role: "status", text: "Loading…" }));
  const head = el("p", { class: "spot-now" });
  let dp = 2;
  const usd = (v) => "$" + v.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp });
  async function load() {
    try {
      const pts = await S.spot(sym, Math.min(start, Math.floor(Date.now() / 1000) - 600));
      if (!box.isConnected || pts.length < 2) return;
      const base = (pts.find((x) => x.t >= start) || pts[0]).p, now = pts.at(-1).p, d = now - base;
      dp = now < 10 ? 4 : 2;
      head.replaceChildren(el("b", { text: `${COINS[sym]} ${usd(now)}` }), " ", el("span", { class: d >= 0 ? "pos" : "neg", text: `${d >= 0 ? "▲ up" : "▼ down"} ${usd(Math.abs(d))} since the start` }));
      lineChart(box, pts, { fmt: usd, base, startT: start });
    } catch { if (box.isConnected && !box.querySelector("svg")) box.replaceChildren(el("div", { class: "chart-empty", text: "The live price is not available right now." })); }
  }
  load();
  const timer = setInterval(() => { if (!box.isConnected) clearInterval(timer); else load(); }, 10000);
  return el("section", { class: "card mk-chart" }, el("div", { class: "mk-chart-top" }, el("h2", { text: `${COINS[sym]} price, live` })), head, box, el("p", { class: "muted small", text: "The dashed line is the price when this window opened. Up wins if the price ends at or above it." }));
}

// Live prices: the best price to buy and to sell each side, with how many shares are on offer.
function marketBookCard(m) {
  const S = window.clueSolana, box = el("div", { "aria-live": "polite" }, el("p", { class: "loading", role: "status", text: "Loading…" }));
  const refresh = async () => {
    try {
      const b = await S.worldBook(m.ticker);
      if (!box.isConnected) return;
      if (!b.yes && !b.no) { box.replaceChildren(el("p", { class: "muted", text: "Nobody is quoting this market right now." })); return; }
      const qty = (n) => (n === null || n === undefined ? "—" : Math.round(n).toLocaleString());
      const row = (label, q, cls) => q ? el("tr", { class: cls }, el("th", { scope: "row", text: label }), el("td", { class: "num", text: q.ask === null ? "—" : cents(q.ask) }), el("td", { class: "num muted", text: qty(q.askQty) }), el("td", { class: "num", text: q.bid === null ? "—" : cents(q.bid) }), el("td", { class: "num muted", text: qty(q.bidQty) })) : null;
      const gap = b.yes && b.yes.ask !== null && b.yes.bid !== null ? (b.yes.ask - b.yes.bid) * 100 : null;
      box.replaceChildren(
        el("table", { class: "book-table" }, el("thead", null, el("tr", null, el("th", { text: "" }), el("th", { text: "Buy at" }), el("th", { text: "Shares" }), el("th", { text: "Sell at" }), el("th", { text: "Shares" }))), el("tbody", null, row("Yes", b.yes, "yes"), row("No", b.no, "no"))),
        el("p", { class: "muted small", text: `${gap === null ? "" : `The gap between buying and selling Yes is ${gap.toFixed(1)}¢. `}Buy at is what you pay now. Sell at is what you get if you sell now. Shares is how many are on offer at that price.` }));
    } catch { if (box.isConnected) box.replaceChildren(el("p", { class: "muted", text: "Live prices are not available right now." })); }
  };
  refresh();
  const timer = setInterval(() => { if (!box.isConnected) clearInterval(timer); else refresh(); }, 15000);
  return el("section", { class: "card mk-book" }, el("h2", { text: "Live prices" }), box);
}

async function marketPageView(ticker, stale, qs = new URLSearchParams()) {
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading…" }));
  const S = window.clueSolana, crumb = el("a", { class: "crumb", href: "#/markets", text: "← Markets" });
  let m;
  try { m = await S.worldMarket(ticker); if (!m) throw new Error("This market was not found."); }
  catch (e) { if (!stale()) app.replaceChildren(crumb, errBox("Couldn’t load this market", e.message, route)); return; }
  if (stale()) return;
  document.title = `${m.title} · Clue`;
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
  const pc = practiceCard(m, st, open);
  function drawBuy() {
    sideBox.replaceChildren(...["yes", "no"].map((k) => el("button", { type: "button", "aria-pressed": String(st.side === k), class: k, text: `${k === "yes" ? "Yes" : "No"} ${cents(m[k])}`, onclick: () => { st.side = k; drawBuy(); } })));
    const px = m[st.side], pay = S.payoutIfRight(st.usd, px);
    summary.textContent = pay ? `$${st.usd} buys ${pay.shares.toFixed(2)} shares of ${st.side === "yes" ? "Yes" : "No"}. They pay $${pay.payout.toFixed(2)} if it comes true, nothing if not.` : "";
    buyBtn.textContent = st.busy ? "Working…" : st.addr ? `Buy ${st.side === "yes" ? "Yes" : "No"} for $${st.usd || 0}` : "Sign in to buy";
    buyBtn.disabled = st.busy || !st.allowed || !(st.usd >= 1);
    pc.draw();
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
    el("div", { class: "take-actions" }, el("a", { class: "btn small", href: `#/take?m=${encodeURIComponent(m.ticker)}`, text: "Make a take on this" }), el("a", { class: "btn small", href: `#/ask?m=${encodeURIComponent(m.ticker)}&q=${encodeURIComponent(m.title)}`, text: "Research it" }))) : null;
  app.replaceChildren(crumb, head, ...(open ? kids(spotCard(m), marketChart(m)) : []), el("div", { class: "mk-cols" }, el("div", null, ...kids(buy, pc.box, posBox, open ? marketBookCard(m) : null)), takesBox));
  drawBuy();
  S.access().then((a) => { st.allowed = !!a.allowed; if (!a.allowed) geo.textContent = a.reason === "unknown" ? "Play with practice money below. Real trading turns on once we can confirm your country." : "Read, research and make takes here. Real trading follows World's country list."; drawBuy(); }).catch(() => {});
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
  const all = el("button", { class: "btn small", type: "button", text: "All", "aria-label": "Sell all my shares", onclick: () => { amount.value = String(Math.floor(p.shares * 100) / 100); showEst(); } });
  const est = el("p", { class: "muted small", role: "status" });
  let bid = null;
  function showEst() {
    const n = Number(amount.value);
    est.textContent = bid === null ? "" : bid > 0 ? `Selling now gets about $${(n * bid).toFixed(2)} in USDC at ${cents(bid)} a share. You can sell any time the market is open, including before the event starts.` : "Nobody is buying this side right now, so it can\u2019t be sold yet. Try again soon.";
  }
  amount.addEventListener("input", showEst);
  if (p.ticker) S.worldBook(p.ticker).then((b) => { const q = b && b[p.side]; bid = q && q.bid !== null ? q.bid : 0; showEst(); }).catch(() => {});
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
    el("div", { class: "pos-actions" }, el("label", { class: "pos-sell" }, el("span", { class: "muted small", text: "Shares to sell" }), amount), all, sell,
      el("button", { class: "btn small", type: "button", text: "Share", onclick: () => openShare(data, share) })),
    est, msg, share);
}

// Sends SOL or USDC out of the wallet, in two steps: fill it in, then read it back and confirm. The wallet signs it.
function sendCard(S, addr, getBalances) {
  const st = { token: "usdc", step: "form", busy: false };
  const to = el("input", { type: "text", autocomplete: "off", spellcheck: "false", placeholder: "Solana address to send to", "aria-label": "Send to address" });
  const amt = el("input", { type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "0.00", "aria-label": "Amount to send" });
  const note = el("p", { class: "status", role: "status" });
  const box = el("section", { class: "card send-card" });
  const say = (t, err) => { note.textContent = t || ""; note.className = "status" + (err ? " err" : t ? " ok" : ""); };
  const fail = (e) => say(mkErr(e), true);
  const draw = () => {
    if (st.step === "done") return;
    const tok = el("div", { class: "seg", role: "group", "aria-label": "Token" }, ...[["usdc", "USDC"], ["cash", "CASH"], ["sol", "SOL"]].map(([k, t]) => el("button", { type: "button", "aria-pressed": String(st.token === k), text: t, disabled: st.busy || st.step === "confirm", onclick: () => { st.token = k; draw(); } })));
    const max = el("button", { class: "btn small", type: "button", text: "Max", disabled: st.busy || st.step === "confirm", onclick: async () => { try { const b = await getBalances(); amt.value = S.maxSend(st.token, b[st.token]); } catch (e) { fail(e); } } });
    to.disabled = amt.disabled = st.busy || st.step === "confirm";
    const confirming = st.step === "confirm";
    box.replaceChildren(...kids(
      el("h2", { text: "Send" }), el("p", { class: "muted small", text: "Move USDC, SOL or CASH (what winning positions pay out in) out of this wallet to any Solana address. Check the address: a transfer cannot be undone." }),
      el("label", { class: "take-field" }, el("span", { text: "To" }), to),
      el("div", { class: "take-field" }, el("span", { text: "Token" }), tok),
      el("label", { class: "take-field" }, el("span", { text: "Amount" }), el("div", { class: "send-amt" }, amt, max)),
      confirming ? el("p", { class: "send-review", text: `Send ${amt.value.trim()} ${st.token.toUpperCase()} to ${to.value.trim()}? It cannot be undone.` }) : null,
      el("div", { class: "actions" },
        confirming ? el("button", { class: "btn", type: "button", text: "Back", disabled: st.busy, onclick: () => { st.step = "form"; say(""); draw(); } }) : null,
        el("button", { class: "btn primary", type: "button", disabled: st.busy, text: st.busy ? "Sending…" : confirming ? "Confirm and send" : "Review", onclick: confirming ? go : review })),
      note));
  };
  const review = async () => {
    say("");
    try { const b = await getBalances(); S.checkSend({ to: to.value, token: st.token, amount: amt.value, from: addr, balance: b[st.token] }); st.step = "confirm"; draw(); } catch (e) { fail(e); }
  };
  const go = async () => {
    st.busy = true; say("Approve it in your wallet…"); draw();
    try {
      const r = await S.send({ to: to.value, token: st.token, amount: amt.value });
      st.step = "done"; st.busy = false;
      box.replaceChildren(el("h2", { text: "Sent" }), el("p", { class: "muted", text: "Your transfer went through." }), el("a", { class: "btn", href: solscanTx(r.signature), target: "_blank", rel: "noopener noreferrer", text: "See it on Solana ↗" }), el("button", { class: "btn", type: "button", text: "Send another", onclick: () => { st.step = "form"; to.value = amt.value = ""; say(""); draw(); } }));
      setTimeout(route, 4000);
    } catch (e) { st.busy = false; st.step = "form"; draw(); fail(e); }
  };
  draw();
  return box;
}

const HIST = { buy: "Bought", sell: "Sold", payout: "Paid out", lost: "Ended worthless" };
/** Past buys, sells, payouts and losses, newest first. Loads after the page so it never holds up the portfolio. */
function historyCard(S, addr, stale) {
  const box = el("section", { class: "card history-card" }, el("h2", { text: "History" }), el("p", { class: "loading", role: "status", text: "Loading…" }));
  S.history(addr).then((rows) => {
    if (stale()) return;
    if (!rows.length) { box.replaceChildren(el("h2", { text: "History" }), el("p", { class: "muted", text: "Nothing yet. Your buys, sells and payouts will be listed here." })); return; }
    box.replaceChildren(el("h2", { text: "History" }), el("ul", { class: "hist-list" }, ...rows.map((r) => el("li", null,
      el("div", { class: "hist-main" }, el("b", { text: `${HIST[r.kind]} ${r.side === "yes" ? "Yes" : "No"}` }), el("span", { class: "muted small", text: r.at ? new Date(r.at * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "" })),
      el("a", { href: `#/m/${encodeURIComponent(r.ticker)}`, class: "hist-title", text: r.title || r.question }),
      el("div", { class: "hist-nums muted small" },
        r.total !== null ? el("span", { text: usd2(r.total) }) : null,
        r.price !== null && r.kind !== "payout" ? el("span", { text: `at ${Math.round(r.price * 100)}¢` }) : null,
        r.pnl !== null && r.kind !== "buy" ? el("span", { class: r.pnl >= 0 ? "pos" : "neg", text: `${r.pnl >= 0 ? "+" : "−"}${usd2(Math.abs(r.pnl))}` }) : null,
        r.signature ? el("a", { href: solscanTx(r.signature), target: "_blank", rel: "noopener noreferrer", text: "Solana ↗" }) : null)))));
  }).catch(() => { if (!stale()) box.replaceChildren(el("h2", { text: "History" }), el("p", { class: "muted", text: "History could not load just now. Your positions above are not affected." })); });
  return box;
}

async function worldPortfolioView(stale) {
  document.title = "Portfolio · Clue";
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
  const wallet = el("div", { class: "card copy-card" }, el("small", { class: "muted", text: "Your Solana wallet. Send SOL or USDC here to trade. Need USDC? Buy it with a card in Solflare. Paying by card in Clue is coming soon." }), el("code", { class: "addr", text: addr }), el("button", { class: "btn small", type: "button", text: "Copy", onclick: async (ev) => { try { await navigator.clipboard.writeText(addr); ev.currentTarget.textContent = "Copied"; } catch { /* clipboard blocked */ } } }));
  const mine = () => S.balances();
  const keyBtn = myWallet && myWallet.madeForYou ? el("button", { class: "btn small", type: "button", text: "Export private key", onclick: async (ev) => { const b = ev.currentTarget; b.disabled = true; try { await window.cluePrivy.exportKey(); } catch (e) { b.textContent = mkErr(e); } b.disabled = false; } }) : null;
  const tools = el("div", { class: "pf-tools" }, sendCard(S, addr, mine), keyBtn ? el("p", { class: "muted small" }, "Your Clue wallet is yours. ", keyBtn, " to keep a copy or open it in Phantom or Solflare.") : null);
  app.replaceChildren(el("h1", { text: "Portfolio" }), wallet, box);
  let positions = [];
  try { positions = await S.positions(addr); } catch (e) { if (!stale()) box.replaceChildren(errBox("Couldn’t load your positions", e.message, route)); return; }
  if (stale()) return;
  const value = positions.reduce((n, p) => n + (p.value || 0), 0), paid = positions.reduce((n, p) => n + (p.paid || 0), 0), pnl = positions.reduce((n, p) => n + (p.pnl || 0), 0);
  const stat = (label, v, tone = "") => el("div", { class: `card pf-stat ${tone}` }, el("small", { class: "muted", text: label }), el("b", { class: "num", text: v }));
  const bal = el("div", { class: "pf-summary" }, stat("In positions", usd2(value), "big"), stat("Paid", usd2(paid)), stat("Open profit", signedUsd(pnl), pnl > 0 ? "pos" : pnl < 0 ? "neg" : ""));
  S.balances().then((b) => { if (!stale()) bal.append(stat("USDC", usd2(b.usdc)), ...(b.cash > 0 ? [stat("CASH (winnings)", usd2(b.cash))] : []), stat("SOL", b.sol.toFixed(3))); }).catch(() => {});
  if (!positions.length) { box.replaceChildren(bal, tools, historyCard(S, addr, stale), el("div", { class: "card empty" }, el("p", { class: "muted", text: "No open positions yet. Buy Yes or No on any market and it shows up here." }), el("a", { class: "btn primary", href: "#/", text: "Browse markets" }))); return; }
  box.replaceChildren(bal, el("div", { class: "card pos-list" }, ...positions.map((p) => positionBlock(p, { onSold: () => setTimeout(route, 4500) }))), tools, historyCard(S, addr, stale));
}

async function takeView(qs, stale) {
  const ticker = qs.get("m") || "";
  const back = el("a", { class: "crumb", href: ticker ? `#/m/${encodeURIComponent(ticker)}` : "#/", text: "← Back to the market" });
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading…" }));
  const S = window.clueSolana;
  let m;
  try { m = await S.worldMarket(ticker); if (!m || !m.yes) throw new Error("This market is not open."); }
  catch (e) { if (!stale()) app.replaceChildren(back, errBox("Couldn’t load this market", e.message, route)); return; }
  if (stale()) return;
  document.title = "Make a take · Clue";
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
  // Someone already signed in has a wallet: use it, so the button says Seal my take and not Sign in.
  if (user) solAddress(12000).then(async (a) => {
    if (!a || st.wallet || stale()) return;
    st.wallet = a; draw();
    try { const b = await S.balances(); funds.textContent = `Your wallet holds $${b.usdc.toFixed(2)} USDC and ${b.sol.toFixed(3)} SOL.`; } catch { /* balance is a convenience */ }
  }).catch(() => {});
  try { const a = await S.access(); st.allowed = !!a.allowed; if (!a.allowed && !stale()) geo.textContent = "Seal your take here. Real trading follows World's country list."; } catch { st.allowed = true; }
  draw();
}

async function takePageView(id, stale) {
  const S = window.clueSolana;
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Loading…" }));
  let d;
  try { d = await api(`/api/takes/${encodeURIComponent(id)}`); } catch (e) { if (!stale()) app.replaceChildren(el("a", { class: "crumb", href: "#/", text: "← Home" }), errBox("Couldn’t find this take", e.message, route)); return; }
  if (stale()) return;
  const r = d.take.record, mk = d.market, s = d.standing;
  document.title = `“${r.text.slice(0, 60)}” · Clue`;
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
  try { const a = await S.access(); st.allowed = !!a.allowed; if (!a.allowed && !stale()) say("Read and reply here. Real trading follows World's country list."); } catch { st.allowed = true; }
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
    "Clue is where you call what happens next, on markets that end in minutes or hours, and play it with friends. Pick a side before the clock runs out. Markets and trades run on World on Solana. Calls and takes are sealed on Solana from your own wallet, so the record cannot be edited later.",
    ["ol", "Open oncluemarket.xyz on your phone or computer.", "Tap Sign in and choose email, Google, Phantom or Solflare.", "With email or Google, Clue makes a Solana wallet for you. There is nothing to install and no seed phrase to write down.", "The home page lists markets that end soon. Tap Up or Down on one. No wallet yet? Try Practice mode, or join a friend's room with just a name."],
    "Prices are shown as chances. A Yes at 39¢ means traders put it at about 39%. If it comes true, each share pays $1.",
  ]],
  ["calls", "Calls", [
    "The home page lists markets that end within a day or so: 5, 15 and 60-minute crypto, today's weather and sports. Each has a live countdown and two buttons, Up and Down (or Yes and No).",
    ["ol", "Tap a side. You sign in if you have not yet.", "Your wallet approves one small transaction that seals your call on Solana. It needs a little SOL for the network fee, about 0.01 SOL is plenty for many calls.", "When the market ends your call is scored, and it counts toward your streak and today's leaderboard.", "Buttons lock 45 seconds before the end, because a call has to be sealed before the result."],
    "Your record, with your streak and hit rate, shows at the top once you are signed in.",
  ]],
  ["rooms", "Rooms: duels, game nights and chats", [
    "A room is a link you send to friends. Anyone who opens it joins with a name. No wallet, no money and any country: free calls work for everyone.",
    ["ul", "Duel: tap Challenge a friend on this under any market, pick your side and send the link. Your friend picks theirs. When the market ends, one of you was right.", "Game night: tap Game night, pick a match, and every market of it goes in one room with a scoreboard.", "Open room: a chat around any topic. Add markets later, or paste the link of an X post and it shows in the room."],
    "A call in a room cannot be changed once made, and it closes 30 seconds before the market ends.",
    "Real money in a room: tap Put real money on it under a market. The first time you link your wallet to the room by signing a short message that moves no money. Then buy a side. The trade goes through World from your own wallet, and the room counts it only after reading the transaction from Solana and checking the wallet, the side, the market and the time. Where World does not allow trading, rooms stay free.",
    "Clue never holds the money. Each person trades from their own wallet, winnings are paid to that same wallet, and Send moves them wherever you choose.",
  ]],
  ["practice", "Practice mode", [
    "Practice gives you a pretend $1,000 at real market prices. It needs no wallet and no sign-in and works in any country. Buy, sell and watch markets settle. It is saved in this browser only, so clearing the browser's data resets it.",
  ]],
  ["markets", "Markets", [
    "The Markets page lists open markets by category: crypto, politics, the economy, finance, sports, culture and weather. Each card shows the live price of Yes and No. Open one for the full page.",
    ["ul", "The chance, and how the market resolves", "Buy Yes or Buy No, paying with USDC or SOL", "Your position, with Sell and Share", "Takes other people sealed on this market", "Make a take, and Research it"],
  ]],
  ["takes", "Takes", [
    "A take is a short opinion on one market with how sure you are. When you seal it, its fingerprint is written to Solana from your own wallet before the result. Nobody, including Clue, can change it afterwards.",
    ["ol", "Open a market and tap Make a take. Research it first if you like: the sources you keep are sealed with your take.", "Write what you think, set how sure you are, and choose Yes or No.", "Tap Seal my take. Your wallet asks you to approve one small transaction.", "Share the take page. It shows the seal, the price when you sealed it and how it turned out."],
    "Clue only saves a take after it has read the transaction from Solana and checked that it carries exactly that take, signed by you. Replies are signed in the replier's wallet, so every name is a wallet that proved it.",
    "The leaderboard ranks wallets by how often their sealed takes and calls came true once the markets ended, with Today and All time and a streak for right calls in a row. Follow a forecaster to see their takes in your Takes page, and back all their open takes with one approval.",
  ]],
  ["trading", "Buying and selling", [
    ["ol", "Open a market, choose Yes or No and enter how much to spend.", "Choose how you pay: USDC or SOL. Clue shows the shares you get and what they pay if you are right.", "Tap Buy. Your wallet shows the order and you approve it. The order goes to World on Solana.", "To sell before the market ends, open the position in Portfolio or on the market page, choose how many shares and tap Sell. You receive USDC."],
    "Every order is signed in your own wallet. Clue builds nothing it keeps and signs nothing for you. Trading on World is not available in every country, and Clue follows World's list.",
  ]],
  ["money", "Funding your wallet", [
    "You trade with money in your own Solana wallet. Open Portfolio to see your wallet address and balances.",
    ["ul", "Pay with SOL or USDC. Send either to your wallet address from an exchange or another wallet.", "You need a little SOL for network fees. A seal costs a fraction of a cent.", "When you sell, the money comes back as USDC. When a market ends and you were right, World pays you automatically in CASH, its dollar token (1 CASH for each winning share). You do not need to claim anything. CASH shows in your Portfolio, and you can send it out like USDC.", "Every buy, sell and payout is listed under History in your Portfolio.", "No crypto yet? Buy USDC with a card in Solflare and it lands in your wallet. Paying by card inside Clue is coming soon."],
    "Clue never holds your money. Your wallet is yours. With Phantom or Solflare it is the wallet you already have.",
  ]],
  ["portfolio", "Portfolio and share cards", [
    "Portfolio shows your positions on World with what each is worth now, your profit or loss, your wallet address and your balances. Tap Sell on a position to close it early.",
    "Tap Share on a position to make a 16:9 card of your call. A take page has its own card, Share on X and Copy link. Each card comes with a post ready for X and a code that opens the same market.",
  ]],
  ["research", "Research", [
    "Ask any question, with or without a market. Clue searches the web for the latest news and numbers and gives you a short answer you can take in at a glance.",
    ["ul", "The short answer", "The evidence for and against, each with a link to its source", "What to watch next", "How sure the answer is"],
    "Only links the search actually found are shown. Everyone gets 2 free researches a day, and they reset at midnight UTC. Open a market and tap Research it, or go to Ask Clue.",
  ]],
  ["journal", "Your calls and the Journal", [
    "After research, save your own chance for the question, why you think so, and what would change your mind. Your Journal keeps every call next to the market price when you made it and the price now.",
    "When a market resolves, your call is scored against the market's price at the time, so you can see whether you are beating the crowd. Everything in the Journal is private to you unless you choose to share it.",
  ]],
  ["agents", "Agents: use Clue from your AI", [
    "Clue works inside Claude, ChatGPT, Grok, Antigravity, Cursor and other AI assistants. You chat the way you normally do and your assistant uses Clue for you.",
    ["ul", "“What can I call in the next hour?”", "“Challenge my friend on the BTC market.” (it gives you a link to send)", "“Research Bitcoin above 100k this month and draft my take.”", "“Who is top of the leaderboard today?”", "“Put $5 on Yes.” (it gets the order ready; you approve it in your wallet)", "“Make a card for my position.”"],
    "Getting your wallet ready. Your assistant works with your Clue account, so you need to sign in once. With email or Google, Clue makes a wallet for you, with nothing to install. If you already use Phantom or Solflare, sign in with that instead. You do not connect a wallet to your assistant: when a buy is needed, the assistant gives you a link and you approve it in your own wallet.",
    ["ol", "Sign in to Clue.", "In Claude or ChatGPT, open Settings, then Connectors, and add a custom connector. Paste the address from the Agents page.", "A Clue page opens. Tap Approve.", "Ask away. Disconnect it any time from Agents."],
    "Other apps, such as Grok, Antigravity, Cursor or Codex, connect with a personal key you make on the Agents page. Claude Code users can also add the Clue plugin, which brings ready-made commands: /clue:research, /clue:take, /clue:leaders, /clue:portfolio, /clue:card, /clue:record, /clue:brief and /clue:trade. The Agents page shows the exact lines to copy.",
    "Your assistant can find markets that end soon, set up a duel, research, read the leaderboard, draft a take, make a card and get an order ready. By default it never buys, seals or sends anything itself: it gives you a link, you check it, and you approve in your own wallet. If you use the wallet Clue made for you, you can also turn on AI trading on the Agents page: you set the most per order and the most per day, and your AI can then buy and sell by itself inside those limits. It can never send money anywhere, and you can turn it off at any time.",
  ]],
  ["safety", "How your money and keys are kept safe", [
    ["ul", "Your wallet is yours. Clue never holds your money or your keys.", "Every seal and reply is signed in your own wallet, and so is every order you place yourself. If you turn on AI trading, orders your AI places are signed by your wallet provider with a permission you gave, and only inside the limits you set.", "Connecting an AI is a sign-in you approve, and you can disconnect any app from Agents. Allowing an app to trade is a separate choice.", "By default an AI can only prepare an order, and you approve it. With AI trading on, it can place orders up to your limits, and it can never send money to another address.", "Private research is isolated per account."],
  ]],
  ["faq", "Questions people ask", [
    ["ul", "Do I need crypto to start? You can sign in, research and read takes without any. To seal a take you need a little SOL, and to buy you need SOL or USDC in your wallet.", "What does 39¢ mean? Traders put the outcome at about 39%. Each share pays $1 if it comes true.", "Why did my research take a while? Clue searches for the latest news first. Most answers take under a minute.", "Can Clue change my take? No. It is sealed on Solana, and a changed take no longer matches its seal.", "Can my AI spend my money? Not unless you say so. By default it only gives you a link to review, and you approve every order in your wallet. If you turn on AI trading on the Agents page, it can place orders from your Clue wallet inside the most-per-order and most-per-day limits you set. It can never send money to another address, and you can turn it off at any time."],
  ]],
  ["fees", "Fees", [
    "Clue charges no fee of its own on trades. You pay the market price, which includes the spread World's market makers keep, and a small Solana network fee in SOL (a fraction of a cent).",
    "Winning payouts are free: nothing is taken when World pays you out.",
    "Sending money out of your wallet costs only the network fee. If the other wallet has no account for that token yet, the sender pays a small one-time deposit (about 0.002 SOL) to open it.",
  ]],
  ["terms", "Terms and privacy", [
    "Clue is an interface to World's prediction markets on Solana. It is for people 18 or older. Trading follows World's terms and is not available in the United States or in the places on World's restricted list. You are responsible for following the laws where you live.",
    "You can lose everything you put into a market. Nothing on Clue is financial advice. Prices and research can be wrong. Transfers on Solana cannot be undone.",
    "Clue never holds your money or your keys. Your wallet signs every order and every send. If you used the wallet Clue made for you, you can export its key in your Portfolio.",
    "What Clue stores: your sign-in, your saved research and Journal, the takes you publish, and for rooms the name you chose, your free calls and your chat messages (anyone with the room link can see them). A trade counted in a room links to its public Solana transaction. A published take, its wallet address and its Solana seal are public. We do not sell your data. Trades themselves happen on Solana and are public there.",
    "Questions about any of this: see Get help.",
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
    card.replaceChildren(...kids(head), el("button", { class: "btn primary", type: "button", text: "Sign in to continue", onclick: () => openAccountDialog(`Sign in to connect ${r.app}.`) }),
      el("p", { class: "muted small", text: "New to Clue? Sign in with email or Google and a wallet is made for you. Or use Phantom or Solflare if you already have one." }));
    app.replaceChildren(card);
    document.addEventListener("clue:account", () => { if (location.hash.startsWith("#/connect/")) route(); }, { once: true });
    return;
  }
  const msg = el("p", { class: "err", role: "alert" });
  let tr = null; try { tr = await api("/api/agent-trading"); } catch { /* trading choice is optional */ }
  const tradeBox = tr && tr.enabled ? el("input", { type: "checkbox", id: "allow-trade" }) : null;
  const go = async (approve, ev) => {
    card.querySelectorAll("button").forEach((b) => { b.disabled = true; }); ev.currentTarget.textContent = approve ? "Connecting…" : "Going back…";
    try { const d = await post("/api/oauth/approve", { id, approve, canTrade: Boolean(tradeBox && tradeBox.checked) }); location.href = d.redirect; }
    catch (e) { msg.textContent = e.message; card.querySelectorAll("button").forEach((b) => { b.disabled = false; }); }
  };
  card.replaceChildren(...kids(head),
    el("div", { class: "connect-can" }, el("b", { text: `${r.app} will be able to` }),
      el("ul", {}, ...["Find markets, including ones that end soon, and read their chances", "Run research with your free daily allowance", "Set up a duel for you to send to a friend", "Save calls to your Journal and read it", "Read your Portfolio and make cards", "Get a buy ready for you to approve in your own wallet"].map((t) => el("li", { text: t })))),
    tradeBox ? el("label", { class: "connect-trade" }, tradeBox, el("span", { text: ` Also let ${r.app} buy and sell for me, up to $${tr.maxOrderUsd} per order and $${tr.maxDayUsd} per day.` })) : null,
    el("div", { class: "connect-actions" }, el("button", { class: "btn primary", type: "button", text: "Approve", onclick: (ev) => go(true, ev) }), el("button", { class: "btn", type: "button", text: "Cancel", onclick: (ev) => go(false, ev) })),
    msg, el("p", { class: "muted small", text: "You can disconnect it at any time from Agents." }));
  app.replaceChildren(card);
}

/* ---------- sending an AI's trade from this device: the same checks and order as a trade placed by hand ---------- */



/* ---------- approve: a trade an AI prepared, approved here and sent from this device ---------- */


/* ---------- agents: use Clue from an AI agent, and let it trade within your limits ---------- */

// Lets the person's AI buy and sell from their own Clue wallet, inside limits they set. The wallet gives Clue's signing key
// permission once; Clue checks every order against the limits before anything is signed.
let tradingState = null;
/* What the AI can do before real trading is on: practice with pretend money at real prices, from any country. */
function practiceNote(t) {
  const p = t && t.practice, held = p && p.positions ? p.positions.length : 0;
  return el("div", { class: "practice-note" },
    el("h3", { text: "Practice with your AI" }),
    el("p", { class: "muted", text: "Your AI can buy and sell right now with pretend money at real prices. No wallet and no real money, from any country." }),
    p ? el("p", { class: "small", text: `Practice cash: ${usd2(p.cashUsd)}${held ? `, ${held} open ${held === 1 ? "position" : "positions"}` : ""}. It starts at $1,000.` }) : null);
}

async function tradingCard() {
  const box = el("section", { class: "card agents-sec" });
  const draw = async () => {
    let t;
    try { t = await api("/api/agent-trading"); tradingState = t; } catch (e) { box.replaceChildren(el("h2", { text: "Let your AI trade for you" }), el("p", { class: "err", text: e.message })); return; }
    const head = el("h2", { text: "Let your AI trade for you" });
    const msg = el("p", { class: "status", role: "status", "aria-live": "polite" });
    const say = (m, bad) => { msg.className = `status ${bad ? "err" : "ok"}`; msg.textContent = m; };
    if (t.wallet && !t.wallet.madeForYou) { box.replaceChildren(head, el("p", { class: "muted", text: "You signed in with your own wallet app. Your AI gets each order ready and you approve it in that wallet. Sign in with email or Google if you want your AI to place orders by itself, inside limits you set." }), practiceNote(t)); return; }
    if (!t.available) { box.replaceChildren(head, el("p", { class: "muted", text: "Your AI gets each real order ready as a link, and you approve it in your own wallet." }), practiceNote(t)); return; }
    if (!t.enabled && !t.regionAllowed) { box.replaceChildren(head, practiceNote(t)); return; }
    if (t.enabled) {
      const off = el("button", { class: "btn", type: "button", style: "color:var(--no)", text: "Turn off", onclick: async (ev) => {
        ev.currentTarget.disabled = true;
        try { if (window.cluePrivySigners) await window.cluePrivySigners.remove(t.wallet.address).catch(() => {}); await api("/api/agent-trading", { method: "DELETE" }); draw(); }
        catch (e) { ev.currentTarget.disabled = false; say(e.message, true); }
      } });
      box.replaceChildren(head,
        el("p", { text: `On. Your AI can buy and sell from your wallet, up to $${t.maxOrderUsd} per order and $${t.maxDayUsd} per day. $${t.spentTodayUsd.toFixed(2)} used today.` }),
        el("p", { class: "muted small", text: "It can only trade on World markets. It cannot send money anywhere. When you connect an AI, choose to let it trade." }), el("div", { class: "actions" }, off), msg);
      return;
    }
    const order = el("input", { type: "number", min: "1", max: "500", step: "1", value: "10", "aria-label": "Most per order in dollars" });
    const day = el("input", { type: "number", min: "1", max: "2000", step: "1", value: "50", "aria-label": "Most per day in dollars" });
    const on = el("button", { class: "btn primary", type: "button", text: "Turn on", onclick: async (ev) => {
      const b = ev.currentTarget; b.disabled = true; say("Setting up…");
      try {
        if (!t.regionAllowed) throw new Error("Your AI practises with pretend money here. Open Practice to see it.");
        if (!window.cluePrivySigners) throw new Error("Sign in again, then try once more.");
        await window.cluePrivySigners.add(t.wallet.address, t.signerId, t.policyId);
        let last;
        for (let i = 0; i < 5; i++) { try { await post("/api/agent-trading", { maxOrder: Number(order.value), maxDay: Number(day.value) }); last = null; break; } catch (e) { last = e; await new Promise((r) => setTimeout(r, 1200)); } }
        if (last) throw last;
        draw();
      } catch (e) { b.disabled = false; say(e.message || "Could not turn it on.", true); }
    } });
    box.replaceChildren(head,
      el("p", { class: "muted", text: "Right now your AI gets each order ready and you approve it. Turn this on and it can place orders itself, from your Clue wallet, only inside the limits you set. It cannot send money anywhere, and you can turn it off at any time." }),
      el("div", { class: "mcp-make" }, el("label", { class: "field" }, el("span", { text: "Most per order ($)" }), order), el("label", { class: "field" }, el("span", { text: "Most per day ($)" }), day)),
      el("div", { class: "actions" }, on), msg,
      el("p", { class: "muted small", text: "You need USDC in your wallet to trade. Your wallet will ask you to allow this once." }), practiceNote(t));
  };
  await draw();
  return box;
}

function agentsView() {
  document.title = "Clue Markets · use Clue from your AI";
  const intro = el("section", { class: "card agents-hero" },
    el("h1", { text: "Use Clue from your AI" }),
    el("p", { class: "muted", text: "Connect Claude, ChatGPT, Grok, Antigravity, Cursor or another AI assistant and just ask. It can find markets that end soon, research one, set up a duel with a friend, read the leaderboard and your Portfolio, make a card, and get a buy ready for you to approve." }),
    el("div", { class: "agents-try" }, ...["What can I call in the next hour?", "Challenge my friend on the BTC market", "Research the Fed's December decision", "Who is top of the leaderboard today?", "Make a card for my position"].map((t) => el("span", { class: "chip", text: `“${t}”` }))));
  const how = el("section", { class: "card agents-sec" },
    el("h2", { text: "How it works" }),
    el("ol", {},
      el("li", { text: "Sign in to Clue with email, Google, Phantom or Solflare. With email or Google, Clue makes a wallet for you. That wallet is the one your AI works with, so there is nothing separate to set up." }),
      el("li", { text: "Add Clue to your AI. In Claude or ChatGPT: Settings, Connectors, add a custom connector, and paste the address below. A Clue page opens and you tap Approve." }),
      el("li", { text: "Ask in your own words. When you want to buy, your AI gives you a link. You open it, check the order and approve it in your own wallet." })),
    el("p", { class: "muted small", text: "Your AI never sees your wallet's keys. By default it only gets orders ready for you to approve. If you turn on trading below, it can place orders itself from your Clue wallet, only inside the limits you set, and it can never send money anywhere. You can turn it off or disconnect it here at any time." }));
  if (!user) {
    app.replaceChildren(el("div", { class: "agents-page" }, intro, how, el("section", { class: "card agents-sec" }, el("div", { class: "acct-addr" }, el("span", { class: "label", text: "Address to paste" }), el("code", { text: MCP_URL }), copyBtn(MCP_URL))), el("div", { class: "card empty" }, el("h2", { text: "Sign in to connect your AI" }), el("p", { class: "muted", text: "Your AI works as you: your wallet, your Journal and your Portfolio." }), el("button", { class: "btn primary", type: "button", text: "Sign in", onclick: () => openAccountDialog("Sign in to connect your AI.") }))));
    document.addEventListener("clue:account", () => { if (location.hash.startsWith("#/agents")) route(); }, { once: true });
    return;
  }
  agentHosts.keys = el("section", { class: "card agents-sec" });
  const plugin = el("section", { class: "card agents-sec" },
    el("h2", { text: "The Clue plugin for Claude Code" }),
    el("p", { class: "muted", text: "If you use Claude Code, the plugin adds Clue in one step, with ready-made commands such as /clue:research, /clue:take, /clue:leaders, /clue:portfolio and /clue:card. Make a key under Other apps above first." }),
    snippet("Install", "export CLUE_KEY=YOUR_KEY\nclaude plugin marketplace add majorlabs/cluemarket\nclaude plugin install clue@clue"),
    el("p", { class: "muted small" }, el("a", { href: "#/docs/agents", text: "Read the guide" })));
  const trading = el("section", { class: "card agents-sec" }, el("p", { class: "muted", text: "Loading…" }));
  app.replaceChildren(el("div", { class: "agents-page" }, intro, how, trading, agentHosts.keys, plugin));
  tradingCard().then((c) => { if (trading.isConnected) trading.replaceWith(c); });
  openAssistants();
}

/* ---------- portfolio: what a person holds, and how it is doing ---------- */





   // { user, orders, titles, at }


/* ---------- board ---------- */







/* ---------- event page ---------- */



/* ---------- progress: what is happening now, what is done ---------- */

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

let geoPromise = null, ordersConfigCache = null, lastSpend = "50";   // lastSpend: what was typed, kept when the side is switched



/* SVG line chart with hover read-out */
function lineChart(box, pts, o = {}) {
  const fmt = o.fmt || pct;
  const W = Math.round(Math.min(1100, Math.max(340, box.clientWidth || 760))), H = box.clientWidth > 600 ? 200 : 240, padL = 8, padR = 44, padT = 10, padB = 22;
  const ps = pts.map((x) => x.p);
  if (o.base !== undefined) ps.push(o.base);
  const span = Math.max(...ps) - Math.min(...ps) || Math.max(...ps) * 0.001 || 1;
  const lo = o.fmt ? Math.min(...ps) - span * 0.1 : Math.max(0, Math.floor((Math.min(...ps) - 0.03) * 20) / 20), hi = o.fmt ? Math.max(...ps) + span * 0.1 : Math.min(1, Math.ceil((Math.max(...ps) + 0.03) * 20) / 20);
  const t0 = pts[0].t, t1 = pts.at(-1).t;
  const X = (t) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - padR);
  const Y = (p) => padT + (1 - (p - lo) / (hi - lo || 1)) * (H - padT - padB);
  const ns = "http://www.w3.org/2000/svg";
  const s = (tag, a) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); return n; };
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Price history from ${fmt(pts[0].p)} to ${fmt(pts.at(-1).p)}` });
  for (let i = 0; i <= 3; i++) {
    const v = lo + ((hi - lo) * i) / 3, y = Y(v);
    svg.append(s("line", { x1: padL, x2: W - padR, y1: y, y2: y, stroke: "var(--line)", "stroke-width": 1 }));
    const t = s("text", { x: W - padR + 6, y: y + 4, fill: "var(--faint)", "font-size": 12 }); t.textContent = o.fmt ? "" : pct(v); svg.append(t);
  }
  if (o.base !== undefined) svg.append(s("line", { x1: padL, x2: W - padR, y1: Y(o.base), y2: Y(o.base), stroke: "var(--faint)", "stroke-width": 1.5, "stroke-dasharray": "6 5" }));
  if (o.startT && o.startT > t0) svg.append(s("line", { x1: X(o.startT), x2: X(o.startT), y1: padT, y2: H - padB, stroke: "var(--line)", "stroke-width": 1 }));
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
    tip.hidden = false; tip.textContent = `${o.fmt ? fmt(best.p) : pct(best.p, 1)} · ${new Date(best.t * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;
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
  const ticker = /^[A-Z0-9][A-Z0-9-]{2,80}$/.test(qs.get("m") || "") ? qs.get("m") : "";
  let wm = null;
  if (ticker) { try { wm = await window.clueSolana.worldMarket(ticker); } catch { wm = null; } }
  if (stale && stale()) return;
  const market = wm && wm.yes ? { id: wm.ticker, question: presetQ || wm.title, rules: wm.rules || "", outcomes: ["Yes", "No"], outcomePrices: [wm.yes, wm.no], bestBid: null, bestAsk: wm.yes, lastTradePrice: wm.yes, observedAt: new Date().toISOString(), sourceUrl: `${location.origin}/#/m/${encodeURIComponent(wm.ticker)}`, eventSlug: null } : null;
  const remount = () => mountWorkspace(holder, { market, question: presetQ });
  app.replaceChildren(el("div", { class: "ask-page" },
    el("h1", { text: "What do you want to understand?" }),
    el("p", { text: "Ask about anything. Clue looks for sources on both sides, tells you where the evidence is thin, and lets you record your own forecast to revisit later." }),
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

/* ---------- calls: pick a side before the clock runs out ---------- */
// The front page. Markets that end soon, one tap to call a side. A call is a take, sealed on Solana, then scored the moment the market ends.
const CALL_LABEL = (m, side) => (m.updown ? (side === "yes" ? "Up" : "Down") : side === "yes" ? "Yes" : "No");
const clock = (secs) => {
  if (secs <= 0) return "Ended";
  const h = Math.floor(secs / 3600), mm = Math.floor((secs % 3600) / 60), ss = Math.floor(secs % 60);
  return h ? `${h}h ${String(mm).padStart(2, "0")}m` : `${mm}:${String(ss).padStart(2, "0")}`;
};
const CALL_LOCK = 45;   // seconds before the end when a call can no longer be sealed in time

async function callsView(stale) {
  const S = window.clueSolana;
  const st = { cat: "", sure: 70, markets: [], skew: 0, mine: new Map(), errs: new Map(), busy: new Set(), addr: null, takes: null };
  const strip = el("section", { class: "card calls-strip" });
  const filters = el("div", { class: "calls-filters" });
  const list = el("div", { class: "calls-list" }, el("p", { class: "loading", role: "status", text: "Finding markets that end soon…" }));
  const left = (m) => m.closeTime - (Date.now() / 1000 + st.skew);
  const liveLine = el("p", { class: "live-line muted small" });
  const busy = el("section", { class: "busy", hidden: true });
  const table3d = el("section", { class: "table3d", "aria-label": "Game table" }, el("div", { class: "table3d-stage" }), el("p", { class: "muted small", text: "How a round plays: everyone calls Yes or No on a live market. Whoever is on the leading side lights up. Drag to spin the table." }));

  const drawStrip = () => {
    if (!st.addr) { strip.hidden = true; strip.replaceChildren(); return; }
    strip.hidden = false;
    const ts = st.takes || [];
    const done = ts.filter((t) => t.standing.status === "resolved"), right = done.filter((t) => t.standing.right).length;
    let streak = 0; for (const t of done) { if (!t.standing.right) break; streak++; }   // takes come newest first
    const chip = (t) => t.standing.status !== "resolved" ? ["Open", "open"] : t.standing.right ? ["Called it", "won"] : ["Missed", "lost"];
    strip.replaceChildren(el("h2", { text: "Your record" }),
      el("div", { class: "calls-stats" },
        el("div", null, el("b", { class: "num", text: String(streak) }), el("small", { class: "muted", text: "in a row" })),
        el("div", null, el("b", { class: "num", text: done.length ? `${Math.round((right / done.length) * 100)}%` : "—" }), el("small", { class: "muted", text: done.length ? `${right} of ${done.length} right` : "no results yet" })),
        el("div", null, el("b", { class: "num", text: String(ts.length - done.length) }), el("small", { class: "muted", text: "waiting" }))),
      ts.length ? el("ul", { class: "calls-recent" }, ...ts.slice(0, 5).map((t) => { const [word, tone] = chip(t); return el("li", null, el("span", { class: `pill ${tone}`, text: word }), el("a", { href: `#/t/${t.id}`, text: `${t.record.side === "yes" ? "Yes" : "No"} · ${(t.market && t.market.title) || t.record.marketId}` })); })) : el("p", { class: "muted small", text: "No calls yet. Pick a side below." }),
      el("a", { class: "small", href: `#/f/${st.addr}`, text: "See my full record" }));
  };

  const drawFilters = () => {
    const cats = ["", ...new Set(st.markets.map((m) => m.category).filter(Boolean))];
    filters.replaceChildren(...[
      cats.length > 2 ? el("div", { class: "seg", role: "group", "aria-label": "Category" }, ...cats.map((c) => el("button", { type: "button", "aria-pressed": String(st.cat === c), text: c ? c[0].toUpperCase() + c.slice(1) : "All", onclick: () => { st.cat = c; drawFilters(); draw(); } }))) : null].filter(Boolean));
  };

  const row = (m) => {
    const mine = st.mine.get(m.ticker), err = st.errs.get(m.ticker), busy = st.busy.has(m.ticker);
    const btn = (side) => el("button", { class: `call-btn ${side}`, type: "button", "data-lock": "1", disabled: busy || !!mine || left(m) < CALL_LOCK, onclick: () => callIt(m, side) },
      el("b", { text: CALL_LABEL(m, side) }), el("span", { text: cents(m[side]) }));
    const title = m.updown ? m.title : `${m.eventTitle ? m.eventTitle + ": " : ""}${m.title}`;
    return el("div", { class: "card call-row", "data-t": m.ticker },
      el("div", { class: "call-head" },
        m.image ? el("img", { class: "call-logo", src: m.image, alt: "", width: "40", height: "40", loading: "lazy" }) : el("span", { class: "call-logo blank", "aria-hidden": "true", text: (title[0] || "?").toUpperCase() }),
        el("a", { class: "call-title", href: `#/m/${encodeURIComponent(m.ticker)}`, text: title }),
        el("span", { class: "call-clock", "data-close": String(m.closeTime), text: clock(left(m)) })),
      mine ? el("div", { class: "call-done" }, el("b", { text: `Sealed: ${CALL_LABEL(m, mine.side)}` }), el("a", { href: `#/t/${mine.id}`, text: "Your call" }), el("a", { href: solscanTx(mine.sig), target: "_blank", rel: "noopener noreferrer", text: "Solana ↗" }))
        : el("div", { class: "call-btns" }, btn("yes"), btn("no")),
      el("div", { class: "call-foot" },
        mine ? null : el("button", { class: "call-duel", type: "button", text: "Challenge", onclick: () => startRoomDialog({ mode: "duel", market: m }) })),
      busy ? el("p", { class: "muted small", role: "status", text: "Sealing on Solana…" }) : null,
      err ? el("p", { class: "take-status bad", role: "alert", text: err }) : null);
  };

  const GROUPS = [["Ends in the next 15 minutes", 900], ["Within the hour", 3600], ["Later today", Infinity]];
  function draw() {
    const rows = st.markets.filter((m) => (!st.cat || m.category === st.cat) && left(m) > 0);
    if (!rows.length) { list.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "Nothing ends soon right now" }), el("p", { class: "muted", text: "New markets open every few minutes. Check back, or browse all markets." }), el("a", { class: "btn", href: "#/markets", text: "Browse markets" }))); return; }
    const parts = [];
    GROUPS.reduce((lo, [label, hi]) => { const g = rows.filter((m) => left(m) > lo && left(m) <= hi); if (g.length) parts.push(el("h2", { class: "calls-group", text: label }), el("div", { class: "calls-grid" }, ...g.map(row))); return hi; }, 0);
    list.replaceChildren(...parts);
  }

  async function callIt(m, side) {
    if (st.busy.has(m.ticker)) return;
    st.busy.add(m.ticker); st.errs.delete(m.ticker); draw();
    try {
      st.addr = await S.connect();
      const b = await S.balances().catch(() => null);
      if (b && b.sol < 0.00002) throw new Error("Add a little SOL to seal your call. Your address is in Portfolio.");
      if (left(m) < CALL_LOCK) throw new Error("This market is about to end. Pick another.");
      const sealed = await S.seal({ text: `Called ${CALL_LABEL(m, side)} on: ${m.title}`, confidence: st.sure, marketId: m.ticker, side, priceCents: Math.round(m[side] * 100), owner: st.addr, sources: [] });
      const saved = await S.saveTake({ record: sealed.record, signature: sealed.signature });
      st.mine.set(m.ticker, { side, id: saved.id, sig: sealed.signature });
      loadMine();
    } catch (e) { st.errs.set(m.ticker, mkErr(e)); }
    st.busy.delete(m.ticker); drawStrip(); draw();
  }

  async function loadMine() {
    if (!st.addr) return;
    try { const d = await api(`/api/takes?owner=${encodeURIComponent(st.addr)}`); st.takes = d.takes; if (!stale()) drawStrip(); } catch { /* the record is a convenience here */ }
  }
  async function loadMarkets() {
    try {
      const d = await api("/api/world/ending");
      if (stale()) return;
      st.skew = d.now - Date.now() / 1000; st.markets = d.markets;
      drawFilters(); draw();
    } catch (e) { if (!stale() && !st.markets.length) list.replaceChildren(errBox("Couldn’t load markets", e.message, route)); }
  }

  app.replaceChildren(
    el("div", { class: "calls-hero" },
      el("h1", { text: "A prediction game you play with friends and AI." }),
      el("p", { class: "muted lead", text: "Call live markets with friends and two AI players. Trade for real if you want." }),
      el("div", { class: "landing-actions" },
        el("button", { class: "btn primary", type: "button", text: "Start a game night", onclick: () => { const ev = eventsFrom(st.markets); if (!ev.length) { startRoomDialog({ mode: "chat" }); return; } startRoomDialog({ mode: "night", markets: ev }); } }),
        el("button", { class: "btn", type: "button", text: "Open a room", onclick: () => startRoomDialog({ mode: "chat" }) })),
      el("p", { class: "hero-links" }, el("a", { href: "#/practice", text: "Practice" }), el("span", { "aria-hidden": "true", text: "·" }), el("a", { href: "#/leaders", text: "Leaderboard" })),
      liveLine),
    table3d, busy, filters, list);
  mountTable(table3d, () => { const now = Date.now() / 1000; const m = st.markets.filter((x) => x.closeTime > now + 60 && x.yes > 0.1 && x.yes < 0.9)[0] || st.markets[0]; return m ? { ...m, title: m.updown || !m.eventTitle ? m.title : `${m.eventTitle}: ${m.title}` } : null; }, stale);
  worldStats().then((d) => { if (!stale() && d.total) liveLine.replaceChildren(el("span", { class: "live-dot", "aria-hidden": "true" }), el("span", { text: `${d.total.toLocaleString()} live markets ·` }), d.trades24h ? el("span", { text: `${d.trades24h.toLocaleString()} trades today ·` }) : null, el("a", { href: "#/markets", text: "See them all" })); }).catch(() => {});
  api("/api/world/busiest").then((d) => {
    if (stale() || !d.events.length) return;
    busy.replaceChildren(el("div", { class: "feed-head" }, el("h2", { text: "Busiest today" }), el("a", { class: "small", href: "#/markets", text: "See all →" })), el("div", { class: "busy-row" }, ...d.events.slice(0, 3).map((e) => { const m = e.markets.reduce((a, b) => (b.yes > a.yes ? b : a)); return el("a", { class: "card busy-card", href: `#/m/${encodeURIComponent(m.ticker)}` },
      el("div", { class: "busy-head" }, e.image ? el("img", { src: e.image, alt: "", width: 28, height: 28, loading: "lazy", onerror: (ev) => ev.currentTarget.remove() }) : null, el("b", { text: e.title })),
      el("span", { class: "muted small", text: e.markets.length > 1 ? `Leading: ${m.title}` : m.title || "Chance of Yes" }), el("span", { class: "busy-pct" }, pct(m.yes), el("small", { class: "muted", text: " chance" }))); })));
    busy.hidden = false;
  }).catch(() => {});
  drawFilters();
  loadMarkets();
  solAddress(user ? 12000 : 0).then((a) => { if (a && !stale()) { st.addr = a; drawStrip(); loadMine(); } }).catch(() => {});
  // The clocks tick every second; the list refreshes every 20 seconds. Both stop when the person leaves the page.
  const tick = setInterval(() => {
    if (stale()) { clearInterval(tick); clearInterval(refresh); return; }
    let lock = false;
    for (const n of list.querySelectorAll("[data-close]")) {
      const s = Number(n.dataset.close) - (Date.now() / 1000 + st.skew); n.textContent = clock(s); if (s <= 0) lock = true;
      if (s < CALL_LOCK) n.closest(".call-row")?.querySelectorAll(".call-btn").forEach((b) => { b.disabled = true; });
    }
    if (lock) draw();
  }, 1000);
  const refresh = setInterval(() => { if (!stale() && document.visibilityState === "visible" && !st.busy.size) { loadMarkets(); loadMine(); } }, 20000);
}

/* ---------- rooms: duels, game nights and chats, one link ---------- */
// A room is a link. Friends open it, pick a name, call a side on its markets and talk. Calls are free and need no wallet.
const DEVICE_KEY = "clue-device", NAME_KEY = "clue-name";
let memDevice = null;
function deviceId() {
  const make = () => crypto.randomUUID() + crypto.randomUUID();
  try { let d = localStorage.getItem(DEVICE_KEY); if (!d || d.length < 20) { d = make(); localStorage.setItem(DEVICE_KEY, d); } return d; }
  catch { return (memDevice ||= make()); }   // private window: this person lasts until the tab closes
}
const savedName = () => { try { return localStorage.getItem(NAME_KEY) || ""; } catch { return ""; } };
const saveName = (n) => { try { localStorage.setItem(NAME_KEY, n); } catch { /* the name is asked for again */ } };
async function rapi(path, body) {
  const r = await fetch(path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", "x-clue-device": deviceId() }, body: body ? JSON.stringify({ ...body, device: deviceId() }) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");
  return d;
}
const roomUrl = (id) => `${location.origin}/r/${id}`;
const sideWord = (m, side) => (m && m.updown ? (side === "yes" ? "Up" : "Down") : side === "yes" ? "Yes" : "No");

/** The window that starts a room. mode: duel (one market, you pick a side), night (all the markets of one match) or chat (a topic). */
function startRoomDialog({ mode, market, markets, post, side: first }) {
  const old = document.getElementById("room-dialog"); if (old) old.remove();
  const d = el("dialog", { id: "room-dialog", "aria-labelledby": "room-dlg-title" });
  const name = el("input", { type: "text", maxlength: "24", autocomplete: "nickname", value: savedName(), placeholder: "Your name", "aria-label": "Your name" });
  const err = el("p", { class: "take-status bad", role: "alert" });
  let side = first === "no" ? "no" : "yes";
  const sideBtns = market ? ["yes", "no"].map((s) => el("button", { type: "button", class: "btn", "aria-pressed": String(s === side), text: `I say ${sideWord(market, s)}`, onclick: () => { side = s; sideBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(["yes", "no"][i] === side))); } })) : [];
  const title = el("input", { type: "text", maxlength: "80", placeholder: mode === "chat" ? "What are you talking about?" : "Title", "aria-label": "Title", value: mode === "night" && markets && markets[0] ? markets[0].eventTitle : mode === "duel" && market ? market.title : "" });
  let evIdx = 0;
  const events = mode === "night" ? markets : null;   // [{eventTitle, tickers[]}]
  const pick = events ? el("select", { "aria-label": "Match", onchange: (e) => { evIdx = Number(e.target.value); title.value = events[evIdx].eventTitle; } }, ...events.map((e, i) => el("option", { value: String(i), text: e.eventTitle }))) : null;
  const go = el("button", { class: "btn primary", type: "button", text: mode === "duel" ? "Challenge a friend" : mode === "night" ? "Start the game night" : "Open the room" });
  go.addEventListener("click", async () => {
    err.textContent = ""; go.disabled = true;
    try {
      const nm = name.value.trim(); if (nm.length < 2) throw new Error("Pick a name of at least 2 letters.");
      saveName(nm);
      const tickers = mode === "duel" ? [market.ticker] : mode === "night" ? events[evIdx].tickers : [];
      const r = await rapi("/api/rooms", { kind: mode, name: nm, title: title.value, tickers, side: mode === "duel" ? side : undefined });
      if (post) await rapi(`/api/rooms/${r.id}/post`, { url: post }).catch(() => {});
      d.close(); d.remove(); location.hash = `#/r/${r.id}?new=1`;
    } catch (e) { err.textContent = e.message; go.disabled = false; }
  });
  d.append(
    el("h2", { id: "room-dlg-title", text: mode === "duel" ? "Challenge a friend" : mode === "night" ? "Game night" : "Open a room" }),
    el("p", { text: mode === "duel" ? "Pick your side. You get a link to send. Your friend picks theirs, and when the market ends one of you was right." : mode === "night" ? "Pick a match. Everyone who opens your link calls every market of it, and a scoreboard keeps count while you chat." : "A place to talk it through with friends, with a link to share. Add markets or an X post in the room." }),
    pick ? el("label", { class: "field" }, el("span", { text: "Match" }), pick) : null,
    market ? el("div", { class: "seg", role: "group", "aria-label": "Your side" }, ...sideBtns) : null,
    el("label", { class: "field" }, el("span", { text: "Room title" }), title),
    el("label", { class: "field" }, el("span", { text: "Your name" }), name),
    err,
    el("div", { class: "actions" }, go, el("button", { class: "btn", type: "button", text: "Cancel", onclick: () => { d.close(); d.remove(); } })));
  document.body.append(d); d.showModal(); d.focus({ preventScroll: true });
}

/** Groups the markets that end soon by match, for the Game night picker. */
function eventsFrom(markets) {
  const by = new Map();
  for (const m of markets) { if (!m.eventTitle || m.updown) continue; const e = by.get(m.eventTitle) || { eventTitle: m.eventTitle, category: m.category, tickers: [] }; e.tickers.push(m.ticker); by.set(m.eventTitle, e); }
  return [...by.values()].filter((e) => e.category === "sports").slice(0, 30);
}

async function roomView(id, stale, qs) {
  let data = null, busy = new Set(), chatDraft = "", posted = "", allowed = null;
  const tr = { usd: 5, pay: "usdc", open: new Set() };   // the real-money box: amount, how to pay, which markets have it open
  const head = el("div", { class: "room-head" }), joinBox = el("section", { class: "card room-join" }), postBox = el("div"), mkList = el("div", { class: "calls-list" }),
    board = el("section", { class: "card side-card" }), chat = el("section", { class: "card room-chat" }), pickBox = el("div");
  const msgs = el("div", { class: "room-msgs", role: "log", "aria-live": "polite" });
  const say = el("input", { class: "inp", type: "text", maxlength: "400", placeholder: "Say something", "aria-label": "Message", autocomplete: "off" });
  const status = el("p", { class: "take-status", role: "status" });
  const flash = (t, bad) => { status.textContent = t || ""; status.classList.toggle("bad", !!bad); };
  let skew = 0;
  const S_ = () => window.clueSolana;
  const left = (m) => m.closeTime - (Date.now() / 1000 + skew);

  const share = () => {
    const link = roomUrl(id), word = data && data.room.kind === "duel" ? "Duel" : data && data.room.kind === "night" ? "Game night" : "Room";
    const text = `${word}: ${data ? data.room.title : ""}. Pick your side before the clock runs out.`;
    return el("div", { class: "room-share" },
      el("button", { class: "btn", type: "button", text: "Copy link", onclick: async (e) => { try { await navigator.clipboard.writeText(link); e.target.textContent = "Copied"; } catch { prompt("Copy this link", link); } } }),
      navigator.share ? el("button", { class: "btn", type: "button", text: "Share", onclick: () => navigator.share({ title: data.room.title, text, url: link }).catch(() => {}) }) : null,
      el("a", { class: "btn", href: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`, target: "_blank", rel: "noopener noreferrer", text: "Post on X" }));
  };

  function drawHead() {
    if (!data) return;
    const r = data.room, kind = r.kind === "duel" ? "Duel" : r.kind === "night" ? "Game night" : "Room";
    head.replaceChildren(el("p", { class: "eyebrow", text: kind }), el("h1", { text: r.title }),
      el("p", { class: "muted", text: `${data.members.length} ${data.members.length === 1 ? "person" : "people"} in this room. Free calls need only a name. You can also trade for real from your own wallet.` }), share());
    document.title = `${r.title} · Clue`;
  }
  function drawJoin() {
    if (!data || data.joined) { joinBox.hidden = true; joinBox.replaceChildren(); return; }
    joinBox.hidden = false;
    const name = el("input", { type: "text", maxlength: "24", value: savedName(), placeholder: "Your name", "aria-label": "Your name", autocomplete: "nickname" });
    const go = el("button", { class: "btn primary", type: "button", text: "Join the room" });
    go.addEventListener("click", async () => { go.disabled = true; try { saveName(name.value.trim()); await rapi(`/api/rooms/${id}/join`, { name: name.value }); await load(); } catch (e) { flash(e.message, true); go.disabled = false; } });
    joinBox.replaceChildren(el("h2", { text: "You are invited" }), el("p", { class: "muted", text: "Pick a name to join. Free calls need no wallet. You can also put real money on a market, from your own wallet." }), name, go);
  }
  function drawPost() {
    if (!data) return;
    const p = data.room.post;
    if (p) { postBox.replaceChildren(el("figure", { class: "card room-post" }, el("blockquote", { text: p.text }), el("figcaption", null, `${p.author} on X · `, el("a", { href: p.url, target: "_blank", rel: "noopener noreferrer", text: "Open the post" })))); return; }
    if (!data.joined) { postBox.replaceChildren(); return; }
    const inp = el("input", { type: "url", placeholder: "Paste the link to a post on X", "aria-label": "Link to a post on X", value: posted });
    const go = el("button", { class: "btn", type: "button", text: "Add the post", onclick: async () => { try { await rapi(`/api/rooms/${id}/post`, { url: inp.value }); flash(""); await load(); } catch (e) { flash(e.message, true); } } });
    postBox.replaceChildren(el("details", { class: "card room-addpost" }, el("summary", { text: "Talking about a post on X? Add it" }), el("p", { class: "muted small", text: "Paste its link and it shows up here for everyone. Clue reads only that one post." }), inp, go));
  }
  function drawMarkets() {
    if (!data) return;
    const rows = data.tickers.map((t) => data.markets[t]).filter(Boolean);
    if (!rows.length) { mkList.replaceChildren(el("div", { class: "card empty" }, el("p", { class: "muted", text: "No markets in this room yet." }))); return; }
    mkList.replaceChildren(...rows.map((m) => {
      const calls = data.calls.filter((c) => c.ticker === m.ticker), mine = calls.find((c) => data.me && c.key === data.me.key), done = m.result === "yes" || m.result === "no";
      const secs = left(m), locked = secs < 30 || m.status !== "active" || done;
      const btn = (side) => el("button", { class: `call-btn ${side}`, type: "button", disabled: !data.joined || !!mine || locked || busy.has(m.ticker), onclick: () => callIt(m, side) }, el("b", { text: sideWord(m, side) }), el("span", { text: cents(m[side]) }));
      return el("div", { class: "card call-row" },
        el("div", { class: "call-head" }, el("a", { class: "call-title", href: `#/m/${encodeURIComponent(m.ticker)}`, text: m.title }), el("span", { class: "call-clock", "data-close": String(m.closeTime), text: done ? `Result: ${sideWord(m, m.result)}` : clock(secs) })),
        mine || locked ? null : el("div", { class: "call-btns" }, btn("yes"), btn("no")),
        calls.length ? el("ul", { class: "room-calls" }, ...calls.map((c) => el("li", { class: done ? (c.side === m.result ? "won" : "lost") : "" }, el("b", { text: c.name }), (data.members.find((x) => x.key === c.key) || {}).ai ? el("small", { class: "pill", text: "AI" }) : null, ` ${sideWord(m, c.side)} at ${c.price}¢ `, c.real ? el("a", { class: "pill open", href: solscanTx(c.sig), target: "_blank", rel: "noopener noreferrer", text: c.usd ? `$${c.usd} real` : "real money" }) : null, done ? (c.side === m.result ? " ✓ called it" : " ✗") : ""))) : el("p", { class: "muted small", text: "Nobody has called this yet." }),
        tradeBox(m, mine, locked));
    }));
  }
  /** Real money on a market, from inside the room. The trade goes through World from the person's own wallet. */
  function tradeBox(m, mine, locked) {
    if (!data.joined || locked || (mine && mine.real)) return null;
    if (allowed === false) return el("p", { class: "muted small", text: "Free calls work everywhere. Real trading follows World's country list." });
    const open = tr.open.has(m.ticker);
    const toggle = el("button", { class: "linklike small", type: "button", text: open ? "Hide real trading" : "Put real money on it", onclick: () => { if (open) tr.open.delete(m.ticker); else tr.open.add(m.ticker); drawMarkets(); } });
    if (!open) return toggle;
    const note = el("p", { class: "take-status", role: "status" });
    const sayT = (t, bad) => { note.textContent = t || ""; note.classList.toggle("bad", !!bad); };
    if (!data.me.wallet) {
      return el("div", { class: "room-trade" }, toggle, el("p", { class: "muted small", text: "Link your wallet to this room first. You sign a short message. It costs nothing and moves no money." }),
        el("button", { class: "btn", type: "button", text: "Link my wallet", onclick: async () => {
          try { await S_().connect(); const sg = await S_().signText(`clue:room-wallet:1:${id}:${data.me.key}`); await rapi(`/api/rooms/${id}/wallet`, sg); await load(); } catch (e) { sayT(mkErr(e), true); }
        } }), note);
    }
    const amt = el("input", { type: "number", min: "1", step: "1", value: String(tr.usd), "aria-label": "Amount in dollars", oninput: () => { tr.usd = Number(amt.value); } });
    const buy = (side) => el("button", { class: `call-btn ${side}`, type: "button", disabled: busy.has(m.ticker), onclick: async () => {
      busy.add(m.ticker); sayT("");
      try {
        const S = S_(), addr = await S.connect();
        if (addr !== data.me.wallet) throw new Error("This is not the wallet you linked. Switch to it.");
        await S.checkFunds(tr.pay, tr.usd);
        const r = await S.worldOrder({ market: m, isYes: side === "yes", usd: tr.usd, pay: tr.pay });
        sayT("Your trade went through. Adding it to the room…");
        await rapi(`/api/rooms/${id}/trade`, { ticker: m.ticker, side, signature: r.signature });
        sayT(""); await load();
      } catch (e) { sayT(mkErr(e), true); }
      busy.delete(m.ticker); drawMarkets();
    } }, el("b", { text: `Buy ${sideWord(m, side)}` }), el("span", { text: cents(m[side]) }));
    return el("div", { class: "room-trade" }, toggle,
      el("p", { class: "muted small", text: `Real money from your own wallet, through World. A winning share pays $1.${mine ? ` You called ${sideWord(m, mine.side)}, so it has to be the same side.` : ""}` }),
      el("label", { class: "take-field" }, el("span", { text: "Amount in dollars" }), amt), el("div", { class: "take-field" }, el("span", { text: "How you pay" }), payPicker(tr).box),
      el("div", { class: "call-btns" }, buy("yes"), buy("no")), note);
  }
  function drawBoard() {
    if (!data) return;
    const any = data.scores.some((s) => s.right || s.wrong);
    board.replaceChildren(...kids(el("h2", { text: "Scoreboard" }), data.scores.length ? el("ol", { class: "leaders" }, ...data.scores.map((s, i) => el("li", null, el("span", { class: "rk", text: String(i + 1) }), el("span", { class: "who", text: s.name }, s.ai ? el("small", { class: "pill", text: "AI" }) : null), el("span", { class: "lead-stat" }, el("b", { text: `${s.right}` }), el("small", { class: "muted", text: (s.wrong || s.right ? `right, ${s.wrong} wrong` : `${s.open} waiting`) + (s.staked ? ` · $${s.staked} in${s.wrong || s.right ? `, ${s.pnl >= 0 ? "+" : "−"}$${Math.abs(s.pnl)}` : ""}` : "") }))))) : el("p", { class: "muted", text: "Nobody yet." }),
      any ? null : el("p", { class: "muted small", text: "Points show up as the markets end." })));
  }
  function drawChat() {
    if (!data) return;
    const stick = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
    msgs.replaceChildren(...(data.messages.length ? data.messages.map((m) => el("p", { class: m.mine ? "me" : "" }, el("b", { text: m.name }), " ", m.text)) : [el("p", { class: "muted small", text: "Say the first thing." })]));
    if (stick) msgs.scrollTop = msgs.scrollHeight;
  }
  const aiBox = el("div", { class: "room-ai" });
  let aiBusy = false;
  /** AI players: add them with one tap, then they make their calls and say why in the chat. */
  function drawAi() {
    if (!data || !data.joined || !data.ai || !data.ai.available) { aiBox.replaceChildren(); return; }
    say.placeholder = data.ai.on ? "Say something, or tag @careful or @bold" : "Say something";
    if (data.ai.on) { aiBox.replaceChildren(el("p", { class: "muted small", text: data.ai.pending ? "The AI players are thinking about the open markets…" : "Careful AI and Bold AI are playing. Tag @careful, @bold or @ai in the chat to ask them anything." })); return; }
    aiBox.replaceChildren(el("button", { class: "btn", type: "button", text: "Add AI players", onclick: () => askAi(true) }), el("p", { class: "muted small", text: "Careful AI and Bold AI join the room, call every open market and say why in the chat. See if they beat your friends." }));
  }
  async function askAi(add) {
    if (aiBusy) return; aiBusy = true;
    try { await rapi(`/api/rooms/${id}/ai`, add ? { add: true } : {}); await load(); } catch (e) { flash(e.message, true); }
    aiBusy = false;
  }
  const drawAll = () => { drawHead(); drawJoin(); drawPost(); drawMarkets(); drawBoard(); drawChat(); drawAi(); drawPicker(); if (data && data.ai && data.ai.on && data.ai.pending && !data.ai.capped && !aiBusy) askAi(false); };

  async function callIt(m, side) {
    busy.add(m.ticker); flash(""); drawMarkets();
    try { await rapi(`/api/rooms/${id}/call`, { ticker: m.ticker, side }); await load(); } catch (e) { flash(e.message, true); }
    busy.delete(m.ticker); drawMarkets();
  }
  const send = async () => {
    const t = say.value.trim(); if (!t) return;
    say.value = ""; chatDraft = "";
    try { await rapi(`/api/rooms/${id}/messages`, { text: t }); await load(); } catch (e) { flash(e.message, true); say.value = t; }
  };
  say.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } });
  say.addEventListener("input", () => { chatDraft = say.value; });
  chat.append(el("h2", { text: "Chat" }), msgs, el("div", { class: "room-say" }, say, el("button", { class: "btn primary", type: "button", text: "Send", onclick: send })));

  let pickOpen = false, endingList = null;
  function drawPicker() {
    if (!data || !data.joined) { pickBox.replaceChildren(); return; }
    const toggle = el("button", { class: "btn", type: "button", text: pickOpen ? "Close" : "Add a market to this room", onclick: async () => {
      pickOpen = !pickOpen;
      if (pickOpen && !endingList) { try { endingList = (await api("/api/world/ending")).markets; } catch (e) { flash(e.message, true); } }
      drawPicker();
    } });
    const have = new Set(data.tickers);
    const opts = pickOpen && endingList ? endingList.filter((m) => !have.has(m.ticker)).slice(0, 12) : [];
    pickBox.replaceChildren(toggle, ...(pickOpen ? [el("ul", { class: "room-pick" }, ...opts.map((m) => el("li", null, el("span", { text: m.updown ? m.title : `${m.eventTitle ? m.eventTitle + ": " : ""}${m.title}` }), el("button", { class: "btn small", type: "button", text: "Add", onclick: async () => { try { await rapi(`/api/rooms/${id}/markets`, { tickers: [m.ticker] }); await load(); } catch (e) { flash(e.message, true); } } }))))] : []));
  }

  async function load() {
    try { const d = await rapi(`/api/rooms/${id}`); if (stale()) return; data = d; skew = d.now - Date.now() / 1000; drawAll(); }
    catch (e) { if (!stale() && !data) app.replaceChildren(errBox("This room is not here", e.message, () => { location.hash = "#/"; })); }
  }
  app.replaceChildren(head, joinBox, postBox, status, mkList, el("div", { class: "room-cols" }, board, chat), aiBox, pickBox);
  window.clueSolana.access().then((a) => { allowed = !!a.allowed; if (data) drawMarkets(); }).catch(() => {});
  await load();
  if (qs && qs.get("new") && data) history.replaceState(null, "", `#/r/${id}`);
  const poll = setInterval(() => { if (stale()) { clearInterval(poll); clearInterval(tick); return; } if (document.visibilityState === "visible" && !busy.size && document.activeElement !== say) load(); }, 4000);
  const tick = setInterval(() => { if (stale()) return; for (const n of mkList.querySelectorAll("[data-close]")) { const s = Number(n.dataset.close) - (Date.now() / 1000 + skew); if (!n.textContent.startsWith("Result")) n.textContent = clock(s); } }, 1000);
}

/* ---------- practice mode ---------- */
// Pretend money at real prices. It needs no wallet and works from any country. The account lives in this browser only.
const PRACTICE_KEY = "clue-practice-v1";
let memoryPractice = null;
function practiceLoad() {
  const P = window.clueSolana.practice;
  if (memoryPractice) return memoryPractice;
  try { return P.sanitize(localStorage.getItem(PRACTICE_KEY)); } catch { return P.newState(); }
}
function practiceSave(st) {
  memoryPractice = null;
  try { localStorage.setItem(PRACTICE_KEY, JSON.stringify(st)); } catch { memoryPractice = st; }   // private window: lasts until the tab closes
}

/** The Practice box on a market page. It follows the side and amount chosen in the Buy box. */
function practiceCard(m, st, open) {
  const P = window.clueSolana.practice, box = el("section", { class: "card practice-card" }), note = el("p", { class: "take-status", role: "status" });
  const say = (t, bad) => { note.textContent = t || ""; note.classList.toggle("bad", !!bad); };
  let acct = practiceLoad();
  if (m.result === "yes" || m.result === "no") { const after = P.settle(acct, { ticker: m.ticker, result: m.result }); if (after !== acct) { acct = after; practiceSave(acct); } }
  const act = (fn) => { try { acct = fn(acct); practiceSave(acct); say(""); } catch (e) { say(e.message, true); } draw(); };
  function draw() {
    const mine = ["yes", "no"].map((k) => acct.positions[P.key(m.ticker, k)]).filter(Boolean);
    box.replaceChildren(...kids(el("h2", { text: "Practice" }),
      el("p", { class: "muted small", text: `Try it with pretend money. Real prices, no wallet, works in any country. You have ${usd2(acct.cash)} of ${usd2(P.START_CASH)} left.` }),
      open ? el("button", { class: "btn", type: "button", disabled: !(st.usd >= 1), text: `Practice buy ${st.side === "yes" ? "Yes" : "No"} for $${st.usd || 0}`,
        onclick: () => act((a) => P.buy(a, { ticker: m.ticker, title: m.title, side: st.side, price: m[st.side], usd: Number(st.usd) })) }) : null,
      ...mine.map((p) => el("div", { class: "practice-pos" }, el("span", { text: `${p.side === "yes" ? "Yes" : "No"}: ${p.shares.toFixed(2)} shares, paid ${usd2(p.cost)}` }),
        open ? el("button", { class: "btn small", type: "button", text: "Sell all", onclick: () => act((a) => P.sell(a, { ticker: m.ticker, side: p.side, price: m[p.side] })) }) : null)),
      note, el("a", { class: "small", href: "#/practice", text: "See your practice portfolio" })));
  }
  draw();
  return { box, draw };
}

async function practiceView(stale) {
  const S = window.clueSolana, P = S.practice;
  app.replaceChildren(el("h1", { text: "Practice portfolio" }), el("p", { class: "loading", role: "status", text: "Loading prices…" }));
  let acct = practiceLoad();
  const tickers = [...new Set(Object.values(acct.positions).map((p) => p.ticker))];
  const got = await Promise.all(tickers.map((t) => S.worldMarket(t).catch(() => null)));
  if (stale()) return;
  const mk = {}; tickers.forEach((t, i) => { if (got[i]) mk[t] = got[i]; });
  let changed = false;
  for (const [t, m] of Object.entries(mk)) if (m.result === "yes" || m.result === "no") { acct = P.settle(acct, { ticker: t, result: m.result }); changed = true; }
  if (changed) practiceSave(acct);
  const marks = {}; for (const [t, m] of Object.entries(mk)) marks[t] = { yes: m.yes, no: m.no };
  const sum = P.summary(acct, marks), stat = (label, v, tone = "") => el("div", { class: `card pf-stat ${tone}` }, el("small", { class: "muted", text: label }), el("b", { class: "num", text: v }));
  const signedUsd = (n) => `${n >= 0 ? "+" : "−"}${usd2(Math.abs(n))}`;
  const redraw = () => practiceView(stale);
  const sellAll = (p) => { try { practiceSave(P.sell(acct, { ticker: p.ticker, side: p.side, price: mk[p.ticker][p.side] })); } catch (e) { alert(e.message); } redraw(); };
  let sure = false;
  const reset = el("button", { class: "btn small", type: "button", text: "Start over with $1,000", onclick: () => { if (!sure) { sure = true; reset.textContent = "Tap again to erase and start over"; return; } practiceSave(P.newState()); redraw(); } });
  const rows = sum.rows.map((p) => {
    const m = mk[p.ticker], live = m && m.status === "active" && m[p.side];
    return el("li", null,
      el("div", { class: "hist-main" }, el("b", { text: `${p.side === "yes" ? "Yes" : "No"} · ${p.shares.toFixed(2)} shares` }), el("span", { class: p.pnl >= 0 ? "pos" : "neg", text: signedUsd(p.pnl) })),
      el("a", { class: "hist-title", href: `#/m/${encodeURIComponent(p.ticker)}`, text: p.title }),
      el("div", { class: "hist-nums muted small" }, el("span", { text: `Paid ${usd2(p.cost)}` }), el("span", { text: `Worth ${usd2(p.worth)}` }),
        live ? el("button", { class: "btn small", type: "button", text: "Sell all", onclick: () => sellAll(p) }) : el("span", { text: "Waiting for the result" })));
  });
  const word = { buy: "Bought", sell: "Sold", payout: "Paid out", lost: "Ended worthless" };
  const hist = acct.history.map((h) => el("li", null,
    el("div", { class: "hist-main" }, el("b", { text: `${word[h.kind]} ${h.side === "yes" ? "Yes" : "No"}` }), el("span", { class: "muted small", text: new Date(h.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) })),
    el("a", { class: "hist-title", href: `#/m/${encodeURIComponent(h.ticker)}`, text: h.title }),
    el("div", { class: "hist-nums muted small" }, el("span", { text: usd2(h.usd) }), el("span", { text: `at ${Math.round(h.price * 100)}¢` }), h.pnl !== undefined ? el("span", { class: h.pnl >= 0 ? "pos" : "neg", text: signedUsd(h.pnl) }) : null)));
  app.replaceChildren(...kids(el("h1", { text: "Practice portfolio" }),
    el("p", { class: "muted", text: "Pretend money at real market prices. Nothing here uses a wallet, and nothing is bought for real. It is saved in this browser only." }),
    el("div", { class: "pf-world" }, el("div", { class: "pf-summary" }, stat("Total", usd2(sum.total), "big"), stat("Cash", usd2(sum.cash)), stat("In positions", usd2(sum.positionsValue)), stat("Since start", signedUsd(sum.profit), sum.profit > 0 ? "pos" : sum.profit < 0 ? "neg" : ""))),
    sum.rows.length ? el("section", { class: "card history-card" }, el("h2", { text: "Open positions" }), el("ul", { class: "hist-list" }, ...rows))
      : el("div", { class: "card empty" }, el("p", { class: "muted", text: "No positions yet. Open any market and tap Practice buy." }), el("a", { class: "btn primary", href: "#/markets", text: "Browse markets" })),
    acct.history.length ? el("section", { class: "card history-card" }, el("h2", { text: "History" }), el("ul", { class: "hist-list" }, ...hist)) : null,
    el("p", null, reset)));
}

/* ---------- welcome notice ---------- */
// Shown once per browser: how Clue works, where it is not available, and the risks. Accepting closes it; the footer link reopens it.
const WELCOME_KEY = "clue-welcome-v1";
function welcomeSeen() { try { return localStorage.getItem(WELCOME_KEY) === "yes"; } catch { return false; } }
function openWelcome({ force = false } = {}) {
  if (!force && welcomeSeen()) return;
  let d = document.getElementById("welcome-dialog");
  if (d) d.remove();
  d = el("dialog", { id: "welcome-dialog", "aria-labelledby": "welcome-title", tabindex: "-1" });
  const where = el("p", { class: "welcome-where", role: "status", text: "" });
  const agree = el("input", { type: "checkbox", id: "welcome-agree" });
  const go = el("button", { class: "btn primary", type: "button", text: "Accept and continue", disabled: true, onclick: () => { try { localStorage.setItem(WELCOME_KEY, "yes"); } catch { /* the notice just shows again next time */ } d.close(); d.remove(); } });
  agree.addEventListener("change", () => { go.disabled = !agree.checked; });
  d.append(
    el("h2", { id: "welcome-title", text: "Welcome to Clue" }),
    el("p", { class: "welcome-lead", text: "Call what happens next with your friends and AI. A quick read before you start." }),
    el("h3", { text: "How it works" }),
    el("ol", { class: "welcome-steps" },
      el("li", { text: "Pick a side on a market, like Bitcoin up or down in the next hour. Each side has a price in cents, and a winning share pays $1." }),
      el("li", { text: "Your call is sealed on Solana with a timestamp. Nobody can change it later, so your record stays honest." }),
      el("li", { text: "To trade with real money, sign in and add USDC. Or try Practice mode with pretend money." })),
    el("h3", { text: "Where you can trade" }),
    el("p", null, "Free calls, rooms and practice work everywhere. Real trading follows the country list of World, the market provider, so it is off in the United States and a few other places. Please don't use a VPN to get around this. ", el("a", { href: "https://docs.world.xyz/countries", target: "_blank", rel: "noopener noreferrer", text: "See the full list" }), "."),
    where,
    el("h3", { text: "Know the risks" }),
    el("ul", { class: "welcome-steps" },
      el("li", { text: "You can lose everything you put into a market. Nothing here is financial advice." }),
      el("li", { text: "Transfers on Solana cannot be undone. Check every address before you send." }),
      el("li", { text: "Clue never holds your money or your keys. Your wallet signs every order and every send." })),
    el("label", { class: "welcome-agree" }, agree, el("span", { text: "I am 18 or older, I am not in a place where trading is blocked, and I understand the risks." })),
    el("div", { class: "actions" }, go),
    el("p", { class: "muted small" }, "More in the ", el("a", { href: "#/docs/faq", text: "FAQ" }), "."));
  d.addEventListener("cancel", (e) => { if (!welcomeSeen()) e.preventDefault(); });   // Esc cannot skip it the first time
  if (force && welcomeSeen()) { d.prepend(el("button", { class: "welcome-x", type: "button", "aria-label": "Close", text: "×", onclick: () => { d.close(); d.remove(); } })); go.disabled = false; agree.checked = true; }
  document.body.append(d);
  d.showModal();
  d.focus({ preventScroll: true });   // do not drop the first link into a focus ring
  fetch("/api/world/access").then((r) => r.json()).then((a) => {
    where.textContent = a.allowed ? "" : a.reason === "unknown" ? "Free calls and practice are ready. Real trading turns on once we can confirm your country." : "Free calls and practice are ready for you. Real trading follows World's country list.";
    where.className = "welcome-where" + (where.textContent ? " bad" : "");
  }).catch(() => {});
}
document.addEventListener("click", (e) => { const a = e.target.closest && e.target.closest("[data-welcome]"); if (a) { e.preventDefault(); openWelcome({ force: true }); } });

/* ---------- boot ---------- */
(async () => {
  const share = new URLSearchParams(location.search).get("share");
  await refreshAccount();
  if (share) return sharedView(share);
  route();
  openWelcome();
})();

// A link an AI assistant made: open a duel on one market. Nothing exists until the person taps Challenge.
async function duelLink(ticker, qs) {
  app.replaceChildren(el("p", { class: "loading", role: "status", text: "Opening the duel…" }));
  try {
    const { markets } = await api("/api/world/ending");
    const m = (markets || []).find((x) => x.ticker === ticker);
    if (!m) { app.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "That market has ended" }), el("p", { class: "muted", text: "Pick another one that is still open." }), el("a", { class: "btn primary", href: "#/", text: "See markets ending soon" }))); return; }
    location.replace("#/");
    startRoomDialog({ mode: "duel", market: m, side: qs && qs.get("side") === "no" ? "no" : "yes" });
  } catch (e) { app.replaceChildren(el("div", { class: "card empty" }, el("h2", { text: "Could not open the duel" }), el("p", { class: "muted", text: e.message }), el("a", { class: "btn primary", href: "#/", text: "Back to Calls" }))); }
}

/* Cards slide in as they scroll into view. */
(() => {
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -6% 0px" });
  const SEL = ".call-row,.card,.take,.lb-row,.mk-card,.foot-in";
  const watch = (root) => root.querySelectorAll?.(SEL).forEach((n) => { if (!n.classList.contains("rv") && n.getBoundingClientRect().top > innerHeight) { n.classList.add("rv"); io.observe(n); } });
  const start = () => { watch(document); new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && (n.matches?.(SEL) ? watch(n.parentNode) : watch(n))))).observe(document.body, { childList: true, subtree: true }); };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
