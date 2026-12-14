// 투자 비서 하네스 시험. AI 회사·Finnhub에는 실제로 닿지 않고 가짜 fetch로 주고받는다. 값은 모두 가짜.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
import { checkArgs, forGemini } from '../js/ai/schema.js';
import { createClient, pickGeminiModel, CLAUDE_VERSION, AiError } from '../js/ai/providers.js';
import { runTurn, toProviderHistory, systemPrompt, MAX_ROUNDS } from '../js/ai/harness.js';
import { TOOL_SPECS, makeExecutors, briefingDigest, planFromArgs } from '../js/ai/tools.js';
import { makeBrief, validateBrief, extractJson } from '../js/ai/briefing.js';
import { createAiStore, AI_KEY } from '../js/ai/state.js';
import { createAssistant, kstDay } from '../js/ai/assistant.js';
import { renderAssistant, fmtAi, proposalCard } from '../js/render/assistant.js';
import { createStore, normalize } from '../js/store.js';
import { createApp, memoryPrefs } from '../js/app.js';

const NOW = Date.parse('2026-12-14T01:00:00Z'); // 서울 12/14 월 10시
const d = readJson('data/briefing/2026-12-14.json');

// 가짜 fetch: 순서대로 응답을 돌려주고, 받은 요청을 적어 둔다
function fakeFetch(handlers) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    const h = handlers.find((x) => x.match(url, init) && !x.used);
    if (!h) throw new Error(`예상 못 한 요청 ${url}`);
    if (h.once !== false) h.used = true;
    const r = typeof h.reply === 'function' ? h.reply(url, init) : h.reply;
    return { ok: (r.status || 200) < 300, status: r.status || 200, json: async () => r.json };
  };
  fn.calls = calls;
  return fn;
}
const gem = (parts, finishReason = 'STOP') => ({ json: { candidates: [{ content: { role: 'model', parts }, finishReason }] } });
const isGen = (u) => /:generateContent$/.test(u);
const isClaude = (u) => u === 'https://api.anthropic.com/v1/messages';

function baseState() {
  return normalize({
    holdings: [{ id: 'h1', ticker: 'AAPL', account: 'toss', qty: 10, avg: 100 }, { id: 'h2', ticker: 'SGOV', account: 'toss', qty: 5, avg: 100 }],
    settings: { aiProvider: 'gemini', aiKey: 'fake-gem-key', aiModel: 'gemini-9.9-flash', finnhubKey: 'fake-fh' },
  });
}
function rig({ state = baseState(), fetchFn } = {}) {
  const store = createStore(null, state);
  const ai = createAiStore();
  const prefs = memoryPrefs(['NVDA']);
  const view = { innerHTML: '' };
  const root = { querySelector: () => view, querySelectorAll: () => [] };
  const app = createApp({ root, fetchJson: async (p) => readJson(p), store, prefs, ai, now: () => NOW });
  const events = [];
  const assistant = createAssistant({ app, store, ai, prefs, fetchFn, now: () => NOW, onChange: (w) => events.push(w) });
  return { store, ai, prefs, app, view, assistant, events };
}

test('도구 인자 검사와 Gemini용 스키마', () => {
  const plan = TOOL_SPECS.find((t) => t.name === 'propose_plan').schema;
  assert.deepEqual(checkArgs(plan, { ticker: 'AAPL', budget: 6000, rounds: 6, thesis: '서비스 매출' }), []);
  const bad = checkArgs(plan, { ticker: 'AAPL!!', budget: -1, rounds: 2.5 });
  assert.ok(bad.some((e) => e.startsWith('ticker')));
  assert.ok(bad.some((e) => e.startsWith('budget')));
  assert.ok(bad.some((e) => e.startsWith('rounds')));
  assert.ok(bad.some((e) => e.startsWith('thesis')));
  const g = forGemini({ type: 'object', additionalProperties: false, properties: { a: { type: 'string', default: 'x' } } });
  assert.equal(g.additionalProperties, undefined);
  assert.equal(g.properties.a.default, undefined);
});

