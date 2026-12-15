import { solanaDeposit } from "./money.js";

const today = await fetch("data/today.json").then((r) => r.json());

// wazirx and coinbase publish their deposit networks, so these cells are live
for (const [ex, id] of [["WazirX", "wzxSol"], ["Coinbase", "cbSol"]]) {
  const w = solanaDeposit(today.india, ex);
  const nets = w.nets.join(" and ");
  document.getElementById(id).textContent =
    w.status === "yes" ? "Yes" : w.status === "no" ? (nets ? `No, ${nets} only` : "No, USDC deposits are off") : "Couldn't read it this hour";
}
// the solana token list, rebuilt once a day
fetch("data/sol-tokens.json").then((r) => (r.ok ? r.json() : null)).then((u) => {
  if (!u) return;
  const day = new Date(u.builtAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
  document.getElementById("solCount").textContent = `Today's list has ${u.tokens.length} tokens (built ${day}). ${u.elsewhere.length} coins in Coingecko's Solana category trade in rupees but live on another chain, so they're left out.`;
}).catch(() => {});

const tb = document.querySelector("#sources tbody");
const when = new Date(today.takenAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
document.getElementById("srcSub").textContent = `${today.sources.length} sources fetched ${when} IST. API keys are sent in headers, so they never appear in these URLs.`;
for (const s of today.sources) {
  const tr = document.createElement("tr");
  const what = document.createElement("td");
  const a = document.createElement("a");
  a.href = s.url;
  a.textContent = s.what;
  a.target = "_blank";
  a.rel = "noopener";
  what.appendChild(a);
  const at = document.createElement("td");
  at.textContent = s.at.slice(11, 19);
  const h = document.createElement("td");
  const c = document.createElement("code");
  c.textContent = s.sha256.slice(0, 16) + "...";
  c.title = s.sha256;
  h.appendChild(c);
  tr.append(what, at, h);
  tb.appendChild(tr);
}
