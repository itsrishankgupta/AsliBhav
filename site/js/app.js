import { bankWire, buyInIndia, closestQuotes, gapPct, headlineSell, sellRoutes, solanaDeposit, viaApp } from "./money.js";
import { drawChart, peakOf, seriesFrom, shortDate } from "./chart.js";
import { checkProof, loadProofs } from "./verify.js";

const $ = (id) => document.getElementById(id);
const nf = (n, dp = 0, loc = "en-IN") =>
  new Intl.NumberFormat(loc, { minimumFractionDigits: dp, maximumFractionDigits: dp }).format(n);
const inr = (n) => "₹" + nf(Math.round(n));
const firstSentence = (t) => (t.match(/^.*?[.!?](\s|$)/)?.[0] ?? t).trim();
const pct = (r) => (r * 100).toFixed(2).replace(/0$/, "") + "%";
const and = (xs) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs.at(-1) : xs[0] ?? "");
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

const [today, hist, alerts] = await Promise.all([
  fetch("data/today.json").then((r) => r.json()),
  fetch("data/history-in.json").then((r) => r.json()),
  // alerts.json only shows up once the telegram channel is live
  fetch("data/alerts.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
]);

const IN = today.india;
const realUsdt = IN.real.usdt;
const realUsdc = IN.real.usdc ?? realUsdt;
const usdtVenues = IN.usdt.filter((v) => typeof v.price === "number");
const mainVenue = usdtVenues[0];
const GAP = gapPct(mainVenue.price, realUsdt); // coindcx usdt, same source as the 1-year chart

// for "what do i get" we use live sell (bid) and buy (ask) prices on every indian exchange
const realFor = (coin) => (coin === "USDC" ? realUsdc : realUsdt);
const quotes = (side) =>
  [...IN.usdc.map((v) => ({ ex: v.name, coin: "USDC", px: v[side] ?? v.price })), ...IN.usdt.map((v) => ({ ex: v.name, coin: "USDT", px: v[side] ?? v.price }))]
    .filter((q) => typeof q.px === "number" && q.px > 0)
    .map((q) => ({ ...q, gap: gapPct(q.px, realFor(q.coin)) }));
const SELLS = quotes("bid").sort((a, b) => b.px - a.px);
const BUYS = quotes("ask").sort((a, b) => a.px - b.px);

const SERIES = seriesFrom(hist, today);

const when = new Date(today.takenAt);
const ist = when.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });
const hoursOld = Math.floor((Date.now() - when.getTime()) / 3600_000);
// the hourly job can run late. say so instead of pretending these are live
$("updated").textContent = hoursOld >= 3
  ? `Updated ${ist} IST, ${hoursOld} hours ago. The hourly update is late, so prices may have moved.`
  : `Updated ${ist} IST. Live prices from CoinGecko.`;

/* ---------- your money ---------- */

let mode = "paid";
let showAll = false;
const amounts = { paid: "500", buy: "1,00,000" };

function setHeadline(parts) {
  const h = $("headline");
  h.textContent = "";
  for (const p of parts) {
    if (typeof p === "string") h.append(p);
    else h.appendChild(el("em", null, p.hl));
  }
}

// one row in the "every way" list. details open on tap
function row({ name, tags = [], amount, bar = null, diff, how }) {
  const li = el("li");
  const box = el(how ? "details" : "div");
  const top = el(how ? "summary" : "div", "r-head");
  const nm = el("span", "r-name", name);
  for (const t of tags) nm.appendChild(el("small", t.warn ? "warn" : null, t.text));
  top.append(nm, el("span", "r-amt", amount));
  if (bar != null) {
    const b = el("span", "r-bar");
    const fill = el("i");
    fill.style.width = Math.max(2, bar * 100).toFixed(1) + "%";
    b.appendChild(fill);
    top.appendChild(b);
  }
  top.appendChild(el("span", "r-diff", diff));
  if (how) top.appendChild(el("span", "r-more"));
  box.appendChild(top);
  if (how) box.appendChild(el("p", "r-how", how));
  li.appendChild(box);
  return li;
}

