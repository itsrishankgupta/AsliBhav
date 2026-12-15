// what to post in the telegram channel. no sending here, so it's easy to test
// @ts-ignore plain js module shared with the page
import { bankWire, bestSell, gapPct } from "../../site/js/money.js";
import { SITE_URL } from "../config.ts";

export const LEVELS = [10, 12, 15];
// once above a level, it has to drop this far below before we call it "below" again.
// stops the channel from pinging every hour when the gap sits on 10%
export const SLACK = 0.4;
const STALE_MS = 2 * 3600_000;

export type Post = { at: string; kind: "up" | "down" | "morning"; text: string };
export type State = { channel: string | null; levels: number[]; band: number | null; dailyFor: string | null; posts: Post[] };

export const emptyState = (): State => ({ channel: null, levels: LEVELS, band: null, dailyFor: null, posts: [] });

// how many levels the gap is above, remembering where it was last time
export function bandFor(gap: number, prev: number | null) {
  let b = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    const wasAbove = prev != null && prev > i;
    if (gap >= LEVELS[i] || (wasAbove && gap >= LEVELS[i] - SLACK)) b = i + 1;
    else break;
  }
  return b;
}

const nf = (n: number, dp = 0) => new Intl.NumberFormat("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp }).format(n);
const inr = (n: number) => "₹" + nf(Math.round(n));

// date and hour in india, since that's who reads the channel
export function istParts(d: Date) {
  const ist = new Date(d.getTime() + 5.5 * 3600_000);
  return { day: ist.toISOString().slice(0, 10), hour: ist.getUTCHours() };
}

type Today = {
  takenAt: string;
  india: {
    real: { usdt: number; usdc: number | null };
    usdt: { name: string; price: number; ask?: number | null }[];
    usdc: { name: string; price?: number; bid?: number | null }[];
    sbi: { ttBuy: number } | null;
  };
};

export function plan(today: Today, hist: { rows: [string, number, number | null, number, number][] }, state: State, now: Date) {
  const posts: Post[] = [];
  const next: State = { ...state, levels: LEVELS };
  const age = now.getTime() - Date.parse(today.takenAt);
  if (age > STALE_MS) return { posts, state: next, skipped: `numbers are ${Math.round(age / 60_000)} minutes old` };

  const IN = today.india;
  const main = IN.usdt[0];
  const gap = gapPct(main.price, IN.real.usdt);
  const sell = bestSell(IN, 1000);
  const bank = IN.sbi ? bankWire(1000, IN.sbi.ttBuy) : null;
  const buy = IN.usdt.map((v) => ({ name: v.name, px: v.ask ?? v.price })).sort((a, b) => a.px - b.px)[0];
  const at = now.toISOString();
  const gapLine = `The India gap is ${gap.toFixed(1)}% (${main.name}, USDT, against Coingecko's real value of ₹${nf(IN.real.usdt, 2)}).`;
  const sellLine = sell ? `Most rupees for USDC right now: ${sell.ex}, ₹${nf(sell.px, 2)} per USDC.` : "";
  const moreLine = sell && bank != null && sell.net > bank
    ? `$1,000 in USDC gets about ${inr(sell.net - bank)} more than the SBI rate, after fee and tax (estimate).`
    : "";

  const band = bandFor(gap, state.band);
  // first run only learns where we are, it doesn't announce anything
  if (state.band != null && band !== state.band) {
    if (band > state.band) {
      const lvl = LEVELS[band - 1];
      posts.push({ at, kind: "up", text: [`Above ${lvl}% now.`, gapLine, sellLine, moreLine, SITE_URL].filter(Boolean).join("\n") });
    } else {
      const lvl = LEVELS[band];
      const buyLine = buy ? `Cheapest USDT to buy: ₹${nf(buy.px, 2)} on ${buy.name}.` : "";
      posts.push({ at, kind: "down", text: [`Back below ${lvl}%.`, gapLine, buyLine, SITE_URL].filter(Boolean).join("\n") });
    }
  }
  next.band = band;

  const { day, hour } = istParts(now);
  // morning only. if the job misses 9 am to 1 pm, that day just has no note
  if (state.dailyFor !== day && hour >= 9 && hour < 13) {
    const rows = hist.rows.slice(-30);
    const avg = rows.reduce((s, r) => s + r[4], 0) / Math.max(1, rows.length);
    const dateLabel = new Date(day + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
    const lines = [
      `Morning numbers, ${dateLabel}.`,
      `${gapLine} Last 30 days it averaged ${avg.toFixed(1)}%.`,
      sellLine,
      buy ? `Cheapest USDT to buy: ₹${nf(buy.px, 2)} on ${buy.name}.` : "",
      IN.sbi ? `SBI buys dollars at ₹${nf(IN.sbi.ttBuy, 2)}.` : "",
      moreLine,
      "Not advice. Data provided by Coingecko (coingecko.com).",
      SITE_URL,
    ];
    posts.push({ at, kind: "morning", text: lines.filter(Boolean).join("\n") });
    next.dailyFor = day;
  }

  next.posts = [...state.posts, ...posts].slice(-30);
  return { posts, state: next, skipped: null };
}
