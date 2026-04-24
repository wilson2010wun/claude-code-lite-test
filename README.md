# Stocksight — Stock Analyzer

Live stock analyzer dashboard powered by **Yahoo Finance**. Pure HTML/CSS/JS — no build step.

## Features

- **Live quotes** — current price, daily change, prev close, volume, 52W range, market cap, P/E, dividend yield
- **Live chart** — 1D / 1W / 1M / 3M / 1Y / 5Y / ALL ranges, SMA 20 overlay, auto up/down color
- **Live watchlist** — batch quotes + 1-month sparklines for MSFT, NVDA, TSLA, GOOGL, AMZN (click row to load)
- **Live news** — pulled from Yahoo Finance search endpoint, scoped to current ticker
- **Search** — type any ticker (AAPL, TSLA, BTC-USD, ^GSPC, etc.) + Enter; ⌘K / Ctrl+K to focus
- **Auto-signal** — BUY / HOLD / SELL derived from period return + position in range
- **Auto-refresh** — quote re-fetches every 30s

## Data source

All data comes from Yahoo Finance public endpoints:

- `query1.finance.yahoo.com/v8/finance/chart/{SYMBOL}` — price + OHLC
- `query1.finance.yahoo.com/v7/finance/quote?symbols=...` — batch quotes
- `query1.finance.yahoo.com/v1/finance/search?q=...` — news + search

Yahoo blocks browser calls with CORS, so requests are routed through a public CORS proxy (`corsproxy.io`). Swap `PROXY` in `app.js` for your own proxy if you want to self-host.

## Run

Open `index.html` in any browser. No dependencies, no build.

```bash
open index.html
```

## Caveats

- Yahoo's endpoints are **unofficial** and can rate-limit or change format without notice.
- Public CORS proxies are best-effort — for production you'd want your own proxy or a proper API key (Finnhub, Alpha Vantage, Polygon).
- The BUY/HOLD/SELL signal is a **naive momentum heuristic**, not investment advice.

## Files

- `index.html` — markup
- `styles.css` — theme + layout
- `app.js` — Yahoo Finance data layer + UI wiring
