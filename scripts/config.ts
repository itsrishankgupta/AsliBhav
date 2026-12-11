// countries on the board. india gets everything, the rest get the board only
export type Country = {
  id: string;
  name: string;
  fiat: string;
  sym: string;
  dp: number;
  venues: { ex: string; name: string }[];
  note?: string;
};

export const COUNTRIES: Country[] = [
  { id: "in", name: "India", fiat: "inr", sym: "₹", dp: 2, venues: [{ ex: "coindcx", name: "CoinDCX" }, { ex: "wazirx", name: "WazirX" }] },
  {
    id: "ar", name: "Argentina", fiat: "ars", sym: "ARS ", dp: 2, venues: [{ ex: "bitso", name: "Bitso" }],
    note: "Compared with CoinGecko's peso rate, not the official wholesale rate.",
  },
  { id: "kr", name: "South Korea", fiat: "krw", sym: "₩", dp: 0, venues: [{ ex: "upbit", name: "Upbit" }, { ex: "bithumb", name: "Bithumb" }] },
  { id: "mx", name: "Mexico", fiat: "mxn", sym: "MX$", dp: 2, venues: [{ ex: "bitso", name: "Bitso" }] },
  { id: "tr", name: "Turkey", fiat: "try", sym: "₺", dp: 2, venues: [{ ex: "btcturk", name: "BtcTurk" }] },
];

export const FIATS = [...new Set(COUNTRIES.map((c) => c.fiat))];

export const SITE_URL = "https://itsrishankgupta.github.io/DollarKaDaam/";

// sizes we ask wise's comparison about, so the page can pick the closest one
export const APP_AMOUNTS = [100, 500, 1000, 2500];
