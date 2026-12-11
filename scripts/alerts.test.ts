import { test } from "node:test";
import assert from "node:assert/strict";
import { bandFor, emptyState, istParts, plan } from "./lib/alerts.ts";

const at = (iso: string) => new Date(iso);
// a cut-down today.json with real-looking numbers from 10 dec
const today = (coindcx: number, takenAt = "2026-12-11T04:07:00Z") => ({
  takenAt,
  india: {
    real: { usdt: 92.72, usdc: 92.73 },
    usdt: [{ name: "CoinDCX", price: coindcx, ask: coindcx + 0.1 }, { name: "WazirX", price: 101.2, ask: 101.4 }],
    usdc: [{ name: "Coinbase", price: 102.38, bid: 102.05 }],
    sbi: { ttBuy: 92.35 },
  },
});
const hist = { rows: [["2026-12-09", 101.5, null, 92.7, 9.5], ["2026-12-10", 101.6, null, 92.7, 9.6]] as [string, number, number | null, number, number][] };

test("bands: crossing up is immediate, going down needs a bit of room", () => {
  assert.equal(bandFor(9.9, 0), 0);
  assert.equal(bandFor(10.0, 0), 1);
  assert.equal(bandFor(9.8, 1), 1); // still within 0.4 of 10
  assert.equal(bandFor(9.5, 1), 0);
  assert.equal(bandFor(15.2, 1), 3);
  assert.equal(bandFor(11.7, 3), 2); // still within 0.4 of 12
  assert.equal(bandFor(11.5, 3), 1);
});

test("first run stays quiet, then a crossing gets one post", () => {
  // 101.8 / 92.72 = 9.8%
  const morningDone = { ...emptyState(), dailyFor: "2026-12-11" };
  const first = plan(today(101.8), hist, morningDone, at("2026-12-11T04:10:00Z"));
  assert.equal(first.posts.length, 0);
  assert.equal(first.state.band, 0);
  // 102.2 / 92.72 = 10.2%
  const up = plan(today(102.2), hist, first.state, at("2026-12-11T04:10:00Z"));
  assert.equal(up.posts.length, 1);
  assert.equal(up.posts[0].kind, "up");
  assert.match(up.posts[0].text, /^Above 10% now\./);
  assert.match(up.posts[0].text, /Coinbase, ₹102\.05 per USDC/);
  // same level again: nothing new
  assert.equal(plan(today(102.3), hist, up.state, at("2026-12-11T04:10:00Z")).posts.length, 0);
});

test("one morning note a day, not before 9 am india time", () => {
  const early = plan(today(101.8, "2026-12-11T03:07:00Z"), hist, emptyState(), at("2026-12-11T03:10:00Z")); // 8:40 ist
  assert.equal(early.posts.length, 0);
  const nine = plan(today(101.8), hist, early.state, at("2026-12-11T04:10:00Z")); // 9:40 ist
  assert.equal(nine.posts.length, 1);
  assert.match(nine.posts[0].text, /Last 30 days it averaged 9\.6%/);
  assert.equal(plan(today(101.8), hist, nine.state, at("2026-12-11T05:10:00Z")).posts.length, 0);
});

test("old numbers never get posted", () => {
  const r = plan(today(105, "2026-12-11T00:07:00Z"), hist, { ...emptyState(), band: 0 }, at("2026-12-11T04:10:00Z"));
  assert.equal(r.posts.length, 0);
  assert.ok(r.skipped);
});

test("ist date flips at 18:30 utc", () => {
  assert.deepEqual(istParts(at("2026-12-10T18:29:00Z")), { day: "2026-12-10", hour: 23 });
  assert.deepEqual(istParts(at("2026-12-10T18:30:00Z")), { day: "2026-12-11", hour: 0 });
});

test("no morning note late at night", () => {
  const night = plan(today(101.8, "2026-12-11T17:07:00Z"), hist, { ...emptyState(), band: 0 }, at("2026-12-11T17:10:00Z")); // 10:40 pm ist
  assert.equal(night.posts.length, 0);
});
