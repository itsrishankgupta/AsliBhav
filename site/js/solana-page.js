import { BUSY, QUIET, feeSource, jupTokens, median, solanaRows, summary, twoWays } from "./solana.js";
import { drawBand } from "./bandchart.js";
import { longDate } from "./chart.js";

const $ = (id) => document.getElementById(id);
const nf = (n, dp = 0) => new Intl.NumberFormat("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp }).format(n);
const inr = (n) => "₹" + nf(Math.round(n));
// bonk costs a fraction of a rupee, sol thousands. keep 4 useful digits either way
const price = (n) => "₹" + (n >= 1000 ? nf(n) : n >= 1 ? nf(n, 2) : new Intl.NumberFormat("en-IN", { maximumSignificantDigits: 4 }).format(n));
const one = (n) => nf(n, 1).replace(/\.0$/, "");
const big = (n) => (n >= 1e7 ? `₹${one(n / 1e7)} crore` : n >= 1e5 ? `₹${one(n / 1e5)} lakh` : inr(n));
// -0.04 rounds to 0.0, so show it without a sign
const signed = (p) => (Math.abs(p) < 0.05 ? "0.0%" : `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(1)}%`);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

const today = await fetch("data/today.json").then((r) => r.json());
const when = new Date(today.takenAt);
const ist = when.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });
const hoursOld = Math.floor((Date.now() - when.getTime()) / 3600_000);
$("updated").textContent = hoursOld >= 3 ? `Updated ${ist} IST, ${hoursOld} hours ago. The hourly update is late, so prices may have moved.` : `Updated ${ist} IST.`;

const ROWS = solanaRows(today.solana);
if (!ROWS.length) {
  $("headline").textContent = "No Solana token prices in this snapshot";
  $("lede").textContent = "The hourly update didn't get them this time. The rest of the site still works.";
  $("list").hidden = true;
  $("facts").hidden = true;
  throw new Error("no solana rows");
}

const S = summary(ROWS);
const sol = ROWS.find((r) => r.id === "solana");

$("kicker").textContent = `${S.count} Solana tokens you can buy with rupees`;
const h = $("headline");
h.textContent = "";
h.append("They cost ", el("em", null, `${S.median.toFixed(1)}% more`), " in India than in the rest of the world");
{
  const parts = ["That's the middle value, at the cheapest Indian exchange for each token."];
  if (sol) parts.push(`SOL itself is ${signed(sol.pct)} on ${sol.low.name}, so ${inr(sol.extra10k)} of every ₹10,000 you spend is the extra.`);
  // only say the thin ones pay more if they really do this hour
  if (S.busy.n >= 3 && S.quiet.n >= 3 && S.quiet.median - S.busy.median >= 0.5)
    parts.push(`The less a token trades in India, the more you pay: ${signed(S.quiet.median)} for quiet ones against ${signed(S.busy.median)} for busy ones.`);
  $("lede").textContent = parts.join(" ");
}

// side card: the same numbers on ₹10,000
{
  const f = $("facts");
  f.appendChild(el("h2", null, "On ₹10,000"));
  const line = (label, value, note) => {
    const r = el("div", "fact");
    r.append(el("span", null, label), el("b", null, value));
    if (note) r.appendChild(el("small", "muted", note));
    f.appendChild(r);
  };
  const extraAt = (p) => 10_000 * (1 - 1 / (1 + p / 100));
  line("Extra you pay, middle token", inr(extraAt(S.median)), `${signed(S.median)} over the world price`);
  if (S.busy.n) line(`Busy tokens (over ${big(BUSY)} a day)`, inr(extraAt(S.busy.median)), `${S.busy.n} tokens, ${signed(S.busy.median)}`);
  if (S.quiet.n) line(`Quiet tokens (under ${big(QUIET)} a day)`, inr(extraAt(S.quiet.median)), `${S.quiet.n} tokens, ${signed(S.quiet.median)}`);
  const best = Object.entries(S.lowest).sort((a, b) => b[1] - a[1]);
  if (best.length) {
    const [name, n] = best[0];
    const top = ROWS.filter((r) => r.venues.length > 1).sort((a, b) => b.saved10k - a.saved10k)[0];
    line("Lowest last trade most often", name, `${n} of the ${S.multi} tokens listed on more than one exchange`);
    if (top) line(`Biggest difference between exchanges`, inr(top.saved10k), `${top.symbol}: ${top.low.name} against ${top.high.name}`);
  }
}

