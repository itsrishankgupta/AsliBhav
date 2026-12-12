import { extractText, getDocumentProxy } from "unpdf";
import { grab, type Fetched } from "./net.ts";

// sbi moved from sbi.co.in to sbi.bank.in, the old link 404s now
const SBI_PDF = "https://sbi.bank.in/documents/16012/1400784/FOREX_CARD_RATES.pdf";

export type SbiRate = { ttBuy: number; ttSell: number; date: string; time: string };

export async function sbiRate(): Promise<{ f: Fetched; rate: SbiRate }> {
  const f = await grab(SBI_PDF);
  const pdf = await getDocumentProxy(f.bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  const flat = text.replace(/\s+/g, " ");
  const usd = flat.match(/UNITED STATES DOLLAR USD\/INR ([\d.]+) ([\d.]+)/);
  if (!usd) throw new Error("couldn't find the USD line in the SBI pdf");
  return {
    f,
    rate: {
      ttBuy: Number(usd[1]),
      ttSell: Number(usd[2]),
      date: flat.match(/Date (\d{2}-\d{2}-\d{4})/)?.[1] ?? "",
      time: flat.match(/Time (\d{1,2}:\d{2} [AP]M)/)?.[1] ?? "",
    },
  };
}

export type AppQuote = { name: string; fee: number; rate: number; received: number };

// wise's public comparison, no key needed. these are quotes for sending from a us bank
export async function appQuotes(amount: number): Promise<{ f: Fetched; quotes: AppQuote[] }> {
  const f = await grab(`https://api.wise.com/v4/comparisons/?sourceCurrency=USD&targetCurrency=INR&sendAmount=${amount}`);
  const data = JSON.parse(f.text) as {
    providers: { name: string; quotes: { fee: number; rate: number; receivedAmount: number }[] }[];
  };
  const quotes = data.providers
    .filter((p) => p.quotes?.length)
    .map((p) => ({ name: p.name, fee: p.quotes[0].fee, rate: p.quotes[0].rate, received: p.quotes[0].receivedAmount }))
    .sort((a, b) => b.received - a.received);
  return { f, quotes };
}

// daily usdt/inr closes straight from the exchanges, ~400 days back
export async function coindcxDaily() {
  const f = await grab("https://public.coindcx.com/market_data/candles?pair=I-USDT_INR&interval=1d&limit=400");
  const rows = JSON.parse(f.text) as { time: number; close: number }[];
  // newest first in their api
  return { f, days: rows.map((r) => ({ day: new Date(r.time).toISOString().slice(0, 10), close: r.close })) };
}

export async function wazirxDaily() {
  const f = await grab("https://api.wazirx.com/sapi/v1/klines?symbol=usdtinr&interval=1d&limit=400");
  const rows = JSON.parse(f.text) as number[][];
  // [openTime in seconds, open, high, low, close, volume]
  return { f, days: rows.map((r) => ({ day: new Date(r[0] * 1000).toISOString().slice(0, 10), close: r[4] })) };
}

export type Book = { bid: number; ask: number; last: number };

// bid = what you get when you sell now, ask = what you pay when you buy now.
// coingecko gives the last trade; the exchanges' own apis give these two
export async function indiaBooks(): Promise<{ fs: Fetched[]; books: Record<string, Record<string, Book>> }> {
  const books: Record<string, Record<string, Book>> = { CoinDCX: {}, WazirX: {}, Coinbase: {} };
  const fs: Fetched[] = [];
  const dcx = await grab("https://api.coindcx.com/exchange/ticker");
  fs.push(dcx);
  for (const t of JSON.parse(dcx.text) as { market: string; bid: string; ask: string; last_price: string }[]) {
    if (t.market === "USDCINR" || t.market === "USDTINR") books.CoinDCX[t.market.slice(0, 4).toLowerCase()] = { bid: +t.bid, ask: +t.ask, last: +t.last_price };
  }
  const wzx = await grab("https://api.wazirx.com/sapi/v1/tickers/24hr");
  fs.push(wzx);
  for (const t of JSON.parse(wzx.text) as { symbol: string; bidPrice: string; askPrice: string; lastPrice: string }[]) {
    if (t.symbol === "usdcinr" || t.symbol === "usdtinr") books.WazirX[t.symbol.slice(0, 4)] = { bid: +t.bidPrice, ask: +t.askPrice, last: +t.lastPrice };
  }
  // coinbase only has usdc/inr, no usdt
  const cb = await grab("https://api.exchange.coinbase.com/products/USDC-INR/ticker");
  fs.push(cb);
  const c = JSON.parse(cb.text) as { bid: string; ask: string; price: string };
  books.Coinbase.usdc = { bid: +c.bid, ask: +c.ask, last: +c.price };
  return { fs, books };
}

// wazirx publishes its fee per market, tax included. read it instead of guessing
export async function wazirxStatus() {
  const f = await grab("https://api.wazirx.com/api/v2/market-status");
  const j = JSON.parse(f.text) as {
    markets: { baseMarket: string; quoteMarket: string; type?: string; fee?: { ask?: { taker?: number } } }[];
  };
  const fees: Record<string, number> = {};
  for (const m of j.markets) {
    // the spot market has a fee object per side. "ask" is a sell order
    const taker = m.fee?.ask?.taker;
    if (m.quoteMarket === "inr" && (m.baseMarket === "usdc" || m.baseMarket === "usdt") && typeof taker === "number") fees[m.baseMarket] = taker;
  }
  return { f, fees };
}

export type Network = { id: string; name: string };

// which networks wazirx takes usdc and usdt deposits on. v2 doesn't list them, v3 does
// (v3's fee numbers are all 0, so fees still come from v2)
export async function wazirxNetworks() {
  const f = await grab("https://api.wazirx.com/api/v3/market-status");
  const j = JSON.parse(f.text) as {
    assets: { type: string; deposit: string; networkList?: { network: string; name: string; depositEnable?: boolean; hidden?: { deposit?: boolean } }[] }[];
  };
  const nets: Record<string, Network[]> = {};
  for (const a of j.assets) {
    if (a.type !== "usdc" && a.type !== "usdt") continue;
    const open = a.deposit === "enabled" ? (a.networkList ?? []).filter((n) => n.depositEnable && !n.hidden?.deposit) : [];
    nets[a.type] = open.map((n) => ({ id: n.network, name: n.name }));
  }
  if (!nets.usdc) throw new Error("no usdc in wazirx v3 market status");
  return { f, nets };
}

// coinbase's public list of networks it moves usdc on. the user also saw solana on the
// india app's deposit screen (12 dec). only count solana if it's the real usdc mint
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export async function coinbaseNetworks() {
  const f = await grab("https://api.exchange.coinbase.com/currencies/USDC");
  const j = JSON.parse(f.text) as { supported_networks?: { id: string; name: string; status: string; contract_address?: string }[] };
  const usdc = (j.supported_networks ?? [])
    .filter((n) => n.status === "online" && (n.id !== "solana" || n.contract_address === USDC_MINT))
    .map((n) => ({ id: n.id === "solana" ? "sol" : n.id, name: n.name }));
  if (!usdc.length) throw new Error("no usdc networks from coinbase");
  return { f, nets: { usdc } };
}

// coinbase's status page. we only care about open problems with rupees in india
// blocking = the title says withdrawals don't work at all. anything else is just shown as a note
export type Notice = { venue: string; title: string; since: string; updated: string; latest: string; url: string; blocking: boolean };
export async function coinbaseIndiaNotices(): Promise<{ f: Fetched; notices: Notice[] }> {
  const f = await grab("https://status.coinbase.com/api/v2/incidents/unresolved.json");
  const j = JSON.parse(f.text) as { incidents: { name: string; started_at: string; updated_at: string; shortlink?: string; incident_updates?: { body: string }[] }[] };
  const notices = j.incidents
    .filter((i) => /\bINR\b|India/i.test(i.name))
    .map((i) => ({
      venue: "Coinbase", title: i.name, since: i.started_at, updated: i.updated_at,
      latest: i.incident_updates?.[0]?.body ?? "", url: i.shortlink ?? "https://status.coinbase.com",
      blocking: /unavailable|not available|outage|down\b|disabled|suspended|paused/i.test(i.name),
    }));
  return { f, notices };
}
