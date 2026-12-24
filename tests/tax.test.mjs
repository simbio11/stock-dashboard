// 올해 실현손익: 원화 이동평균, 결제 연도, 빠진 기간·모르는 산 값 알리기, 다른 증권사 직접 입력
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { textOf, assertBalanced } from './helpers.mjs';
import { rebuildPositions, mergeTrades } from '../js/trades.js';
import { taxView, taxYear, yearSpan, missingDays, DEDUCTION } from '../js/tax.js';
import { taxCard, readTaxOther } from '../js/render/tax.js';
import { createStore, normalize, joinPeriods, planTradeImport, KEY } from '../js/store.js';
import { renderImportPreview, todoList } from '../js/render/portfolio.js';
import { planCard } from '../js/render/today.js';
import { readStatementPdf } from '../js/importers.js';
import { makePdf, fakeStatement } from './fake-statement.mjs';
import { openApp, fakeStorage } from './fake-app.mjs';

const T = (date, side, qty, price, bal, more = {}) => ({ account: 'toss', isin: 'US67066G1040', name: '엔비디아', currency: 'USD', fee: 0, tax: 0, fx: 1300, date, side, qty, price, bal, ...more });
const state = (trades, more = {}) => normalize({ trades, periods: { toss: [['2025-12-31', '2026-12-24']] }, ...more });
const view = (trades, more, opts = {}) => taxView(state(trades, more), { today: '2026-12-24', fx: 1330, ...opts });
const text = (v) => textOf(taxCard(v)).replace(/\s+/g, ' ');
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≠ ${b}`);

test('결제 연도: 거래일자 12/30까지가 올해, 12/31은 다음 해', () => {
  assert.equal(taxYear('2026-12-30'), 2026); // 미국 12/29 장 → 12/31 결제
  assert.equal(taxYear('2026-12-31'), 2027);
  assert.equal(taxYear('2025-12-31'), 2026);
  assert.deepEqual(yearSpan(2026), { from: '2025-12-31', to: '2026-12-30', us: '2026-12-29' });
  assert.deepEqual(yearSpan(2028), { from: '2027-12-31', to: '2028-12-28', us: '2028-12-27' }); // 12/29(금)은 다음 해 1/2에 결제
  const v = view([T('2025-12-01', 'buy', 10, 100, 10), T('2025-12-30', 'sell', 1, 200, 9), T('2025-12-31', 'sell', 1, 200, 8), T('2026-12-30', 'sell', 1, 200, 7), T('2026-12-31', 'sell', 1, 200, 6)], {}, { today: '2026-12-31' });
  assert.equal(v.rows[0].count, 2);
  assert.deepEqual(v.years, [2026, 2025]);
});

test('원화 손익: 산 날·판 날 환율, 이동평균, 수수료와 제세금 빼기', () => {
  const v = view([
    T('2026-02-02', 'buy', 10, 100, 10, { fx: 1300, fee: 1 }), // 1,301,300원
    T('2026-03-02', 'buy', 10, 120, 20, { fx: 1400, fee: 1 }), // 1,681,400원
    T('2026-06-01', 'sell', 5, 150, 15, { fx: 1350, fee: 1, tax: 0.5 }), // 748.5 × 1350 − 2,982,700 ÷ 4
  ]);
  near(v.total, 264800);
  near(v.left, DEDUCTION - 264800);
  assert.equal(v.tax, 0);
  near(v.rows[0].usd, 5 * (150 - 110));
  // 다 판 뒤 다시 사면 앞의 산 값이 섞이지 않는다
  const again = view([T('2026-02-02', 'buy', 1, 100, 1), T('2026-02-03', 'sell', 1, 90, 0), T('2026-02-04', 'buy', 1, 50, 1), T('2026-02-05', 'sell', 1, 60, 0)]);
  near(again.total, 0);
  // 증권사가 다르면 평균도 따로 낸다
  const two = view([T('2026-02-02', 'buy', 1, 100, 1), T('2026-02-02', 'buy', 1, 200, 1, { account: 'samsung' }), T('2026-02-05', 'sell', 1, 150, 0)]);
  near(two.total, 50 * 1300);
  // 국내 주식 매매는 세지 않는다
  near(view([T('2026-02-02', 'buy', 1, 1000, 1, { currency: 'KRW', isin: '005930' }), T('2026-02-05', 'sell', 1, 9000, 0, { currency: 'KRW', isin: '005930' })]).total, 0);
});

test('공제를 넘으면 넘은 금액과 22%, 손실이면 남은 금액이 그만큼 는다', () => {
  const buy = T('2026-02-02', 'buy', 100, 10, 100);
  const over = view([buy, T('2026-02-05', 'sell', 100, 40, 0)]); // 3,900,000원
  near(over.total, 3900000);
  near(over.tax, 1400000 * 0.22);
  assert.match(text(over), /\+390만 원/);
  assert.match(text(over), /공제를 넘은 금액 ?140만 원/);
  assert.match(text(over), /넘은 금액의 22% ?31만 원/);
  const loss = view([buy, T('2026-02-05', 'sell', 100, 5, 0)]);
  near(loss.left, 2500000 + 650000);
  assert.match(text(loss), /−65만 원/);
  assert.match(text(loss), /남은 금액 ?315만 원/);
});

test('산 값을 모르는 주식을 팔았으면 알리고, 더 앞 기간 파일이 오면 맞춘다', () => {
  const late = [T('2026-11-12', 'sell', 4, 150, 6), T('2026-11-13', 'sell', 6, 160, 0), T('2026-11-16', 'buy', 1, 100, 1), T('2026-11-17', 'sell', 1, 101, 0)];
  const v = view(late);
  assert.deepEqual(v.guess, ['NVDA']);
  assert.match(text(v), /NVDA은\(는\) 파일 기간 전에 산 값을 몰라 첫 거래가로 어림했어요/);
  assert.match(text(v), /산 값 어림/);
  const s = createStore();
  const file = (trades, from, to) => ({ account: 'toss', period: { from, to }, trades, cash: {} });
  s.applyTradeImport('toss', file(late, '2026-11-11', '2026-12-11'), { prior: { US67066G1040: 140 } });
  assert.equal(s.get().priorAvg['toss:US67066G1040'], 140);
  s.applyTradeImport('toss', file([T('2026-01-05', 'buy', 10, 100, 10)], '2025-12-31', '2026-11-10'));
  assert.equal(s.get().priorAvg['toss:US67066G1040'], undefined); // 옛 파일 앞 평단은 버린다
  const full = taxView(s.get(), { today: '2026-12-11', fx: 1330 });
  assert.deepEqual([full.guess.length, full.cover[0].missing.length, full.cover[0].tail], [0, 0, null]);
  near(full.total, (4 * 50 + 6 * 60 + 1) * 1300);
});

test('예전에 올려 환율이 없는 매매: 지금 환율로 어림하고, 다시 올리면 채워진다', () => {
  const old = [T('2026-11-12', 'buy', 2, 100, 2, { fx: undefined }), T('2026-11-13', 'sell', 2, 110, 0, { fx: undefined })];
  const s = createStore(null, normalize({ trades: old }));
  const before = taxView(s.get(), { today: '2026-12-24', fx: 1330 });
  assert.equal(before.noFx, 1);
  near(before.total, 20 * 1330);
  assert.match(text(before), /1번의 매도는 그날 환율을 몰라 지금 환율\(1,330원\)로 어림했어요/);
  assert.match(text(before), /기간 것인지 기록이 없어요\. 2025년 12월 31일부터 다시 받아 올리면/);
  const fresh = old.map((t, i) => ({ ...t, fx: [1300, 1400][i] }));
  const r = s.applyTradeImport('toss', { period: { from: '2025-12-31', to: '2026-12-24' }, trades: fresh, cash: {} });
  assert.equal(r.added, 0);
  const after = taxView(s.get(), { today: '2026-12-24', fx: 1330 });
  assert.equal(after.noFx, 0);
  near(after.total, 220 * 1400 - 200 * 1300);
  assert.doesNotMatch(text(after), /환율을 몰라|기록이 없어요/);
  // 잔고·잔액이 빈 매매도 저장했다가 다시 올릴 때 두 번 들어가지 않는다
  const io = fakeStorage();
  const bare = [T('2026-11-12', 'buy', 2, 100, 2, { cash: NaN })];
  createStore(io).applyTradeImport('toss', { trades: bare, cash: {} });
  assert.equal(createStore(io).applyTradeImport('toss', { trades: bare, cash: {} }).added, 0);
  assert.equal(mergeTrades(old, fresh).length, 2);
});

test('파일에 없는 거래와 주식 분할을 가린다', () => {
  // 10주 → 20주가 됐는데 가격이 그대로면 빠진 거래, 절반이면 1주를 2주로 나눈 것
  const gap = rebuildPositions([T('2026-02-02', 'buy', 10, 100, 10), T('2026-06-01', 'sell', 5, 110, 15)])[0];
  assert.deepEqual([gap.mismatch, gap.split, gap.sells[0].guess], [true, false, true]);
  const split = rebuildPositions([T('2026-02-02', 'buy', 10, 100, 10), T('2026-06-01', 'sell', 5, 55, 15)])[0];
  assert.deepEqual([split.mismatch, split.split, split.qty, split.avg, split.realized], [false, true, 15, 50, 25]);
  near(split.sells[0].krw, 25 * 1300);
  // 10주를 1주로 합친 것
  const merged = rebuildPositions([T('2026-02-02', 'buy', 100, 2, 100), T('2026-06-01', 'buy', 1, 19, 11)])[0];
  assert.deepEqual([merged.split, merged.qty], [true, 11]);
  near(merged.avg, 219 / 11);
  const v = view([T('2026-02-02', 'buy', 10, 100, 10), T('2026-06-01', 'sell', 5, 110, 15)]);
  assert.match(text(v), /파일에 없는 거래가 중간에 있어서/);
});

test('올린 파일 기간에서 빠진 날', () => {
  assert.deepEqual(joinPeriods([['2026-05-01', '2026-06-30'], ['2026-01-01', '2026-04-30'], ['2026-06-01', '2026-07-31'], ['x', 'y']]), [['2026-01-01', '2026-07-31']]);
  assert.deepEqual(missingDays([['2026-01-01', '2026-03-31'], ['2026-06-01', '2026-12-24']], '2026-01-01', '2026-12-24'), [['2026-04-01', '2026-05-31']]);
  assert.deepEqual(missingDays([['2026-01-01', '2026-05-29'], ['2026-06-01', '2026-12-24']], '2026-01-01', '2026-12-24'), []); // 5/30~31은 주말
  assert.deepEqual(missingDays([['2024-01-01', '2024-12-31']], '2025-12-31', '2026-01-08'), [['2025-12-31', '2026-01-08']]);
  const v = view([T('2026-02-02', 'buy', 1, 100, 1), T('2026-11-12', 'sell', 1, 110, 0)], { periods: { toss: [['2026-01-01', '2026-03-31'], ['2026-11-11', '2026-12-11']] } });
  const t = text(v);
  assert.match(t, /일부만 셈/);
  assert.match(t, /거래내역서에서 12\/31, 4\/1~11\/10 기간이 빠져 있어요/);
  assert.match(t, /토스증권 거래내역 12\/11까지 셌어요\. 그 뒤에 판 것은 거래내역서를 새로 올리면 들어가요/);
});

test('다른 증권사 손익 직접 입력, 백업에도 남는다', () => {
  const s = createStore(null, state([T('2026-02-02', 'buy', 10, 10, 10), T('2026-02-05', 'sell', 10, 20, 0)], { holdings: [{ ticker: 'PG', account: 'samsung', qty: 1, avg: 1 }] }));
  const see = () => taxView(s.get(), { today: '2026-12-24', fx: 1330 });
  assert.match(text(see()), /삼성증권에서 판 것은 앱이 읽지 못해서 들어 있지 않아요/);
  const fd = (o) => ({ get: (k) => o[k] ?? null });
  const put = (o) => { const { year, amount } = readTaxOther(fd({ year: '2026', ...o })); s.setTaxOther(year, amount); };
  put({ sign: '1', amount: '1,500,000' });
  near(see().total, 100 * 1300 + 1500000);
  assert.doesNotMatch(text(see()), /읽지 못해서|일부만 셈/);
  put({ sign: '-1', amount: '200000원' });
  assert.equal(see().other, -200000);
  put({ sign: '1', amount: '0' });
  assert.equal(see().other, 0);
  assert.equal(createStore(null, JSON.parse(s.exportJson())).get().taxOther['2026'], 0);
  put({ sign: '1', amount: '' });
  assert.equal(see().other, null);
  assert.throws(() => readTaxOther(fd({ year: '2026', sign: '1', amount: '백만' })), /숫자로/);
});

test('카드: 매매가 없으면 받을 기간을 알리고, 마감 날짜를 적고, 팔라는 말은 하지 않는다', () => {
  const empty = taxCard(taxView(normalize({}), { today: '2026-12-24' }));
  assertBalanced(empty);
  assert.match(textOf(empty), /2025년 12월 31일부터 오늘까지로 받아요/);
  assert.match(textOf(empty).replace(/\s+/g, ' '), /마지막 매도는 미국 12\/29\(화\) 장, 한국 시간으로 12\/30\(수\) 아침까지예요\. 토스증권은 오전 9시 50분까지라고 안내해요/);
  const html = taxCard(view([T('2026-02-02', 'buy', 100, 10, 100), T('2026-02-05', 'sell', 100, 40, 0)]));
  assertBalanced(html);
  assert.match(textOf(html), /이동평균/);
  assert.doesNotMatch(textOf(html), /파세요|팔아 보세요|추천|유리/);
  // 해가 바뀌면 지난해도 골라 볼 수 있다
  const next = view([T('2026-02-02', 'buy', 1, 10, 1), T('2026-02-05', 'sell', 1, 40, 0)], {}, { today: '2027-01-05' });
  assert.equal(next.year, 2027);
  assert.match(taxCard(next), /href="#\/portfolio\?to=tax&y=2026"/);
  assert.match(textOf(taxCard(view([T('2026-02-02', 'buy', 1, 10, 1), T('2026-02-05', 'sell', 1, 40, 0)], {}, { today: '2027-01-05', year: 2026 }))), /2026년 것은 2027년 5월에 신고해요/);
});

test('앱에서: 거래내역서를 올리면 카드가 뜨고, 다른 증권사 손익을 저장한다', async () => {
  const s = fakeStorage({ guideSeen: '1' });
  const app = await openApp({ storage: s, hash: '#/portfolio' });
  await app.pickStatement(makePdf(fakeStatement()));
  assert.match(app.preview().innerHTML, /전부터 있던 2주의 평단/);
  await app.submit('import-apply', {});
  const saved = JSON.parse(s.data[KEY]);
  assert.deepEqual(saved.periods, { toss: [['2026-11-01', '2026-11-30']] });
  assert.ok(saved.trades.every((t) => t.fx === 1300));
  assert.match(app.html(), /id="tax"/);
  app.type('tax-other', { sign: '-1', amount: '300,000' });
  assert.equal(await app.send('tax-other'), '');
  assert.equal(Object.values(JSON.parse(s.data[KEY]).taxOther)[0], -300000);
});

test('미리보기: 기간 전부터 있던 주식을 다 팔았어도 평단을 묻는다', async () => {
  const st = await readStatementPdf(makePdf(fakeStatement()), async (d) => new Uint8Array(inflateSync(d)));
  st.trades = [T('2026-11-12', 'sell', 4, 150, 0)];
  const html = renderImportPreview(planTradeImport(createStore().get(), 'toss', st), st);
  assert.match(html, /name="p:US67066G1040"/);
});

test('할 일 글에 ** 표시가 그대로 보이지 않는다', () => {
  const html = todoList([{ level: 'go', title: '위험 게이트', text: '**정상 집행** · 추격 금지', sub: '`NORMAL`' }])
    + planCard({ level: 'go', headline: '**통과**', detail: '**분할**만', facts: [], warnings: [{ text: '본문은 "**쉬기**"' }], marketNote: '' });
  assert.doesNotMatch(html, /\*\*|`/);
  assert.match(html, /정상 집행 · 추격 금지/);
});