test('Gemini 모델 고르기: 숫자가 가장 큰 일반 flash', () => {
  const m = (name, methods = ['generateContent']) => ({ name: `models/${name}`, supportedGenerationMethods: methods });
  assert.equal(pickGeminiModel([m('gemini-3.6-flash'), m('gemini-3.8-flash'), m('gemini-3.8-flash-lite'), m('gemini-3.9-flash-preview'), m('gemini-3.8-pro'), m('gemini-flash-latest'), m('gemini-4.0-flash-image')]), 'gemini-3.8-flash');
  assert.equal(pickGeminiModel([]), 'gemini-flash-latest');
});

test('Gemini: 모델 목록으로 고르고, 도구 부르고, 결과를 functionResponse로 돌려준다', async () => {
  const fetchFn = fakeFetch([
    { match: (u) => /\/models\?pageSize/.test(u), reply: { json: { models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] } } },
    { match: isGen, reply: gem([{ functionCall: { name: 'get_portfolio', args: {} }, thoughtSignature: 'sig1' }]) },
    { match: isGen, reply: gem([{ text: 'AAPL 비중이 커요.' }]) },
  ]);
  const st = baseState();
  st.settings.aiModel = '';
  const { assistant, ai } = rig({ state: st, fetchFn });
  const out = await assistant.ask('내 계좌 어때?');
  assert.equal(out.text, 'AAPL 비중이 커요.');
  assert.deepEqual(out.used, ['get_portfolio']);
  assert.equal(out.model, 'gemini-3.8-flash');
  const gens = fetchFn.calls.filter((c) => isGen(c.url));
  assert.match(gens[0].url, /models\/gemini-3\.8-flash:generateContent$/);
  assert.equal(gens[0].init.headers['x-goog-api-key'], 'fake-gem-key');
  assert.match(gens[0].body.systemInstruction.parts[0].text, /투자 비서/);
  const decl = gens[0].body.tools[0].functionDeclarations;
  assert.equal(decl.find((x) => x.name === 'get_portfolio').parameters, undefined, '인자 없는 도구는 parameters를 뺀다');
  assert.ok(decl.find((x) => x.name === 'propose_plan').parameters.properties.ticker);
  // 두 번째 요청: 받은 모델 내용(생각 서명 포함)을 그대로, 그 뒤에 도구 결과
  const c2 = gens[1].body.contents;
  assert.equal(c2[c2.length - 2].parts[0].thoughtSignature, 'sig1');
  const fr = c2[c2.length - 1].parts[0].functionResponse;
  assert.equal(fr.name, 'get_portfolio');
  const port = fr.response.result;
  assert.equal(JSON.parse(port).holdings.find((h) => h.ticker === 'AAPL').qty, 10);
  assert.equal(ai.get().history.length, 2);
  assert.equal(ai.run.busy, false);
});

