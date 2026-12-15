import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore plain js module shared with the page
import { buyChoices, buyFee, extraOn, jupTokens, odd, solanaRows, summary, tokenRow, twoWays } from "../site/js/solana.js";

const tok = (venues: { name: string; last: number; volInr?: number; ask?: number }[], extra: Record<string, unknown> = {}) => ({
  id: "x", symbol: "X", name: "X coin", mint: "m",
  world: { inr: 100, usd: 1.1 }, dexUsd: 1.1,
  venues: venues.map((v) => ({ volInr: 0, ...v })),
  ...extra,
});
// rows the test expects to exist
const row = (t: unknown) => tokenRow(t)!;

test("extra on ₹10,000 is the share above the world price", () => {
  // paying 110 for something worth 100: 100/110 of the money buys world value
  assert.equal(Math.round(extraOn(10_000, 110, 100)), 909);
  assert.equal(extraOn(10_000, 100, 100), 0);
});

test("the row uses the lowest last trade", () => {
  const r = row(tok([{ name: "WazirX", last: 114 }, { name: "KoinBX", last: 108 }, { name: "CoinDCX", last: 110 }]));
  assert.equal(r.low.name, "KoinBX");
  assert.equal(r.high.name, "WazirX");
  assert.equal(r.pct.toFixed(1), "8.0");
  // ₹10,000 at 114 buys what 10,000 * 108/114 buys at 108
  assert.equal(Math.round(r.saved10k), Math.round(10_000 * (1 - 108 / 114)));
});

test("a price far from the world price is dropped, not shown as a premium", () => {
  assert.equal(odd(160, 100), true);
  assert.equal(odd(70, 100), true);
  assert.equal(odd(112, 100), false);
  const r = row(tok([{ name: "CoinDCX", last: 300 }, { name: "KoinBX", last: 109 }]));
  assert.equal(r.venues.length, 1);
  assert.equal(r.low.name, "KoinBX");
  assert.equal(tokenRow(tok([{ name: "CoinDCX", last: 300 }])), null);
});

test("no world price, no row", () => {
  assert.equal(tokenRow(tok([{ name: "CoinDCX", last: 110 }], { world: null })), null);
});

test("dex price is only trusted near the world price", () => {
  assert.equal(row(tok([{ name: "CoinDCX", last: 110 }], { dexUsd: 1.12 })).dex!.ok, true);
  assert.equal(row(tok([{ name: "CoinDCX", last: 110 }], { dexUsd: 1.3 })).dex!.ok, false);
  assert.equal(row(tok([{ name: "CoinDCX", last: 110 }], { dexUsd: null })).dex, null);
});

test("summary splits busy and quiet tokens and counts the lowest exchange", () => {
  const rows = solanaRows({
    tokens: [
      tok([{ name: "CoinDCX", last: 110, volInr: 5_000_000 }, { name: "KoinBX", last: 108, volInr: 1_000 }]),
      tok([{ name: "CoinDCX", last: 112, volInr: 50_000 }]),
      tok([{ name: "CoinDCX", last: 114, volInr: 20_000 }]),
    ],
  });
  assert.equal(rows[0].volInr, 5_001_000);
  const s = summary(rows);
  assert.equal(s.count, 3);
  assert.equal(s.busy.n, 1);
  assert.equal(s.busy.median.toFixed(1), "8.0");
  assert.equal(s.quiet.n, 2);
  assert.equal(s.quiet.median.toFixed(1), "13.0");
  assert.deepEqual(s.lowest, { KoinBX: 1 });
});

// a small snapshot: usdc sells at ₹100 on coinbase (takes solana), real value ₹92
const snap = (koinbx: Record<string, number> = { SOL: 0.21 }) => ({
  india: {
    real: { usdc: 92, usdt: 92 },
    usdc: [{ name: "Coinbase", price: 100, bid: 100 }],
    usdt: [],
    liveFees: { WazirX: { sol: 0.005 } },
    depositNetworks: { Coinbase: { usdc: [{ id: "sol", name: "Solana" }] } },
    notices: [],
  },
  solana: { usdInr: 92, koinbxFeesPct: koinbx },
});
const solRow = () => row({
  id: "solana", symbol: "SOL", name: "Solana", mint: "m", world: { inr: 5000, usd: 54.35 }, dexUsd: null,
  venues: [{ name: "KoinBX", last: 5400, volInr: 0 }, { name: "CoinDCX", last: 5450, volInr: 0 }],
});

