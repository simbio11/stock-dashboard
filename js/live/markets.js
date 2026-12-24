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

// ---- 미국 장 시간 (뉴욕 시각 기준) ----
// 휴장일과 13시에 일찍 끝나는 날(주말 제외). 거래소 공식 달력에서 옮겼다(2026-12-24 확인). 해마다 늘려 적는다.
// https://www.nyse.com/trade/hours-calendars
export const NYSE_HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
  '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25',
]);
export const NYSE_EARLY = new Set(['2026-11-27', '2026-12-24', '2027-11-26', '2028-07-03', '2028-11-24']);
// 23시간 거래(나스닥·NYSE Arca)의 밤 세션: 전날 21시~4시, 한국은 낮. 첫 밤 세션의 거래일.
// 다음 날이 거래일일 때만 열린다(그래서 휴장 전날 밤과 일찍 끝난 날 밤에는 없다). 20~21시는 쉰다.
const NIGHT_FROM = '2026-12-07';

const NY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});
function nyParts(t) {
  const p = Object.fromEntries(NY.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const dayNo = (date) => { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const addDays = (date, n) => new Date(dayNo(date) + n * 86400000).toISOString().slice(0, 10);
export const tradingDay = (date) => ![0, 6].includes(new Date(dayNo(date)).getUTCDay()) && !NYSE_HOLIDAYS.has(date);
// 뉴욕 날짜 + 그날 몇 분 → 시각(ms). 서머타임이면 UTC−4, 아니면 UTC−5
function nyTime(date, min) {
  const t = dayNo(date) + min * 60000 + 4 * 3600000;
  return nyParts(t).min === min ? t : t + 3600000;
}

// 어느 시각이 어느 거래일의 어느 때인지: state = open(정규장) · pre(프리마켓) · post(애프터마켓) · night(밤 세션, 한국 낮) · closed
// date는 그 시각이 속한 거래일(밤 세션은 다음 거래일 것), start·end는 그 때의 시작과 끝(ms), early는 일찍 끝나는 날
export function usSession(t = Date.now()) {
  const { date, min } = nyParts(t);
  const at = (state, day, from, to) => ({ state, date: day, start: from, end: to, early: NYSE_EARLY.has(day) });
  if (tradingDay(date)) {
    const [shut, over] = NYSE_EARLY.has(date) ? [780, 1020] : [960, 1200];
    if (min < 240) { if (date >= NIGHT_FROM) return at('night', date, nyTime(addDays(date, -1), 1260), nyTime(date, 240)); }
    else if (min < 570) return at('pre', date, nyTime(date, 240), nyTime(date, 570));
    else if (min < shut) return at('open', date, nyTime(date, 570), nyTime(date, shut));
    else if (min < over) return at('post', date, nyTime(date, shut), nyTime(date, over));
  }
  const next = addDays(date, 1);
  if (min >= 1260 && tradingDay(next) && next >= NIGHT_FROM) return at('night', next, nyTime(date, 1260), nyTime(next, 240));
  return { state: 'closed', date: null, start: null, end: null, early: false };
}
export const usMarket = (now = Date.now()) => usSession(now).state;
// 체결 시각으로 본 때. 종가는 마감 시각이 찍혀 오니(Finnhub는 16:00) 마감 뒤 1분까지는 정규장 종가로 본다.
// 일찍 끝나는 날에도 16:00으로 올 수 있어 같이 받아 준다.
export function tradeSession(t) {
  const s = usSession(t);
  const close = s.state === 'post' && (t - s.start < 60000 || (s.early && t === s.start + 3 * 3600000));
  return { ...s, close, regular: close || s.state === 'open' };
}

// 가장 최근에 열렸던 정규장 날짜(뉴욕 기준 YYYY-MM-DD). 지금 정규장이면 오늘.
export function lastSessionDate(now = Date.now()) {
  const p = nyParts(now);
  let day = p.min < 570 ? addDays(p.date, -1) : p.date; // 오늘 장이 아직 안 열렸으면 그 전 거래일
  for (let i = 0; i < 12; i++, day = addDays(day, -1)) if (tradingDay(day)) return day;
  return null;
}
// 그 거래일 바로 앞 거래일
export const prevSession = (date) => { let day = addDays(date, -1); while (!tradingDay(day)) day = addDays(day, -1); return day; };

// 브리핑 종목표 가격이 어느 거래일 종가인지. 브리핑은 한국 아침에 나오니, 적혀 있지 않으면 그 직전에 끝난 거래일이다.
export function briefSession(d) {
  if (d && d.master_table && d.master_table.price_date) return d.master_table.price_date;
  return d && d.date ? lastSessionDate(Date.parse(`${d.date}T08:00:00+09:00`)) : null;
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
  let day = nyParts(now).date;
  for (let i = 0; i < 12; i++, day = addDays(day, 1)) {
    if (tradingDay(day) && nyTime(day, 570) > now) return nyTime(day, 570);
  }
  return null;
}

// 한국 시간으로 "새벽 3:00", "밤 11:30"
const seoulParts = (t) => Object.fromEntries(new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
export function seoulTime(t) {
  const p = seoulParts(t);
  const h = Number(p.hour);
  return `${h < 6 ? '새벽' : h < 12 ? '오전' : h < 19 ? '오후' : '밤'} ${h > 12 ? h - 12 : h}:${p.minute}`;
}
// "12/15(월) 밤 11:30"
export function seoulWhen(t) {
  const p = seoulParts(t);
  return `${p.month}/${p.day}(${p.weekday}) ${seoulTime(t)}`;
}

export const US_MARKET_TEXT = { open: '미국 정규장 열림', pre: '미국 프리마켓', post: '미국 애프터마켓', night: '미국 낮 거래(주간거래)', closed: '미국 장 마감' };

// 화면에 적을 장 시간 한 벌: 지금 상태, 정규장이 언제 끝나거나 열리는지, 일찍 끝나는 날인지
export function usClock(now = Date.now()) {
  const s = usSession(now);
  const open = s.state === 'open' ? s.start : nextUsOpen(now);
  const day = open ? usSession(open) : null; // 지금 또는 다음 정규장
  const early = day && day.early ? `${seoulTime(day.end)}에 일찍 끝나요` : '';
  return {
    state: s.state,
    text: US_MARKET_TEXT[s.state],
    until: s.end ? seoulTime(s.end) : '',
    next: s.state !== 'open' && open ? seoulWhen(open) : '',
    early,
  };
}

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
