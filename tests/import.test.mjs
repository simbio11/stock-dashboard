// 토스증권 거래내역서 PDF 읽기 시험. 실제 파일 대신 같은 모양의 가짜 PDF로 본다(tests/fake-statement.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { pdfTextItems, toRows, parseCMap } from '../js/pdftext.js';
import { parseTossStatement, rebuildPositions, mergeTrades, tickerFor } from '../js/trades.js';
import { readStatementPdf } from '../js/importers.js';
import { createStore, planTradeImport } from '../js/store.js';
import { renderImportPreview, readImportForm } from '../js/render/portfolio.js';
import { makePdf, fakeStatement, NAMEX } from './fake-statement.mjs';

const inflate = async (d) => new Uint8Array(inflateSync(d));

test('PDF 글자 꺼내기: 2바이트 글자표·압축·뒤에 덧붙인 갱신본', async () => {
  const pdf = makePdf([[{ x: 57, y: 500, text: '거래내역서 ABC' }, { x: 300, y: 500.5, text: '12,345' }, { x: 57, y: 480, text: '둘째 줄' }]], { update: true });
  const items = await pdfTextItems(pdf, { inflate });
  assert.equal(items.length, 3);
  const rows = toRows(items);
  assert.deepEqual(rows.map((r) => r.text), ['거래내역서 ABC 12,345', '둘째 줄']);
  await assert.rejects(() => pdfTextItems(new Uint8Array([1, 2, 3]), { inflate }), /PDF 파일이 아니에요/);
});

test('글자표(ToUnicode) bfrange 읽기', () => {
  const m = parseCMap('1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfrange <0010> <0012> <AC00> endbfrange 1 beginbfrange <0020> <0021> [<0041> <0042>] endbfrange');
  assert.equal(m.get(0x11), '각');
  assert.equal(m.get(0x21), 'B');
});

