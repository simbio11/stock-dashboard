// 차트 탭에 보여 줄 시장 지표 목록.
// sym: 야후 기호(중계 서버가 받아 옴), brief: 브리핑 지표 표 이름(중계 서버가 없을 때 대신 보여줌),
// tv: TradingView 무료 위젯 기호(2026-12-11 위젯에서 확인, 없으면 위젯이 못 보여주는 지표),
// tvNote: 같은 지수가 위젯에 없어 비슷한 것으로 보여줄 때 안내, delay: 무료 데이터의 지연(분)
export const MARKETS = [
  { group: '미국 지수', items: [
    { sym: '^GSPC', name: 'S&P 500', brief: 'S&P 500', tv: 'FOREXCOM:SPXUSD' },
    { sym: '^IXIC', name: '나스닥', brief: '나스닥', tv: 'FOREXCOM:NSXUSD', tvNote: '나스닥 종합지수는 무료 차트에 없어 나스닥100으로 보여줘요.' },
    { sym: '^NDX', name: '나스닥100', tv: 'FOREXCOM:NSXUSD' },
    { sym: '^DJI', name: '다우', brief: '다우', tv: 'FOREXCOM:DJI' },
    { sym: '^RUT', name: '러셀 2000', brief: '러셀 2000', tv: 'FOREXCOM:US2000' },
    { sym: '^SOX', name: '필라델피아 반도체', brief: '필라델피아 반도체', tv: 'NASDAQ:SOXX', tvNote: '반도체 지수는 무료 차트에 없어 반도체 ETF(SOXX)로 보여줘요.' },
  ] },
  { group: '선물·변동성', items: [
    { sym: 'ES=F', name: 'S&P 선물', delay: 10, tv: 'FOREXCOM:SPXUSD', tvNote: 'S&P 500 지수 차트로 보여줘요.' },
    { sym: 'NQ=F', name: '나스닥 선물', delay: 10, tv: 'FOREXCOM:NSXUSD', tvNote: '나스닥100 지수 차트로 보여줘요.' },
    { sym: '^VIX', name: 'VIX', delay: 15, tv: 'CAPITALCOM:VIX' },
  ] },
  { group: '금리·환율·원자재', items: [
    { sym: '^TNX', name: '미 10년물', brief: '미 10년물', unit: '%', tv: null },
    { sym: 'KRW=X', name: '달러/원', brief: '달러/원', unit: '원', tv: 'FX_IDC:USDKRW' },
    { sym: 'GC=F', name: '금', brief: '금(선물)', delay: 10, tv: 'TVC:GOLD' },
    { sym: 'CL=F', name: 'WTI', brief: 'WTI(선물)', delay: 10, tv: 'TVC:USOIL' },
  ] },
  { group: '한국', items: [
    { sym: '^KS11', name: '코스피', brief: '코스피', delay: 20, tv: null },
    { sym: '^KQ11', name: '코스닥', brief: '코스닥', delay: 20, tv: null },
  ] },
];

export const CRYPTO = [{ sym: 'BTC-USD', name: '비트코인', brief: '비트코인', tv: 'COINBASE:BTCUSD' }];

export const ALL_MARKETS = [...MARKETS.flatMap((g) => g.items), ...CRYPTO];
export const marketOf = (sym) => ALL_MARKETS.find((m) => m.sym === sym) || null;
export const isMarket = (sym) => Boolean(marketOf(sym));

// TradingView 차트 기호: 시장 지표는 목록대로, 미국 종목은 티커 그대로(거래소는 TradingView가 찾음)
export function tvSymbol(sym) {
  const m = marketOf(sym);
  if (m) return m.tv;
  return String(sym).replace('.', '_'); // BRK.B → BRK_B (TradingView 표기)
}

// 브리핑 지표 표에서 같은 이름의 값을 찾는다 (가격은 "5,133.45" 같은 글자)
export function briefIndicator(d, m) {
  if (!d || !m.brief) return null;
  const row = (d.indicators || []).find((i) => i.name === m.brief);
  if (!row) return null;
  return { price: row.price, change: row.change, dir: row.dir, date: d.date };
}

// 미국 정규장 상태 (뉴욕 시각 기준, 휴장일은 따지지 않음)
// 뉴욕증시 정규장 휴장일(주말 제외). 해마다 거래소 공지로 늘려 적는다.
export const NYSE_HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
]);

