import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore plain js module shared with the page
import { dayNumbers, memoNumbers, readNumbers } from "../site/js/daynums.js";

// one hourly snapshot with sol and one other token, priced against a world price of 100
const snap = (gapPct: number | null, sol: number | null, other: number) => ({
  india: gapPct == null ? {} : { gapPct },
  solana: sol == null ? null : {
    tokens: [
      { id: "solana", symbol: "SOL", name: "Solana", mint: "a", world: { inr: 100, usd: 1.1 }, dexUsd: null, venues: [{ name: "KoinBX", last: sol, volInr: 0 }] },
      { id: "x", symbol: "X", name: "X", mint: "b", world: { inr: 100, usd: 1.1 }, dexUsd: null, venues: [{ name: "CoinDCX", last: other, volInr: 0 }] },
    ],
  },
});

test("day numbers are medians over the day's snapshots", () => {
  const n = dayNumbers([snap(9, 108, 112), snap(10, 109, 111), snap(11, 110, 113)]);
  assert.equal(n.usdt, "10.00");
  assert.equal(n.sol, "9.00");
  // middle token each hour: (8+12)/2=10, (9+11)/2=10, (10+13)/2=11.5, so the day is 10
  assert.equal(n.tokens, "10.00");
});

test("a day without solana data only has the dollar", () => {
  const n = dayNumbers([snap(8.5, null, 0), snap(9.5, null, 0)]);
  assert.deepEqual(n, { usdt: "9.00", sol: null, tokens: null });
  assert.equal(memoNumbers(n), "usdt:9.00%");
});

test("numbers go into the memo and come back out the same", () => {
  const n = { usdt: "9.55", sol: "8.31", tokens: "10.86" };
  const memo = `aslibhav 2026-12-14 snapshots:5 manifest-sha256:abc ${memoNumbers(n)}`;
  assert.equal(memo.endsWith("usdt:9.55% sol:8.31% tokens:10.86%"), true);
  // the way a solana node logs it
  assert.deepEqual(readNumbers(`Program log: Memo (len 140): "${memo}"`), n);
  assert.deepEqual(readNumbers("usdt:-0.40%"), { usdt: "-0.40" });
});

test("old memos have no numbers", () => {
  assert.deepEqual(readNumbers("dollar-ka-daam 2026-12-10 snapshots:9 manifest-sha256:c75acd75"), {});
});
