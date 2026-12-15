import { grab, sleep, type Fetched } from "./net.ts";

const KEY = process.env.COINGECKO_API_KEY;
const DEMO = process.env.COINGECKO_DEMO_KEY;

// analyst/pro keys use the pro host, demo keys and no key use the public one
const BASE = KEY ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
const HEADERS: Record<string, string> = KEY ? { "x-cg-pro-api-key": KEY } : DEMO ? { "x-cg-demo-api-key": DEMO } : {};

// free public api gets grumpy if we call faster than ~3 a minute
const GAP_MS = KEY ? 150 : DEMO ? 2_500 : 20_000;
let lastCall = 0;

export const usingKey = KEY ? "analyst" : DEMO ? "demo" : "public";

export async function cg<T = unknown>(path: string): Promise<Fetched & { json: T }> {
  const wait = lastCall + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  // the key goes in a header, so the url we save never has it
  const f = await grab(BASE + path, HEADERS);
  return { ...f, json: JSON.parse(f.text) as T };
}

export type Ticker = {
  base: string;
  coin_id?: string;
  target: string;
  market: { name: string; identifier: string };
  last: number;
  last_traded_at: string;
  is_stale: boolean;
  is_anomaly: boolean;
  converted_volume?: { usd?: number };
};
