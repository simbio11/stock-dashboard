// 비서 대화·AI 브리핑을 기기에 저장 (키는 여기 말고 앱 설정에 있고, 백업 파일엔 빠진다)
import { readKey, writeKey } from '../keep.js';

export const AI_KEY = 'sd.ai.v1';
export const MAX_MESSAGES = 80;
export const MAX_BRIEFS = 14;

const blank = () => ({ history: [], briefs: {} });

export function createAiStore(backend = null) {
  // 읽지 못했으면 지난 대화 위에 쓰지 않는다: 글이라도 받았으면 따로 남기고, 아니면 이번 대화는 저장하지 않는다
  let was = readKey(backend || { getItem: () => null }, AI_KEY, (j) => ({
    history: Array.isArray(j.history) ? j.history.slice(-MAX_MESSAGES) : [], briefs: j.briefs && typeof j.briefs === 'object' ? j.briefs : {},
  }));
  let state = was.value || blank();
  let saveError = null;
  const run = { busy: false, status: '', error: '', briefBusy: false }; // 저장 안 하는 지금 상태
  const save = () => {
    if (!backend) return;
    try { writeKey(backend, AI_KEY, state, was); was = { error: null }; saveError = null; } catch (e) { saveError = e; }
  };
  return {
    get: () => state,
    loadError: () => was.error,
    saveError: () => saveError, // 마지막 저장이 실패했으면 그 오류 (대화는 이번 화면에만 남는다)
    retrySave: save,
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
