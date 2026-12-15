// one snapshot: coingecko prices + exchange tickers + sbi rate + transfer app quotes.
// writes site/data/snapshots/<day>/<time>.json and site/data/today.json
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cg, usingKey, type Ticker } from "./lib/coingecko.ts";
import { sha256, type Fetched } from "./lib/net.ts";
import {
  appQuotes, coinbaseIndiaNotices, coinbaseNetworks, indiaBooks, sbiRate, wazirxNetworks, wazirxStatus,
  type AppQuote, type Book, type DcxTick, type Network, type Notice, type SbiRate, type WzxTick,
} from "./lib/sources.ts";
import { solanaBoard, type Universe } from "./lib/solboard.ts";
import { APP_AMOUNTS, USDT_VENUES } from "./config.ts";

type Src = { what: string; url: string; at: string; sha256: string };
const sources: Src[] = [];
const keep = <T extends Fetched>(what: string, f: T) => {
  sources.push({ what, url: f.url, at: f.at, sha256: f.sha256 });
  return f;
};
const problems: string[] = [];

console.log(`coingecko: ${usingKey} api`);

// 1. real value: coingecko's usdt and usdc price in rupees
type Prices = Record<string, Record<string, number>>;
const px = keep("Coingecko simple price", await cg<Prices>(
  "/simple/price?ids=tether,usd-coin&vs_currencies=inr&precision=full&include_last_updated_at=true",
)).json;

// 2. india price: last usdt and usdc trades on indian exchanges, via coingecko
const exIds = USDT_VENUES.map((v) => v.ex).join(",");
const usdtIn = keep("Coingecko tether tickers on Indian exchanges", await cg<{ tickers: Ticker[] }>(
  `/coins/tether/tickers?exchange_ids=${exIds},koinbazar&order=volume_desc`,
)).json.tickers ?? [];
const usdcIn = keep("Coingecko usd-coin tickers on Indian exchanges", await cg<{ tickers: Ticker[] }>(
  `/coins/usd-coin/tickers?exchange_ids=${exIds},gdax&order=volume_desc`,
)).json.tickers ?? [];

function pickTicker(list: Ticker[], base: string) {
  const t = list.find((x) => x.base === base && x.target === "INR");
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
      problems.push(`${t.market.name} ${base}/${t.target} is flagged by Coingecko and thin or old, skipped`);
      return null;
    }
    return { price: t.last, tradedAt: t.last_traded_at, flagged: true, volumeUsd: Math.round(vol) };
  }
  return { price: t.last, tradedAt: t.last_traded_at };
}

const real = { usdt: px.tether?.inr ?? null, usdc: px["usd-coin"]?.inr ?? null };
type Venue = { name: string; price: number; tradedAt: string; flagged?: boolean; volumeUsd?: number };
const usdtVenues = USDT_VENUES
  .map((v) => ({ name: v.name, ...pickTicker(usdtIn.filter((t) => t.market.identifier === v.ex), "USDT") }))
  .filter((v): v is Venue => "price" in v && typeof v.price === "number");
const main = usdtVenues[0];
const gapPct = real.usdt && main ? +((main.price / real.usdt - 1) * 100).toFixed(3) : null;

// 3. live buy and sell prices from each exchange's own api
// coingecko calls coinbase "Coinbase Exchange"
const usdcMarkets: Record<string, string> = { CoinDCX: "coindcx", WazirX: "wazirx", Coinbase: "gdax" };
let books: Record<string, Record<string, Book>> = {};
let dcxAll: DcxTick[] = [];
let wzxAll: WzxTick[] = [];
try {
  const r = await indiaBooks();
  r.fs.forEach((f, i) => keep(["CoinDCX ticker", "WazirX tickers", "Coinbase USDC-INR ticker"][i], f));
  books = r.books;
  dcxAll = r.dcxAll;
  wzxAll = r.wzxAll;
} catch (e) {
  problems.push(`exchange books: ${(e as Error).message}`);
}
const usdc = Object.entries(usdcMarkets).map(([name, id]) => ({
  name,
  ...pickTicker(usdcIn.filter((t) => t.market.identifier === id), "USDC"),
  bid: books[name]?.usdc?.bid ?? null,
  ask: books[name]?.usdc?.ask ?? null,
}));
const usdt = usdtVenues.map((v) => ({ ...v, bid: books[v.name]?.usdt?.bid ?? null, ask: books[v.name]?.usdt?.ask ?? null }));
// koinbx sells usdt too, but only its last trade reaches us (no public bid or ask), so it stays
// off the board and shows up only in buy mode, marked as a last trade
const kbx = pickTicker(usdtIn.filter((t) => t.market.identifier === "koinbazar"), "USDT");
const usdtLastOnly = kbx ? [{ name: "KoinBX", ...kbx }] : [];