test('토스 거래내역서: 기간·매매·예수금을 읽고 개인 정보는 담지 않음', async () => {
  const st = await readStatementPdf(makePdf(fakeStatement()), inflate);
  assert.equal(st.account, 'toss');
  assert.deepEqual(st.period, { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(st.trades.length, 6);
  const [a, b] = st.trades;
  assert.deepEqual([a.date, a.side, a.isin, a.qty, a.price, a.fee, a.bal], ['2026-11-04', 'buy', 'US25459W4583', 1, 10, 0.01, 3]);
  assert.deepEqual([b.side, b.qty, b.price, b.bal], ['sell', 2, 12, 1]);
  assert.equal(st.trades[5].isin, 'US0000000001');
  assert.equal(st.trades[5].name, NAMEX);
  assert.equal(st.cash.usd.amount, 310.61);
  assert.ok(st.events.some((e) => e.kind === '외화증권배당금입금'));
  const json = JSON.stringify(st);
  assert.ok(!json.includes('홍길동') && !json.includes('000-00-000000'), '이름·계좌번호는 결과에 없어야 함');
});

test('보유 다시 계산: 이동평균 평단, 기간 전 보유분, 0주가 되면 어림 아님', async () => {
  const st = await readStatementPdf(makePdf(fakeStatement()), inflate);
  const pos = Object.fromEntries(rebuildPositions(st.trades).map((p) => [tickerFor(p.isin), p]));
  // QLD: 10주@50 + 10주@60 → 평단 55, 5주 판매 → 15주 평단 55, 실현 5×(70−55)=75
  assert.equal(pos.QLD.qty, 15);
  assert.equal(pos.QLD.avg, 55);
  assert.equal(pos.QLD.realized, 75);
  assert.equal(pos.QLD.estimated, false);
  // SOXL: 기간 전 2주(평단 모름) → 첫 거래가로 어림, 1주 남음
  assert.equal(pos.SOXL.pre, 2);
  assert.equal(pos.SOXL.qty, 1);
  assert.equal(pos.SOXL.estimated, true);
  const known = rebuildPositions(st.trades, { priorAvg: { US25459W4583: 7 } }).find((p) => p.isin === 'US25459W4583');
  assert.equal(known.avg, 8); // (2×7 + 1×10)/3 = 8
  assert.equal(known.estimated, false);
  // 산 뒤 다 팔면 0주
  const flat = rebuildPositions([
    { date: '2026-11-01', side: 'buy', isin: 'X', qty: 2, price: 10, bal: 4 },
    { date: '2026-11-02', side: 'sell', isin: 'X', qty: 4, price: 12, bal: 0 },
    { date: '2026-11-03', side: 'buy', isin: 'X', qty: 1, price: 20, bal: 1 },
  ])[0];
  assert.deepEqual([flat.qty, flat.avg, flat.estimated], [1, 20, false]);
});

test('같은 파일을 두 번 올려도 매매가 겹치지 않음', async () => {
  const st = await readStatementPdf(makePdf(fakeStatement()), inflate);
  assert.equal(mergeTrades(st.trades, st.trades).length, st.trades.length);
});

test('적용: 파일 속 종목만 바꾸고 나머지는 그대로, 모르는 ISIN은 티커를 받아 기억', async () => {
  const st = await readStatementPdf(makePdf(fakeStatement()), inflate);
  const store = createStore(null, {
    holdings: [
      { id: 'a', ticker: 'SOXL', account: 'toss', qty: 2, avg: 7, stop: 5 }, // 손으로 넣어 둔 기간 전 보유분
      { id: 'b', ticker: 'NVDA', account: 'toss', qty: 3, avg: 100 }, // 파일에 거래 없음
      { id: 'c', ticker: 'QLD', account: 'samsung', qty: 1, avg: 40 }, // 다른 계좌
    ],
  });
  const plan = planTradeImport(store.get(), 'toss', st);
  const soxl = plan.positions.find((p) => p.ticker === 'SOXL');
  assert.equal(soxl.avg, 8, '손으로 넣어 둔 평단을 기간 전 평단으로 씀');
  assert.ok(plan.summary.skipped.some((p) => p.isin === 'US0000000001'));
  const html = renderImportPreview(plan, st, {});
  assert.match(html, /name="t:US0000000001"/);
  assert.match(html, /매매 6건/);
  assert.match(html, /\$310\.61/);
  assert.ok(!html.includes('홍길동'));

  const fd = new Map([['t:US0000000001', 'fake'], ['p:US25459W4583', '']]);
  const form = readImportForm({ entries: () => fd.entries() });
  assert.deepEqual(form.tickers, { US0000000001: 'fake' });
  const r = store.applyTradeImport('toss', st, form);
  assert.equal(r.added, 6);
  const h = Object.fromEntries(store.get().holdings.map((x) => [`${x.account}:${x.ticker}`, x]));
  assert.deepEqual([h['toss:SOXL'].qty, h['toss:SOXL'].avg, h['toss:SOXL'].stop, h['toss:SOXL'].id], [1, 8, 5, 'a']);
  assert.equal(h['toss:QLD'].qty, 15);
  assert.equal(h['toss:NVDA'].qty, 3);
  assert.equal(h['samsung:QLD'].qty, 1);
  assert.equal(h['toss:FAKE'].qty, 4);
  assert.equal(store.get().isinMap.US0000000001, 'FAKE');
  assert.equal(store.get().cash.toss.usd.amount, 310.61);
  // 다시 올리면 새 매매 0건, 결과 같음 (기간 전 평단은 기억해 둠)
  const r2 = store.applyTradeImport('toss', st, {});
  assert.equal(r2.added, 0);
  assert.equal(store.get().holdings.find((x) => x.ticker === 'SOXL').avg, 8);
  // 백업 파일에도 매매 기록이 남고, 되살려도 모양이 그대로
  const again = createStore(null, JSON.parse(store.exportJson()));
  assert.equal(again.get().trades.length, 6);
});

test('토스 PDF가 아니면 알려 줌', async () => {
  await assert.rejects(() => readStatementPdf(makePdf([[{ x: 10, y: 10, text: '다른 문서' }]]), inflate), /토스증권 거래내역서 PDF만/);
});
