// the money maths. the page and the tests both use this file

export const TAX = 0.312; // 30% + 4% cess. surcharge left out on purpose
export const DCX_FEE = 0.0059; // coindcx 0.5% fee + 18% gst on the fee
export const TDS = 0.01;
// trading fee + 18% gst on the fee, per exchange. used only when we can't read it live.
// coindcx: 0.5% from its fees page, lowest tier. coinbase publishes no india retail fee, 0.6% is our guess
export const FEES = { CoinDCX: 0.0059, WazirX: 0.00472, Coinbase: 0.00708 };

export const gapPct = (local, real) => (local / real - 1) * 100;

// selling usdc on an indian exchange. 30% tax only hits the extra over what it was worth
// when you got it, and fees can't be deducted (only cost of acquisition can)
export function sellInIndia(usd, { indiaPrice, realPrice, fee = DCX_FEE, tax = TAX }) {
  const gross = usd * indiaPrice;
  const gain = Math.max(0, gross - usd * realPrice);
  const feePaid = gross * fee;
  const taxPaid = gain * tax;
  return { gross, gain, feePaid, taxPaid, tds: gross * TDS, net: gross - feePaid - taxPaid };
}

export const bankWire = (usd, ttBuy) => usd * ttBuy;

// transfer apps: wise's comparison gives a rate and a flat fee for a given amount
export const viaApp = (usd, { rate, fee }) => (usd > fee ? (usd - fee) * rate : 0);

// pick the quote list made for the amount closest to what the person typed
export function closestQuotes(byAmount, usd) {
  const sizes = Object.keys(byAmount).map(Number).sort((a, b) => a - b);
  let best = sizes[0];
  for (const s of sizes) if (Math.abs(s - usd) < Math.abs(best - usd)) best = s;
  return { size: best, quotes: byAmount[best] ?? [] };
}

// wazirx's fee comes live from its api, the rest from FEES
export const feeFor = (india, venue, coin = "usdc") => {
  const live = india.liveFees?.[venue]?.[coin];
  return typeof live === "number" ? { rate: live, live: true } : { rate: FEES[venue] ?? DCX_FEE, live: false };
};

// open outages from the exchange's own status page, like coinbase's inr withdrawals
export const noticeFor = (india, venue) => (india.notices ?? []).find((n) => n.venue === venue) ?? null;

// can you send usdc on solana straight to this exchange? wazirx and coinbase list their
// networks publicly (read every hour). yes = solana listed, no = listed without solana,
// unknown = the exchange doesn't publish them
// not checked yet. we count it as usable, and the page says nothing either way about its networks
const QUIET = ["CoinDCX"];

export function solanaDeposit(india, venue, coin = "usdc") {
  const nets = india.depositNetworks?.[venue]?.[coin];
  if (!Array.isArray(nets)) return { status: QUIET.includes(venue) ? "quiet" : "unknown", nets: [] };
  return { status: nets.some((n) => n.id === "sol") ? "yes" : "no", nets: nets.map((n) => n.name.replace(/\s*\(.*\)$/, "")) };
}

// every way to sell usdc for rupees right now, most rupees first
export function sellRoutes(india, usd) {
  const real = india.real.usdc ?? india.real.usdt;
  const out = [];
  for (const v of india.usdc) {
    const px = v.bid ?? v.price;
    if (typeof px !== "number" || px <= 0) continue;
    const fee = feeFor(india, v.name);
    out.push({ ...sellInIndia(usd, { indiaPrice: px, realPrice: real, fee: fee.rate }), ex: v.name, px, fee, notice: noticeFor(india, v.name), solana: solanaDeposit(india, v.name) });
  }
  return out.sort((a, b) => b.net - a.net);
}

// best one you can actually cash out from today
export const bestSell = (india, usd) => {
  const all = sellRoutes(india, usd);
  return all.find((r) => !r.notice?.blocking) ?? all[0] ?? null;
};

// the route the headline talks about. it has to cash out today, and take usdc sent on
// solana: confirmed first, then "doesn't say". never one that we know doesn't take it
export function headlineSell(routes) {
  const open = routes.filter((r) => !r.notice?.blocking);
  return open.find((r) => r.solana.status === "yes" || r.solana.status === "quiet") ?? open.find((r) => r.solana.status === "unknown") ?? null;
}

export function buyInIndia(inr, { indiaPrice, realPrice }) {
  const got = inr / indiaPrice;
  return { got, fair: inr / realPrice, extra: inr - got * realPrice };
}
