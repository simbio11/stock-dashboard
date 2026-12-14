// AI 회사별 연결. 앱은 빌드 없이 도는 정적 사이트라 SDK 대신 fetch로 직접 부른다.
// 둘 다 같은 모양으로 쓴다: start → call → (addResults → call)* , addUser.
import { forGemini } from './schema.js';

export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const CLAUDE_URL = 'https://api.anthropic.com/v1/messages';
export const CLAUDE_VERSION = '2026-10-21';
export const CLAUDE_FALLBACK_BETA = 'server-side-fallback-2026-07-01';
export const GEMINI_FALLBACK_MODEL = 'gemini-flash-latest';

export const PROVIDERS = {
  gemini: {
    name: 'Google Gemini', short: 'Gemini', free: true, keyUrl: 'https://aistudio.google.com/apikey',
    note: '무료 사용분이 있어요. 무료로 쓰면 Google이 보낸 내용을 서비스 개선에 쓸 수 있어요.',
  },
  claude: {
    name: 'Anthropic Claude', short: 'Claude', free: false, keyUrl: 'https://console.anthropic.com/settings/keys',
    note: '쓴 만큼 요금이 나가요(선불 크레딧). 거절된 답은 다른 Claude 모델이 이어서 답해요.',
    models: [['claude-opus-5-5', 'Claude Opus 5.5 (기본)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (더 빠름)'], ['claude-haiku-5-5', 'Claude Haiku 5.5 (가장 저렴)']],
  },
};
export const DEFAULT_PROVIDER = 'gemini';
export const CLAUDE_DEFAULT_MODEL = 'claude-opus-5-5';

export class AiError extends Error {
  constructor(kind, message, status = 0) { super(message); this.kind = kind; this.status = status; }
}

function friendly(status, detail, provider) {
  const who = PROVIDERS[provider] ? PROVIDERS[provider].short : 'AI';
  if (status === 401 || status === 403) return new AiError('key', `${who} 키가 맞지 않거나 권한이 없어요. 설정에서 키를 확인해 주세요.`, status);
  if (status === 429) return new AiError('limit', `${who} 사용 한도에 닿았어요. 잠시 뒤 다시 해 주세요.`, status);
  if (status === 529 || status >= 500) return new AiError('busy', `${who} 서버가 바빠요. 잠시 뒤 다시 해 주세요.`, status);
  if (status === 400 && /api[_ ]?key/i.test(detail)) return new AiError('key', `${who} 키가 맞지 않아요. 설정에서 키를 확인해 주세요.`, status);
  if (status === 404) return new AiError('model', `${who}에서 이 모델을 찾지 못했어요. 설정에서 모델을 비우면 알맞은 걸 골라요.`, status);
  return new AiError('bad', `${who} 요청이 거절됐어요 (${status}). ${String(detail || '').slice(0, 160)}`, status);
}

async function send(fetchFn, url, init, provider) {
  let res;
  try { res = await fetchFn(url, init); } catch (e) { throw new AiError('network', '인터넷 연결이나 AI 서버에 닿지 못했어요.'); }
  const j = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = j && j.error ? (j.error.message || JSON.stringify(j.error)) : '';
    throw friendly(res.status, detail, provider);
  }
  return j;
}

