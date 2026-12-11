// 증권사 파일 가져오기. 파일은 이 기기 안에서만 읽고 어디로도 보내지 않는다.
// - 토스증권 거래내역서 PDF → 매매 기록 (js/trades.js)
// - 열 이름이 맞는 CSV(티커·수량·평단)
// - 삼성증권 파일은 샘플을 받으면 맞춘다
import { pdfTextItems, toRows } from './pdftext.js';
import { parseTossStatement, isTossStatement } from './trades.js';

export const BROKERS = {
  toss: { name: '토스증권', parse: null, pdf: true },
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

// PDF 바이트 → 거래내역. 지금은 토스증권 거래내역서만 안다.
export async function readStatementPdf(bytes, inflate) {
  const rows = toRows(await pdfTextItems(bytes, { inflate }));
  if (!rows.length) throw new Error('PDF에서 글자를 찾지 못했어요. 스캔한 그림 PDF는 읽을 수 없어요.');
  if (isTossStatement(rows)) return { ...parseTossStatement(rows), account: 'toss', brokerName: '토스증권' };
  throw new Error('아직 토스증권 거래내역서 PDF만 읽을 수 있어요.');
}

// 브라우저용 압축 풀기 (zlib 형식)
export async function browserInflate(data) {
  const ds = new DecompressionStream('deflate');
  const out = new Blob([data]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
