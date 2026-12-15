// 설치형 앱(PWA) 파일이 제자리에 있는지 검사
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, readJson } from './helpers.mjs';

const pngSize = (p) => { const b = readFileSync(join(ROOT, p)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('manifest: 이름·시작 주소·아이콘', () => {
  const m = readJson('manifest.webmanifest');
  assert.equal(m.display, 'standalone');
  assert.equal(m.lang, 'ko');
  assert.ok(m.start_url.startsWith('./'), 'Pages 하위 경로에서도 열리도록 상대 경로');
  assert.equal(m.short_name, 'Pythia');
  for (const icon of m.icons) {
    assert.ok(existsSync(join(ROOT, icon.src)), icon.src);
    if (icon.type !== 'image/png') continue;
    const [w, h] = pngSize(icon.src);
    assert.equal(`${w}x${h}`, icon.sizes);
  }
  // 안드로이드 크롬 설치 조건: 192·512 아이콘, 마스크 아이콘
  assert.ok(m.icons.some((i) => i.sizes === '192x192'));
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  assert.deepEqual(pngSize('icons/apple-touch-icon.png'), [180, 180]);
  assert.deepEqual(pngSize('icons/favicon-32.png'), [32, 32]);
});

test('서비스 워커가 미리 저장하는 파일이 모두 있음', async () => {
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const list = JSON.parse(sw.match(/const SHELL_FILES = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]$/, ']'));
  for (const f of list) if (f !== './') assert.ok(existsSync(join(ROOT, f)), f);
  assert.match(sw, /addEventListener\('fetch'/, '설치 조건: fetch 처리');
  // 앱이 불러오는 js 파일이 모두 미리 저장 목록에 있어야 오프라인에서 열림
  const { readdirSync } = await import('node:fs');
  const walk = (d) => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${d}/${e.name}`) : [`./${d}/${e.name}`]);
  for (const f of walk('js')) assert.ok(list.includes(f), `sw.js 목록에 ${f} 없음`);
});

test('index.html이 가리키는 파일이 모두 있음', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:href|src)="\.\/([^"#]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 4);
  for (const r of refs) assert.ok(existsSync(join(ROOT, r)), r);
  assert.match(html, /<html lang="ko">/);
});
