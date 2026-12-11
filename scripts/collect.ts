// one snapshot: coingecko prices + exchange tickers + sbi rate + transfer app quotes.
// writes site/data/snapshots/<day>/<time>.json and site/data/today.json
import { mkdir, writeFile } from "node:fs/promises";
import { cg, usingKey, type Ticker } from "./lib/coingecko.ts";
import { sha256, type Fetched } from "./lib/net.ts";
import { appQuotes, coinbaseIndiaNotices, indiaBooks, sbiRate, wazirxStatus, type AppQuote, type Book, type Notice, type SbiRate } from "./lib/sources.ts";
import { APP_AMOUNTS, COUNTRIES, FIATS } from "./config.ts";

type Src = { what: string; url: string; at: string; sha256: string };
const sources: Src[] = [];
const keep = <T extends Fetched>(what: string, f: T) => {
  sources.push({ what, url: f.url, at: f.at, sha256: f.sha256 });
  return f;
};
const problems: string[] = [];

console.log(`coingecko: ${usingKey} api`);

// 1. real value: coingecko's usdt and usdc price in each currency
type Prices = Record<string, Record<string, number>>;
const px = keep("CoinGecko simple price", await cg<Prices>(
  `/simple/price?ids=tether,usd-coin&vs_currencies=${FIATS.join(",")}&precision=full&include_last_updated_at=true`,
)).json;

// 2. local prices: what usdt trades at on each country's exchanges (via coingecko tickers)
const exchanges = [...new Set(COUNTRIES.flatMap((c) => c.venues.map((v) => v.ex)))];
const tickers = new Map<string, Ticker[]>();
for (const ex of exchanges) {
  try {
    const t = keep(`CoinGecko tether tickers on ${ex}`, await cg<{ tickers: Ticker[] }>(`/coins/tether/tickers?exchange_ids=${ex}&order=volume_desc`));
    tickers.set(ex, t.json.tickers ?? []);
  } catch (e) {
    problems.push(`tether tickers ${ex}: ${(e as Error).message}`);
  }
}
const usdcIn = keep("CoinGecko usd-coin tickers on Indian exchanges", await cg<{ tickers: Ticker[] }>(
  "/coins/usd-coin/tickers?exchange_ids=coindcx,wazirx,gdax&order=volume_desc",
)).json.tickers ?? [];

function pickTicker(list: Ticker[], base: string, fiat: string) {
  const t = list.find((x) => x.base === base && x.target === fiat.toUpperCase());
  if (!t) return null;
  if (t.is_stale) {
    problems.push(`${t.market.name} ${base}/${t.target} is stale, skipped`);
    return null;
  }
  // coingecko flags a price as an anomaly when it's far from the global price, which is
  // the very gap we measure. keep it if it's a real busy market, drop it otherwise
  if (t.is_anomaly) {
    const fresh = Date.now() - Date.parse(t.last_traded_at) < 2 * 3600_000;
    const vol = t.converted_volume?.usd ?? 0;
    if (!fresh || vol < 100_000) {
      problems.push(`${t.market.name} ${base}/${t.target} is flagged by CoinGecko and thin or old, skipped`);
      return null;
    }
    return { price: t.last, tradedAt: t.last_traded_at, flagged: true, volumeUsd: Math.round(vol) };
  }
  return { price: t.last, tradedAt: t.last_traded_at };
}

const countries = COUNTRIES.map((c) => {
  const real = px.tether?.[c.fiat];
  const venues = c.venues
    .map((v) => ({ name: v.name, ...pickTicker(tickers.get(v.ex) ?? [], "USDT", c.fiat) }))
    .filter((v): v is { name: string; price: number; tradedAt: string; flagged?: boolean; volumeUsd?: number } => "price" in v && typeof v.price === "number");
  const main = venues[0];
  return {
    id: c.id, name: c.name, fiat: c.fiat, sym: c.sym, dp: c.dp, note: c.note ?? null,
    real: real ?? null,
    venues,
    gapPct: real && main ? +((main.price / real - 1) * 100).toFixed(3) : null,
  };
});

