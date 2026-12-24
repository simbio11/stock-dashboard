// 증권사 거래내역 → 매매 기록 → 보유 수량·평단 다시 계산 (화면과 떨어진 순수 계산)
// 토스증권 '거래내역서' PDF 표를 읽는다. 이름·계좌번호 같은 개인 정보는 읽지도 저장하지도 않는다.

// ISIN → 티커. 확실한 것만 둔다. 모르는 ISIN은 가져오기 화면에서 사용자가 티커를 적는다.
export const ISIN_TICKER = {
  US25459W4583: 'SOXL', US25461H2913: 'SOXS', US74347R2067: 'QLD', US46436E7186: 'SGOV',
  US67066G1040: 'NVDA', US5949181045: 'MSFT', US0378331005: 'AAPL', US30303M1027: 'META',
  US0231351067: 'AMZN', US11135F1012: 'AVGO', US5951121038: 'MU', US46625H1005: 'JPM',
  US5324571083: 'LLY', US30231G1022: 'XOM', US1491231015: 'CAT', US6516391066: 'NEM',
  US1912161007: 'KO', US5949724083: 'MSTR', US46090E1038: 'QQQ', US78462F1030: 'SPY',
  US74347X8314: 'TQQQ', US02079K3059: 'GOOGL', US88160R1014: 'TSLA', US8740391003: 'TSM',
};

const DATE = /^(\d{4})\.(\d{2})\.(\d{2})$/;
const NUM = /^-?[\d,]+(\.\d+)?$/;
const USD_CELL = /^\(\$\s*(-?[\d,]+(?:\.\d+)?)\)$/;
const ISIN = /([A-Z]{2}[A-Z0-9]{9}\d)/;
const toNum = (t) => Number(String(t).replace(/,/g, ''));

export function isTossStatement(rows) {
  const text = rows.slice(0, 30).map((r) => r.text).join('\n');
  return text.includes('거래내역서') && text.includes('거래일자');
}

