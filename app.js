// Stocksight — live Yahoo Finance data layer
//
// Yahoo Finance has no official public API and blocks browser requests with
// CORS. We route all calls through a public CORS proxy so this works from a
// static `file://` or GitHub Pages deploy with zero backend.
//
// Endpoints used (Yahoo Finance v7/v8, same data yahoo.com loads):
//   /v8/finance/chart/{SYMBOL}?range=..&interval=..   — price + chart
//   /v7/finance/quote?symbols=A,B,C                   — batch watchlist quotes
//   /v1/finance/search?q=..                           — ticker search
//
// If Yahoo or the proxy is unreachable we fall back to a clear error state.

const YF_BASE = 'https://query1.finance.yahoo.com';
const PROXY = 'https://corsproxy.io/?'; // public CORS proxy; swap if needed

const yfUrl = (path) => PROXY + encodeURIComponent(YF_BASE + path);

const state = {
  symbol: 'AAPL',
  range: '5d',
  interval: '15m',
  watchlist: ['MSFT', 'NVDA', 'TSLA', 'GOOGL', 'AMZN'],
};

// ---------- formatters ----------
const fmt = {
  price: (n) => n == null ? '—' : '$' + Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  pct: (n) => n == null ? '—' : (n >= 0 ? '+' : '') + Number(n).toFixed(2) + '%',
  signed: (n) => n == null ? '—' : (n >= 0 ? '+$' : '-$') + Math.abs(n).toFixed(2),
  bigNum: (n) => {
    if (n == null) return '—';
    const abs = Math.abs(n);
    if (abs >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (abs >= 1e9)  return '$' + (n / 1e9).toFixed(2)  + 'B';
    if (abs >= 1e6)  return '$' + (n / 1e6).toFixed(2)  + 'M';
    return '$' + n.toLocaleString();
  },
  vol: (n) => {
    if (n == null) return '—';
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K';
    return String(n);
  },
};

// ---------- Yahoo fetchers ----------
async function fetchJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

async function yfChart(symbol, range, interval) {
  const url = yfUrl(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`);
  const data = await fetchJSON(url);
  const res = data?.chart?.result?.[0];
  if (!res) throw new Error('No chart data');
  return res;
}

async function yfQuotes(symbols) {
  const url = yfUrl(`/v7/finance/quote?symbols=${symbols.map(encodeURIComponent).join(',')}`);
  const data = await fetchJSON(url);
  return data?.quoteResponse?.result || [];
}

// ---------- chart rendering ----------
function buildPath(points, w, h, padTop = 10, padBot = 10) {
  if (!points.length) return '';
  const xs = points.map((_, i) => (i / (points.length - 1)) * w);
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = (max - min) || 1;
  const ys = points.map(v => padTop + (1 - (v - min) / span) * (h - padTop - padBot));
  let d = `M${xs[0].toFixed(2)},${ys[0].toFixed(2)}`;
  for (let i = 1; i < xs.length; i++) d += ` L${xs[i].toFixed(2)},${ys[i].toFixed(2)}`;
  return { d, xs, ys };
}

function sma(values, window) {
  const out = [];
  for (let i = 0; i < values.length; i++) {
    if (i < window - 1) { out.push(null); continue; }
    let sum = 0;
    for (let j = i - window + 1; j <= i; j++) sum += values[j];
    out.push(sum / window);
  }
  return out;
}

function renderChart(closes) {
  const W = 600, H = 220;
  const line = buildPath(closes, W, H);
  const lineEl = document.getElementById('chartLine');
  const areaEl = document.getElementById('chartArea');
  const smaEl = document.getElementById('chartSMA');
  if (!line.d) { lineEl.setAttribute('d', ''); areaEl.setAttribute('d', ''); smaEl.setAttribute('d', ''); return; }
  lineEl.setAttribute('d', line.d);
  // area: down to bottom-right, bottom-left, close
  const lastX = line.xs[line.xs.length - 1].toFixed(2);
  const firstX = line.xs[0].toFixed(2);
  areaEl.setAttribute('d', `${line.d} L${lastX},${H} L${firstX},${H} Z`);
  // color by direction
  const up = closes[closes.length - 1] >= closes[0];
  const color = up ? '#34d399' : '#f87171';
  lineEl.setAttribute('stroke', color);
  areaEl.setAttribute('fill', up ? 'url(#area)' : 'rgba(248,113,113,0.18)');
  // SMA 20 overlay (skip nulls)
  const window = Math.min(20, Math.max(2, Math.floor(closes.length / 4)));
  const smaVals = sma(closes, window);
  const smaClean = smaVals.map((v, i) => v == null ? closes[i] : v);
  const s = buildPath(smaClean, W, H);
  smaEl.setAttribute('d', s.d || '');
}

function renderSparkline(svg, closes) {
  if (!closes?.length) { svg.innerHTML = ''; return; }
  const w = 80, h = 24;
  const min = Math.min(...closes), max = Math.max(...closes), span = (max - min) || 1;
  const pts = closes.map((v, i) => {
    const x = (i / (closes.length - 1)) * w;
    const y = h - ((v - min) / span) * h;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const up = closes[closes.length - 1] >= closes[0];
  svg.innerHTML = `<polyline points="${pts}" fill="none" stroke="${up ? '#34d399' : '#f87171'}" stroke-width="2"/>`;
}

// ---------- main ticker render ----------
async function loadTicker(symbol, range, interval) {
  const sub = document.getElementById('chartSub');
  sub.textContent = `Loading ${symbol}…`;
  setLiveStatus('loading', 'Fetching Yahoo…');

  try {
    const res = await yfChart(symbol, range, interval);
    const meta = res.meta || {};
    const quote = res.indicators?.quote?.[0] || {};
    const closes = (quote.close || []).filter(v => v != null);
    const price = meta.regularMarketPrice ?? closes[closes.length - 1];
    const prevClose = meta.chartPreviousClose ?? meta.previousClose;
    const change = prevClose ? price - prevClose : 0;
    const changePct = prevClose ? (change / prevClose) * 100 : 0;

    // header
    document.getElementById('tickerSymbol').textContent = meta.symbol || symbol;
    document.getElementById('tickerCompany').textContent =
      (meta.longName || meta.shortName || meta.symbol || symbol) + ' · ' + (meta.exchangeName || meta.fullExchangeName || '');
    document.getElementById('tickerPrice').textContent = fmt.price(price);

    const pill = document.getElementById('tickerPill');
    pill.textContent = (change >= 0 ? '▲ ' : '▼ ') + fmt.pct(changePct);
    pill.className = 'pill ' + (change >= 0 ? 'pill-up' : 'pill-down');

    const chg = document.getElementById('tickerChange');
    chg.textContent = `${fmt.signed(change)} today`;
    chg.className = 'price-change ' + (change >= 0 ? 'up' : 'down');

    // chart
    renderChart(closes);
    sub.textContent = `${rangeLabel(range)} · ${meta.currency || 'USD'} · Yahoo Finance`;

    // stats
    setStat('prevClose', fmt.price(prevClose));
    setStat('range52w', meta.fiftyTwoWeekLow && meta.fiftyTwoWeekHigh
      ? `${fmt.price(meta.fiftyTwoWeekLow)} – ${fmt.price(meta.fiftyTwoWeekHigh)}`
      : '—');
    setStat('volume', fmt.vol(meta.regularMarketVolume || (quote.volume || []).slice(-1)[0]));

    // remaining stats require the /quote endpoint
    try {
      const [q] = await yfQuotes([symbol]);
      if (q) {
        setStat('marketCap', fmt.bigNum(q.marketCap));
        setStat('peRatio', q.trailingPE ? q.trailingPE.toFixed(2) : '—');
        setStat('dividendYield', q.trailingAnnualDividendYield != null
          ? (q.trailingAnnualDividendYield * 100).toFixed(2) + '%' : '—');
      }
    } catch (e) { /* stats are best-effort */ }

    // analyzer (naive signal from recent momentum)
    computeSignal(closes, changePct);

    setLiveStatus('live', `● Live · ${symbol}`);
  } catch (err) {
    console.error(err);
    sub.textContent = 'Failed to load — Yahoo/proxy blocked';
    setLiveStatus('error', '● Offline');
    document.getElementById('tickerCompany').textContent = 'Data unavailable';
  }
}

function rangeLabel(r) {
  return { '1d':'Today', '5d':'Last week', '1mo':'Last month', '3mo':'Last 3 months', '1y':'Last year', '5y':'Last 5 years', 'max':'All time' }[r] || r;
}

function setStat(key, val) {
  const el = document.querySelector(`[data-stat="${key}"]`);
  if (el) el.textContent = val;
}

function setLiveStatus(kind, text) {
  const el = document.getElementById('liveStatus');
  if (!el) return;
  el.textContent = text;
  el.dataset.state = kind;
}

// ---------- analyzer ----------
function computeSignal(closes, changePct) {
  if (closes.length < 10) return;
  const last = closes[closes.length - 1];
  const first = closes[0];
  const periodChange = ((last - first) / first) * 100;
  const hi = Math.max(...closes), lo = Math.min(...closes);
  const posInRange = ((last - lo) / (hi - lo)) * 100;

  let signal = 'HOLD', risk = 'Medium', confidence = 50, cls = 'hold';
  if (periodChange > 5 && posInRange > 60) { signal = 'BUY'; confidence = Math.min(90, 60 + periodChange); cls = 'buy'; risk = 'Medium'; }
  else if (periodChange < -5 && posInRange < 40) { signal = 'SELL'; confidence = Math.min(90, 60 + Math.abs(periodChange)); cls = 'sell'; risk = 'High'; }
  else { signal = 'HOLD'; confidence = 55; cls = 'hold'; }

  const box = document.getElementById('signalBox');
  const val = document.getElementById('signalValue');
  box.className = 'signal ' + cls;
  val.textContent = signal;
  val.style.color = signal === 'BUY' ? 'var(--up)' : signal === 'SELL' ? 'var(--down)' : 'var(--warn)';
  document.getElementById('signalConfidence').textContent = Math.round(confidence) + '%';
  document.getElementById('signalRisk').textContent = risk;

  const list = document.getElementById('insightsList');
  list.innerHTML = '';
  const items = [
    { up: periodChange >= 0, text: `Period return: ${fmt.pct(periodChange)} over selected range.` },
    { up: changePct >= 0, text: `Today: ${fmt.pct(changePct)} vs previous close.` },
    { up: posInRange >= 50, text: `Trading at ${posInRange.toFixed(0)}% of recent range (${fmt.price(lo)} – ${fmt.price(hi)}).` },
    { up: last >= (closes.reduce((a,b)=>a+b,0)/closes.length), text: `Price is ${last >= (closes.reduce((a,b)=>a+b,0)/closes.length) ? 'above' : 'below'} the period average.` },
  ];
  items.forEach(it => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="bullet ${it.up ? 'up' : 'down'}"></span> ${it.text}`;
    list.appendChild(li);
  });
}

