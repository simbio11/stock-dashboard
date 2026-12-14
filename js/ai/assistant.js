// 비서 한 벌: 앱 데이터(env) + AI 연결 + 대화 저장을 묶는다. 브라우저·시험 공용.
import { createClient, AiError } from './providers.js';
import { runTurn } from './harness.js';
import { makeBrief } from './briefing.js';
import { TOOL_SPECS, makeExecutors, finnhubQuote, finnhubNews } from './tools.js';
import { TOOL_LABEL } from './harness.js';
import { loadFundamentals } from '../fundamentals.js';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const kstDay = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
export const kstWeekday = (ms) => `${WEEK[new Date(ms + 9 * 3600e3).getUTCDay()]}요일`;

export function createAssistant({ app, store, ai, prefs, fetchFn = (...a) => globalThis.fetch(...a), storage = null, now = () => Date.now(), onChange = () => {} }) {
  const key = () => store.get().settings.finnhubKey;
  const env = {
    now,
    async snapshot() {
      const { d } = await app.latest().catch(() => ({ d: null }));
      return { state: store.get(), d, ctx: app.context(d), favs: prefs.favs() };
    },
    async quote(t) {
      const q = app.hub.snapshot()[t];
      if (q && q.price && q.source !== 'briefing') return q;
      if (key()) { const f = await finnhubQuote(t, { key: key(), fetchFn }).catch(() => null); if (f) return f; }
      return q && q.price ? q : null;
    },
    fundamentals: (t) => loadFundamentals(t, { key: key(), fetchFn, storage, now: now() }),
    news: (t, from, to) => (key() ? finnhubNews(t, from, to, { key: key(), fetchFn }) : Promise.resolve(null)),
  };
  const exec = makeExecutors(env);
  const client = () => {
    const s = store.get().settings;
    return createClient({ provider: s.aiProvider, key: s.aiKey, model: s.aiModel, fetchFn });
  };
  const status = (s) => { ai.run.status = s; onChange('status'); };
  const onStep = (e) => status(e.phase === 'tool' ? (TOOL_LABEL[e.name] || '자료 보는 중') : e.phase === 'fix' ? '형식 고치는 중' : '생각하는 중');
  const fail = (e) => (e instanceof AiError ? e.message : `문제가 생겼어요: ${e.message}`);

  return {
    exec,
    env,
    async ask(text) {
      const q = String(text || '').trim().slice(0, 2000);
      if (!q || ai.run.busy) return null;
      const past = ai.get().history;
      ai.add({ role: 'user', text: q });
      Object.assign(ai.run, { busy: true, error: '', status: '생각하는 중' });
      onChange('start');
      try {
        const t = now();
        const out = await runTurn({ client: client(), history: past, user: q, today: kstDay(t), weekday: kstWeekday(t), specs: TOOL_SPECS, exec, onStep });
        ai.add({ role: 'assistant', text: out.text, proposals: out.proposals, used: out.used, model: out.model, provider: out.provider });
        return out;
      } catch (e) {
        ai.run.error = fail(e);
        return null;
      } finally {
        Object.assign(ai.run, { busy: false, status: '' });
        onChange('end');
      }
    },
    async brief() {
      if (ai.run.briefBusy) return null;
      Object.assign(ai.run, { briefBusy: true, error: '', status: '자료 모으는 중' });
      onChange('start');
      try {
        const t = now();
        const st = store.get();
        const tickers = [...new Set([...st.holdings.map((h) => h.ticker), ...st.strategy.plans.map((p) => p.ticker), ...prefs.favs()])].slice(0, 25);
        const out = await makeBrief({ client: client(), exec, date: kstDay(t), weekday: kstWeekday(t), tickers, onStep });
        ai.setBrief(kstDay(t), out.ok ? out.brief : { ok: false, raw: out.raw, errors: out.errors });
        return out;
      } catch (e) {
        ai.run.error = fail(e);
        return null;
      } finally {
        Object.assign(ai.run, { briefBusy: false, status: '' });
        onChange('end');
      }
    },
    // 제안 카드 저장: 사람이 버튼을 눌렀을 때만
    save(pid) {
      const p = ai.findProposal(pid);
      if (!p || p.status === 'saved') return null;
      if (p.kind === 'plan') store.upsertPlan(p.data);
      else for (const t of p.data.tickers) if (!prefs.favs().includes(t)) prefs.toggleFav(t);
      ai.setProposal(pid, 'saved');
      return p;
    },
    dismiss(pid) { ai.setProposal(pid, 'dismissed'); },
  };
}
