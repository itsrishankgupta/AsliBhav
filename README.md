# AsliBhav

## Website: [itsrishankgupta.github.io/AsliBhav](https://itsrishankgupta.github.io/AsliBhav/)

## Demo video (2 min 39 s): [youtu.be/DBPvGCQ41hA](https://youtu.be/DBPvGCQ41hA)

[![Watch the AsliBhav demo on YouTube](docs/video.png)](https://youtu.be/DBPvGCQ41hA)

The real price of your dollars and Solana tokens in India. In India, "asli bhav" means the real price. Until 15 Dec this project was called Dollar Ka Daam.

On 10 Dec 2026, a digital dollar (USDC) sold for ₹101.65 in India while it was really worth ₹92.74. That's 9.6% extra. So if you got paid $500 in USDC, selling it on an Indian exchange got you about ₹2,692 more than the SBI rate, even after the fee and India's 30% crypto tax.

AsliBhav shows that gap every hour, with every way to turn your dollars into rupees, best first.

## Judges: 60 seconds

1. Open the [live page](https://itsrishankgupta.github.io/AsliBhav/). The first line answers "what do I get for my dollars today". Change $1,000 to your amount.
2. Tap "I'm buying crypto" to see the other side: what $1,000 of USDT, or of any of 40 Solana tokens, costs in rupees on each Indian exchange after its fee, cheapest first, and how much of that is the extra.
3. Open [Solana tokens in rupees](https://itsrishankgupta.github.io/AsliBhav/solana.html). Every Solana token you can buy with rupees, against its world price and its price on Solana. Tap SOL to see all four exchanges side by side.
4. Scroll to [the 1-year chart](https://itsrishankgupta.github.io/AsliBhav/#chart). It went from about 1% to a peak of 15.5% on 21 Nov 2026.
5. Tap "Check the latest proof yourself". Your browser rehashes our saved data and reads the hash from Solana. Every day is on the [proof page](https://itsrishankgupta.github.io/AsliBhav/verify.html).
6. Read [what we can't measure](https://itsrishankgupta.github.io/AsliBhav/method.html). I'd rather you hear the limits from me.

## Why I built this

A lot of people in India now get paid in USDC on Solana. Superteam bounties, freelance work, remote jobs. The first question is always the same: do I send it to my bank, or sell it here? Nobody shows the actual rupees side by side, after fees and tax, today. The answer changes a lot. A year ago the extra was about 1%. In November it hit 15.5%.

So I fetch every price that matters once an hour, do the maths the way India's tax rules work, and show it in one place.

![Phone](docs/phone.png)

## What's on the page

- **What you get.** Type the dollars you got. You see the bank (SBI rate), each Indian exchange (after its fee and tax on the extra) and transfer apps like Wise, best first. The headline only counts an exchange you can actually cash out from today, and never one that I know doesn't take USDC sent on Solana.
- **Buying with rupees.** The other mode asks how many dollars of crypto you're buying, and which: USDT or any of the 40 Solana tokens. It shows what that costs in rupees on every Indian exchange after its fee, cheapest first, and how much of it is the extra over the world price. It uses the live buy price where an exchange publishes one, otherwise the last trade, tagged as such. On 15 Dec at 2:06 am IST, $1,000 of SOL cost ₹1,00,103 on KoinBX with its fee, against ₹92,123 at the world price, and ₹7,733 of that was the extra.
- **Can you even send it there?** Each exchange says whether it takes USDC on Solana. WazirX and Coinbase publish their networks, and I read both every hour. Coinbase takes USDC on Solana. WazirX takes it on Ethereum only, so it gets a "no Solana" tag (I also checked both apps on 12 Dec). I read Coinbase's status page every hour: from 9 Nov to 10 Dec its rupee withdrawals were down, and the page tagged it "cash-out down". Now it says withdrawals can take up to 72 hours, so the page quotes that next to Coinbase.
- **Solana tokens in rupees.** A second page lists every coin whose home chain is Solana and that you can buy with rupees on CoinDCX, WazirX, KoinBX or Coinbase (40 tokens on 15 Dec). For each one: the lowest Indian last trade, how far it sits above Coingecko's world price, what that means on ₹10,000, and the price on Solana DEXes from Coingecko's onchain data. On 15 Dec at 12:50 am IST the middle token cost 11.0% more in India. Busy tokens sat at +8.3% and quiet ones at +11.6%, so the less a token trades here, the more you pay.
- **A year of it.** The Solana page charts every day for a year: the extra on the middle Solana token, the middle half of tokens, and the dollar's own extra. They move together. Over 364 days the middle token sat a median 0.5 points above the dollar (8 days in 10 between -0.3 and +1.0), and both peaked on 21 Nov 2026, the middle token at 16.4%. So most of what Indians pay extra for Solana tokens is the price of the dollar itself. Coinbase's rupee withdrawal outage (9 Nov to 10 Dec 2026) is shaded as a dated event, not as a cause.
- **Already have USDC on Solana?** A box on the Solana page compares a Jupiter swap with selling the USDC for rupees and buying the token in India. On 15 Dec at 2:06 am IST, $1,000 swapped on Solana got 17.69 SOL. Selling on Coinbase and buying on KoinBX got 17.21 SOL, after fees and about ₹2,664 of tax on the sale. The extra mostly cancels out, but the tax and the two fees don't. Change the amount or token and the page asks Jupiter for a fresh quote.
- **The board.** Real value next to the best Indian price, and every Indian price below it. Sell prices use the live bid, buy prices the live ask. Never the last trade.
- **The gap over a year.** CoinDCX's daily close against Coingecko's real value at the same moment.
- **Alerts (not switched on yet).** The code for a public Telegram channel is written and tested: it posts when the gap crosses 10%, 12% or 15%, plus one short note every morning. The channel hasn't posted anything yet, so the page hides the alert card until it does.
- **Proof.** Each day's data is hashed and the hash goes on Solana. Anyone can check it.

![Desktop](docs/desktop.png)

![Solana tokens page](docs/solana.png)

## How Coingecko API is used

Coingecko is where the core numbers come from. Every hour the collector calls:

| Endpoint | What for |
|---|---|
| `/simple/price?ids=tether,usd-coin&vs_currencies=inr` | Real value of a digital dollar in rupees |
| `/coins/tether/tickers?exchange_ids=coindcx,wazirx` | The India price of USDT. Stale tickers are dropped. India's prices sit far from the global one, and that distance is the gap itself, so a price marked as far off stays only if it's fresh and busy, and the page says so |
| `/coins/usd-coin/tickers?exchange_ids=coindcx,wazirx,gdax` | USDC prices in India, including Coinbase Exchange |
| `/coins/tether/market_chart?vs_currency=inr&days=365&interval=daily` | Real value for each day of the 1-year chart |
| `/exchanges/{wazirx,koinbazar,gdax}/tickers?coin_ids=...` | Last rupee trades for Solana tokens on WazirX, KoinBX and Coinbase |
| `/simple/price?ids=<40 solana tokens>&vs_currencies=inr,usd` | World price of each Solana token |
| `/onchain/simple/networks/solana/token_price/<mints>` | Price of each token on Solana DEXes, up to 100 mints a call |

Once a day, `npm run solhistory` pulls `/coins/{id}/market_chart?vs_currency=inr&days=365` for each of the 39 tokens CoinDCX lists, against CoinDCX's own daily closes.

Also once a day, `npm run tokens` builds the Solana token list with `/coins/markets?category=solana-ecosystem`, `/coins/markets` (top 2,000, to match CoinDCX symbols to the right coin), `/exchanges/{id}/tickers` and `/coins/{id}` (the home chain, cached for a week).

CoinDCX prices, and the live buy and sell prices on every exchange, come from each exchange's own API. If you sell, you get the best buyer's price right now, and that's the number I need.

The key goes in a request header, never in a URL, so it never ends up in the saved data.

## How Solana is used

- **The money itself.** The person this is for gets paid in USDC on Solana. So the page checks, every hour, whether each exchange takes USDC on Solana. WazirX's API lists Ethereum only for USDC. Coinbase's list includes Solana, and I only count it if the mint is the real USDC mint (`EPjFWdd5...`). The page also tells you to check the deposit screen before sending.
- **Solana token prices.** The Solana tokens page uses each token's mint address and its price on Solana DEXes from Coingecko's onchain API, so you can see the Indian price, the world price and the Solana price side by side. Each row links to the token's Solana pools on GeckoTerminal.
- **Jupiter quotes.** Every hour the collector saves a $1,000 USDC quote from Jupiter for each token (38 of 40 had a route on 15 Dec), and the page asks Jupiter again for your own amount. That's the "swap on Solana" side of the comparison.
- **Proof that I didn't change the numbers.** Every hourly snapshot keeps the SHA-256 of each raw response. After each day ends (UTC), `scripts/prove.ts` hashes that day's list of snapshots and writes it in a Solana memo, signed by one proof wallet:
  ```
  aslibhav <day> snapshots:<count> manifest-sha256:<hash> usdt:<x>% sol:<y>% tokens:<z>%
  ```
- **The day's numbers on Solana.** From 15 Dec, the memo also carries the day's medians: the dollar's extra, SOL's extra at the cheapest Indian exchange, and the middle Solana token's extra. So the record on Solana can be read without this site, and the verify page works the numbers out again from the files and checks they match.
- **Checking it without trusting me.** The [verify page](https://itsrishankgupta.github.io/AsliBhav/verify.html) downloads the files, hashes them in your browser, and reads the memo straight from a public Solana RPC node with `getTransaction`.

## Run it yourself

You need Node 24 or newer. No API key needed to look at it: the repo has real saved data.

```sh
npm ci
npm run dev          # http://localhost:5173, uses the saved data in site/data
npm test             # the money maths and the alert rules
npm run typecheck
```

To fetch fresh numbers:

```sh
cp .env.example .env # COINGECKO_API_KEY is optional. without it the free API is slow
npm run tokens       # the solana token list (once a day is enough)
npm run solhistory   # a year of solana tokens in india (needs npm run backfill first)
npm run collect      # one snapshot into site/data/snapshots/<day>/<time>Z.json
npm run backfill     # rebuild the 1-year India history
npm run card         # redraw the share image (site/og.png)
npm run alert -- --dry   # see what the Telegram channel would post
npm run prove        # write yesterday's hash on Solana (devnet unless SOLANA_RPC_URL says otherwise)
```

`.github/workflows/update.yml` runs all of this every hour and publishes `site/` to GitHub Pages. It needs the secrets `COINGECKO_API_KEY`, `SOLANA_PROOF_KEY` and `TELEGRAM_BOT_TOKEN`, and the variables `SOLANA_RPC_URL` and `TELEGRAM_CHANNEL`.

## The data

Everything is plain JSON, no key needed:

- `site/data/today.json`: the latest snapshot. Every source has its URL, fetch time and SHA-256
- `site/data/snapshots/<day>/<time>Z.json`: every hourly snapshot since 10 Dec 2026
- `site/data/history-in.json`: India, one row a day for a year
- `site/data/sol-tokens.json`: the Solana token list, with the rule and every coin left out
- `site/data/history-sol.json`: a year of the Solana token extra, one row a day, plus each token's distance from the dollar
- `site/data/proofs.json`: every proof on Solana

You can also embed the chart:

```html
<iframe src="https://itsrishankgupta.github.io/AsliBhav/embed.html" width="100%" height="400" style="border:0" loading="lazy" title="India's digital dollar gap"></iframe>
```

![Chart](docs/chart.png)

## Limits

The full list is on the [method page](https://itsrishankgupta.github.io/AsliBhav/method.html). The big ones:

- We use the best price on each order book, so a big sale gets less than we show.
- CoinDCX's fee is the lowest tier on its fees page. Coinbase's fee is my guess. WazirX's is live from its API.
- Tax is an estimate: 30% plus cess on the profit only, not the whole sale. It assumes you got the USDC recently, and values it the cautious way. The [method page](https://itsrishankgupta.github.io/AsliBhav/method.html#tax) has the sections of the law. Ask a CA.
- SBI calls its sheet "reference rates" for ₹10 lakh to ₹20 lakh. Your bank will likely give a bit less.
- A missed hour has no snapshot. I never fill gaps.

## Credits

Data provided by [Coingecko](https://www.coingecko.com/?utm_source=aslibhav&utm_medium=referral). Order books from CoinDCX, WazirX and Coinbase public APIs. Swap quotes from Jupiter's public quote API. KoinBX fees from the API behind its fees page. Bank rate from SBI's daily forex card rate sheet. Transfer quotes from Wise's public comparison. Fonts: Geist and Noto Sans (SIL Open Font License, see `scripts/fonts/README.txt`).

Built during Long Tail, the Coingecko API hackathon on Solana, starting 10 Dec 2026.

Not financial or tax advice.
