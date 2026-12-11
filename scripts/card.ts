// draws site/og.png, the picture people see when the link is shared (whatsapp, x, telegram)
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";

type Venue = { name: string; price?: number | null; bid?: number | null };
const today = JSON.parse(await readFile("site/data/today.json", "utf8"));
const IN = today.india;

// same rule as the page: best price you could sell a digital dollar for right now
const sells = [
  ...IN.usdc.map((v: Venue) => ({ ex: v.name, coin: "USDC", px: v.bid ?? v.price, real: IN.real.usdc })),
  ...IN.usdt.map((v: Venue) => ({ ex: v.name, coin: "USDT", px: v.bid ?? v.price, real: IN.real.usdt })),
].filter((q) => typeof q.px === "number" && q.px > 0).sort((a, b) => b.px - a.px);
const best = sells[0];
const gap = (best.px / best.real - 1) * 100;

const inr = (n: number) => "₹" + new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const when = new Date(today.takenAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const tag = `<g transform="translate(70 44) scale(0.5)">
  <path d="M60 40 C54 22 64 8 82 10 C96 12 98 26 88 30" stroke="#f2a516" stroke-width="4.5" fill="none" stroke-linecap="round"/>
  <path d="M60 28 L95 58 Q99 62 99 68 L99 132 Q99 146 85 146 L35 146 Q21 146 21 132 L21 68 Q21 62 25 58 Z" fill="#0e0e0e"/>
  <circle cx="60" cy="52" r="6.5" fill="#f3f2ef"/>
  <circle cx="46" cy="88" r="11" fill="#fff"/><circle cx="74" cy="88" r="11" fill="#fff"/>
  <circle cx="48" cy="90" r="5" fill="#0e0e0e"/><circle cx="76" cy="90" r="5" fill="#0e0e0e"/>
  <path d="M51 112 Q60 119 69 112" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <path d="M46 146 L44 157 M74 146 L76 157" stroke="#f2a516" stroke-width="4" stroke-linecap="round"/>
</g>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#f3f2ef"/>
  ${tag}
  <text x="140" y="100" font-family="Geist" font-weight="800" font-size="34" fill="#0e0e0e" letter-spacing="-1">Dollar Ka Daam</text>
  <text x="70" y="236" font-family="Geist" font-weight="500" font-size="40" fill="#555">A digital dollar sells for</text>
  <text x="66" y="370" font-family="Geist" font-weight="800" font-size="140" fill="#0e0e0e" letter-spacing="-7">${esc(inr(best.px))}</text>
  <text x="70" y="432" font-family="Geist" font-weight="800" font-size="40" fill="#0e0e0e" letter-spacing="-1">in India right now.</text>
  <text x="70" y="488" font-family="Geist" font-weight="500" font-size="36" fill="#555">It's really worth ${esc(inr(best.real))}.</text>
  <rect x="800" y="150" width="330" height="330" rx="40" fill="#0e0e0e"/>
  <text x="965" y="232" text-anchor="middle" font-family="Geist" font-weight="500" font-size="28" fill="#a3a3a3">extra, today</text>
  <text x="965" y="345" text-anchor="middle" font-family="Geist" font-weight="800" font-size="96" fill="#fff" letter-spacing="-4">+${gap.toFixed(1)}%</text>
  <rect x="855" y="390" width="220" height="52" rx="26" fill="#f2a516"/>
  <text x="965" y="425" text-anchor="middle" font-family="Geist" font-weight="800" font-size="24" fill="#0e0e0e">${esc(best.ex)}, ${best.coin}</text>
  <text x="70" y="580" font-family="Geist" font-weight="500" font-size="24" fill="#666">Updated ${esc(when)} IST. Data by CoinGecko API.</text>
</svg>`;

const fontDir = join(import.meta.dirname, "fonts");
const fontFiles = (await readdir(fontDir)).filter((f) => f.endsWith(".ttf")).map((f) => join(fontDir, f));
const png = new Resvg(svg, {
  font: { fontFiles, loadSystemFonts: false, defaultFontFamily: "Noto Sans" },
  fitTo: { mode: "width", value: 1200 },
}).render().asPng();
await writeFile("site/og.png", png);
console.log(`site/og.png: ${inr(best.px)} on ${best.ex} ${best.coin}, +${gap.toFixed(1)}%`);
