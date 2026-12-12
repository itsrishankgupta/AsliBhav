# Dollar Ka Daam

On 10 Dec 2026, a digital dollar (USDC) sold for ₹101.65 in India while it was really worth ₹92.74. That's 9.6% extra. So if you got paid $500 in USDC, selling it on an Indian exchange got you about ₹2,692 more than the SBI rate, even after the fee and India's 30% crypto tax.

Dollar Ka Daam shows that gap every hour, with every way to turn your dollars into rupees, best first.

Live: https://itsrishankgupta.github.io/DollarKaDaam/

## Judges: 60 seconds

1. Open the [live page](https://itsrishankgupta.github.io/DollarKaDaam/). The first line answers "what do I get for my dollars today". Change $500 to your amount.
2. Tap "I'm buying crypto" to see the other side: how much of your rupees is the extra.
3. Scroll to [the 1-year chart](https://itsrishankgupta.github.io/DollarKaDaam/#chart). It went from about 1% to a peak of 15.5% on 21 Nov 2026.
4. Tap "Check the latest proof yourself". Your browser rehashes our saved data and reads the hash from Solana. Every day is on the [proof page](https://itsrishankgupta.github.io/DollarKaDaam/verify.html).
5. Read [what we can't measure](https://itsrishankgupta.github.io/DollarKaDaam/method.html). I'd rather you hear the limits from me.

## Why I built this

A lot of people in India now get paid in USDC on Solana. Superteam bounties, freelance work, remote jobs. The first question is always the same: do I send it to my bank, or sell it here? Nobody shows the actual rupees side by side, after fees and tax, today. The answer changes a lot. A year ago the extra was about 1%. In November it hit 15.5%.

So I fetch every price that matters once an hour, do the maths the way India's tax rules work, and show it in one place.

![Phone](docs/phone.png)

## What's on the page

- **What you get.** Type the dollars you got. You see the bank (SBI rate), each Indian exchange (after its fee and tax on the extra) and transfer apps like Wise, best first. The headline only counts an exchange you can actually cash out from today, and never one that I know doesn't take USDC sent on Solana.
- **Can you even send it there?** Each exchange says whether it takes USDC on Solana. WazirX and Coinbase publish their networks, and I read both every hour. Coinbase takes USDC on Solana. WazirX takes it on Ethereum only, so it gets a "no Solana" tag (I also checked both apps on 12 Dec). CoinDCX doesn't publish its list, so the page tells you to check its deposit screen first. I read Coinbase's status page every hour: from 9 Nov to 10 Dec its rupee withdrawals were down, and the page tagged it "cash-out down". Now it says withdrawals can take up to 72 hours, so the page quotes that next to Coinbase.
- **The board.** Real value next to the best Indian price, and every Indian price below it. Sell prices use the live bid, buy prices the live ask. Never the last trade.
- **The gap over a year.** CoinDCX's daily close against CoinGecko's real value at the same moment.
- **Alerts.** A public Telegram channel posts when the gap crosses 10%, 12% or 15%, plus one short note every morning.
- **Proof.** Each day's data is hashed and the hash goes on Solana. Anyone can check it.

![Desktop](docs/desktop.png)

## How CoinGecko API is used

CoinGecko is where the core numbers come from. Every hour the collector calls:

| Endpoint | What for |
|---|---|
| `/simple/price?ids=tether,usd-coin&vs_currencies=inr` | Real value of a digital dollar in rupees |
| `/coins/tether/tickers?exchange_ids=coindcx,wazirx` | The India price of USDT. Stale tickers are dropped. CoinGecko also flags prices far from the global price, which is the gap itself, so I keep a flagged one only if it's fresh and busy, and say so on the page |
| `/coins/usd-coin/tickers?exchange_ids=coindcx,wazirx,gdax` | USDC prices in India, including Coinbase Exchange |
| `/coins/tether/market_chart?vs_currency=inr&days=365&interval=daily` | Real value for each day of the 1-year chart |

I take bid and ask from each exchange's own API, because if you sell, you get the best buyer's price right now.

The key goes in a request header, never in a URL, so it never ends up in the saved data.

## How Solana is used

- **The money itself.** The person this is for gets paid in USDC on Solana. So the page checks, every hour, whether each exchange takes USDC on Solana. WazirX's API lists Ethereum only for USDC. Coinbase's list includes Solana, and I only count it if the mint is the real USDC mint (`EPjFWdd5...`). CoinDCX doesn't publish its networks, so the page says so and tells you to check the deposit screen before sending.
- **Proof that I didn't change the numbers.** Every hourly snapshot keeps the SHA-256 of each raw response. After each day ends (UTC), `scripts/prove.ts` hashes that day's list of snapshots and writes it in a Solana memo, signed by one proof wallet:
  ```
  dollar-ka-daam <day> snapshots:<count> manifest-sha256:<hash>
  ```
- **Checking it without trusting me.** The [verify page](https://itsrishankgupta.github.io/DollarKaDaam/verify.html) downloads the files, hashes them in your browser, and reads the memo straight from a public Solana RPC node with `getTransaction`.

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
- `site/data/proofs.json`: every proof on Solana

You can also embed the chart:

```html
<iframe src="https://itsrishankgupta.github.io/DollarKaDaam/embed.html" width="100%" height="400" style="border:0" loading="lazy" title="India's digital dollar gap"></iframe>
```

![Chart](docs/chart.png)

## Limits

The full list is on the [method page](https://itsrishankgupta.github.io/DollarKaDaam/method.html). The big ones:

- We use the best price on each order book, so a big sale gets less than we show.
- CoinDCX's fee is the lowest tier on its fees page. Coinbase's fee is my guess. WazirX's is live from its API.
- CoinDCX doesn't publish which networks it takes deposits on, so I can't say if it takes USDC on Solana.
- Tax is an estimate: 30% plus cess on the profit only, not the whole sale. It assumes you got the USDC recently, and values it the cautious way. The [method page](https://itsrishankgupta.github.io/DollarKaDaam/method.html#tax) has the sections of the law. Ask a CA.
- SBI calls its sheet "reference rates" for ₹10 lakh to ₹20 lakh. Your bank will likely give a bit less.
- A missed hour has no snapshot. I never fill gaps.

## Credits

Data by [CoinGecko API](https://www.coingecko.com/en/api). Order books from CoinDCX, WazirX and Coinbase public APIs. Bank rate from SBI's daily forex card rate sheet. Transfer quotes from Wise's public comparison. Fonts: Geist and Noto Sans (SIL Open Font License, see `scripts/fonts/README.txt`).

Built during Long Tail, the CoinGecko API hackathon on Solana, starting 10 Dec 2026.

Not financial or tax advice.
