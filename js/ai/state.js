// 비서 대화·AI 브리핑을 기기에 저장 (키는 여기 말고 앱 설정에 있고, 백업 파일엔 빠진다)
import { sharedRecord } from '../keep.js';

export const AI_KEY = 'sd.ai.v1';
export const MAX_MESSAGES = 80;
export const MAX_BRIEFS = 14;

export function createAiStore(backend = null) {
  // 읽지 못했으면 지난 대화 위에 쓰지 않는다: 글이라도 받았으면 따로 남기고, 아니면 이번 대화는 저장하지 않는다
  const rec = sharedRecord(backend || { getItem: () => null, setItem() {} }, AI_KEY, {
    blank: () => ({ history: [], briefs: {} }),
    parse: (j) => ({
      history: Array.isArray(j.history) ? j.history.slice(-MAX_MESSAGES) : [], briefs: j.briefs && typeof j.briefs === 'object' ? j.briefs : {},
    }),
  });
  const run = { busy: false, status: '', error: '', briefBusy: false }; // 저장 안 하는 지금 상태
  const setHistory = (f) => rec.change((s) => ({ ...s, history: f(s.history) }));
  return {
    get: rec.get,
    loadError: rec.loadError,
    saveError: rec.saveError, // 마지막 저장이 실패했으면 그 오류 (대화는 이번 화면에만 남는다)
    retrySave: rec.retry,
    refresh: rec.refresh, // 다른 창의 대화를 읽어 온다. 바뀌었으면 true
    run,
    add(msg) {
      const one = { at: Date.now(), ...msg };
      setHistory((h) => [...h, one].slice(-MAX_MESSAGES));
      return rec.get().history.length - 1;
    },
    setProposal(pid, status) {
      setHistory((h) => h.map((m) => (m.proposals ? { ...m, proposals: m.proposals.map((p) => (p.id === pid ? { ...p, status } : p)) } : m)));
    },
    findProposal(pid) {
      for (const m of rec.get().history) for (const p of m.proposals || []) if (p.id === pid) return p;
      return null;
    },
    clear() { setHistory(() => []); },
    setBrief(date, b) {
      const one = { ...b, made_at: Date.now() };
      rec.change((s) => {
        const briefs = { ...s.briefs, [date]: one };
        const keep = Object.keys(briefs).sort().slice(-MAX_BRIEFS);
        return { ...s, briefs: Object.fromEntries(keep.map((k) => [k, briefs[k]])) };
      });
    },
    brief: (date) => rec.get().briefs[date] || null,
  };
}
