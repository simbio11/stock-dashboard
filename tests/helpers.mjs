import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// 테스트는 data/ 대신 고정 사본(tests/fixtures/data/)을 읽는다. 매일 자동으로 브리핑이
// 올라가거나 같은 날 판이 다시 올라와도 테스트가 깨지지 않게. 실제 data/는 live-data·schema 테스트가 본다.
const snap = (p) => (p === 'data' || p.startsWith('data/') ? `tests/fixtures/${p}` : p);
export const readJson = (p) => JSON.parse(readFileSync(join(ROOT, snap(p)), 'utf8'));
export const listJson = (dir) => readdirSync(join(ROOT, snap(dir))).filter((f) => f.endsWith('.json')).sort().map((f) => `${dir}/${f}`);
export const readLiveJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
export const listLiveJson = (dir) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.json')).sort().map((f) => `${dir}/${f}`);

const VOID = new Set(['br', 'img', 'input', 'meta', 'link', 'hr', 'source', 'wbr']);

// 여는 태그와 닫는 태그 짝이 맞는지 확인한다 (화면이 깨지지 않는지)
export function assertBalanced(html) {
  const stack = [];
  const re = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[1].toLowerCase();
    if (VOID.has(tag) || m[0].endsWith('/>')) continue;
    if (m[0][1] === '/') {
      const open = stack.pop();
      if (open !== tag) throw new Error(`태그 짝 안 맞음: <${open}> 뒤에 </${tag}> (위치 ${m.index}) …${html.slice(Math.max(0, m.index - 120), m.index + 20)}`);
    } else stack.push(tag);
  }
  if (stack.length) throw new Error(`닫히지 않은 태그: ${stack.join(', ')}`);
}

// 화면에 보이는 글자만 (태그 제거)
export const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