// ---------- watchlist ----------
async function loadWatchlist() {
  const body = document.getElementById('watchlistBody');
  try {
    const quotes = await yfQuotes(state.watchlist);
    body.innerHTML = '';
    // fetch sparkline data in parallel (1mo daily)
    const sparks = await Promise.all(state.watchlist.map(s =>
      yfChart(s, '1mo', '1d').then(r => (r.indicators.quote[0].close || []).filter(v => v != null)).catch(() => [])
    ));
    quotes.forEach((q, i) => {
      const tr = document.createElement('tr');
      tr.style.cursor = 'pointer';
      const up = (q.regularMarketChangePercent || 0) >= 0;
      tr.innerHTML = `
        <td><strong>${q.symbol}</strong><span class="muted">${q.shortName || q.longName || ''}</span></td>
        <td>${fmt.price(q.regularMarketPrice)}</td>
        <td class="${up ? 'up' : 'down'}">${fmt.pct(q.regularMarketChangePercent)}</td>
        <td><svg viewBox="0 0 80 24" class="spark" data-idx="${i}"></svg></td>
      `;
      tr.addEventListener('click', () => selectSymbol(q.symbol));
      body.appendChild(tr);
      renderSparkline(tr.querySelector('svg.spark'), sparks[i]);
    });
    if (!quotes.length) body.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:24px">No data</td></tr>';
  } catch (err) {
    console.error(err);
    body.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--down);padding:24px">Failed to load watchlist</td></tr>';
  }
}