const TOK = new Map(today.solana.tokens.map((t) => [t.id, t]));
const QUOTE_USD = today.solana.jupiterUsd ?? 1000;
// the box starts at the amount the hourly quote was saved for
$("swapAmt").value = String(QUOTE_USD);
// whole tokens for sol, fewer decimals the cheaper the token gets
const tokens = (n) => (n >= 1e7 ? `${nf(n / 1e7, 2)} crore` : n >= 1e5 ? `${nf(n / 1e5, 2)} lakh` : n >= 1000 ? nf(n) : n >= 1 ? nf(n, 2) : new Intl.NumberFormat("en-IN", { maximumSignificantDigits: 4 }).format(n));

function details(r) {
  const box = el("div", "tok-more");
  const t = el("table");
  const head = el("tr");
  for (const c of ["Exchange", "Last trade", "Over world", "Buy now"]) head.appendChild(el("th", c === "Exchange" ? null : "num", c));
  t.appendChild(el("thead")).appendChild(head);
  const body = t.appendChild(el("tbody"));
  for (const v of r.venues) {
    const tr = el("tr");
    tr.append(el("td", null, v.name), el("td", "num", price(v.last)), el("td", "num", signed(v.pct)), v.ask ? el("td", "num", price(v.ask)) : el("td", "num na", "not published"));
    body.appendChild(tr);
  }
  const wrap = el("div", "tablewrap");
  wrap.appendChild(t);
  box.appendChild(wrap);

  const notes = [`World price ${price(r.world)}, from Coingecko.`];
  if (r.dex?.ok) notes.push(`On Solana DEXes ${price(r.dex.inr)} (${signed(r.dex.pct)} from the world price), from Coingecko's onchain data.`);
  else if (r.dex) notes.push(`On Solana DEXes the price is ${signed(r.dex.pct)} from the world price, too far to trust, so we leave it out.`);
  else notes.push("Coingecko has no Solana DEX price for it this hour.");
  const tk = TOK.get(r.id);
  const out = jupTokens(tk);
  if (out) notes.push(`With USDC on Solana, $${QUOTE_USD} buys ${tokens(out)} ${r.symbol} through Jupiter, ${signed(((QUOTE_USD * today.solana.usdInr) / out / r.world - 1) * 100)} from the world price.`);
  else if (tk?.decimals != null) notes.push(`Jupiter found no route for $${QUOTE_USD} of USDC into ${r.symbol} this hour.`);
  notes.push(`Traded in India in the last day: ${big(r.volInr)}.`);
  if (r.venues.length > 1 && r.saved10k >= 1) notes.push(`On ₹10,000, the lowest last trade (${r.low.name}) gets you what ${inr(10_000 - r.saved10k)} gets at the highest (${r.high.name}).`);
  for (const n of notes) box.appendChild(el("p", null, n));
  const a = el("a", null, "Its Solana pools on GeckoTerminal");
  a.href = `https://www.geckoterminal.com/solana/tokens/${r.mint}`;
  a.target = "_blank";
  a.rel = "noopener";
  box.appendChild(el("p")).appendChild(a);
  return box;
}

function row(r) {
  const li = el("li");
  const d = el("details");
  const s = el("summary", "r-head");
  const nm = el("span", "r-name", r.name);
  nm.appendChild(el("small", "sym", r.symbol));
  s.append(nm, el("span", "r-amt", signed(r.pct)));
  s.appendChild(el("span", "r-diff", `Lowest on ${r.low.name}, ${price(r.low.last)}. ${inr(r.extra10k)} of ₹10,000 is the extra.`));
  s.appendChild(el("span", "r-more"));
  d.append(s, details(r));
  li.appendChild(d);
  return li;
}