// rows: pdftext.toRows 결과 [{cells:[{text}], text}]
export function parseTossStatement(rows) {
  if (!isTossStatement(rows)) throw new Error('토스증권 거래내역서 PDF가 아닌 것 같아요.');
  let section = null;
  let period = null;
  const trades = [];
  const events = [];
  const cash = {};
  let cur = null;
  const close = () => {
    if (!cur) return;
    if (cur.section === 'usd') finishUsd(cur, trades, events, cash);
    else finishKrw(cur, trades, events, cash);
    cur = null;
  };
  for (const r of rows) {
    const cells = r.cells.map((c) => c.text);
    const t = r.text;
    const pm = /(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*~\s*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/.exec(t);
    if (!period && pm && t.includes('조회 기간')) {
      const d = (y, m, dd) => `${y}-${m.padStart(2, '0')}-${dd.padStart(2, '0')}`;
      period = { from: d(pm[1], pm[2], pm[3]), to: d(pm[4], pm[5], pm[6]) };
      continue;
    }
    if (t.startsWith('원화 거래내역')) { close(); section = 'krw'; continue; }
    if (t.startsWith('달러 거래내역')) { close(); section = 'usd'; continue; }
    if (!section || cells[0] === '거래일자' || /^[\d/\s]+$/.test(t) || t.startsWith('발급일자')) { if (t.startsWith('발급일자')) close(); continue; }
    const dm = DATE.exec(cells[0]);
    if (dm) {
      close();
      const rest = cells.slice(1);
      let k = rest.length;
      while (k > 1 && NUM.test(rest[k - 1])) k -= 1;
      cur = {
        section,
        date: `${dm[1]}-${dm[2]}-${dm[3]}`,
        kind: rest[0] || '',
        name: rest.slice(1, k).join(' '),
        nums: rest.slice(k).map(toNum),
        usd: [],
        isin: '',
      };
      const im = ISIN.exec(cur.name);
      if (im) cur.isin = im[1];
      continue;
    }
    if (!cur) continue;
    for (const c of cells) {
      const um = USD_CELL.exec(c);
      if (um) cur.usd.push(toNum(um[1]));
      else {
        const im = ISIN.exec(c);
        if (im && !cur.isin) cur.isin = im[1];
        else if (!im && !/^\(?\$/.test(c)) cur.name += c; // 줄 바뀐 이름 이어 붙이기
      }
    }
  }
  close();
  return { broker: 'toss', period, trades, events, cash };
}

const cleanName = (n) => n.replace(/\([A-Z]{2}[A-Z0-9]{9}\d\)/, '').trim();

// 달러 표: 숫자 열 (뒤에서부터) 잔액, 잔고, 변제, 제세금, 수수료, 단가, 정산금액, 거래대금, 거래수량, [환율]
// 달러 줄: 거래대금, 정산금액, 단가, 수수료, 제세금, 변제, 잔액
function finishUsd(c, trades, events, cash) {
  const n = c.nums;
  const at = (i) => n[n.length - i];
  const qty = at(9);
  const bal = at(2);
  const fx = n.length >= 10 ? at(10) : 0;
  const [amount, settle, price, fee, tax, , cashUsd] = c.usd;
  if (Number.isFinite(cashUsd)) cash.usd = { amount: cashUsd, date: c.date };
  const side = c.kind === '구매' ? 'buy' : c.kind === '판매' ? 'sell' : null;
  if (side && c.isin) {
    trades.push({
      date: c.date, side, isin: c.isin, name: cleanName(c.name), qty, price: price || (qty ? amount / qty : 0),
      fee: fee || 0, tax: tax || 0, amount: amount || 0, settle: settle || 0, bal, fx, currency: 'USD', cash: cashUsd,
    });
  } else {
    events.push({ date: c.date, kind: c.kind, isin: c.isin, name: c.isin ? cleanName(c.name) : '', amount: amount || 0, currency: 'USD' });
  }
}

// 원화 표: 뒤에서부터 잔액, 잔고, 변제, 제세금, 거래세, 수수료, 단가, 정산금액, 거래대금, 거래수량, [환율]
function finishKrw(c, trades, events, cash) {
  const n = c.nums;
  const at = (i) => n[n.length - i];
  if (Number.isFinite(at(1))) cash.krw = { amount: at(1), date: c.date };
  const side = c.kind === '구매' ? 'buy' : c.kind === '판매' ? 'sell' : null;
  const code = (/\((\d{6}|[A-Z]{2}[A-Z0-9]{9}\d)\)/.exec(c.name) || [])[1] || c.isin;
  if (side && code) {
    trades.push({
      date: c.date, side, isin: code, name: cleanName(c.name.replace(/\(\d{6}\)/, '')), qty: at(10), price: at(7),
      fee: at(6) || 0, tax: (at(5) || 0) + (at(4) || 0), amount: at(9), settle: at(8), bal: at(2), fx: 0, currency: 'KRW', cash: at(1),
    });
  } else {
    // 입출금 줄의 이름 칸에는 보낸 사람 이름이 들어가므로, 종목이 아닐 땐 이름을 버린다
    events.push({ date: c.date, kind: c.kind, isin: code || '', name: code ? cleanName(c.name) : '', amount: at(9) || 0, currency: 'KRW' });
  }
}

// 같은 거래를 두 번 넣지 않기 위한 열쇠 (겹치는 기간 파일을 또 올려도 안전)
export const tradeKey = (t) => [t.date, t.side, t.isin, t.qty, t.price, ...[t.bal, t.cash].map((x) => (Number.isFinite(x) ? x : ''))].join('|');

// 이미 있는 거래는 그대로 두되, 환율이 비어 있던 것(예전 버전이 저장)은 새 파일 것으로 채운다
export function mergeTrades(old = [], add = []) {
  const at = new Map();
  const out = [];
  for (const t of [...old, ...add]) {
    const k = tradeKey(t);
    if (!at.has(k)) { at.set(k, out.length); out.push(t); } else if (!(out[at.get(k)].fx > 0) && t.fx > 0) out[at.get(k)] = { ...out[at.get(k)], fx: t.fx };
  }
  // 날짜순, 같은 날은 들어온 순서 그대로 (Array sort는 안정적)
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// 잔고가 k배로 바뀐 것이 주식 분할·병합 때문인지: 딱 떨어지는 배수이고 가격도 거꾸로 그만큼 바뀌었을 때만
function looksSplit(k, priceRatio) {
  const r = k >= 1 ? k : 1 / k;
  const even = Math.abs(r - Math.round(r)) < 0.01 || Math.abs(r - 1.5) < 0.01;
  return r > 1.4 && r <= 100 && even && Math.abs(Math.log(priceRatio * k)) < 0.35;
}

// 종목별로 보유 수량·평단(수수료 빼고, 이동평균)·실현 손익을 다시 계산한다.
// priorAvg: { [isin]: 기간 전 보유분 평단 } — 모르면 비워 둔다(그럼 첫 거래가로 어림하고 estimated 표시).
// sells: 판 것마다 { date, qty, usd(수수료 빼기 전), krw(산 날·판 날 환율, 수수료·세금 뺌), guess(산 값을 모르는 주식이 섞임), noFx(환율을 몰라 fxNow로 셈) }
export function rebuildPositions(trades, { priorAvg = {}, fxNow = 0 } = {}) {
  const by = new Map();
  for (const t of trades) (by.get(t.isin) || by.set(t.isin, []).get(t.isin)).push(t);
  const out = [];
  for (const [isin, list] of by) {
    const first = list[0];
    const pre = Math.max(0, first.side === 'buy' ? first.bal - first.qty : first.bal + first.qty) || 0;
    const known = Number(priorAvg[isin]) > 0;
    const preAvg = known ? Number(priorAvg[isin]) : first.price;
    let qty = pre;
    let cost = pre * preAvg;
    let krw = cost * ((list.find((t) => t.fx > 0) || {}).fx || fxNow); // 산 값(원). 전부터 있던 것은 산 날 환율을 몰라 첫 거래일 환율로
    let guess = pre > 0 && !known; // 지금 든 것에 산 값을 모르는 주식이 섞여 있는지
    let noFx = false;
    let realized = 0;
    let fees = 0;
    let mismatch = false; // 파일에 없는 거래가 있음
    let split = false; // 분할·병합으로 보고 맞춤
    let wentZero = false;
    const sells = [];
    for (const [i, t] of list.entries()) {
      // 거래 전 잔고가 맞지 않으면 먼저 맞춘다
      const before = t.side === 'buy' ? t.bal - t.qty : t.bal + t.qty;
      if (Number.isFinite(before) && before > -1e-6 && Math.abs(qty - before) > 1e-6) {
        const k = qty > 0 ? before / qty : 0;
        if (k > 0 && looksSplit(k, t.price / list[i - 1].price)) split = true;
        else {
          mismatch = true;
          if (k > 0) { cost *= k; krw *= k; } else { cost = before * t.price; krw = cost * (t.fx > 0 ? t.fx : fxNow); }
          if (before > qty) guess = true; // 어디서 온 주식인지 모름
        }
        qty = Math.max(0, before);
      }
      const fee = (t.fee || 0) + (t.tax || 0);
      const fx = t.fx > 0 ? t.fx : fxNow;
      fees += fee;
      if (t.side === 'buy') {
        qty += t.qty;
        cost += t.qty * t.price;
        krw += (t.qty * t.price + fee) * fx;
        if (!(t.fx > 0)) noFx = true;
      } else {
        const avg = qty > 0 ? cost / qty : t.price;
        const q = Math.min(t.qty, qty);
        const part = qty > 0 ? q / qty : 0;
        const gain = q * (t.price - avg);
        realized += gain;
        sells.push({ date: t.date, qty: q, usd: gain, krw: (q * t.price - fee) * fx - krw * part, guess, noFx: noFx || !(t.fx > 0) });
        qty -= q;
        cost -= q * avg;
        krw -= krw * part;
      }
      if (qty <= 1e-9) { qty = 0; cost = 0; krw = 0; guess = false; noFx = false; wentZero = true; }
    }
    const last = list[list.length - 1];
    out.push({
      isin, name: last.name, currency: last.currency, qty, avg: qty > 0 ? cost / qty : 0,
      // 기간 중 한 번이라도 0주가 됐으면 기간 전 평단은 지금 평단에 영향이 없다
      pre, preKnown: pre === 0 || known, estimated: pre > 0 && !known && !wentZero && qty > 0,
      realized, fees, trades: list.length, firstDate: first.date, lastDate: last.date, mismatch, split, sells,
    });
  }
  return out;
}

export function tickerFor(isin, map = {}) {
  return map[isin] || ISIN_TICKER[isin] || '';
}