// ---------- news (from chart endpoint meta, plus fallback) ----------
async function loadNews(symbol) {
  const list = document.getElementById('newsList');
  try {
    // Yahoo search endpoint returns news alongside quotes
    const url = yfUrl(`/v1/finance/search?q=${encodeURIComponent(symbol)}&newsCount=6&quotesCount=0`);
    const data = await fetchJSON(url);
    const news = (data.news || []).slice(0, 6);
    if (!news.length) { list.innerHTML = '<li><div class="news-title" style="color:var(--muted)">No news available.</div></li>'; return; }
    list.innerHTML = '';
    news.forEach(n => {
      const li = document.createElement('li');
      const ago = n.providerPublishTime ? timeAgo(n.providerPublishTime * 1000) : '';
      li.innerHTML = `
        <div class="news-meta"><span class="src">${escapeHtml(n.publisher || 'Yahoo')}</span> · <span>${ago}</span></div>
        <div class="news-title"><a href="${n.link}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none">${escapeHtml(n.title)}</a></div>
        <div class="news-tags">${(n.relatedTickers || []).slice(0,3).map(t => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>
      `;
      list.appendChild(li);
    });
  } catch (err) {
    list.innerHTML = '<li><div class="news-title" style="color:var(--down)">News unavailable.</div></li>';
  }
}