// 3. india extras: usdc prices, sbi bank rate, transfer apps
const india = countries.find((c) => c.id === "in")!;
// coingecko calls coinbase "Coinbase Exchange"
const usdcMarkets: Record<string, string> = { CoinDCX: "CoinDCX", WazirX: "WazirX", Coinbase: "Coinbase Exchange" };
let books: Record<string, Record<string, Book>> = {};
try {
  const r = await indiaBooks();
  r.fs.forEach((f, i) => keep(["CoinDCX ticker", "WazirX tickers", "Coinbase USDC-INR ticker"][i], f));
  books = r.books;
} catch (e) {
  problems.push(`exchange books: ${(e as Error).message}`);
}
const usdc = Object.entries(usdcMarkets).map(([name, cgName]) => ({
  name,
  ...pickTicker(usdcIn.filter((t) => t.market.name === cgName), "USDC", "inr"),
  bid: books[name]?.usdc?.bid ?? null,
  ask: books[name]?.usdc?.ask ?? null,
}));
for (const v of india.venues) Object.assign(v, { bid: books[v.name]?.usdt?.bid ?? null, ask: books[v.name]?.usdt?.ask ?? null });

// live fees where an exchange publishes them, and open outages
const liveFees: Record<string, Record<string, number>> = {};
let wazirxDeposits: Record<string, string> = {};
try {
  const r = await wazirxStatus();
  keep("WazirX market status (fees, deposits)", r.f);
  liveFees.WazirX = r.fees;
  wazirxDeposits = r.deposits;
} catch (e) {
  problems.push(`wazirx status: ${(e as Error).message}`);
}
let notices: Notice[] = [];
try {
  const r = await coinbaseIndiaNotices();
  keep("Coinbase status, open incidents", r.f);
  notices = r.notices;
} catch (e) {
  problems.push(`coinbase status: ${(e as Error).message}`);
}

let sbi: SbiRate | null = null;
try {
  const r = await sbiRate();
  keep("SBI forex card rates PDF", r.f);
  sbi = r.rate;
} catch (e) {
  problems.push(`sbi: ${(e as Error).message}`);
}

const apps: Record<number, AppQuote[]> = {};
for (const amt of APP_AMOUNTS) {
  try {
    const r = await appQuotes(amt);
    keep(`Wise comparison for $${amt}`, r.f);
    apps[amt] = r.quotes;
  } catch (e) {
    problems.push(`wise $${amt}: ${(e as Error).message}`);
  }
}

const takenAt = new Date().toISOString();
const snapshot = {
  takenAt,
  coingeckoApi: usingKey,
  india: {
    real: { usdt: px.tether?.inr ?? null, usdc: px["usd-coin"]?.inr ?? null },
    usdt: india.venues,
    usdc,
    gapPct: india.gapPct,
    liveFees,
    wazirxDeposits,
    notices,
    sbi,
    apps,
  },
  countries,
  sources,
  problems,
};

const body = JSON.stringify(snapshot, null, 1);
const day = takenAt.slice(0, 10);
const hhmm = takenAt.slice(11, 16).replace(":", "");
// snapshots live inside site/ so they get published and anyone can check them
await mkdir(`site/data/snapshots/${day}`, { recursive: true });
await writeFile(`site/data/snapshots/${day}/${hhmm}Z.json`, body);
await mkdir("site/data", { recursive: true });
await writeFile("site/data/today.json", JSON.stringify({ ...snapshot, file: `data/snapshots/${day}/${hhmm}Z.json`, sha256: sha256(body) }));

console.log(`saved site/data/snapshots/${day}/${hhmm}Z.json`);
for (const c of countries) console.log(`  ${c.name}: real ${c.real?.toFixed(2)}, local ${c.venues[0]?.price ?? "none"} (${c.venues[0]?.name ?? "-"}), gap ${c.gapPct ?? "?"}%`);
if (notices.length) console.log(`  open notices: ${notices.map((n) => `${n.venue}: ${n.title}`).join("; ")}`);
console.log(`  wazirx fees ${JSON.stringify(liveFees.WazirX ?? {})}`);
console.log(`  sbi tt buy ${sbi?.ttBuy ?? "?"} (${sbi?.date} ${sbi?.time})`);
if (problems.length) console.log("problems:\n  " + problems.join("\n  "));
