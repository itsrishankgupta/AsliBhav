import { bankWire, buyInIndia, closestQuotes, gapPct, sellRoutes, viaApp } from "./money.js";
import { drawChart, peakOf, seriesFrom, shortDate } from "./chart.js";
import { checkProof, loadProofs } from "./verify.js";

const $ = (id) => document.getElementById(id);
const nf = (n, dp = 0, loc = "en-IN") =>
  new Intl.NumberFormat(loc, { minimumFractionDigits: dp, maximumFractionDigits: dp }).format(n);
const inr = (n) => "₹" + nf(Math.round(n));
const firstSentence = (t) => (t.match(/^.*?[.!?](\s|$)/)?.[0] ?? t).trim();
const pct = (r) => (r * 100).toFixed(2).replace(/0$/, "") + "%";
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

function row({ name, tag, warn, amount, how, diff }) {
  const li = el("li");
  const nm = el("div", "r-name", name);
  if (tag) nm.appendChild(el("small", warn ? "warn" : null, tag));
  li.append(nm, el("div", "r-amt", amount), el("div", "r-how", how), el("div", "r-diff", diff));
  return li;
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
    const list = sellRoutes(IN, amt).map((r) => {
      const feeTxt = r.fee.live ? `a ${pct(r.fee.rate)} fee (live from ${r.ex})` : r.ex === "Coinbase" ? `a ${pct(r.fee.rate)} fee (our guess)` : `a ${pct(r.fee.rate)} fee`;
      let how = `₹${nf(r.px, 2)} per USDC now, after ${feeTxt} and tax on the extra (estimate).`;
      if (r.notice?.blocking) how += ` ${r.ex} says rupee withdrawals to banks are down since ${shortDate(r.notice.since.slice(0, 10))}.`;
      else if (r.notice) how += ` ${r.ex}'s status page, ${shortDate((r.notice.updated ?? r.notice.since).slice(0, 10))}: "${firstSentence(r.notice.latest || r.notice.title)}"`;
      return { name: `Sell USDC on ${r.ex}`, got: r.net, how, crypto: true, blocked: !!r.notice?.blocking, noted: !!r.notice && !r.notice.blocking };
    });
    if (bank != null) list.push({ name: "Bank wire, SBI rate", got: bank, how: `SBI buys at ₹${IN.sbi.ttBuy}, before bank charges`, bank: true });
    const { size, quotes } = closestQuotes(IN.apps, amt);
    for (const q of quotes) {
      const got = viaApp(amt, q);
      if (got > 0) list.push({ name: q.name, got, how: size === amt ? `sent from a US bank, quote for $${size}` : `sent from a US bank, worked out from the $${size} quote` });
    }
    list.sort((a, b) => b.got - a.got);

    // the headline only counts a route you can cash out from today
    const best = list.find((r) => r.crypto && !r.blocked);
    const more = best && bank != null ? best.got - bank : 0;
    const usd = "$" + nf(amt, 0, "en-US");
    if (more > 1) setHeadline([`Got ${usd} in USDC? In India it's worth `, { hl: `${inr(more)} more` }, " than at the bank today, even after tax."]);
    else setHeadline([`Got ${usd}? Today the bank gives you the most.`]);
    $("lede").textContent = `Right now the best Indian price for a digital dollar is ${SELLS[0].gap.toFixed(1)}% above its real value (${SELLS[0].ex}). We compare the bank, transfer apps and Indian exchanges every hour, after fees and tax, so you know the best way before you cash out.`;
    $("hint").textContent = "How many dollars did you get?";
    $("t1l").textContent = "At the bank (SBI rate)";
    $("t1v").textContent = bank != null ? inr(bank) : "no rate today";
    $("t2l").textContent = best ? `Selling USDC on ${best.name.replace("Sell USDC on ", "")}, after tax` : "Selling USDC in India";
    $("t2v").textContent = best ? inr(best.got) : "no price";
    $("diff").textContent = more > 1 ? `${inr(more)} more` : bank != null && best ? `${inr(-more)} less` : "";
    $("listTitle").textContent = "Paid by bank or an app instead? Every way, best first";
    list.forEach((r, i) => {
      if (!showAll && i >= 4) return;
      const d = bank != null ? r.got - bank : 0;
      ol.appendChild(row({
        name: r.name,
        tag: r.blocked ? "cash-out down" : r === list.find((x) => !x.blocked) ? "most rupees" : r.noted ? "read the note" : null,
        warn: r.blocked || (r.noted && r !== list.find((x) => !x.blocked)),
        amount: inr(r.got),
        how: r.how,
        diff: r.bank ? "others are compared to this" : Math.abs(d) < 1 ? "same as the bank" : `${inr(Math.abs(d))} ${d > 0 ? "more" : "less"} than the bank`,
      }));
    });
    $("more").hidden = list.length <= 4;
    $("more").textContent = showAll ? "Show less" : `Show ${list.length - 4} more`;
    $("note2").hidden = false;
    $("note").textContent = "Rough numbers, not advice. Income tax on the payment itself is the same every way. Selling crypto adds 30% tax (plus cess) on the extra, and 1% TDS is held back (you get it back when you file). Freelancers paid in crypto can also have GST and FEMA questions. Ask a CA.";
  } else {
    // buying means paying the best seller's price right now (ask)
    const venues = usdtVenues.map((v) => ({ ...v, price: v.ask ?? v.price })).sort((a, b) => a.price - b.price);
    const best = venues[0];
    const b = buyInIndia(amt, { indiaPrice: best.price, realPrice: realUsdt });
    setHeadline([`Buying USDT with ${inr(amt)}? `, { hl: inr(b.extra) }, " of it is the extra today."]);
    $("lede").textContent = `Even the cheapest Indian exchange charges ${BUYS[0].gap.toFixed(1)}% above the real dollar rate right now. A year ago the gap was ${SERIES[0][4].toFixed(1)}%. It moves a lot, so a better day can save you real money.`;
    $("hint").textContent = "How much are you spending?";
    $("t1l").textContent = "At the real rate you'd get";
    $("t1v").textContent = `${nf(b.fair, 2)} USDT`;
    $("t2l").textContent = `On ${best.name} today you get`;
    $("t2v").textContent = `${nf(b.got, 2)} USDT`;
    $("diff").textContent = `${inr(b.extra)} extra`;
    $("listTitle").textContent = "Cheapest place to buy today";
    venues.forEach((v, i) => ol.appendChild(row({
      name: v.name,
      tag: i === 0 && venues.length > 1 ? "cheapest" : null,
      amount: `₹${nf(v.price, 2)}`,
      how: "price of 1 USDT if you buy now",
      diff: `${nf(amt / v.price, 2)} USDT for your ${inr(amt)}`,
    })));
    $("more").hidden = true;
    $("note2").hidden = true;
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
  if (current) pick(current);
}