// what each exchange says about taking usdc sent on solana
function depositLine(r) {
  const s = r.solana;
  if (s.status === "quiet") return "";
  if (s.status === "yes") return "Takes USDC sent on Solana.";
  if (s.status === "no") return s.nets.length ? `Takes USDC on ${and(s.nets)} only, not Solana (from ${r.ex}'s API).` : `Isn't taking USDC deposits right now (from ${r.ex}'s API).`;
  return "Doesn't publish which networks it takes USDC on. Check its deposit screen for Solana.";
}

const RANK = { yes: 0, unknown: 1, no: 2 };
function beforeYouSend() {
  const box = $("send");
  box.textContent = "";
  const all = IN.usdc
    .map((v) => ({ ex: v.name, ...solanaDeposit(IN, v.name) }))
    .filter((x) => x.status !== "quiet")
    .sort((a, b) => RANK[a.status] - RANK[b.status]);
  if (!all.length) return;
  box.appendChild(el("b", null, "Before you send USDC from a Solana wallet"));
  const ul = el("ul");
  for (const x of all) {
    const li = el("li");
    const txt = x.status === "yes" ? "Takes it on Solana" : x.status === "no" ? (x.nets.length ? `${and(x.nets)} only` : "Deposits off") : "Check its deposit screen";
    li.append(el("span", null, x.ex), el("span", x.status === "yes" ? "ok" : null, txt));
    ul.appendChild(li);
  }
  box.append(ul, el("p", null, "Send only on a network the deposit screen lists. The wrong network can lose the money."));
}
beforeYouSend();

function head(kicker, parts, lede) {
  $("kicker").textContent = kicker;
  setHeadline(parts);
  $("lede").textContent = lede;
}

