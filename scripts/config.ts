// india only. usdt/inr on these exchanges, via coingecko. coindcx first, it has the longest history
export const USDT_VENUES = [
  { ex: "coindcx", name: "CoinDCX" },
  { ex: "wazirx", name: "WazirX" },
];

// exchanges on the solana tokens page. all four are on the fiu-ind list (lok sabha usq 5805, 30 mar 2026).
// koinpark isn't, so it's left out. coindcx comes from its own api, it has the full list
export const SOL_VENUES: { name: string; cg: string | null }[] = [
  { name: "CoinDCX", cg: null },
  { name: "WazirX", cg: "wazirx" },
  { name: "KoinBX", cg: "koinbazar" },
  { name: "Coinbase", cg: "gdax" },
];

export const SITE_URL = "https://itsrishankgupta.github.io/AsliBhav/";

// sizes we ask wise's comparison about, so the page can pick the closest one
export const APP_AMOUNTS = [100, 500, 1000, 2500];