function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.floor(s/60) + 'm ago';
  if (s < 86400) return Math.floor(s/3600) + 'h ago';
  return Math.floor(s/86400) + 'd ago';
}
function escapeHtml(s) { return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

// ---------- control flow ----------
async function selectSymbol(sym) {
  state.symbol = String(sym).toUpperCase();
  await loadTicker(state.symbol, state.range, state.interval);
  loadNews(state.symbol);
}

// ---------- UI wiring ----------
document.querySelectorAll('#rangeTabs .range').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#rangeTabs .range').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.range = btn.dataset.range;
    state.interval = btn.dataset.interval;
    loadTicker(state.symbol, state.range, state.interval);
  });
});

document.querySelectorAll('.chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
  });
});

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    item.classList.add('active');
  });
});

// Search: enter to load ticker
const searchInput = document.getElementById('searchInput');
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const v = searchInput.value.trim();
    if (v) { selectSymbol(v); searchInput.blur(); }
  }
});

// ⌘K / Ctrl+K
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

// Refresh
document.getElementById('refreshBtn').addEventListener('click', () => {
  loadTicker(state.symbol, state.range, state.interval);
  loadWatchlist();
  loadNews(state.symbol);
});

// Add to watchlist
document.getElementById('addWatchBtn').addEventListener('click', () => {
  const sym = prompt('Add ticker to watchlist (e.g. META):');
  if (!sym) return;
  const up = sym.trim().toUpperCase();
  if (!state.watchlist.includes(up)) {
    state.watchlist.push(up);
    loadWatchlist();
  }
});

// Run Full Analysis
document.getElementById('runAnalysisBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.textContent = 'Analyzing…';
  btn.disabled = true;
  await loadTicker(state.symbol, state.range, state.interval);
  btn.textContent = 'Analysis Complete ✓';
  setTimeout(() => { btn.textContent = 'Run Full Analysis'; btn.disabled = false; }, 1500);
});

// Auto-refresh quote every 30s
setInterval(() => {
  loadTicker(state.symbol, state.range, state.interval);
}, 30_000);

// ---------- boot ----------
loadTicker(state.symbol, state.range, state.interval);
loadWatchlist();
loadNews(state.symbol);

console.log('Stocksight live data ready.');
