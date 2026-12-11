// 증권사 파일 가져오기. 토스증권·삼성증권 파일은 실제 샘플을 받아서 맞출 자리만 있다.
// 지금은 열 이름이 맞는 CSV(티커·수량·평단)만 읽는다. 파일은 이 기기 안에서만 읽고 어디로도 보내지 않는다.

export const BROKERS = {
  toss: { name: '토스증권', parse: null },
  samsung: { name: '삼성증권', parse: null },
};

// 따옴표·쉼표를 지키는 간단한 CSV 읽기 (탭 구분도 읽음)
export function parseCsv(text) {
  const src = String(text).replace(/^﻿/, '');
  const delim = (src.split('\n')[0].match(/\t/g) || []).length > (src.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

const COLS = {
  ticker: ['티커', '종목코드', '심볼', 'symbol', 'ticker', '코드'],
  qty: ['수량', '보유수량', '잔고수량', 'qty', 'quantity', 'shares'],
  avg: ['평단', '평균단가', '매입단가', '평균매입가', '평균가', '매입가', 'avg', 'average', 'avg_price', 'cost'],
};

// 열 이름으로 티커·수량·평단을 찾는 일반 CSV. 못 찾으면 무엇이 없는지 알려준다.
export function parseGenericCsv(text, account = 'other') {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('표에 내용이 없어요.');
  const head = rows[0].map((h) => h.toLowerCase().replace(/\s/g, ''));
  const find = (names) => head.findIndex((h) => names.some((n) => h === n.toLowerCase() || h.includes(n.toLowerCase())));
  const idx = { ticker: find(COLS.ticker), qty: find(COLS.qty), avg: find(COLS.avg) };
  const missing = Object.entries(idx).filter(([, v]) => v < 0).map(([k]) => ({ ticker: '티커', qty: '수량', avg: '평단' }[k]));
  if (missing.length) throw new Error(`열을 못 찾았어요: ${missing.join(', ')}`);
  const num = (v) => Number(String(v).replace(/[,\s$₩원]/g, ''));
  return rows.slice(1).map((r) => ({ ticker: r[idx.ticker], qty: num(r[idx.qty]), avg: num(r[idx.avg]), account }))
    .filter((h) => h.ticker && h.qty > 0 && Number.isFinite(h.avg));
}

export function importFile(text, account) {
  const b = BROKERS[account];
  if (b && b.parse) return b.parse(text, account);
  try {
    return parseGenericCsv(text, account);
  } catch (e) {
    if (b) throw new Error(`${b.name} 파일 형식은 아직 맞추지 않았어요. 샘플 파일을 받으면 바로 읽게 만들게요. (${e.message})`);
    throw e;
  }
}