function update() {
  const inp = $("amt");
  const digits = inp.value.replace(/[^0-9]/g, "").slice(0, 9);
  const amt = +digits || 0;
  inp.value = digits ? nf(amt, 0, mode === "paid" ? "en-US" : "en-IN") : "";
  inp.style.width = Math.max(1, inp.value.length - 0.25 * (inp.value.match(/,/g) || []).length) + 0.15 + "ch";
  amounts[mode] = inp.value;
  const ol = $("routes");
  ol.textContent = "";

  if (mode === "paid") {
    const bank = IN.sbi ? bankWire(amt, IN.sbi.ttBuy) : null;
    // selling means taking the best buyer's price right now (bid), not the last trade
    const routes = sellRoutes(IN, amt);
    const list = routes.map((r) => {
      const feeTxt = r.fee.live ? `a ${pct(r.fee.rate)} fee (live from ${r.ex})` : r.ex === "Coinbase" ? `a ${pct(r.fee.rate)} fee (our guess)` : `a ${pct(r.fee.rate)} fee`;
      let how = `₹${nf(r.px, 2)} per USDC now, after ${feeTxt} and tax on the extra (estimate).`;
      if (r.notice?.blocking) how += ` ${r.ex} says rupee withdrawals to banks are down since ${shortDate(r.notice.since.slice(0, 10))}.`;
      else if (r.notice) how += ` ${r.ex}'s status page, ${shortDate((r.notice.updated ?? r.notice.since).slice(0, 10))}: "${firstSentence(r.notice.latest || r.notice.title)}"`;
      const dl = depositLine(r);
      if (dl) how += " " + dl;
      return { name: `Sell on ${r.ex}`, got: r.net, how, blocked: !!r.notice?.blocking, noted: !!r.notice && !r.notice.blocking, noSolana: r.solana.status === "no" };
    });
    if (bank != null) list.push({ name: "SBI bank wire", got: bank, how: `SBI buys at ₹${IN.sbi.ttBuy}, before bank charges.`, bank: true });
    const { size, quotes } = closestQuotes(IN.apps, amt);
    for (const q of quotes) {
      const got = viaApp(amt, q);
      if (got > 0) list.push({ name: q.name, got, how: size === amt ? `Sent from a US bank. Quote for $${size}.` : `Sent from a US bank. Worked out from the $${size} quote.` });
    }
    list.sort((a, b) => b.got - a.got);

    // the headline only names a route that pays out today and may take usdc on solana
    const best = headlineSell(routes);
    const more = best && bank != null ? best.net - bank : 0;
    const usd = "$" + nf(amt, 0, "en-US");
    const slow = best?.notice && !best.notice.blocking ? ` ${best.ex} has an open notice about rupee withdrawals, see below.` : "";
    if (!amt) {
      head("Type the dollars you got below", ["Your dollars in rupees"], "");
    } else if (best && bank == null) {
      head(`Your ${usd} in USDC, sold on ${best.ex} today`, [{ hl: inr(best.net) }], `After fees and tax. No SBI rate today to compare with.${slow}`);
    } else if (best && more > 1) {
      const on = best.solana.status === "yes" ? " on Solana" : "";
      const where = best.solana.status === "unknown" ? "sold in India" : `sold on ${best.ex}`;
      const check = best.solana.status === "unknown" ? ` That's on ${best.ex}. Check its deposit screen for Solana before you send.` : "";
      head(`Your ${usd} in USDC${on}, ${where} today`, [{ hl: `${inr(more)} more` }, " than the bank"], `After fees and tax.${check}${slow}`);
    } else if (best) {
      head(`Your ${usd} in USDC today`, ["The bank pays more today"], `Selling on ${best.ex} gets ${inr(-more)} less, after fees and tax.`);
    } else {
      head(`Your ${usd} in USDC today`, ["No exchange route today"], "None of the exchanges we track can take USDC on Solana and pay out right now. The bank and the apps are below.");
    }
    $("hint").textContent = "How many dollars did you get?";
    $("t1l").textContent = "At the bank (SBI rate)";
    $("t1v").textContent = bank != null ? inr(bank) : "no rate today";
    $("t2l").textContent = best ? `Sold on ${best.ex}, after tax` : "Sold in India";
    $("t2v").textContent = best ? inr(best.net) : "no route today";
    $("diff").textContent = more > 1 ? `+${inr(more)}` : "";
    $("listTitle").textContent = "Every way to get rupees, best first";
    const top = list.find((x) => !x.blocked);
    const maxExtra = bank != null ? Math.max(0, ...list.map((r) => r.got - bank)) : 0;
    list.forEach((r, i) => {
      if (!showAll && i >= 4) return;
      const d = bank != null ? r.got - bank : 0;
      const tags = [];
      if (r.blocked) tags.push({ text: "cash-out down", warn: true });
      else if (r === top) tags.push({ text: "most rupees" });
      if (r.noSolana) tags.push({ text: "no Solana", warn: true });
      if (r.noted) tags.push({ text: "see note", warn: true });
      ol.appendChild(row({
        name: r.name,
        tags,
        amount: inr(r.got),
        bar: !r.bank && d > 0 && maxExtra > 0 ? d / maxExtra : null,
        diff: r.bank ? "The others are compared to this" : Math.abs(d) < 1 ? "Same as the bank" : d > 0 ? `+${inr(d)} vs the bank` : `${inr(-d)} less than the bank`,
        how: r.how,
      }));
    });
    $("more").hidden = list.length <= 4;
    $("more").textContent = showAll ? "Show less" : `Show ${list.length - 4} more`;
    $("send").hidden = false;
    $("note").textContent = "Estimates, not advice. Tax is 30% plus cess on the profit only, and the 1% TDS counts toward your tax when you file. Income tax on the payment isn't included. ";
    const a = el("a", null, "How we count tax");
    a.href = "method.html#tax";
    $("note").appendChild(a);
  } else {
    // buying means paying the best seller's price right now (ask)
    const venues = usdtVenues.map((v) => ({ ...v, price: v.ask ?? v.price })).sort((a, b) => a.price - b.price);
    const best = venues[0];
    const b = buyInIndia(amt, { indiaPrice: best.price, realPrice: realUsdt });
    if (!amt) head("Type what you're spending below", ["Your rupees in USDT"], "");
    else head(`Spending ${inr(amt)} on USDT today`, [{ hl: inr(b.extra) }, " of it is the extra"], `Even the cheapest exchange, ${best.name}, charges ${gapPct(best.price, realUsdt).toFixed(1)}% above the real rate. A year ago the gap was ${SERIES[0][4].toFixed(1)}%.`);
    $("hint").textContent = "How much are you spending?";
    $("t1l").textContent = "At the real rate you'd get";
    const usdt = (box, n) => {
      box.textContent = "";
      box.append(nf(n, 2), el("small", "unit", " USDT"));
    };
    usdt($("t1v"), b.fair);
    $("t2l").textContent = `On ${best.name} today you get`;
    usdt($("t2v"), b.got);
    $("diff").textContent = amt ? `${inr(b.extra)} extra` : "";
    $("listTitle").textContent = "Cheapest place to buy today";
    venues.forEach((v, i) => ol.appendChild(row({
      name: v.name,
      tags: i === 0 && venues.length > 1 ? [{ text: "cheapest" }] : [],
      amount: `₹${nf(v.price, 2)}`,
      diff: `per USDT now, so ${inr(amt)} gets ${nf(amt / v.price, 2)} USDT`,
    })));
    $("more").hidden = true;
    $("send").hidden = true;
    $("note").textContent = "Before exchange fees and 1% TDS. Prices are what sellers ask on each exchange at the time shown. Not advice.";
  }
}

