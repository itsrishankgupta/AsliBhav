// the maths for the solana tokens page. the page, the home page and the tests all use this file
import { FEES, headlineSell, sellRoutes } from "./money.js";

// how much of the rupees you pay is the extra over the world price
export const extraOn = (amount, price, world) => amount * (1 - world / price);

// a last trade this far from the world price is a different coin or a dead market, not a premium
export const odd = (price, world) => price / world < 0.8 || price / world > 1.5;

// the solana dex price is only shown when it's near the world price. a fake or thin pool can drag it off
export const DEX_LIMIT = 5;

export function tokenRow(t) {
  if (!t.world?.inr) return null;
  const venues = t.venues
    .filter((v) => v.last > 0 && !odd(v.last, t.world.inr))
    .map((v) => ({ ...v, pct: (v.last / t.world.inr - 1) * 100 }))
    .sort((a, b) => a.last - b.last);
  if (!venues.length) return null;
  const low = venues[0];
  const high = venues[venues.length - 1];
  const dexPct = t.dexUsd && t.world.usd ? (t.dexUsd / t.world.usd - 1) * 100 : null;
  return {
    id: t.id, symbol: t.symbol, name: t.name, mint: t.mint,
    world: t.world.inr,
    venues, low, high,
    pct: low.pct,
    extra10k: extraOn(10_000, low.last, t.world.inr),
    // ₹10,000 spent at the highest last trade buys what ₹X less would buy at the lowest
    saved10k: venues.length > 1 ? 10_000 * (1 - low.last / high.last) : 0,
    volInr: venues.reduce((s, v) => s + (v.volInr || 0), 0),
    dex: dexPct == null ? null : { pct: dexPct, inr: t.dexUsd * (t.world.inr / t.world.usd), ok: Math.abs(dexPct) <= DEX_LIMIT },
  };
}

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (!n) return null;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};

// busy = over ₹10 lakh traded in india in a day, quiet = under ₹1 lakh
export const BUSY = 1_000_000;
export const QUIET = 100_000;

export function summary(rows) {
  const busy = rows.filter((r) => r.volInr >= BUSY);
  const quiet = rows.filter((r) => r.volInr < QUIET);
  // which exchange had the lowest last trade, counting only tokens listed on more than one
  const lowest = {};
  for (const r of rows) if (r.venues.length > 1) lowest[r.low.name] = (lowest[r.low.name] ?? 0) + 1;
  return {
    count: rows.length,
    median: median(rows.map((r) => r.pct)),
    busy: { n: busy.length, median: median(busy.map((r) => r.pct)) },
    quiet: { n: quiet.length, median: median(quiet.map((r) => r.pct)) },
    multi: rows.filter((r) => r.venues.length > 1).length,
    lowest,
  };
}

export const solanaRows = (solana) =>
  (solana?.tokens ?? []).map(tokenRow).filter(Boolean).sort((a, b) => b.volInr - a.volInr);

/* ---------- already have usdc on solana? ---------- */

// what an exchange charges to buy this token. wazirx's comes live with tax, koinbx publishes
// its fee before 18% gst. no fee we can stand behind = leave the exchange out
export function buyFee(snap, venue, symbol) {
  if (venue === "WazirX") {
    const f = snap.india?.liveFees?.WazirX?.[symbol.toLowerCase()];
    return typeof f === "number" ? { rate: f, live: true } : { rate: FEES.WazirX, live: false };
  }
  if (venue === "KoinBX") {
    const p = snap.solana?.koinbxFeesPct?.[symbol];
    return typeof p === "number" ? { rate: (p / 100) * 1.18, live: true } : null;
  }
  return FEES[venue] != null ? { rate: FEES[venue], live: false } : null;
}

// where a fee number comes from, in a few words for the page
export const feeSource = (venue, fee) => (fee.live ? "" : venue === "CoinDCX" ? "from its fees page" : "our estimate");

// jupiter gives the amount in the token's smallest unit
export const jupTokens = (t) => (t?.jupiter && t.decimals != null ? Number(t.jupiter.out) / 10 ** t.decimals : null);

// $usd of usdc into this token, two ways. onSol = tokens from a jupiter quote for that amount.
// rupees: sell the usdc where the home page would (fee + tax on the gain), then buy the token
// on the exchange that gives the most after its fee
export function twoWays(snap, row, usd, onSol) {
  const route = headlineSell(sellRoutes(snap.india, usd));
  let buy = null;
  if (route) {
    for (const v of row.venues) {
      const fee = buyFee(snap, v.name, row.symbol);
      if (!fee) continue;
      const got = (route.net * (1 - fee.rate)) / v.last;
      if (!buy || got > buy.got) buy = { venue: v.name, price: v.last, fee, got };
    }
  }
  const diff = onSol != null && buy ? onSol - buy.got : null;
  return {
    usd, onSol, route, buy, diff,
    // what the difference is worth at the world price
    diffInr: diff == null ? null : diff * row.world,
    solOverWorld: onSol ? ((usd * (snap.solana?.usdInr ?? 0)) / onSol / row.world - 1) * 100 : null,
  };
}

/* ---------- buying with rupees ---------- */

// what $usd of this coin (at its world price) costs in rupees on each exchange, after the fee,
// cheapest first. the live ask where the exchange publishes one, otherwise its last trade (marked).
// an exchange whose fee we can't stand behind is left out
export function buyChoices(snap, pick, usd) {
  // rupees per dollar: coingecko's usdc price in rupees, the same rate the solana board uses
  const fx = snap.solana?.usdInr ?? snap.india.real.usdc ?? snap.india.real.usdt;
  let world;
  let symbol;
  let name;
  let venues;
  if (pick === "usdt") {
    world = snap.india.real.usdt;
    symbol = "USDT";
    name = "USDT";
    venues = [
      ...snap.india.usdt.map((v) => ({ name: v.name, ask: v.ask ?? null, last: v.price })),
      ...(snap.india.usdtLastOnly ?? []).map((v) => ({ name: v.name, ask: null, last: v.price })),
    ];
  } else {
    const t = snap.solana?.tokens?.find((x) => x.id === pick);
    const r = t ? tokenRow(t) : null;
    if (!r) return null;
    world = r.world;
    symbol = r.symbol;
    name = r.name;
    venues = r.venues.map((v) => ({ name: v.name, ask: v.ask ?? null, last: v.last }));
  }
  const worldCost = usd * fx;
  const units = worldCost / world;
  const out = [];
  for (const v of venues) {
    const price = v.ask ?? v.last;
    if (!(price > 0) || odd(price, world)) continue;
    const fee = buyFee(snap, v.name, symbol);
    if (!fee) continue;
    out.push({
      name: v.name, price, isLast: v.ask == null, fee,
      // the coins themselves, then the fee on top
      cost: units * price * (1 + fee.rate),
      feePaid: units * price * fee.rate,
      // the extra is the price over the world price. the fee isn't part of it
      extra: units * (price - world),
      pct: (price / world - 1) * 100,
    });
  }
  out.sort((a, b) => a.cost - b.cost);
  return out.length ? { pick, symbol, name, world, worldCost, units, venues: out, best: out[0] } : null;
}
