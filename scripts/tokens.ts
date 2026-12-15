// which solana tokens you can buy with rupees in india. a token counts if coingecko says its home
// chain is solana and it has an inr market on one of SOL_VENUES. rebuilt once a day:
//   npm run tokens              -> rebuild now
//   npm run tokens -- --daily   -> skip if it was already built today (utc)
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cg, type Ticker } from "./lib/coingecko.ts";
import { grab, type Fetched } from "./lib/net.ts";
import { SOL_VENUES } from "./config.ts";

const OUT = "site/data/sol-tokens.json";
// coingecko's home chain for each coin. it almost never changes, so we only re-ask once a week
const HOME = "data/coin-home.json";
const WEEK = 7 * 86_400_000;
const WSOL = "So11111111111111111111111111111111111111112";
// these live on their own chain, so they're left out by hand
const NOT_SOLANA: Record<string, string> = {
  zetachain: "ZetaChain is its own blockchain.",
};

if (process.argv.includes("--daily") && existsSync(OUT)) {
  const built = JSON.parse(await readFile(OUT, "utf8")).builtAt ?? "";
  if (built.slice(0, 10) === new Date().toISOString().slice(0, 10)) {
    console.log(`token list already built today (${built}), skipping`);
    process.exit(0);
  }
}

type Src = { what: string; url: string; at: string; sha256: string };
const sources: Src[] = [];
const keep = <T extends Fetched>(what: string, f: T) => {
  sources.push({ what, url: f.url, at: f.at, sha256: f.sha256 });
  return f;
};

// 1. coingecko's solana ecosystem category, priced in rupees
type Coin = { id: string; symbol: string; name: string; current_price: number | null; market_cap: number | null };
const eco: Coin[] = [];
for (let p = 1; p <= 10; p++) {
  const r = keep(`Coingecko solana-ecosystem coins, page ${p}`, await cg<Coin[]>(
    `/coins/markets?vs_currency=inr&category=solana-ecosystem&per_page=250&page=${p}`,
  ));
  eco.push(...r.json);
  if (r.json.length < 250) break;
}
if (!eco.some((c) => c.id === "solana")) {
  eco.push(...keep("Coingecko solana", await cg<Coin[]>("/coins/markets?vs_currency=inr&ids=solana")).json);
}
const ecoIds = new Set(eco.map((c) => c.id));

// coin id -> exchange -> that exchange's name for the market
const markets = new Map<string, Record<string, string>>();
const add = (id: string, venue: string, market: string) => markets.set(id, { ...markets.get(id), [venue]: market });

// 2. inr markets coingecko tracks. these come with coingecko's own coin id, so no guessing
for (const v of SOL_VENUES) {
  if (!v.cg) continue;
  for (let p = 1; p <= 10; p++) {
    const r = keep(`Coingecko ${v.name} tickers, page ${p}`, await cg<{ tickers: Ticker[] }>(`/exchanges/${v.cg}/tickers?page=${p}`));
    const list = r.json.tickers ?? [];
    for (const t of list) if (t.target === "INR" && t.coin_id && ecoIds.has(t.coin_id)) add(t.coin_id, v.name, t.base);
    if (list.length < 100) break;
  }
}

