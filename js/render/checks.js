// 브리핑 점검 목록 (브리핑 탭·종목 상세 공용)
import { esc, icon } from '../format.js';

export function checksList(checks) {
  return `<ul class="checks">${checks.map((c) => `<li class="ck ck-${c.level}">${icon(c.level === 'warn' ? 'alert' : 'info')}<span>${esc(c.text)}${c.ticker ? ` <a href="#/stock/${encodeURIComponent(c.ticker)}">보기</a>` : ''}</span></li>`).join('')}</ul>`;
}