function setMode(m) {
  mode = m;
  showAll = false;
  document.querySelectorAll("#seg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === m));
  $("amt").value = amounts[m];
  $("amtCur").textContent = m === "paid" ? "$" : "₹";
  $("alertText").textContent = m === "paid"
    ? "Our Telegram channel posts when the India gap goes above 10%, 12% or 15%, plus a short note every morning at 9. Cash out on a good day. No sign-up."
    : "Our Telegram channel posts when the India gap drops back below 15%, 12% or 10%, plus a short note every morning at 9. Buy on a cheaper day. No sign-up.";
  update();
  board();
}

$("amt").addEventListener("input", update);
$("more").addEventListener("click", () => { showAll = !showAll; update(); });
document.querySelectorAll("#seg button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

/* ---------- the board ---------- */

function bigNum(target, sym, val) {
  target.textContent = "";
  target.append(el("span", "cur", sym.trim()), val);
}

function board() {
  // board follows the mode: best place to sell, or cheapest place to buy
  const q = mode === "buy" ? BUYS[0] : SELLS[0];
  bigNum($("realBig"), "₹", nf(realFor(q.coin), 2));
  bigNum($("localBig"), "₹", nf(q.px, 2));
  $("localLbl").textContent = mode === "buy" ? "Cheapest to buy in India" : "Best sell price in India";
  $("localSrc").textContent = `${q.ex}, ${q.coin}`;
  $("gapPill").textContent = Math.abs(q.gap) < 0.3 ? "about the same" : `${q.gap > 0 ? "+" : ""}${q.gap.toFixed(1)}% ${q.gap > 0 ? "extra" : "less"}`;
  $("perch").querySelector("use").setAttribute("href", q.gap >= 12 ? "#tag-alarm" : "#tag");

  const box = $("boardLine");
  box.textContent = "";
  box.appendChild(el("div", "vtitle", mode === "buy" ? "Every Indian price right now, if you buy" : "Every Indian price right now, if you sell"));
  for (const x of mode === "buy" ? BUYS : SELLS) {
    const r = el("div", "vrow");
    r.append(el("span", null, `${x.ex}, ${x.coin}`), el("b", null, `₹${nf(x.px, 2)}`), el("span", "muted", `${x.gap > 0 ? "+" : ""}${x.gap.toFixed(1)}%`));
    box.appendChild(r);
  }
}

// coingecko marks prices far from the global price. that distance is the gap, so say why we still use it
if (mainVenue.flagged) {
  $("flagNote").hidden = false;
  $("flagNote").textContent = `CoinGecko marks ${mainVenue.name}'s price as an outlier because it's far from the global dollar price, which is the gap itself. We still use it because it traded $${nf(mainVenue.volumeUsd / 1e6, 1, "en-US")}M in the last day.`;
}

{
  const last30 = SERIES.slice(-30).reduce((s, r) => s + r[4], 0) / Math.min(30, SERIES.length);
  const peak = peakOf(SERIES);
  $("sToday").textContent = GAP.toFixed(1) + "%";
  $("s30").textContent = last30.toFixed(1) + "%";
  $("sYear").textContent = SERIES[0][4].toFixed(1) + "%";
  const scale = Math.max(16, Math.ceil(peak[4] + 1));
  $("trackFill").style.width = Math.max(0, (GAP / scale) * 100) + "%";
  $("trackPeak").style.left = (peak[4] / scale) * 100 + "%";
  $("peakNote").textContent = `peak ${peak[4].toFixed(1)}% on ${shortDate(peak[0])}`;
}

$("share").addEventListener("click", async () => {
  const b = SELLS[0];
  const text = `A digital dollar sells for ₹${nf(b.px, 2)} in India right now (${b.ex}). It's really worth ₹${nf(realFor(b.coin), 2)}. That's ${b.gap.toFixed(1)}% extra.`;
  try {
    if (navigator.share) await navigator.share({ title: "Dollar Ka Daam", text, url: location.href });
    else {
      await navigator.clipboard.writeText(`${text} ${location.href}`);
      $("share").textContent = "Copied, paste it anywhere";
    }
  } catch { /* closed the share sheet, fine */ }
});

/* ---------- chart ---------- */

const chart = () => drawChart($("chart"), $("tip"), SERIES);

{
  const byMonth = {};
  for (const r of SERIES) (byMonth[r[0].slice(0, 7)] ||= []).push(r[4]);
  const tb = document.querySelector("#months tbody");
  for (const k of Object.keys(byMonth)) {
    const v = byMonth[k];
    const tr = el("tr");
    const name = new Date(k + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
    tr.append(el("td", null, name), el("td", "num", (v.reduce((s, z) => s + z, 0) / v.length).toFixed(1) + "%"));
    tb.appendChild(tr);
  }
}

/* ---------- alerts ---------- */

if (alerts?.channel) {
  $("alertCard").hidden = false;
  $("alertBtn").href = "https://t.me/" + alerts.channel.replace(/^@/, "");
  const last = alerts.posts?.at(-1);
  if (last) {
    const t = new Date(last.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });
    $("alertLast").textContent = `Last post ${t} IST: "${last.text.split("\n")[0]}"`;
  }
}

/* ---------- proof ---------- */

$("proofLine").append(" Latest snapshot fingerprint: ", el("code", null, today.sha256.slice(0, 16) + "..."));

setMode(location.hash === "#buy" ? "buy" : "paid");
chart();
let resizeT;
addEventListener("resize", () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(chart, 120);
});

/* ---------- check the proof, all in the browser ---------- */

$("verifyBtn").addEventListener("click", async () => {
  const btn = $("verifyBtn");
  $("checks").textContent = "";
  btn.textContent = "Checking...";
  try {
    const proof = (await loadProofs()).at(-1);
    if (!proof) throw new Error("No proof on Solana yet. The first one goes out after our first full day of data.");
    const all = await checkProof(proof, $("checks"));
    btn.textContent = all ? "All checks pass. Check again" : "Something doesn't match. Check again";
  } catch (e) {
    btn.textContent = "Check the latest proof yourself";
    $("checks").appendChild(el("li", null, e.message));
  }
});