// 3. coindcx. coingecko only tracks 5 of its markets, so we read coindcx's own list and match by symbol.
// a symbol can belong to many coins, and solana also has bridged copies of
// coins like trx and pepe. so take the biggest coin with that symbol across coingecko (top 2,000),
// check coindcx's price sits near it, and only then ask whether its home is solana
const top: Coin[] = [];
for (let p = 1; p <= 8; p++) {
  const r = keep(`Coingecko top coins by market cap, page ${p}`, await cg<Coin[]>(
    `/coins/markets?vs_currency=inr&order=market_cap_desc&per_page=250&page=${p}`,
  ));
  top.push(...r.json);
  if (r.json.length < 250) break;
}
const bySymbol = new Map<string, Coin[]>();
for (const c of [...top, ...eco]) {
  const k = c.symbol.toUpperCase();
  const list = bySymbol.get(k) ?? [];
  if (!list.some((x) => x.id === c.id)) bySymbol.set(k, [...list, c]);
}
const skipped: string[] = [];
const md = keep("CoinDCX markets", await grab("https://api.coindcx.com/exchange/v1/markets_details"));
const tk = keep("CoinDCX ticker", await grab("https://api.coindcx.com/exchange/ticker"));
const dcxLast = new Map((JSON.parse(tk.text) as { market: string; last_price: string }[]).map((t) => [t.market, Number(t.last_price)]));
type DcxMarket = { symbol: string; status: string; base_currency_short_name: string; target_currency_short_name: string };
for (const m of JSON.parse(md.text) as DcxMarket[]) {
  if (m.base_currency_short_name !== "INR" || m.status !== "active") continue;
  const sym = m.target_currency_short_name.toUpperCase();
  const px = dcxLast.get(m.symbol);
  const options = bySymbol.get(sym) ?? [];
  if (!px || !options.some((c) => ecoIds.has(c.id))) continue;
  // india has traded 1 to 16% over the world price this year. 0.8 to 1.4 leaves room and still catches a wrong coin
  const near = options
    .filter((c) => c.current_price && px / c.current_price > 0.8 && px / c.current_price < 1.4)
    .sort((a, b) => (b.market_cap ?? 0) - (a.market_cap ?? 0));
  if (!near.length) {
    skipped.push(`CoinDCX ${m.symbol}: price isn't near any coin called ${sym}`);
    continue;
  }
  if (ecoIds.has(near[0].id)) add(near[0].id, "CoinDCX", m.symbol);
}

// 4. home chain. the solana category also holds coins that live elsewhere (chainlink, aave, ethena...)
type Home = { chain: string | null; mint: string | null; decimals?: number; url: string; at: string; sha256: string };
const home: Record<string, Home> = existsSync(HOME) ? JSON.parse(await readFile(HOME, "utf8")) : {};
for (const id of markets.keys()) {
  if (home[id] && home[id].decimals !== undefined && Date.now() - Date.parse(home[id].at) < WEEK) continue;
  const r = await cg<{ asset_platform_id: string | null; detail_platforms?: Record<string, { contract_address?: string; decimal_place?: number | null }> }>(
    `/coins/${id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`,
  );
  // sol itself has no platform, it is the chain
  home[id] = {
    chain: id === "solana" ? "solana" : r.json.asset_platform_id,
    mint: id === "solana" ? WSOL : r.json.detail_platforms?.solana?.contract_address || null,
    // jupiter quotes come in the smallest unit, so we need this to get whole tokens
    decimals: id === "solana" ? 9 : (r.json.detail_platforms?.solana?.decimal_place ?? -1),
    url: r.url, at: r.at, sha256: r.sha256,
  };
}

const tokens = [...markets]
  .filter(([id]) => home[id]?.chain === "solana" && home[id].mint && !NOT_SOLANA[id])
  .map(([id, mk]) => {
    const c = eco.find((e) => e.id === id)!;
    const decimals = home[id].decimals ?? -1;
    return { id, symbol: c.symbol.toUpperCase(), name: c.name, mint: home[id].mint!, ...(decimals >= 0 ? { decimals } : {}), markets: mk };
  })
  .sort((a, b) => a.symbol.localeCompare(b.symbol));
const elsewhere = [...markets.keys()].filter((id) => home[id]?.chain !== "solana" || NOT_SOLANA[id]).sort();

const out = {
  builtAt: new Date().toISOString(),
  rule: "Coingecko says the coin's home chain is Solana, and it has a rupee market on one of these exchanges.",
  venues: SOL_VENUES.map((v) => v.name),
  tokens,
  elsewhere,
  overrides: NOT_SOLANA,
  skipped,
  sources,
};
await mkdir("site/data", { recursive: true });
await mkdir("data", { recursive: true });
await writeFile(OUT, JSON.stringify(out, null, 1));
await writeFile(HOME, JSON.stringify(home, null, 1));

const per = Object.fromEntries(SOL_VENUES.map((v) => [v.name, tokens.filter((t) => t.markets[v.name]).length]));
console.log(`${tokens.length} solana tokens with a rupee market: ${JSON.stringify(per)}`);
console.log(`${elsewhere.length} coins in coingecko's solana category live on another chain, left out`);
if (skipped.length) console.log(`${skipped.length} coindcx symbols didn't match on price`);