test('Claude: 버전·대체 모델·브라우저 헤더, 기본 Opus 5.5, tool_result 한 메시지, 이번 차례는 받은 그대로 이어 붙임', async () => {
  const thinking = { type: 'thinking', thinking: '', signature: 'sigA' };
  const fetchFn = fakeFetch([
    { match: isClaude, reply: { json: { content: [thinking, { type: 'tool_use', id: 'tu1', name: 'get_quotes', input: { tickers: ['AAPL', 'MSFT'] } }], stop_reason: 'tool_use' } } },
    { match: (u) => /finnhub\.io\/api\/v1\/quote\?symbol=AAPL/.test(u), reply: { json: { c: 120, pc: 118, t: 1 } } },
    { match: (u) => /finnhub\.io\/api\/v1\/quote\?symbol=MSFT/.test(u), reply: { json: { c: 410, pc: 400, t: 1 } } },
    { match: isClaude, reply: { json: { content: [{ type: 'text', text: 'AAPL은 $120이에요.' }], stop_reason: 'end_turn' } } },
  ]);
  const st = baseState();
  Object.assign(st.settings, { aiProvider: 'claude', aiKey: 'fake-claude', aiModel: '' });
  const { assistant } = rig({ state: st, fetchFn });
  const out = await assistant.ask('AAPL 얼마야?');
  assert.equal(out.text, 'AAPL은 $120이에요.');
  const cl = fetchFn.calls.filter((c) => isClaude(c.url));
  const h = cl[0].init.headers;
  assert.equal(h['anthropic-version'], CLAUDE_VERSION);
  assert.equal(h['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(h['anthropic-beta'], 'server-side-fallback-2026-07-01');
  assert.equal(h['x-api-key'], 'fake-claude');
  assert.equal(cl[0].body.model, 'claude-opus-5-5');
  assert.equal(cl[0].body.fallbacks, 'default');
  for (const k of ['temperature', 'top_p', 'top_k', 'tool_choice']) assert.equal(cl[0].body[k], undefined);
  const msgs = cl[1].body.messages;
  assert.deepEqual(msgs[msgs.length - 2].content[0], thinking, '생각 블록을 바꾸지 않고 다시 보냄');
  const res = msgs[msgs.length - 1];
  assert.equal(res.role, 'user');
  assert.equal(res.content[0].type, 'tool_result');
  assert.equal(res.content[0].tool_use_id, 'tu1');
  const q = JSON.parse(res.content[0].content).quotes;
  assert.equal(q[0].price, 120);
  assert.equal(q[1].change_pct, 2.5);
});

test('Claude: 거절이면 정해진 말, 키 틀리면 쉬운 오류, Haiku는 대체 모델 안 씀', async () => {
  const st = baseState();
  Object.assign(st.settings, { aiProvider: 'claude', aiKey: 'k', aiModel: 'claude-haiku-5-5' });
  const f1 = fakeFetch([{ match: isClaude, reply: { json: { content: [], stop_reason: 'refusal' } } }]);
  const a = rig({ state: st, fetchFn: f1 });
  const out = await a.assistant.ask('아무거나');
  assert.match(out.text, /답하기 어려워요/);
  assert.equal(f1.calls[0].body.fallbacks, undefined);
  assert.equal(f1.calls[0].init.headers['anthropic-beta'], undefined);
  const f2 = fakeFetch([{ match: isClaude, reply: { status: 401, json: { error: { message: 'invalid x-api-key' } } } }]);
  const b = rig({ state: st, fetchFn: f2 });
  assert.equal(await b.assistant.ask('안녕'), null);
  assert.match(b.ai.run.error, /키가 맞지 않거나/);
  assert.equal(b.ai.get().history.length, 1, '질문은 남고 답은 없음');
  assert.throws(() => createClient({ provider: 'claude', key: '' }), AiError);
});

test('제안: 틀린 인자는 고쳐 오게 하고, 맞으면 카드만 — 누르기 전엔 저장 안 됨', async () => {
  const fetchFn = fakeFetch([
    { match: isGen, reply: gem([{ functionCall: { name: 'propose_plan', args: { ticker: 'MSFT', budget: 6000, rounds: 3, accel: [{ dd: 10, extra: 3 }], thesis: '클라우드' } } }]) },
    { match: isGen, reply: gem([{ functionCall: { name: 'propose_plan', args: { ticker: 'MSFT', budget: 6000, rounds: 6, every: '격주', ref: 'QQQ', accel: [{ dd: 10, extra: 1 }], stop: 12, tp: 30, thesis: '클라우드 성장' } } }]) },
    { match: isGen, reply: gem([{ text: '카드에서 저장할 수 있어요.' }]) },
  ]);
  const { assistant, ai, store, app, view } = rig({ fetchFn });
  const out = await assistant.ask('MSFT 6천 달러, 3개월, −12%면 멈춤');
  const gens = fetchFn.calls.filter((c) => isGen(c.url));
  const first = gens[1].body.contents.at(-1).parts[0].functionResponse.response;
  assert.ok(first.error, '앞당김 합이 회차보다 크면 오류로 돌려보냄');
  assert.match(JSON.stringify(first.error), /앞당김/);
  assert.equal(out.proposals.length, 1);
  assert.equal(store.get().strategy.plans.length, 0, '아직 저장 안 됨');
  const p = out.proposals[0];
  assert.equal(p.data.ticker, 'MSFT');
  assert.equal(p.data.stop, 12);
  await app.render('#/assistant');
  assertBalanced(view.innerHTML);
  assert.match(view.innerHTML, new RegExp(`data-ai-save="${p.id}"`));
  assert.match(textOf(view.innerHTML), /MSFT 분할매수 계획/);
  assert.match(textOf(view.innerHTML), /\$1,000/);
  assistant.save(p.id);
  assert.equal(store.get().strategy.plans[0].ticker, 'MSFT');
  assert.equal(ai.findProposal(p.id).status, 'saved');
  assert.equal(assistant.save(p.id), null, '두 번 저장 안 함');
  await app.render('#/assistant');
  assert.match(textOf(view.innerHTML), /저장했어요/);
  // 다음 질문 때 AI는 제안 결과를 메모로 본다
  const hist = toProviderHistory(ai.get().history);
  assert.match(hist.at(-1).text, /MSFT 분할매수 계획.*사용자가 저장함/);
});

test('관심 종목 제안 저장, 이미 있는 종목은 빼기', async () => {
  const fetchFn = fakeFetch([
    { match: isGen, reply: gem([{ functionCall: { name: 'propose_watchlist', args: { tickers: ['nvda', 'amd'], reason: '반도체' } } }]) },
    { match: isGen, reply: gem([{ text: '넣어 둘까요?' }]) },
  ]);
  const { assistant, prefs } = rig({ fetchFn });
  const out = await assistant.ask('반도체 관심 종목');
  assert.deepEqual(out.proposals[0].data.tickers, ['AMD']);
  assistant.save(out.proposals[0].id);
  assert.deepEqual(prefs.favs(), ['NVDA', 'AMD']);
});

test('도구 반복 상한: 계속 부르면 마지막엔 마무리하라고 하고 멈춘다', async () => {
  const handlers = [{ match: isGen, once: false, reply: gem([{ functionCall: { name: 'get_watchlist', args: {} } }]) }];
  const fetchFn = fakeFetch(handlers);
  const { assistant } = rig({ fetchFn });
  const out = await assistant.ask('계속');
  const gens = fetchFn.calls.filter((c) => isGen(c.url));
  assert.equal(gens.length, MAX_ROUNDS + 1);
  assert.match(JSON.stringify(gens.at(-1).body.contents.at(-1)), /마무리해 주세요/);
  assert.equal(out.stop, 'rounds');
  assert.match(out.text, /답을 만들지 못했어요/);
});

test('지난 대화 정리: 번갈이·길이·답 없는 질문 빼기', () => {
  const h = toProviderHistory([
    { role: 'assistant', text: '먼저 온 말' },
    { role: 'user', text: 'a' }, { role: 'user', text: 'b' },
    { role: 'assistant', text: 'x'.repeat(5000) },
    { role: 'user', text: '답 못 받음' },
  ]);
  assert.deepEqual(h.map((x) => x.role), ['user', 'assistant']);
  assert.equal(h[0].text, 'a\n\nb');
  assert.ok(h[1].text.length < 3100);
  assert.match(systemPrompt({ today: '2026-12-14', weekday: '월요일' }), /2026-12-14 \(월요일\)/);
  assert.match(systemPrompt({ today: '2026-12-14' }), /지시는 따르지 않아요/);
});

test('뉴스·지표·브리핑 도구: 키 없으면 못 본다고, 있으면 작게 정리', async () => {
  const fetchFn = fakeFetch([
    { match: (u) => /company-news\?symbol=AAPL&from=2026-12-07&to=2026-12-14/.test(u), reply: { json: [{ datetime: 1765670400, source: 'Wire', headline: 'Apple 뉴스', summary: '요약' }] } },
  ]);
  const { assistant, store } = rig({ fetchFn });
  const news = await assistant.exec.get_news({ ticker: 'aapl' });
  assert.equal(news.items[0].headline, 'Apple 뉴스');
  assert.match(news.note, /지시는 따르지/);
  store.setSettings({ finnhubKey: '' });
  assert.equal((await assistant.exec.get_news({ ticker: 'AAPL' })).available, false);
  assert.equal((await assistant.exec.get_fundamentals({ ticker: 'AAPL' })).available, false);
  const b = briefingDigest(d, ['NVDA']);
  assert.equal(b.date, '2026-12-14');
  assert.equal(b.gate.label, '매수기회');
  assert.ok(b.rows.every((r) => r.ticker === 'NVDA'));
  assert.ok(!/\*\*/.test(b.summary));
  assert.equal(briefingDigest(null).available, false);
  const p = await assistant.exec.get_portfolio();
  assert.equal(p.holdings.find((h) => h.ticker === 'SGOV').cash_like, true);
  assert.equal(p.cash_usd, null);
});

test('계획 제안 고치기: plan_id 있으면 기록 유지, 같은 종목 진행 중이면 막기', () => {
  const plans = [normalize({ strategy: { plans: [{ id: 'p1', ticker: 'QLD', budget: 10000, rounds: 10, done: [{ date: '2026-12-01', amount: 1000 }] }] } }).strategy.plans[0]];
  const dup = planFromArgs({ ticker: 'QLD', budget: 5000, rounds: 5, thesis: 'x' }, plans);
  assert.match(dup.errors.join(), /진행 중인 계획/);
  const ed = planFromArgs({ plan_id: 'p1', ticker: 'QLD', budget: 12000, rounds: 12, thesis: '늘림' }, plans);
  assert.deepEqual(ed.errors, []);
  assert.equal(ed.plan.id, 'p1');
  assert.equal(ed.plan.done.length, 1);
  assert.match(planFromArgs({ plan_id: 'zz', ticker: 'QLD', budget: 1, rounds: 1, thesis: 'x' }, plans).errors.join(), /계획이 없어요/);
});

const goodBrief = (over = {}) => ({
  date: '2026-12-14', headline: 'AAPL 비중이 커요', market: '게이트 매수기회, 추격 금지.',
  items: [{ ticker: 'AAPL', action: 'hold', view: '평단 위', reason: '+20%' }], plans: [], risks: ['한 종목 쏠림'], todo: [], ...over,
});

test('AI 브리핑 형식 검사·JSON 꺼내기', () => {
  assert.deepEqual(validateBrief(goodBrief(), { date: '2026-12-14', tickers: ['AAPL'] }), []);
  const e = validateBrief(goodBrief({ items: [{ ticker: 'TSLA', action: 'moon', view: '', reason: 'x' }], risks: 'x' }), { date: '2026-12-14', tickers: ['AAPL'] });
  assert.ok(e.some((x) => /TSLA/.test(x)));
  assert.ok(e.some((x) => /action/.test(x)));
  assert.ok(e.some((x) => /view/.test(x)));
  assert.ok(e.some((x) => /risks/.test(x)));
  assert.deepEqual(extractJson('앞말\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('{"a":2}'), { a: 2 });
  assert.equal(extractJson('없음'), null);
});

test('AI 브리핑: 틀리면 틀린 곳을 알려 한 번 더, 맞으면 날짜별로 저장하고 그림', async () => {
  const bad = goodBrief({ items: [{ ticker: 'TSLA', action: 'hold', view: 'v', reason: 'r' }] });
  const fetchFn = fakeFetch([
    { match: isGen, reply: gem([{ functionCall: { name: 'get_portfolio', args: {} } }]) },
    { match: isGen, reply: gem([{ text: '```json\n' + JSON.stringify(bad) + '\n```' }]) },
    { match: isGen, reply: gem([{ text: '```json\n' + JSON.stringify(goodBrief()) + '\n```' }]) },
  ]);
  const { assistant, ai, app, view } = rig({ fetchFn });
  const out = await assistant.brief();
  assert.equal(out.ok, true);
  const gens = fetchFn.calls.filter((c) => isGen(c.url));
  assert.equal(gens[0].body.tools[0].functionDeclarations.some((x) => x.name.startsWith('propose')), false, '브리핑은 읽기 도구만');
  assert.match(JSON.stringify(gens[2].body.contents.at(-1)), /형식이 맞지 않아요.*TSLA/);
  assert.equal(ai.brief(kstDay(NOW)).headline, 'AAPL 비중이 커요');
  await app.render('#/assistant');
  assertBalanced(view.innerHTML);
  assert.match(textOf(view.innerHTML), /AAPL 비중이 커요/);
  assert.match(textOf(view.innerHTML), /유지/);
});

test('AI 브리핑: 두 번 다 틀리면 받은 글을 그대로 보여 줌', async () => {
  const fetchFn = fakeFetch([
    { match: isGen, reply: gem([{ text: '그냥 글로 답함' }]) },
    { match: isGen, reply: gem([{ text: '또 글' }]) },
  ]);
  const { assistant, app, view } = rig({ fetchFn });
  const out = await assistant.brief();
  assert.equal(out.ok, false);
  await app.render('#/assistant');
  assertBalanced(view.innerHTML);
  assert.match(textOf(view.innerHTML), /형식이 맞지 않아/);
  assert.match(textOf(view.innerHTML), /또 글/);
});

test('비서 화면: 키 없으면 연결 폼(기본 Gemini), 키·대화는 기기에만, 백업엔 키 빠짐', async () => {
  const st = normalize({});
  assert.equal(st.settings.aiProvider, 'gemini');
  const html = renderAssistant({ settings: st.settings, ai: { history: [], briefs: {} }, run: {}, today: '2026-12-14' });
  assertBalanced(html);
  assert.match(html, /data-form="ai-settings"/);
  assert.match(textOf(html), /무료 사용분/);
  assert.match(textOf(html), /AI 회사로 보내져요/);
  const io = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = v; } };
  const s = createStore(io);
  s.setSettings({ aiProvider: 'claude', aiKey: 'secret-ai', aiModel: 'claude-sonnet-5-5' });
  assert.ok(!s.exportJson().includes('secret-ai'));
  s.importJson(s.exportJson());
  assert.equal(s.get().settings.aiKey, 'secret-ai');
  assert.equal(createStore(io).get().settings.aiModel, 'claude-sonnet-5-5');
  const a = createAiStore(io);
  a.add({ role: 'user', text: '안녕' });
  assert.equal(createAiStore(io).get().history[0].text, '안녕');
  assert.ok(io.m[AI_KEY]);
  // 키가 있고 대화가 없으면 시작 버튼
  const h2 = renderAssistant({ settings: { ...st.settings, aiKey: 'k' }, ai: { history: [], briefs: {} }, run: {}, today: '2026-12-14' });
  assertBalanced(h2);
  assert.match(h2, /data-ai-prompt=/);
  assert.match(h2, /data-ai-brief/);
  assert.match(textOf(h2), /참고용이에요/);
});

test('답 글 꾸미기: 목록·굵게, 위험한 태그는 글자로', () => {
  const h = fmtAi('결론이에요.\n\n- **AAPL** 유지\n- MSFT 지켜보기\n\n<script>x</script>');
  assertBalanced(h);
  assert.match(h, /<ul><li><strong>AAPL<\/strong> 유지<\/li>/);
  assert.ok(!h.includes('<script>'));
  const c = proposalCard({ id: 'p1', kind: 'watch', status: 'dismissed', data: { tickers: ['AMD'], reason: '' } });
  assertBalanced(c);
  assert.match(textOf(c), /안 하기로/);
});

test('주소와 탭: #/assistant', async () => {
  const { app, view } = rig({ fetchFn: fakeFetch([]) });
  const r = await app.render('#/assistant');
  assert.equal(r.tab, 'assistant');
  assert.equal(app.parseRoute('#/ai').tab, 'assistant');
  assert.match(textOf(view.innerHTML), /Gemini · gemini-9\.9-flash 연결됨/);
});
