// AI가 만드는 "내 계좌" 매일 브리핑: 도구로 자료를 본 뒤 정해진 JSON 하나로 답하게 하고, 앱이 검사한다.
// 형식이 틀리면 틀린 곳을 알려 주고 한 번 더 받는다. 그래도 틀리면 글 그대로 보여 준다.
import { runLoop, systemPrompt } from './harness.js';
import { READ_TOOLS } from './tools.js';

export const ACTIONS = { hold: '유지', buy: '분할매수', trim: '일부 익절', watch: '지켜보기', stop: '손절 검토' };

export const BRIEF_SHAPE = `{
  "date": "YYYY-MM-DD",
  "headline": "오늘 내 계좌에서 가장 중요한 한 문장 (80자 이하)",
  "market": "시장 분위기 두세 문장, 브리핑 게이트 포함 (300자 이하)",
  "items": [ { "ticker": "AAPL", "action": "hold|buy|trim|watch|stop", "view": "지금 상태 한 문장", "reason": "근거, 숫자 포함" } ],
  "plans": [ { "ticker": "QLD", "note": "이번 회차를 할지, 얼마인지, 이유" } ],
  "risks": [ "계좌 기준 걱정거리 (최대 4개)" ],
  "todo": [ "오늘 사용자가 할 일 (최대 4개, 없으면 빈 목록)" ]
}`;

export function extractJson(text) {
  const s = String(text || '');
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1);
  try { return JSON.parse(body); } catch (e) { return null; }
}

const str = (v, max) => typeof v === 'string' && v.trim() && v.length <= max;
export function validateBrief(o, { date, tickers = [] } = {}) {
  const errs = [];
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['JSON 객체 하나가 아니에요'];
  if (o.date !== date) errs.push(`date는 "${date}"여야 해요`);
  if (!str(o.headline, 120)) errs.push('headline: 120자 이하 글이 있어야 해요');
  if (!str(o.market, 500)) errs.push('market: 500자 이하 글이 있어야 해요');
  const known = new Set(tickers);
  if (!Array.isArray(o.items) || o.items.length > 25) errs.push('items: 25개 이하 목록이어야 해요');
  else {
    o.items.forEach((it, i) => {
      if (!it || typeof it !== 'object') { errs.push(`items[${i}]: 객체가 아니에요`); return; }
      if (!str(it.ticker, 12)) errs.push(`items[${i}].ticker가 없어요`);
      else if (known.size && !known.has(it.ticker)) errs.push(`items[${i}].ticker ${it.ticker}: 사용자 보유·계획·관심 종목만 넣어요 (${[...known].join(', ')})`);
      if (!Object.prototype.hasOwnProperty.call(ACTIONS, it.action)) errs.push(`items[${i}].action: ${Object.keys(ACTIONS).join('|')} 중 하나`);
      if (!str(it.view, 200)) errs.push(`items[${i}].view: 200자 이하`);
      if (!str(it.reason, 300)) errs.push(`items[${i}].reason: 300자 이하`);
    });
  }
  if (o.plans !== undefined && (!Array.isArray(o.plans) || o.plans.some((p) => !p || !str(p.ticker, 12) || !str(p.note, 300)))) errs.push('plans: {ticker, note(300자 이하)} 목록');
  for (const k of ['risks', 'todo']) {
    if (!Array.isArray(o[k]) || o[k].length > 4 || o[k].some((x) => !str(x, 200))) errs.push(`${k}: 200자 이하 글 4개 이하 목록`);
  }
  return errs;
}

export function briefPrompt({ date, tickers }) {
  return `오늘(${date}) 내 계좌 브리핑을 만들어 주세요.
먼저 get_portfolio, get_plans, get_briefing을 보고, 필요한 종목만 get_quotes·get_news로 확인하세요.
${tickers.length ? `다룰 종목: ${tickers.join(', ')}` : '보유·계획·관심 종목이 아직 없으면 items는 빈 목록으로 두고, 시작할 방법을 todo에 적어 주세요.'}
마지막 답은 설명 없이 아래 모양의 JSON 하나만 \`\`\`json 블록에 넣어 주세요. 숫자는 도구 결과에 있는 것만 쓰세요.
${BRIEF_SHAPE}`;
}

export async function makeBrief({ client, exec, date, weekday = '', tickers = [], onStep }) {
  const conv = client.start({
    system: systemPrompt({ today: date, weekday }), history: [], user: briefPrompt({ date, tickers }),
    tools: READ_TOOLS.map(({ name, description, schema }) => ({ name, description, schema })),
  });
  let out = await runLoop(client, conv, { specs: READ_TOOLS, exec, onStep });
  let obj = extractJson(out.text);
  let errors = validateBrief(obj, { date, tickers });
  if (errors.length && out.stop !== 'refusal') {
    onStep && onStep({ phase: 'fix' });
    client.addUser(conv, `형식이 맞지 않아요: ${errors.slice(0, 8).join('; ')}\n도구는 쓰지 말고 고친 JSON 하나만 \`\`\`json 블록으로 다시 주세요.`);
    const again = await runLoop(client, conv, { specs: READ_TOOLS, exec, maxRounds: 1, onStep });
    out = { ...again, used: [...out.used, ...again.used] };
    obj = extractJson(out.text);
    errors = validateBrief(obj, { date, tickers });
  }
  return errors.length
    ? { ok: false, errors, raw: out.text, used: out.used, model: client.model() }
    : { ok: true, brief: { ...obj, model: client.model(), provider: client.provider }, used: out.used };
}