// 4. live fees and deposit networks where an exchange publishes them, and open outages
const liveFees: Record<string, Record<string, number>> = {};
try {
  const r = await wazirxStatus();
  keep("WazirX market status (fees)", r.f);
  liveFees.WazirX = r.fees;
} catch (e) {
  problems.push(`wazirx status: ${(e as Error).message}`);
}
// wazirx and coinbase list their networks publicly. no entry = the exchange doesn't say
const depositNetworks: Record<string, Record<string, Network[]>> = {};
try {
  const r = await wazirxNetworks();
  keep("WazirX market status v3 (deposit networks)", r.f);
  depositNetworks.WazirX = r.nets;
} catch (e) {
  problems.push(`wazirx networks: ${(e as Error).message}`);
}
try {
  const r = await coinbaseNetworks();
  keep("Coinbase USDC networks", r.f);
  depositNetworks.Coinbase = r.nets;
} catch (e) {
  problems.push(`coinbase networks: ${(e as Error).message}`);
}
let notices: Notice[] = [];
try {
  const r = await coinbaseIndiaNotices();
  keep("Coinbase status, open incidents", r.f);
  notices = r.notices;
} catch (e) {
  problems.push(`coinbase status: ${(e as Error).message}`);
}

// 5. the bank and the transfer apps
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

// 6. solana tokens in rupees. the token list is rebuilt once a day by npm run tokens
let solana: Awaited<ReturnType<typeof solanaBoard>> | null = null;
if (existsSync("site/data/sol-tokens.json")) {
  try {
    const u = JSON.parse(await readFile("site/data/sol-tokens.json", "utf8")) as Universe;
    solana = await solanaBoard(u, dcxAll, wzxAll, keep, problems);
  } catch (e) {
    problems.push(`solana tokens: ${(e as Error).message}`);
  }
} else {
  problems.push("no Solana token list yet (npm run tokens)");
}

const takenAt = new Date().toISOString();
const snapshot = {
  takenAt,
  coingeckoApi: usingKey,
  india: { real, usdt, usdtLastOnly, usdc, gapPct, liveFees, depositNetworks, notices, sbi, apps },
  solana,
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
console.log(`  real ${real.usdt?.toFixed(2)}, ${main?.name ?? "no venue"} ${main?.price ?? "?"}, gap ${gapPct ?? "?"}%`);
for (const v of usdc) console.log(`  ${v.name} usdc bid ${v.bid ?? "?"} ask ${v.ask ?? "?"}`);
if (notices.length) console.log(`  open notices: ${notices.map((n) => `${n.venue}: ${n.title}`).join("; ")}`);
console.log(`  wazirx fees ${JSON.stringify(liveFees.WazirX ?? {})}, usdc networks wazirx ${depositNetworks.WazirX?.usdc?.map((n) => n.id).join(",") ?? "?"}, coinbase has sol: ${depositNetworks.Coinbase?.usdc?.some((n) => n.id === "sol") ?? "?"}`);
if (solana) console.log(`  solana tokens: ${solana.tokens.filter((t) => t.venues.length).length} of ${solana.tokens.length} traded in india in the last day`);
console.log(`  sbi tt buy ${sbi?.ttBuy ?? "?"} (${sbi?.date} ${sbi?.time})`);
if (problems.length) console.log("problems:\n  " + problems.join("\n  "));
