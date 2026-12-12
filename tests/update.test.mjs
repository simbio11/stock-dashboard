// 새 버전 적용 규칙과 버전 표시
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.mjs';
import { updateAction, QUIET_RELOAD_MS } from '../js/update.js';
import { APP_VERSION } from '../js/version.js';

test('막 열었거나 안 보이면 바로 새로고침, 쓰는 중이면 띠로 묻기', () => {
  assert.equal(updateAction({ uptimeMs: 2000 }), 'reload');
  assert.equal(updateAction({ uptimeMs: QUIET_RELOAD_MS + 1 }), 'prompt');
  assert.equal(updateAction({ uptimeMs: 600000, hidden: true }), 'reload');
  assert.equal(updateAction({ uptimeMs: 1000, dirty: true }), 'prompt');
  assert.equal(updateAction({ uptimeMs: 600000, hidden: true, dirty: true }), 'prompt');
});

test('sw.js 버전 = 앱 버전, 새 서비스 워커가 기다리지 않고 바로 넘겨받음', () => {
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  assert.equal(sw.match(/const VERSION = '([^']+)'/)[1], APP_VERSION);
  assert.match(sw, /skipWaiting\(\)/);
  assert.match(sw, /clients\.claim\(\)/);
  assert.match(sw, /cache: 'reload'/, '새 파일은 HTTP 캐시를 건너뛰고 받음');
  const br = readFileSync(join(ROOT, 'js/browser.js'), 'utf8');
  assert.match(br, /watchUpdates\(/);
  const up = readFileSync(join(ROOT, 'js/update.js'), 'utf8');
  assert.match(up, /controllerchange/);
  assert.match(up, /updateViaCache: 'none'/);
  assert.match(up, /visibilitychange/);
});

test('설정 화면에 앱 버전과 새 버전 확인 버튼', async () => {
  const { renderSettings } = await import('../js/render/portfolio.js');
  const { createStore } = await import('../js/store.js');
  const html = renderSettings(createStore(null).get());
  assert.ok(html.includes(`앱 버전 ${APP_VERSION}`));
  assert.ok(html.includes('data-update-check'));
});
