// 토스증권 거래내역서 PDF 읽기 시험. 실제 파일 대신 같은 모양의 가짜 PDF를 여기서 만든다
// (이름·계좌번호·금액 모두 가짜).
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, inflateSync } from 'node:zlib';
import { pdfTextItems, toRows, parseCMap } from '../js/pdftext.js';
import { parseTossStatement, rebuildPositions, mergeTrades, tickerFor } from '../js/trades.js';
import { readStatementPdf } from '../js/importers.js';
import { createStore, planTradeImport } from '../js/store.js';
import { renderImportPreview, readImportForm } from '../js/render/portfolio.js';

const inflate = async (d) => new Uint8Array(inflateSync(d));

// 글자마다 2바이트 번호를 주고 ToUnicode 표를 만드는, 거래내역서와 같은 방식의 PDF
function makePdf(pages, { update = false } = {}) {
  const chars = [...new Set(pages.flat().map((c) => c.text).join(''))];
  const code = new Map(chars.map((ch, i) => [ch, i + 1]));
  const hex = (n) => n.toString(16).toUpperCase().padStart(4, '0');
  const enc = (t) => [...t].map((ch) => hex(code.get(ch))).join('');
  const objs = [];
  const add = (body) => { objs.push(body); return objs.length; };
  const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${chars.length} beginbfchar\n${chars.map((ch) => `<${hex(code.get(ch))}> <${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}>`).join('\n')}\nendbfchar\nendcmap\nend\nend`;
  const stream = (dictExtra, data) => {
    const z = deflateSync(Buffer.from(data, 'latin1'));
    return { dict: `<< /Length ${z.length} /Filter /FlateDecode ${dictExtra} >>`, data: z };
  };
  const catalog = add('<< /Type /Catalog /Pages 2 0 R >>');
  const pagesId = add(null);
  const tu = add(stream('', cmap));
  const font = add('<< /Type /Font /Subtype /Type0 /BaseFont /FAKE+Sans /Encoding /Identity-H /ToUnicode 3 0 R >>');
  const kids = [];
  for (const cells of pages) {
    // 굵은 글씨처럼 같은 글자를 여러 번 그리는 줄도 하나 넣는다
    const content = `q\n0 0 0 rg\n${cells.map((c) => `BT\n/F1 7.2 Tf\n1 0 0 1 ${c.x} ${c.y} Tm\n<${enc(c.text)}> Tj\nET`).join('\n')}\nQ`;
    const cs = add(stream('', content));
    const res = add(`<< /Font << /F1 ${font} 0 R >> >>`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.875 595.275] /Contents ${cs} 0 R /Resources ${res} 0 R >>`));
  }
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const parts = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  objs.forEach((o, i) => {
    if (typeof o === 'string') parts.push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1'));
    else parts.push(Buffer.from(`${i + 1} 0 obj\n${o.dict}\nstream\n`, 'latin1'), o.data, Buffer.from('\nendstream\nendobj\n', 'latin1'));
  });
  parts.push(Buffer.from(`trailer\n<< /Root ${catalog} 0 R /Size ${objs.length + 1} >>\nstartxref\n0\n%%EOF\n`, 'latin1'));
  if (update) {
    // 전자서명처럼 뒤에 덧붙인 갱신본 (같은 번호의 Catalog를 다시 씀)
    parts.push(Buffer.from(`${catalog} 0 obj\n<< /Type /Catalog /Pages 2 0 R /Perms << >> >>\nendobj\ntrailer\n<< /Root ${catalog} 0 R /Prev 0 >>\nstartxref\n0\n%%EOF\n`, 'latin1'));
  }
  return new Uint8Array(Buffer.concat(parts));
}

// 표 한 줄을 거래내역서 칸 위치처럼 늘어놓는다
const COLS = [57, 106, 156, 300, 345, 385, 430, 480, 520, 560, 600, 650, 700, 740];
const line = (y, cells) => cells.map((text, i) => ({ x: COLS[i] ?? 760 + i, y, text }));
const usdLine = (y, vals) => vals.map((v, i) => ({ x: 380 + i * 50, y, text: `($ ${v})` }));
const isinLine = (y, isin) => [{ x: 156, y, text: `(${isin})` }];
const NAME3 = '가짜 미국 반도체 3배 ETF';
const NAMEQ = '가짜 나스닥 2배 ETF';
const NAMEX = '모르는 종목 ETF';

