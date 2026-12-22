// 데이터 파일이 스키마에 맞는지, 목록(index.json)과 파일이 서로 맞는지 검사
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { ROOT, readLiveJson as readJson, listLiveJson as listJson } from './helpers.mjs';
// 실제 data/ 를 검사한다 (매일 자동으로 올라오는 파일 포함)

const ajv = new Ajv2020({ allErrors: true, strict: false });
ajv.addSchema(readJson('schema/common.schema.json'), 'common.schema.json');
const validators = {
  daily: ajv.compile(readJson('schema/briefing.schema.json')),
  weekly: ajv.compile(readJson('schema/weekly.schema.json')),
  night: ajv.compile(readJson('schema/night.schema.json')),
  index: ajv.compile(readJson('schema/index.schema.json')),
};
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const fmt = (v) => JSON.stringify(v.errors?.slice(0, 5), null, 1);

for (const [kind, dir] of [['daily', 'data/briefing'], ['weekly', 'data/weekly'], ['night', 'data/night']]) {
  for (const file of listJson(dir)) {
    test(`스키마 통과: ${file}`, () => {
      const d = readJson(file);
      assert.ok(validators[kind](d), fmt(validators[kind]));
      assert.equal(`${dir}/${d.date}.json`, file, '파일 이름과 date가 같아야 함');
      const [y, m, day] = d.date.split('-').map(Number);
      assert.equal(d.weekday, WD[new Date(Date.UTC(y, m - 1, day)).getUTCDay()], '요일이 날짜와 맞아야 함');
    });
  }
}

test('index.json 스키마와 파일 목록 일치', () => {
  const idx = readJson('data/index.json');
  assert.ok(validators.index(idx), fmt(validators.index));
  for (const [key, dir] of [['daily', 'data/briefing'], ['weekly', 'data/weekly'], ['night', 'data/night']]) {
    const dates = idx[key].map((e) => e.date);
    assert.deepEqual(dates, [...dates].sort().reverse(), `${key}는 최신순`);
    assert.deepEqual(idx[key].map((e) => `data/${e.path}`).sort(), listJson(dir), `${key} 목록 = 실제 파일`);
    for (const e of idx[key]) assert.ok(existsSync(join(ROOT, 'data', e.path)));
  }
  assert.equal(idx.latest_daily, idx.daily[0]?.date ?? null);
  assert.equal(idx.latest_weekly, idx.weekly[0]?.date ?? null);
  assert.equal(idx.latest_night, idx.night[0]?.date ?? null);
});

test('스키마가 틀린 데이터를 걸러냄', () => {
  const d = structuredClone(readJson('data/briefing/2026-12-11.json'));
  d.thermometer.signal = 'blue';
  delete d.summary;
  assert.equal(validators.daily(d), false);
  const w = structuredClone(readJson('data/weekly/2026-12-05.json'));
  w.type = 'daily';
  assert.equal(validators.weekly(w), false);
});

test('12/11 샘플 값이 원문과 같음 (대표 값)', () => {
  const d = readJson('data/briefing/2026-12-11.json');
  const ind = Object.fromEntries(d.indicators.map((i) => [i.name, i]));
  assert.deepEqual([ind['코스피'].price, ind['코스피'].change, ind['코스피'].dir], ['5,133.45', '−4.07%', 'down']);
  assert.deepEqual([ind['S&P 500'].price, ind['S&P 500'].change], ['7,046.57', '−2.91%']);
  assert.deepEqual([ind['달러/원'].price, ind['달러/원'].dir], ['1,331.78', 'up']);
  assert.equal(d.thermometer.signal, 'red');
  assert.equal(d.thermometer.label, '악재');
  assert.equal(d.thermometer.hy_oas, '3.65%');
  assert.deepEqual(d.regime.gate, { signal: 'yellow', label: '매수기회' });
  assert.equal(d.regime.as_of, '2026-12-11 09:04');
  assert.match(d.regime.action, /^정상 집행하되 신규 위험자산은 분할로만/);
  assert.deepEqual(d.meta.collection_failures, ['유튜브 STT: venv numpy 환경 충돌']);
  assert.equal(d.regime.items.length, 6);
});

test('원문 내보내기 흔적(이미지 삽입·이스케이프)이 데이터에 없음', () => {
  for (const file of [...listJson('data/briefing'), ...listJson('data/weekly'), ...listJson('data/night')]) {
    const raw = JSON.stringify(readJson(file));
    assert.doesNotMatch(raw, /!\[\[|\\\\[!\[\]*_~|+-]|frame:/, file);
  }
});
