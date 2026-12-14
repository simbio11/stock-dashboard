// 비서 대화·AI 브리핑을 기기에 저장 (키는 여기 말고 앱 설정에 있고, 백업 파일엔 빠진다)
export const AI_KEY = 'sd.ai.v1';
export const MAX_MESSAGES = 80;
export const MAX_BRIEFS = 14;

const blank = () => ({ history: [], briefs: {} });

export function createAiStore(backend = null) {
  let state = blank();
  try {
    const raw = backend && backend.getItem(AI_KEY);
    if (raw) {
      const j = JSON.parse(raw);
      state = { history: Array.isArray(j.history) ? j.history.slice(-MAX_MESSAGES) : [], briefs: j.briefs && typeof j.briefs === 'object' ? j.briefs : {} };
    }
  } catch (e) { state = blank(); }
  const run = { busy: false, status: '', error: '', briefBusy: false }; // 저장 안 하는 지금 상태
  const save = () => { try { if (backend) backend.setItem(AI_KEY, JSON.stringify(state)); } catch (e) { /* 꽉 차면 이번만 */ } };
  return {
    get: () => state,
    run,
    add(msg) {
      state = { ...state, history: [...state.history, { at: Date.now(), ...msg }].slice(-MAX_MESSAGES) };
      save();
      return state.history.length - 1;
    },
    setProposal(pid, status) {
      state = { ...state, history: state.history.map((m) => (m.proposals ? { ...m, proposals: m.proposals.map((p) => (p.id === pid ? { ...p, status } : p)) } : m)) };
      save();
    },
    findProposal(pid) {
      for (const m of state.history) for (const p of m.proposals || []) if (p.id === pid) return p;
      return null;
    },
    clear() { state = { ...state, history: [] }; save(); },
    setBrief(date, b) {
      const briefs = { ...state.briefs, [date]: { ...b, made_at: Date.now() } };
      const keep = Object.keys(briefs).sort().slice(-MAX_BRIEFS);
      state = { ...state, briefs: Object.fromEntries(keep.map((k) => [k, briefs[k]])) };
      save();
    },
    brief: (date) => state.briefs[date] || null,
  };
}
