// 티커 → 한글 종목 이름. 목록에 없으면 그날 브리핑의 테마·인기 종목 이름(한글일 때만)을 쓰고,
// 그것도 없으면 티커를 그대로 보여준다.
export const KO_NAMES = {
  NVDA: '엔비디아', MSFT: '마이크로소프트', AAPL: '애플', META: '메타', AMZN: '아마존',
  AVGO: '브로드컴', MU: '마이크론', JPM: 'JP모건', LLY: '일라이 릴리', XOM: '엑슨모빌',
  CAT: '캐터필러', NEM: '뉴몬트', KO: '코카콜라', RKLB: '로켓랩', MSTR: '스트래티지',
  QLD: '나스닥100 2배 ETF', QQQ: '나스닥100 ETF', SPY: 'S&P500 ETF', SGOV: '초단기 국채 ETF',
  TQQQ: '나스닥100 3배 ETF', SOXL: '반도체 3배 ETF', VOO: 'S&P500 ETF(뱅가드)',
  WMT: '월마트', PG: 'P&G', COST: '코스트코', V: '비자', MA: '마스터카드', CME: 'CME 그룹',
  TSLA: '테슬라', HD: '홈디포', ASTS: 'AST 스페이스모바일', CRM: '세일즈포스', ORCL: '오라클',
  COIN: '코인베이스', HOOD: '로빈후드', ABBV: '애브비', ISRG: '인튜이티브 서지컬',
  MCD: '맥도날드', LMT: '록히드 마틴', RTX: 'RTX', PLTR: '팔란티어', AMD: 'AMD',
  TSM: 'TSMC', NBIS: '네비우스', DIS: '디즈니', 'BRK-B': '버크셔 해서웨이', 'BRK.B': '버크셔 해서웨이',
  GOOGL: '알파벳', GOOG: '알파벳', NUE: '뉴코', HON: '허니웰', NFLX: '넷플릭스',
  INTC: '인텔', QCOM: '퀄컴', ARM: 'ARM', SMCI: '슈퍼마이크로', IONQ: '아이온큐',
  UNH: '유나이티드헬스', BAC: '뱅크오브아메리카', GS: '골드만삭스', MS: '모건스탠리',
  CRWD: '크라우드스트라이크', PANW: '팔로알토', NOW: '서비스나우', ADBE: '어도비',
  UBER: '우버', SHOP: '쇼피파이', SOFI: '소파이', IBIT: '비트코인 ETF', GLD: '금 ETF',
  TLT: '미국 장기국채 ETF', VAL: '발라리스', CVX: '셰브런', PEP: '펩시코', JNJ: '존슨앤드존슨',
  MRK: '머크', NVO: '노보 노디스크', ASML: 'ASML', MRVL: '마벨', ANET: '아리스타',
  VRT: '버티브', CEG: '컨스텔레이션 에너지', VST: '비스트라', OKLO: '오클로', SMR: '뉴스케일',
  RDDT: '레딧', APP: '앱러빈', SNOW: '스노우플레이크', DELL: '델', BA: '보잉', GE: 'GE 에어로스페이스',
};

const HANGUL = /[가-힣]/;

// 그날 브리핑에서 이름을 모은다 (테마 덱·실시간 인기)
export function namesFrom(d) {
  const out = {};
  const add = (t, n) => { if (t && n && HANGUL.test(n) && !out[t]) out[t] = n; };
  for (const th of d?.themes || []) for (const s of th.stocks || []) add(s.ticker, s.name);
  for (const r of d?.popular?.rows || []) add(r.ticker, r.name);
  return out;
}

// 사용자가 검색해서 넣은 종목 이름 (기기에 저장, 브라우저가 시작할 때 채움)
let SAVED = {};
export function useSavedNames(o) { SAVED = o && typeof o === 'object' ? { ...o } : {}; }
export function savedNames() { return { ...SAVED }; }

export function nameOf(ticker, extra = {}) {
  return KO_NAMES[ticker] || extra[ticker] || SAVED[ticker] || ticker;
}

// 이름과 티커를 함께 보여주는 작은 HTML 조각 (이름이 없으면 티커만)
export function nameTag(ticker, extra = {}, esc = (s) => s) {
  const n = nameOf(ticker, extra);
  return n === ticker ? `<b>${esc(ticker)}</b>`
    : `<b>${esc(n)}</b> <small class="muted tk-sub">${esc(ticker)}</small>`;
}
