// 글자 다듬기 도구. 화면 함수들이 모두 이 파일을 거쳐 HTML을 만든다.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

// 인라인 마크업: **굵게**, `코드`, [글](https://주소). 링크는 https 만 허용한다.
export function inline(value) {
  if (value === null || value === undefined) return '';
  const tokens = [];
  const keep = (html) => `\u0000${tokens.push(html) - 1}\u0000`;
  let s = String(value);
  s = s.replace(/\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g, (_, text, url) =>
    keep(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`));
  s = s.replace(/`([^`\n]+)`/g, (_, code) => keep(`<code>${esc(code)}</code>`));
  s = esc(s);
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*\(([^*]+)\)\*/g, '<em>($1)</em>');
  s = s.replace(/\n/g, '<br>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
}

// 마크업을 걷어낸 평문 (요약 줄, 제목 등)
export function plain(value) {
  return String(value ?? '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`/g, '');
}

// 한국식 색: 오름 = 빨강, 내림 = 파랑
export function dirClass(dir) {
  return dir === 'up' ? 'up' : dir === 'down' ? 'down' : 'flat';
}

// 표 칸이 🔴(오름)/🔵(내림)으로 시작하면 색만 남기고 이모지는 뺀다
export function cell(value) {
  const s = String(value ?? '');
  if (s.includes('🔴')) return { cls: 'up', html: inline(s.replace(/🔴\s*/g, '')) };
  if (s.includes('🔵')) return { cls: 'down', html: inline(s.replace(/🔵\s*/g, '')) };
  return { cls: '', html: inline(s) };
}

export const SIGNAL_LABEL = { red: '빨강', yellow: '노랑', green: '초록' };

export function signalChip(signal, label, prefix = '') {
  const cls = signal ? `sig sig-${signal}` : 'sig';
  return `<span class="${cls}"><i aria-hidden="true"></i>${prefix ? `<b>${esc(prefix)}</b> ` : ''}${esc(label ?? '—')}</span>`;
}

export function fmtNum(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// 2026-12-11 → 12월 11일
export function fmtDate(date, weekday) {
  const [, m, d] = String(date).split('-').map(Number);
  return `${m}월 ${d}일${weekday ? ` (${weekday})` : ''}`;
}

export const IMPORTANCE = { 1: '낮음', 2: '보통', 3: '높음' };
