// hourly: what each solana token costs in rupees on each exchange, next to coingecko's world price
// and its price on solana dexes (coingecko onchain). the token list comes from npm run tokens
import { cg, type Ticker } from "./coingecko.ts";
import { grab, sleep, type Fetched } from "./net.ts";
import { koinbxFees, type DcxTick, type WzxTick } from "./sources.ts";
import { SOL_VENUES } from "../config.ts";

export type Universe = {
  builtAt: string;
  tokens: { id: string; symbol: string; name: string; mint: string; decimals?: number; markets: Record<string, string> }[];
};
export type SolVenue = { name: string; last: number; bid?: number; ask?: number; tradedAt?: string; volInr: number };

const DAY = 86_400_000;
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
// the home page starts at $1,000 too
export const JUP_USD = 1000;

export async function solanaBoard(
  u: Universe,
  dcx: DcxTick[],
  wzx: WzxTick[],
  keep: <T extends Fetched>(what: string, f: T) => T,
  problems: string[],
) {
  const ids = u.tokens.map((t) => t.id);
  type Px = Record<string, { inr?: number; usd?: number }>;
  const px = keep("Coingecko simple price, Solana tokens", await cg<Px>(
    `/simple/price?ids=${[...ids, "usd-coin"].join(",")}&vs_currencies=inr,usd&precision=full`,
  )).json;
  const usdInr = px["usd-coin"]?.inr ?? null;

  // last trades coingecko tracks, only for the coins each exchange lists
  const cgTicks = new Map<string, Map<string, Ticker>>();
  for (const v of SOL_VENUES) {
    if (!v.cg) continue;
    const want = u.tokens.filter((t) => t.markets[v.name]).map((t) => t.id);
    const got = new Map<string, Ticker>();
    for (let p = 1; want.length && p <= 5; p++) {
      const r = keep(`Coingecko ${v.name} tickers, Solana tokens${p > 1 ? `, page ${p}` : ""}`, await cg<{ tickers: Ticker[] }>(
        `/exchanges/${v.cg}/tickers?coin_ids=${want.join(",")}&page=${p}`,
      ));
      const list = r.json.tickers ?? [];
      for (const t of list) if (t.target === "INR" && t.coin_id) got.set(t.coin_id, t);
      if (list.length < 100) break;
    }
    cgTicks.set(v.name, got);
  }

  // price on solana dexes, from coingecko's onchain api. up to 100 mints a call
  const dex: Record<string, string | null> = {};
  const mints = u.tokens.map((t) => t.mint);
  for (let i = 0; i < mints.length; i += 100) {
    type Tp = { data: { attributes: { token_prices: Record<string, string | null> } } };
    const r = keep(`Coingecko onchain token prices on Solana${i ? `, part ${i / 100 + 1}` : ""}`, await cg<Tp>(
      `/onchain/simple/networks/solana/token_price/${mints.slice(i, i + 100).join(",")}`,
    ));
    Object.assign(dex, r.json.data.attributes.token_prices);
  }

  // what $1,000 of usdc buys on solana right now, through jupiter. slippageBps 50 = 0.5% allowed
  const jupiter: Record<string, { out: string; impactPct: number; route: string[] }> = {};
  for (const t of u.tokens) {
    if (t.decimals === undefined) continue;
    try {
      const f = keep(`Jupiter quote, $${JUP_USD} USDC to ${t.symbol}`, await grab(
        `https://lite-api.jup.ag/swap/v1/quote?inputMint=${USDC_MINT}&outputMint=${t.mint}&amount=${JUP_USD * 1e6}&slippageBps=50`,
      ));
      const q = JSON.parse(f.text) as { outAmount: string; priceImpactPct: string; routePlan?: { swapInfo: { label: string } }[] };
      jupiter[t.id] = { out: q.outAmount, impactPct: Number(q.priceImpactPct), route: (q.routePlan ?? []).map((r) => r.swapInfo.label) };
    } catch (e) {
      problems.push(`jupiter ${t.symbol}: ${(e as Error).message}`);
    }
    // jupiter's free api allows about 100 calls a minute
    await sleep(700);
  }

  let koinbx: Record<string, number> = {};
  try {
    const r = await koinbxFees();
    keep("KoinBX trading fees (before GST)", r.f);
    koinbx = r.fees;
  } catch (e) {
    problems.push(`koinbx fees: ${(e as Error).message}`);
  }

  const dcxBy = new Map(dcx.map((t) => [t.market, t]));
  const wzxBy = new Map(wzx.filter((t) => t.quoteAsset === "inr").map((t) => [t.baseAsset, t]));
  const num = (s: string | undefined) => (Number(s) > 0 ? Number(s) : undefined);

  const tokens = u.tokens.map((t) => {
    const venues: SolVenue[] = [];
    for (const v of SOL_VENUES) {
      const mk = t.markets[v.name];
      if (!mk) continue;
      if (v.name === "CoinDCX") {
        // coindcx's volume is in rupees. no trades in 24h = no price worth showing
        const d = dcxBy.get(mk);
        if (!d || !num(d.last_price) || !num(d.volume)) continue;
        venues.push({ name: v.name, last: Number(d.last_price), bid: num(d.bid), ask: num(d.ask), volInr: Math.round(Number(d.volume)) });
        continue;
      }
      const x = cgTicks.get(v.name)?.get(t.id);
      if (!x || x.is_stale || !x.last || Date.now() - Date.parse(x.last_traded_at) > DAY) continue;
      // wazirx publishes its own bid and ask, the others only reach us as a last trade
      const own = v.name === "WazirX" ? wzxBy.get(x.base.toLowerCase()) : undefined;
      venues.push({
        name: v.name, last: x.last, bid: num(own?.bidPrice), ask: num(own?.askPrice), tradedAt: x.last_traded_at,
        volInr: Math.round((x.converted_volume?.usd ?? 0) * (usdInr ?? 0)),
      });
    }
    const w = px[t.id];
    const d = dex[t.mint];
    return {
      id: t.id, symbol: t.symbol, name: t.name, mint: t.mint, decimals: t.decimals,
      world: w?.inr && w?.usd ? { inr: w.inr, usd: w.usd } : null,
      dexUsd: d ? Number(d) : null,
      jupiter: jupiter[t.id] ?? null,
      venues,
    };
  });
  return { listBuiltAt: u.builtAt, usdInr, jupiterUsd: JUP_USD, koinbxFeesPct: koinbx, tokens };
}
