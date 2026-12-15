// a year of india's extra on solana tokens: coindcx daily closes against coingecko's daily price,
// the same way the dollar chart is built. once a day:
//   npm run solhistory              -> rebuild
//   npm run solhistory -- --daily   -> skip if already built today (utc)
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cg } from "./lib/coingecko.ts";
import { grab, type Fetched } from "./lib/net.ts";
import type { Universe } from "./lib/solboard.ts";

const OUT = "site/data/history-sol.json";
const DAY = 86_400_000;
// fewer tokens than this on a day and the middle value doesn't mean much
const MIN_TOKENS = 5;

if (process.argv.includes("--daily") && existsSync(OUT)) {
  const built = JSON.parse(await readFile(OUT, "utf8")).builtAt ?? "";
  if (built.slice(0, 10) === new Date().toISOString().slice(0, 10)) {
    console.log(`solana history already built today (${built}), skipping`);
    process.exit(0);
  }
}

type Src = { what: string; url: string; at: string; sha256: string };
const sources: Src[] = [];
const keep = <T extends Fetched>(what: string, f: T) => {
  sources.push({ what, url: f.url, at: f.at, sha256: f.sha256 });
  return f;
};

const u = JSON.parse(await readFile("site/data/sol-tokens.json", "utf8")) as Universe;
const usdt = JSON.parse(await readFile("site/data/history-in.json", "utf8")) as { rows: [string, number, number | null, number, number][] };
const usdtGap = new Map(usdt.rows.map((r) => [r[0], r[4]]));

// coindcx's candle names look like I-SOL_INR, its market names like SOLINR
const md = keep("CoinDCX markets", await grab("https://api.coindcx.com/exchange/v1/markets_details"));
const pairOf = new Map((JSON.parse(md.text) as { symbol: string; pair: string }[]).map((m) => [m.symbol, m.pair]));

const byToken: { symbol: string; id: string; gaps: Map<string, number> }[] = [];
for (const t of u.tokens) {
  const pair = t.markets.CoinDCX ? pairOf.get(t.markets.CoinDCX) : null;
  if (!pair) continue;
  try {
    const c = keep(`CoinDCX daily candles ${pair}`, await grab(`https://public.coindcx.com/market_data/candles?pair=${pair}&interval=1d&limit=400`));
    const closes = new Map((JSON.parse(c.text) as { time: number; close: number }[]).map((r) => [new Date(r.time).toISOString().slice(0, 10), r.close]));
    const g = keep(`Coingecko ${t.id} market chart, 365 days`, await cg<{ prices: [number, number][] }>(`/coins/${t.id}/market_chart?vs_currency=inr&days=365&interval=daily`));
    const midnight = new Map<string, number>();
    for (const [ts, p] of g.json.prices) if (ts % DAY < 60_000) midnight.set(new Date(ts - (ts % DAY)).toISOString().slice(0, 10), p);
    const gaps = new Map<string, number>();
    for (const [day, close] of closes) {
      // a candle that opens on day D closes at D+1 00:00 utc, so compare with coingecko at D+1
      const ref = midnight.get(new Date(Date.parse(day) + DAY).toISOString().slice(0, 10));
      if (!ref || !close) continue;
      const gap = (close / ref - 1) * 100;
      // further off than this is a different coin or a dead market, same rule as the tokens page
      if (gap < -20 || gap > 50) continue;
      gaps.set(day, gap);
    }
    if (gaps.size) byToken.push({ symbol: t.symbol, id: t.id, gaps });
  } catch (e) {
    console.log(`  ${t.symbol}: ${(e as Error).message}`);
  }
}

const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * p;
  return s[Math.floor(i)] + (s[Math.ceil(i)] - s[Math.floor(i)]) * (i - Math.floor(i));
};
const r2 = (v: number | null | undefined) => (v == null ? null : +v.toFixed(3));

const days = [...new Set(byToken.flatMap((t) => [...t.gaps.keys()]))].sort().slice(-365);
const sol = byToken.find((t) => t.id === "solana");
const rows = [];
for (const day of days) {
  const xs = byToken.map((t) => t.gaps.get(day)).filter((v): v is number => v != null);
  if (xs.length < MIN_TOKENS) continue;
  rows.push([day, r2(usdtGap.get(day)), r2(q(xs, 0.5)), r2(q(xs, 0.25)), r2(q(xs, 0.75)), xs.length, r2(sol?.gaps.get(day))]);
}

// how far each token's extra sits from the dollar's, day by day, over the year
const tokens = byToken.map((t) => {
  const diffs = [...t.gaps].filter(([d]) => usdtGap.has(d)).map(([d, v]) => v - usdtGap.get(d)!);
  return {
    symbol: t.symbol, id: t.id, days: diffs.length,
    medianVsDollar: diffs.length ? r2(q(diffs, 0.5)) : null,
    p10VsDollar: diffs.length ? r2(q(diffs, 0.1)) : null,
    p90VsDollar: diffs.length ? r2(q(diffs, 0.9)) : null,
  };
}).sort((a, b) => b.days - a.days);

const out = {
  builtAt: new Date().toISOString(),
  columns: ["day", "usdtGapPct", "medianTokenGapPct", "p25", "p75", "tokens", "solGapPct"],
  note: "Each token's gap is its CoinDCX daily close against Coingecko's price in rupees when that candle closed. USDT is the same series as the home page chart.",
  rows,
  tokens,
  sources,
};
await mkdir("site/data", { recursive: true });
await writeFile(OUT, JSON.stringify(out));

const last = rows.at(-1);
console.log(`${byToken.length} tokens, ${rows.length} days (${rows[0]?.[0]} to ${last?.[0]})`);
console.log(`last day: usdt ${last?.[1]}%, middle token ${last?.[2]}%, middle half ${last?.[3]} to ${last?.[4]}%, ${last?.[5]} tokens`);