function fakeStatement() {
  const p1 = [
    { x: 700, y: 534, text: '1/2' },
    { x: 57, y: 516, text: '거래내역서' },
    ...line(368, ['성명', '홍길동', '종목', '전체']),
    ...line(348, ['계좌 번호', '000-00-000000', '원화-외화 거래구분', '원화+달러']),
    { x: 57, y: 309, text: '조회 기간' }, { x: 156, y: 309, text: '2026년 11월 1일 ~ 2026년 11월 30일' },
    { x: 57, y: 295, text: '원화 거래내역' }, { x: 700, y: 295, text: '금액단위 : 원' },
    ...line(263, ['거래일자', '거래구분', '종목명(종목코드)', '환율', '거래수량', '거래대금', '정산금액', '단가', '수수료', '거래세', '제세금', '변제/연체합', '잔고', '잔액']),
    ...line(238, ['2026.11.02', '이체입금(토스증권)', '홍길동', '0', '100,000', '100,000', '0', '0', '0', '0', '0', '0', '100,000']),
    ...line(213, ['2026.11.03', '환전원화출금', '1,300.00', '0', '100,000', '100,000', '0', '0', '0', '0', '0', '0', '0']),
    { x: 57, y: 180, text: '달러 거래내역' },
    ...line(150, ['거래일자', '거래구분', '종목명(종목코드)', '환율', '거래수량', '거래대금', '정산금액', '단가', '수수료', '제세금', '변제/연체합', '잔고', '잔액']),
    // 기간 전부터 2주 있던 종목을 1주 더 삼 (잔고 3)
    ...line(125, ['2026.11.04', '구매', NAME3, '1,300.00', '1', '13,000', '13,013', '13,000', '13', '0', '0', '3', '500,000']),
    ...usdLine(118, ['10.00', '10.01', '10.00', '0.01', '0.00', '0.00', '384.62']),
    ...isinLine(115, 'US25459W4583'),
    ...line(95, ['2026.11.05', '판매', NAME3, '1,300.00', '2', '31,200', '31,170', '15,600', '26', '4', '0', '1', '531,170']),
    ...usdLine(88, ['24.00', '23.98', '12.00', '0.02', '0.00', '0.00', '408.59']),
    ...isinLine(85, 'US25459W4583'),
  ];
  const p2 = [
    { x: 700, y: 534, text: '2/2' },
    ...line(500, ['거래일자', '거래구분', '종목명(종목코드)', '환율', '거래수량', '거래대금', '정산금액', '단가', '수수료', '제세금', '변제/연체합', '잔고', '잔액']),
    ...line(475, ['2026.11.10', '구매', NAMEQ, '1,300.00', '10', '650,000', '650,650', '65,000', '650', '0', '0', '10', '0']),
    ...usdLine(468, ['500.00', '500.50', '50.00', '0.50', '0.00', '0.00', '0.00']),
    ...isinLine(465, 'US74347R2067'),
    ...line(445, ['2026.11.11', '구매', NAMEQ, '1,300.00', '10', '780,000', '780,780', '78,000', '780', '0', '0', '20', '0']),
    ...usdLine(438, ['600.00', '600.60', '60.00', '0.60', '0.00', '0.00', '0.00']),
    ...isinLine(435, 'US74347R2067'),
    ...line(415, ['2026.11.12', '판매', NAMEQ, '1,300.00', '5', '455,000', '454,545', '91,000', '455', '0', '0', '15', '0']),
    ...usdLine(408, ['350.00', '349.65', '70.00', '0.35', '0.00', '0.00', '349.65']),
    ...isinLine(405, 'US74347R2067'),
    // 이름에 ISIN이 붙어 있고 표에 없는 종목
    ...line(385, ['2026.11.13', '구매', `${NAMEX}(US0000000001)`, '1,300.00', '4', '52,000', '52,052', '13,000', '52', '0', '0', '4', '0']),
    ...usdLine(378, ['40.00', '40.04', '10.00', '0.04', '0.00', '0.00', '309.61']),
    ...line(355, ['2026.11.14', '외화증권배당금입금', NAME3, '1,300.00', '1', '1,300', '1,300', '0', '0', '0', '0', '0', '0']),
    ...usdLine(348, ['1.00', '1.00', '0.00', '0.00', '0.00', '0.00', '310.61']),
    ...isinLine(345, 'US25459W4583'),
    { x: 57, y: 300, text: '발급일자' }, { x: 156, y: 300, text: '2026년 11월 30일' },
  ];
  return [p1, p2];
}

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
