// 브리핑의 "오늘 행동 코드" (regime.action_code, 12/14부터). 코드 → 짧은 우리말.
// 모르는 코드는 브리핑 행동 문장의 "—" 뒤를 그대로 쓴다.
import { plain } from './format.js';

export const ACTION_CODES = {
  SPLIT_BUY: '분할 매수 허용 · 추격 금지',
};

export function actionCode(d) {
  const rg = d && d.regime;
  const code = rg && rg.action_code;
  if (!code) return null;
  const text = plain(String(rg.action || ''));
  const tail = text.includes('—') ? text.split('—').slice(1).join('—').trim() : text;
  return { code, label: ACTION_CODES[code] || tail || code, text };
}
