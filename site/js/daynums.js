// the day's numbers that go in the solana memo next to the proof hash. the proof script and the
// verify page both use this file, so anyone can recompute them from the snapshot files
import { median, solanaRows, summary } from "./solana.js";

const two = (v) => (v == null || !Number.isFinite(v) ? null : v.toFixed(2));

// medians over the day's hourly snapshots:
// usdt = the dollar's extra (usdt on coindcx against its real value)
// sol = sol's extra at the cheapest indian exchange
// tokens = the middle solana token's extra
export function dayNumbers(snaps) {
  const usdt = [];
  const sol = [];
  const tokens = [];
  for (const s of snaps) {
    if (typeof s.india?.gapPct === "number") usdt.push(s.india.gapPct);
    const rows = solanaRows(s.solana);
    if (!rows.length) continue;
    const t = rows.find((r) => r.id === "solana");
    if (t) sol.push(t.pct);
    tokens.push(summary(rows).median);
  }
  return { usdt: two(median(usdt)), sol: two(median(sol)), tokens: two(median(tokens)) };
}

const KEYS = ["usdt", "sol", "tokens"];

// "usdt:9.55% sol:8.31% tokens:10.86%", leaving out what the day doesn't have
export const memoNumbers = (n) => KEYS.filter((k) => n[k] != null).map((k) => `${k}:${n[k]}%`).join(" ");

export function readNumbers(text) {
  const out = {};
  for (const m of text.matchAll(/\b(usdt|sol|tokens):(-?\d+\.\d{2})%/g)) out[m[1]] = m[2];
  return out;
}
