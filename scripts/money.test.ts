import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore plain js module shared with the page
import { buyInIndia, closestQuotes, gapPct, sellInIndia, viaApp } from "../site/js/money.js";

test("gap is local over real, in percent", () => {
  assert.equal(+gapPct(101.1, 92.66).toFixed(2), 9.11);
  assert.equal(gapPct(100, 100), 0);
});

test("selling: tax only on the extra, fee not deductible", () => {
  // the worked example from our notes: $1000 at ₹102, received when it was worth ₹92.5
  const s = sellInIndia(1000, { indiaPrice: 102, realPrice: 92.5 });
  assert.equal(Math.round(s.gross), 102000);
  assert.equal(Math.round(s.feePaid), 602);
  assert.equal(Math.round(s.taxPaid), 2964);
  assert.equal(Math.round(s.net), 98434);
  assert.equal(Math.round(s.tds), 1020);
});

test("selling below real value means no tax", () => {
  const s = sellInIndia(100, { indiaPrice: 90, realPrice: 92 });
  assert.equal(s.taxPaid, 0);
});

test("transfer app: fee comes off the dollars first", () => {
  assert.equal(viaApp(500, { rate: 92, fee: 5 }), 495 * 92);
  assert.equal(viaApp(3, { rate: 92, fee: 5 }), 0);
});

test("closest quote list wins", () => {
  const q = { 100: ["a"], 500: ["b"], 1000: ["c"] };
  assert.equal(closestQuotes(q, 450).size, 500);
  assert.equal(closestQuotes(q, 900).size, 1000);
});

test("buying: the extra is what you paid above real value", () => {
  const b = buyInIndia(100000, { indiaPrice: 100.92, realPrice: 92.66 });
  assert.equal(Math.round(b.extra), Math.round(100000 - (100000 / 100.92) * 92.66));
});

test("routes: live fee wins, and an exchange with a cash-out outage isn't the best", async () => {
  // @ts-ignore plain js module
  const { bestSell, sellRoutes } = await import("../site/js/money.js");
  const india = {
    real: { usdt: 92.72, usdc: 92.73 },
    usdc: [{ name: "Coinbase", bid: 102.05 }, { name: "WazirX", bid: 100.99 }, { name: "CoinDCX", bid: 100.5 }],
    liveFees: { WazirX: { usdc: 0.00472 } },
    notices: [{ venue: "Coinbase", title: "Bank Payments Unavailable", since: "2026-11-09T00:00:00Z", blocking: true }],
  };
  const all = sellRoutes(india, 500);
  assert.equal(all[0].ex, "Coinbase");
  assert.ok(all[0].notice);
  assert.deepEqual(all.find((r: { ex: string }) => r.ex === "WazirX")?.fee, { rate: 0.00472, live: true });
  assert.equal(bestSell(india, 500).ex, "WazirX");
});

test("routes: a notice that isn't an outage (slow withdrawals) doesn't hide the best price", async () => {
  // @ts-ignore plain js module
  const { bestSell } = await import("../site/js/money.js");
  const india = {
    real: { usdt: 92.5, usdc: 92.5 },
    usdc: [{ name: "Coinbase", bid: 103.67 }, { name: "CoinDCX", bid: 101 }],
    notices: [{ venue: "Coinbase", title: "INR withdrawals are now available", since: "2026-11-09T03:07:00Z", blocking: false }],
  };
  assert.equal(bestSell(india, 500).ex, "Coinbase");
});