// 이 키로 쓸 수 있는 Gemini 모델 중 고르기: 일반 flash, 숫자가 가장 큰 것
export function pickGeminiModel(models) {
  const ok = models
    .filter((m) => (m.supportedGenerationMethods || ['generateContent']).includes('generateContent'))
    .map((m) => String(m.name || m).replace(/^models\//, ''))
    .filter((n) => /^gemini-.*flash/.test(n) && !/(lite|image|tts|live|audio|embed|exp|preview|thinking|8b|native)/.test(n));
  const ver = (n) => { const m = n.match(/^gemini-(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : 0; };
  ok.sort((a, b) => ver(b) - ver(a) || a.length - b.length);
  return ok.find((n) => ver(n) > 0) || ok[0] || GEMINI_FALLBACK_MODEL;
}

export async function listGeminiModels({ key, fetchFn = globalThis.fetch }) {
  const j = await send(fetchFn, `${GEMINI_BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } }, 'gemini');
  return (j && j.models) || [];
}

function geminiClient({ key, model, fetchFn }) {
  let chosen = model || '';
  async function resolve() {
    if (chosen) return chosen;
    try { chosen = pickGeminiModel(await listGeminiModels({ key, fetchFn })); } catch (e) {
      if (e.kind === 'key') throw e;
      chosen = GEMINI_FALLBACK_MODEL;
    }
    return chosen;
  }
  return {
    provider: 'gemini',
    model: () => chosen,
    start({ system, history, user, tools }) {
      const contents = history.map((h) => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] }));
      contents.push({ role: 'user', parts: [{ text: user }] });
      return { system, tools, contents };
    },
    async call(conv) {
      const m = await resolve();
      const decl = conv.tools.map((t) => {
        const hasProps = t.schema && t.schema.properties && Object.keys(t.schema.properties).length;
        return { name: t.name, description: t.description, ...(hasProps ? { parameters: forGemini(t.schema) } : {}) };
      });
      const body = {
        systemInstruction: { parts: [{ text: conv.system }] },
        contents: conv.contents,
        ...(decl.length ? { tools: [{ functionDeclarations: decl }] } : {}),
        generationConfig: { maxOutputTokens: 8192 },
      };
      const j = await send(fetchFn, `${GEMINI_BASE}/models/${encodeURIComponent(m)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
      }, 'gemini');
      const cand = j && j.candidates && j.candidates[0];
      if (!cand) {
        const why = j && j.promptFeedback && j.promptFeedback.blockReason;
        return { text: '', calls: [], stop: why ? 'refusal' : 'empty' };
      }
      const content = cand.content && Array.isArray(cand.content.parts) ? { ...cand.content, role: 'model' } : { role: 'model', parts: [] };
      if (content.parts.length) conv.contents.push(content); // 받은 그대로(생각 서명 포함) 다시 보낸다
      const parts = content.parts;
      const text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
      const calls = parts.filter((p) => p.functionCall).map((p, i) => ({
        id: p.functionCall.id || `g${conv.contents.length}-${i}`, nativeId: p.functionCall.id || '', name: p.functionCall.name, args: p.functionCall.args || {},
      }));
      const fr = cand.finishReason || '';
      const stop = calls.length ? 'tool' : fr === 'MAX_TOKENS' ? 'max' : /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/.test(fr) ? 'refusal' : 'end';
      return { text, calls, stop };
    },
    addResults(conv, results, note = '') {
      const parts = results.map((r) => ({ functionResponse: { name: r.name, response: r.isError ? { error: r.content } : { result: r.content }, ...(r.nativeId ? { id: r.nativeId } : {}) } }));
      if (note) parts.push({ text: note });
      conv.contents.push({ role: 'user', parts });
    },
    addUser(conv, text) { conv.contents.push({ role: 'user', parts: [{ text }] }); },
  };
}

function claudeClient({ key, model, fetchFn }) {
  const m = model || CLAUDE_DEFAULT_MODEL;
  const fallbacks = !/haiku/.test(m); // Haiku는 서버 쪽 대체 모델이 없다
  const headers = {
    'content-type': 'application/json',
    'x-api-key': key,
    'anthropic-version': CLAUDE_VERSION,
    'anthropic-dangerous-direct-browser-access': 'true',
    ...(fallbacks ? { 'anthropic-beta': CLAUDE_FALLBACK_BETA } : {}),
  };
  const stripThinking = (conv) => {
    conv.messages = conv.messages.map((x) => (x.role === 'assistant' && Array.isArray(x.content)
      ? { ...x, content: x.content.filter((b) => b.type !== 'thinking' && b.type !== 'redacted_thinking') } : x));
  };
  return {
    provider: 'claude',
    model: () => m,
    start({ system, history, user, tools }) {
      // 지난 대화는 글만 보낸다(생각 블록 없이). 이번 차례 안에서는 받은 내용을 그대로 이어 붙인다.
      const messages = history.map((h) => ({ role: h.role, content: h.text }));
      messages.push({ role: 'user', content: user });
      return { system, tools, messages };
    },
    async call(conv) {
      const body = () => JSON.stringify({
        model: m,
        max_tokens: 16000,
        system: conv.system,
        messages: conv.messages,
        ...(conv.tools.length ? { tools: conv.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })) } : {}),
        ...(fallbacks ? { fallbacks: 'default' } : {}),
      });
      let j;
      try {
        j = await send(fetchFn, CLAUDE_URL, { method: 'POST', headers, body: body() }, 'claude');
      } catch (e) {
        if (e.status === 400 && /thinking|signature/i.test(e.message)) { stripThinking(conv); j = await send(fetchFn, CLAUDE_URL, { method: 'POST', headers, body: body() }, 'claude'); } else throw e;
      }
      const content = Array.isArray(j.content) ? j.content : [];
      if (content.length) conv.messages.push({ role: 'assistant', content });
      const text = content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const calls = content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, nativeId: b.id, name: b.name, args: b.input || {} }));
      const sr = j.stop_reason;
      const stop = sr === 'refusal' ? 'refusal' : calls.length && sr === 'tool_use' ? 'tool' : sr === 'max_tokens' ? 'max' : 'end';
      return { text, calls: stop === 'tool' ? calls : [], stop };
    },
    addResults(conv, results, note = '') {
      const content = results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) }));
      if (note) content.push({ type: 'text', text: note });
      conv.messages.push({ role: 'user', content });
    },
    addUser(conv, text) { conv.messages.push({ role: 'user', content: text }); },
  };
}

export function createClient({ provider = DEFAULT_PROVIDER, key, model = '', fetchFn = (...a) => globalThis.fetch(...a) }) {
  if (!key) throw new AiError('nokey', 'AI 키를 먼저 넣어 주세요.');
  return provider === 'claude' ? claudeClient({ key, model, fetchFn }) : geminiClient({ key, model, fetchFn });
}