function nyParts(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return { wd: p.weekday, date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const tradingDay = (p) => p.wd !== 'Sat' && p.wd !== 'Sun' && !NYSE_HOLIDAYS.has(p.date);

// 미국 장 상태: open(정규장) · pre(프리마켓) · post(애프터마켓) · closed. 휴장일은 closed.
export function usMarket(now = Date.now()) {
  const p = nyParts(now);
  if (!tradingDay(p)) return 'closed';
  const m = p.min;
  if (m >= 570 && m < 960) return 'open';
  if (m >= 240 && m < 570) return 'pre';
  if (m >= 960 && m < 1200) return 'post';
  return 'closed';
}

// 가장 최근에 열렸던 정규장 날짜(뉴욕 기준 YYYY-MM-DD). 지금 정규장이면 오늘.
export function lastSessionDate(now = Date.now()) {
  for (let i = 0; i < 12; i++) {
    const p = nyParts(now - i * 86400000);
    if (!tradingDay(p)) continue;
    if (i === 0 && p.min < 570) continue; // 오늘 장이 아직 안 열렸으면 그 전 거래일
    return p.date;
  }
  return null;
}

// "12/11(금)" — 뉴욕 날짜를 짧게
export function sessionLabel(date) {
  if (!date) return '';
  const [y, m, dd] = date.split('-').map(Number);
  const wd = '일월화수목금토'[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  return `${m}/${dd}(${wd})`;
}

// 다음 정규장 시작 시각(ms). 지금 정규장이면 null.
export function nextUsOpen(now = Date.now()) {
  if (usMarket(now) === 'open') return null;
  for (let i = 0; i < 12; i++) {
    const p = nyParts(now + i * 86400000);
    if (!tradingDay(p)) continue;
    const [y, mo, d] = p.date.split('-').map(Number);
    let t = Date.UTC(y, mo - 1, d, 13, 30); // 서머타임(UTC−4) 9:30
    if (nyParts(t).min !== 570) t += 3600000; // 표준시(UTC−5)
    if (t > now) return t;
  }
  return null;
}

// 한국 시간으로 "12/15(월) 밤 11:30"
export function seoulWhen(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const h = Number(p.hour);
  const part = h < 6 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : '밤';
  const h12 = h > 12 ? h - 12 : h;
  return `${p.month}/${p.day}(${p.weekday}) ${part} ${h12}:${p.minute}`;
}
export const US_MARKET_TEXT = { open: '미국 정규장 열림', pre: '미국 프리마켓', post: '미국 애프터마켓', closed: '미국 장 마감' };

// TradingView 무료 위젯(아이프레임). 키·서버 없이 TradingView가 직접 실제 시세를 보여 준다.
const TV_WIDGET = 'https://www.tradingview-widget.com/embed-widget';
const tvWidgetUrl = (kind, cfg) => `${TV_WIDGET}/${kind}/?locale=kr#${encodeURIComponent(JSON.stringify({ locale: 'kr', ...cfg }))}`;
const UP = 'rgba(224, 49, 61, 1)';

// 중계 서버 없이 볼 시장 지표: 위젯이 보여 주는 기호만 (2026-12-12 위젯에서 확인)
export const TV_OVERVIEW_TABS = [
  { title: '미국 지수', symbols: [
    { s: 'FOREXCOM:SPXUSD', d: 'S&P 500' }, { s: 'FOREXCOM:NSXUSD', d: '나스닥100' }, { s: 'FOREXCOM:DJI', d: '다우' },
    { s: 'FOREXCOM:US2000', d: '러셀 2000' }, { s: 'NASDAQ:SOXX', d: '반도체 ETF (SOXX)' },
  ] },
  { title: '변동성·원자재', symbols: [{ s: 'CAPITALCOM:VIX', d: 'VIX' }, { s: 'TVC:GOLD', d: '금' }, { s: 'TVC:USOIL', d: 'WTI' }] },
  { title: '환율', symbols: [{ s: 'FX_IDC:USDKRW', d: '달러/원' }] },
];
export function tvOverviewUrl({ theme = 'light', tabs = TV_OVERVIEW_TABS } = {}) {
  return tvWidgetUrl('market-overview', {
    colorTheme: theme, dateRange: '1D', showChart: true, width: '100%', height: '100%', isTransparent: true,
    showSymbolLogo: false, showFloatingTooltip: true, tabs,
    plotLineColorGrowing: UP, plotLineColorFalling: 'rgba(37, 99, 235, 1)',
    belowLineFillColorGrowing: 'rgba(224, 49, 61, 0.12)', belowLineFillColorFalling: 'rgba(37, 99, 235, 0.12)',
    belowLineFillColorGrowingBottom: 'rgba(224, 49, 61, 0)', belowLineFillColorFallingBottom: 'rgba(37, 99, 235, 0)',
    symbolActiveColor: 'rgba(13, 122, 107, 0.12)',
  });
}
// 한 기호의 현재가 한 줄
export function tvQuoteUrl(sym, { theme = 'light' } = {}) {
  return tvWidgetUrl('single-quote', { symbol: tvSymbol(sym), width: '100%', colorTheme: theme, isTransparent: true });
}

// TradingView 무료 차트(아이프레임). 데이터는 TradingView가 직접 보여주고 앱은 꺼내 쓰지 않는다.
export function tvEmbedUrl(sym, { theme = 'light', interval = '5' } = {}) {
  const q = new URLSearchParams({
    symbol: tvSymbol(sym), interval, theme, style: '1', locale: 'kr', timezone: 'Asia/Seoul',
    hide_side_toolbar: '1', allow_symbol_change: '0', saveimage: '0', withdateranges: '1',
  });
  return `https://s.tradingview.com/widgetembed/?${q}`;
}
