// builds the 1 year india history: exchange closes vs coingecko's usdt price in rupees
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cg } from "./lib/coingecko.ts";
import { coindcxDaily, wazirxDaily } from "./lib/sources.ts";

const DAY = 86_400_000;

// --daily: only rebuild once per utc day, so the hourly job can call it every time
if (process.argv.includes("--daily") && existsSync("site/data/history-in.json")) {
  const built = JSON.parse(await readFile("site/data/history-in.json", "utf8")).builtAt ?? "";
  if (built.slice(0, 10) === new Date().toISOString().slice(0, 10)) {
    console.log(`history already built today (${built}), skipping`);
    process.exit(0);
  }
}

const dcx = await coindcxDaily();
const wzx = await wazirxDaily();
const ref = await cg<{ prices: [number, number][] }>("/coins/tether/market_chart?vs_currency=inr&days=365&interval=daily");

// coingecko: one point per day at 00:00 utc, and the last point is "now"
const pts = ref.json.prices;
const live = pts[pts.length - 1];
const midnight = new Map<string, number>();
for (const [t, p] of pts) if (t % DAY < 60_000) midnight.set(new Date(t - (t % DAY)).toISOString().slice(0, 10), p);

const wzxByDay = new Map(wzx.days.map((d) => [d.day, d.close]));
const today = new Date(live[0]).toISOString().slice(0, 10);

// a daily candle that opens on day D closes at D+1 00:00, so compare with coingecko at D+1
const rows: [string, number, number | null, number, number][] = [];
for (const d of [...dcx.days].reverse()) {
  const next = new Date(Date.parse(d.day) + DAY).toISOString().slice(0, 10);
  const real = d.day === today ? live[1] : midnight.get(next);
  if (!real) continue;
  const w = wzxByDay.get(d.day) ?? null;
  rows.push([d.day, d.close, w, +real.toFixed(4), +((d.close / real - 1) * 100).toFixed(3)]);
}
const lastYear = rows.slice(-365);

const out = {
  builtAt: new Date().toISOString(),
  columns: ["day", "coindcxClose", "wazirxClose", "realInr", "gapPct"],
  note: "Real value is CoinGecko's USDT price in INR. Each daily close is compared with CoinGecko's price at the moment that candle closed.",
  sources: [dcx.f, wzx.f, ref].map((f) => ({ url: f.url, at: f.at, sha256: f.sha256 })),
  rows: lastYear,
};

await mkdir("site/data", { recursive: true });
await mkdir("data/history", { recursive: true });
const body = JSON.stringify(out);
await writeFile("site/data/history-in.json", body);
await writeFile("data/history/in-daily.json", JSON.stringify(out, null, 1));

const peak = lastYear.reduce((a, b) => (b[4] > a[4] ? b : a));
console.log(`${lastYear.length} days, ${lastYear[0][0]} to ${lastYear.at(-1)![0]}`);
console.log(`first ${lastYear[0][4]}%, peak ${peak[4]}% on ${peak[0]}, today ${lastYear.at(-1)![4]}%`);