$("amt").addEventListener("input", update);
$("more").addEventListener("click", () => { showAll = !showAll; update(); });
document.querySelectorAll("#seg button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

/* ---------- the board ---------- */

function bigNum(target, sym, val) {
  target.textContent = "";
  target.append(el("span", "cur", sym.trim()), val);
}

// coingecko marks prices far from the global price. that distance is the gap, so say why we still show it
const flagNote = (c) => {
  const v = c.venues?.[0];
  if (!v?.flagged) return null;
  return `CoinGecko marks ${v.name}'s price as an outlier because it's far from the global dollar price, which is the gap itself. We still show it because it traded $${nf(v.volumeUsd / 1e6, 1, "en-US")}M in the last day.`;
};

let current = null;
function pick(c) {
  current = c;
  document.querySelectorAll("#countries button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.id === c.id));
  const india = c.id === "in";
  const loc = india ? "en-IN" : "en-US";
  const fmt = (x) => c.sym + nf(x, c.dp, loc);
  let price, real, g, label, src;
  if (india) {
    // board follows the mode: best place to sell, or cheapest place to buy
    const q = mode === "buy" ? BUYS[0] : SELLS[0];
    price = q.px;
    real = realFor(q.coin);
    g = q.gap;
    label = mode === "buy" ? "Cheapest to buy in India" : "Best sell price in India";
    src = `${q.ex}, ${q.coin}`;
  } else {
    const v = c.venues[0];
    price = v.price;
    real = c.real;
    g = gapPct(price, real);
    label = "In " + c.name;
    src = `${v.name}, last trade`;
  }
  bigNum($("realBig"), c.sym, nf(real, c.dp, loc));
  bigNum($("localBig"), c.sym, nf(price, c.dp, loc));
  $("localLbl").textContent = label;
  $("localSrc").textContent = src;
  $("gapPill").textContent = Math.abs(g) < 0.3 ? "about the same" : `${g > 0 ? "+" : ""}${g.toFixed(1)}% ${g > 0 ? "extra" : "less"}`;
  $("perch").querySelector("use").setAttribute("href", g >= 12 ? "#tag-alarm" : "#tag");

  const box = $("boardLine");
  box.textContent = "";
  if (india) {
    const list = mode === "buy" ? BUYS : SELLS;
    box.appendChild(el("div", "vtitle", mode === "buy" ? "Every Indian price right now, if you buy" : "Every Indian price right now, if you sell"));
    for (const q of list) {
      const r = el("div", "vrow");
      r.append(el("span", null, `${q.ex}, ${q.coin}`), el("b", null, `₹${nf(q.px, 2)}`), el("span", "muted", `${q.gap > 0 ? "+" : ""}${q.gap.toFixed(1)}%`));
      box.appendChild(r);
    }
  } else {
    box.textContent = [`A digital dollar last traded at ${fmt(price)} in ${c.name}. It's really worth ${fmt(real)}.`, c.note, flagNote(c)].filter(Boolean).join(" ");
  }
  for (const id of ["stats", "chart", "monthsBox", "chartSub"]) $(id).hidden = !india;
  $("chartSoon").hidden = india;
  if (india) chart();
}

const shown = today.countries.filter((c) => c.real && c.venues.length);
for (const c of shown) {
  const b = el("button", null, c.name);
  b.type = "button";
  b.dataset.id = c.id;
  b.addEventListener("click", () => pick(c));
  $("countries").appendChild(b);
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

/* ---------- countries table ---------- */
{
  const list = shown.map((c) => ({ ...c, g: gapPct(c.venues[0].price, c.real) })).sort((a, b) => b.g - a.g);
  const max = Math.max(...list.map((c) => c.g), 1);
  const tb = document.querySelector("#ctry tbody");
  for (const c of list) {
    const tr = el("tr", c.id === "in" ? "me" : null);
    const bar = el("div", "bar");
    bar.style.width = Math.max(0, (c.g / max) * 100) + "%";
    const cell = el("td", "barcell");
    cell.appendChild(bar);
    const g = Math.abs(c.g) < 0.05 ? 0 : c.g; // no "-0.0%"
    tr.append(el("td", null, `${c.name} (${c.venues[0].name})`), el("td", "num", `${g > 0 ? "+" : ""}${g.toFixed(1)}%`), cell);
    tb.appendChild(tr);
  }
  const notes = list.map((c) => [c.note, flagNote(c)].filter(Boolean).map((t) => `${c.name}: ${t}`).join(" ")).filter(Boolean);
  $("ctryNote").textContent = notes.join(" ");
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

const start = location.hash.slice(1).split(",");
setMode(start.includes("buy") ? "buy" : "paid");
pick(shown.find((c) => start.includes(c.id)) || shown[0]);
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