test("buy fees: wazirx live, koinbx plus gst, unknown koinbx left out", () => {
  assert.equal(buyFee(snap(), "WazirX", "SOL")!.rate, 0.005);
  assert.equal(+buyFee(snap(), "KoinBX", "SOL")!.rate.toFixed(6), 0.002478);
  assert.equal(buyFee(snap({}), "KoinBX", "SOL"), null);
  assert.equal(buyFee(snap(), "CoinDCX", "SOL")!.rate, 0.0059);
});

test("jupiter amounts are in the smallest unit", () => {
  assert.equal(jupTokens({ jupiter: { out: "8759100000" }, decimals: 9 }), 8.7591);
  assert.equal(jupTokens({ jupiter: null, decimals: 9 }), null);
});

test("two ways: sell usdc after fee and tax, buy where you get the most", () => {
  const w = twoWays(snap(), solRow(), 500, 9.2);
  assert.equal(w.route.ex, "Coinbase");
  // 50,000 gross, 354 fee, 31.2% tax on the 4,000 gain = 1,248
  assert.equal(Math.round(w.route.net), 48_398);
  assert.equal(w.buy!.venue, "KoinBX");
  assert.equal(w.buy!.got.toFixed(4), ((48_398 * (1 - 0.002478)) / 5400).toFixed(4));
  assert.equal(w.diff!.toFixed(4), (9.2 - w.buy!.got).toFixed(4));
  assert.equal(Math.round(w.diffInr!), Math.round(w.diff! * 5000));
});

test("two ways skips an exchange whose fee we don't know", () => {
  const w = twoWays(snap({}), solRow(), 500, 9.2);
  assert.equal(w.buy!.venue, "CoinDCX");
});

test("two ways with no jupiter route has no difference", () => {
  const w = twoWays(snap(), solRow(), 500, null);
  assert.equal(w.diff, null);
  assert.equal(w.buy!.venue, "KoinBX");
});

test("buying $1,000 of usdt: live asks, koinbx's last trade marked, cheapest after the fee", () => {
  const sn = {
    india: {
      real: { usdt: 92, usdc: 92 },
      usdt: [{ name: "CoinDCX", price: 100.5, ask: 101 }, { name: "WazirX", price: 101, ask: 101.5 }],
      usdtLastOnly: [{ name: "KoinBX", price: 100 }],
      liveFees: { WazirX: { usdt: 0.00472 } },
    },
    solana: { koinbxFeesPct: { USDT: 0.4 } },
  };
  const c = buyChoices(sn, "usdt", 1000)!;
  assert.equal(c.worldCost, 92_000);
  assert.equal(c.units, 1000);
  assert.deepEqual(c.venues.map((v: { name: string }) => v.name), ["KoinBX", "CoinDCX", "WazirX"]);
  assert.equal(c.best.isLast, true);
  assert.equal(c.venues[1].isLast, false);
  // 1,000 USDT at ₹100, plus koinbx's 0.4% fee and 18% gst on it
  assert.equal(c.best.cost.toFixed(2), (100_000 * (1 + 0.004 * 1.18)).toFixed(2));
  assert.equal(Math.round(c.best.extra), 8_000);
  // no koinbx fee published, so koinbx drops out
  sn.solana.koinbxFeesPct = {} as { USDT: number };
  assert.equal(buyChoices(sn, "usdt", 1000)!.best.name, "CoinDCX");
});

test("buying a solana token uses its row, and an unknown token gives nothing", () => {
  const sn = {
    india: { real: { usdt: 92 }, usdt: [], liveFees: {} },
    solana: {
      usdInr: 92,
      koinbxFeesPct: { SOL: 0.21 },
      tokens: [{ id: "solana", symbol: "SOL", name: "Solana", mint: "m", world: { inr: 5000, usd: 54 }, dexUsd: null,
        venues: [{ name: "CoinDCX", last: 5450, ask: 5460, volInr: 0 }, { name: "KoinBX", last: 5400, volInr: 0 }] }],
    },
  };
  const c = buyChoices(sn, "solana", 1000)!;
  assert.equal(c.symbol, "SOL");
  assert.equal(c.units, 92_000 / 5000);
  assert.equal(c.best.name, "KoinBX");
  assert.equal(c.venues.find((v: { name: string }) => v.name === "CoinDCX")!.price, 5460);
  assert.equal(buyChoices(sn, "nope", 1000), null);
});