function render() {
  const q = $("find").value.trim().toLowerCase();
  const by = $("sort").value;
  const list = ROWS.filter((r) => !q || r.symbol.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
  if (by === "pct") list.sort((a, b) => b.pct - a.pct);
  if (by === "name") list.sort((a, b) => a.name.localeCompare(b.name));
  const ol = $("toks");
  ol.textContent = "";
  for (const r of list) ol.appendChild(row(r));
  $("empty").hidden = list.length > 0;
}
/* ---------- already have usdc on solana? ---------- */

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SWAP = ROWS.filter((r) => TOK.get(r.id)?.decimals != null);
for (const r of SWAP) {
  const o = el("option", null, `${r.name} (${r.symbol})`);
  o.value = r.id;
  $("swapTok").appendChild(o);
}
$("swapTok").value = SWAP.some((r) => r.id === "solana") ? "solana" : SWAP[0]?.id;
const swapUsd = () => Math.min(1_000_000, Number($("swapAmt").value.replace(/[^\d.]/g, "")) || 0);

// start with the hourly quote, then ask jupiter live whenever the amount or token changes
const stored = (id) => {
  const t = TOK.get(id);
  return { id, usd: QUOTE_USD, out: jupTokens(t), impact: t.jupiter?.impactPct, route: t.jupiter?.route ?? [], live: false, at: today.takenAt, none: !t.jupiter };
};
let quote = SWAP.length ? stored($("swapTok").value) : null;
let asking = false;

async function ask() {
  const id = $("swapTok").value;
  const usd = swapUsd();
  const t = TOK.get(id);
  if (!usd || !t) return;
  asking = true;
  drawSwap();
  try {
    const res = await fetch(`https://lite-api.jup.ag/swap/v1/quote?inputMint=${USDC_MINT}&outputMint=${t.mint}&amount=${Math.round(usd * 1e6)}&slippageBps=50`);
    const q = await res.json().catch(() => ({}));
    quote = res.ok
      ? { id, usd, out: Number(q.outAmount) / 10 ** t.decimals, impact: Number(q.priceImpactPct), route: (q.routePlan ?? []).map((p) => p.swapInfo.label), live: true, at: new Date().toISOString() }
      : { id, usd, out: null, none: q.errorCode === "NO_ROUTES_FOUND", error: true, live: true, at: new Date().toISOString() };
  } catch {
    quote = { id, usd, out: null, error: true, live: true, at: new Date().toISOString() };
  }
  asking = false;
  drawSwap();
}

function drawSwap() {
  const id = $("swapTok").value;
  const usd = swapUsd();
  const r = SWAP.find((x) => x.id === id);
  if (!r) return;
  if (!usd) {
    for (const k of ["swSol", "swSolNote", "swInr", "swInrNote", "swDiff", "swNotes"]) $(k).textContent = "";
    $("swSol").textContent = "Type an amount";
    return;
  }
  const q = quote && quote.id === id && quote.usd === usd ? quote : null;
  const w = twoWays(today, r, usd, q?.out ?? null);
  const over = (got) => signed(((usd * today.solana.usdInr) / got / r.world - 1) * 100) + " from the world price";

  $("swSol").textContent = asking ? "..." : q?.out ? `${tokens(q.out)} ${r.symbol}` : q?.none ? "No route" : "No quote";
  $("swSolNote").textContent = q?.out && !asking ? over(q.out) : "";
  $("swInrLbl").textContent = w.route && w.buy ? `Sell on ${w.route.ex}, buy on ${w.buy.venue}` : "Through rupees";
  $("swInr").textContent = w.buy ? `${tokens(w.buy.got)} ${r.symbol}` : "Not possible today";
  $("swInrNote").textContent = w.buy ? over(w.buy.got) : "";
  const solWins = w.diff != null && w.diff > 0;
  $("tSol").classList.toggle("dark", solWins);
  $("tInr").classList.toggle("dark", w.diff != null && w.diff < 0);

  const d = $("swDiff");
  d.textContent = "";
  if (!asking && w.diff != null && Math.abs(w.diffInr) >= 1) {
    const more = el("b", null, `${Math.abs(w.diff) >= 1 ? tokens(Math.abs(w.diff)) : Math.abs(w.diff).toPrecision(2)} ${r.symbol} more`);
    d.append(solWins ? "Swapping on Solana gets you " : "Going through rupees gets you ", more, `, worth about ${inr(Math.abs(w.diffInr))} at the world price.`);
  } else if (!asking && q?.error && !q.none) d.textContent = "Couldn't reach Jupiter just now. Try the button again in a bit.";

  const notes = $("swNotes");
  notes.textContent = "";
  const add = (t) => notes.appendChild(el("li", null, t));
  if (q?.out) {
    const when = q.live ? "just now" : `at ${new Date(q.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })} IST`;
    const via = q.route?.length ? ` through ${[...new Set(q.route)].join(" and ")}` : "";
    add(`Solana: Jupiter's quote ${when} for $${nf(usd)}${via}, price impact ${(q.impact * 100).toFixed(2)}%. The network fee is a fraction of a rupee.${r.id === "solana" ? "" : ` If your wallet has never held ${r.symbol}, opening its token account takes a deposit of about 0.002 SOL, which you get back if you close it.`}`);
  } else if (q?.none) add(`Solana: Jupiter found no route for $${nf(usd)} of USDC into ${r.symbol}.`);
  if (w.route && w.buy) {
    const fp = (venue, f) => `${(f.rate * 100).toFixed(2)}%${feeSource(venue, f) ? `, ${feeSource(venue, f)}` : ""}`;
    add(`Rupees: sell $${nf(usd)} USDC on ${w.route.ex} at ₹${nf(w.route.px, 2)}, fee ${fp(w.route.ex, w.route.fee)}, and about ${inr(w.route.taxPaid)} tax on the gain over its real value. That leaves ${inr(w.route.net)}. Then buy ${r.symbol} on ${w.buy.venue} at its last trade, ${price(w.buy.price)}, fee ${fp(w.buy.venue, w.buy.fee)}.${w.route.ex === w.buy.venue ? "" : " Moving rupees from one exchange to the other goes through your bank."}`);
  }
  add("Tax: a swap also counts as selling your USDC under India's rules, but at the world price there's almost no gain, so almost no tax. How the 1% TDS works for a swap on a DEX isn't clear. These are estimates, not advice. Ask a CA.");
}

let wait;
const later = () => {
  clearTimeout(wait);
  // the saved hourly quote is fine until someone changes something
  if ($("swapTok").value === quote?.id && swapUsd() === QUOTE_USD && !quote.live) return drawSwap();
  drawSwap();
  wait = setTimeout(ask, 500);
};
$("swapAmt").addEventListener("input", later);
$("swapTok").addEventListener("change", () => {
  quote = swapUsd() === QUOTE_USD ? stored($("swapTok").value) : null;
  later();
});
$("swLive").addEventListener("click", ask);
if (SWAP.length) drawSwap();
else $("swap").hidden = true;

/* ---------- a year of it ---------- */

// dated from a source, shown as context on the chart. not causes
const EVENTS = [
  { from: "2026-11-09", to: "2026-12-10", short: "Coinbase INR withdrawals down", long: "Coinbase's rupee withdrawals were down from 9 Nov to 10 Dec 2026, by its own status page" },
];
const hist = await fetch("data/history-sol.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
if (hist?.rows?.length > 30) {
  const rows = hist.rows;
  const both = rows.filter((r) => r[1] != null);
  const pct = (v) => `${v.toFixed(1)}%`;
  const q = (xs, p) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)];
  const diffs = both.map((r) => r[2] - r[1]);
  const first = both.slice(0, 30);
  const lastM = both.slice(-30);
  $("yearSub").textContent = `Every day for a year: the extra on the middle Solana token (black line), the middle half of tokens (shaded) and the dollar's own extra, USDT on CoinDCX (dashed). A year ago the dollar was ${pct(median(first.map((r) => r[1])))} and the middle token ${pct(median(first.map((r) => r[2])))}. In the last 30 days they were ${pct(median(lastM.map((r) => r[1])))} and ${pct(median(lastM.map((r) => r[2])))}. On a typical day the middle token sat ${median(diffs).toFixed(1)} points above the dollar, and on 8 days out of 10 between ${q(diffs, 0.1).toFixed(1)} and ${q(diffs, 0.9).toFixed(1)}. So most of the extra Indians pay for Solana tokens is the price of the dollar itself.`;
  const peak = rows.reduce((a, r) => (r[2] > a[2] ? r : a), rows[0]);
  const ev = EVENTS.find((e) => peak[0] >= e.from && peak[0] <= e.to);
  $("yearEvent").textContent = EVENTS.map((e) => `Shaded: ${e.long}.`).join(" ") + (ev ? ` The peak, ${pct(peak[2])} on ${longDate(peak[0])}, falls inside it. That's an event on the line, not proof of a cause.` : "");
  const tb = document.querySelector("#yearMonths tbody");
  const months = {};
  for (const r of rows) (months[r[0].slice(0, 7)] ||= []).push(r);
  for (const [mo, rs] of Object.entries(months)) {
    const tr = el("tr");
    const name = new Date(mo + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
    const usd = rs.filter((r) => r[1] != null).map((r) => r[1]);
    tr.append(el("td", null, name), el("td", "num", pct(median(rs.map((r) => r[2])))), el("td", "num", usd.length ? pct(median(usd)) : "none"), el("td", "num", String(Math.max(...rs.map((r) => r[5])))));
    tb.appendChild(tr);
  }
  $("year").hidden = false;
  const draw = () => drawBand($("bandChart"), $("bandTip"), rows, EVENTS);
  draw();
  let rt;
  addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(draw, 150);
  });
}

$("find").addEventListener("input", render);
$("sort").addEventListener("change", render);
render();
