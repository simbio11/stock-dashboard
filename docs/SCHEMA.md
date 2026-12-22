# 브리핑 JSON 형식 (schema_version 1)

앱은 `data/` 폴더의 JSON만 읽습니다. PC의 브리핑 스크립트가 이 형식으로 파일을 내보내 GitHub에 올리면, GitHub Pages의 앱이 바로 보여 줍니다.

| 파일 | 내용 | 스키마 |
|---|---|---|
| `data/briefing/YYYY-MM-DD.json` | 일간 브리핑 (매일 아침) | `schema/briefing.schema.json` |
| `data/weekly/YYYY-MM-DD.json` | 토요일 미장 주간 마감 | `schema/weekly.schema.json` |
| `data/night/YYYY-MM-DD.json` | 평일 밤 미장 전 보고서 (2026-12-15부터) | `schema/night.schema.json` |
| `data/signal-archive.json` | 9/22~11/30 브리핑의 티커·가격·판정 종류만 (신호 채점용, `tools/archive_signals.py`) | |
| `data/earnings.json` | 브리핑에 적힌 종목별 다음 실적 예상 기간 (`tools/build_index.py` 가 모음) | |
| `data/index.json` | 위 세 목록 (최신순) | `schema/index.schema.json` |
| `schema/common.schema.json` | 공통 정의 (신호, 표, 일정 등) | |

## 공통 규칙

- 글자 필드는 원문 그대로 넣습니다. 앱이 알아듣는 표시는 `**굵게**`, `` `코드` ``, `[글](https://주소)` 세 가지뿐입니다. 링크는 `https://` 만 링크가 되고, HTML은 글자로 보입니다.
- 표 칸이 `🔴`로 시작하면 오름(빨강), `🔵`로 시작하면 내림(파랑)으로 칠합니다. 한국식 색입니다.
- 가격·등락률은 **보이는 그대로 문자열**(`"5,133.45"`, `"−4.07%"`)로 둡니다. 계산에 쓰는 값만 숫자입니다 (마스터 테이블 현재가·지지·저항, 눌림 후보의 가격·코스트·VAL).
- `dir`: `up` · `down` · `flat`. `signal`: `red` · `yellow` · `green`. 체온계의 `red`는 "악재"라는 뜻이고, 가격 색과는 별개입니다.
- 일정 `importance`: 1 낮음 · 2 보통 · 3 높음. 시각 `time`은 KST `HH:MM`(끝에 `~` 가능), 원문 표기는 `when`에 그대로.
- 값이 없으면 `null` 또는 빈 배열. 없는 값을 지어내지 않습니다.

## 일간 (`type: "daily"`) 필드

| 필드 | 원문 섹션 | 형태 |
|---|---|---|
| `date`, `weekday` | 제목 | `"2026-12-11"`, `"금"` |
| `meta` | 앞부분·출처 | `title`, `sources[]`, `collection_failures[]`(예: `"유튜브 STT: venv numpy 환경 충돌"`), `data_notes`(수치 기준 안내), `generated_at`(선택, ISO 시각) |
| `summary` | ☀️ 오늘의 한 줄 | 글자 |
| `indicators[]` | 📊 시장 지표 표 | `{name, price, change, dir}` |
| `indicators_extra` | 추가 지표 줄 | 글자 |
| `thermometer` | 🧭 체온계 | `{signal, label("악재"), text, hy_oas("3.65%")}` |
| `regime` | 🧭 장세 온도계 | `as_of`, `items[]`(①~⑥ `{no, name, signal, label, text}`), `gate{signal,label}`(=②), `action`(→ 행동), `action_code`(12/14부터 "→ **오늘 행동 코드** \`SPLIT_BUY\` — …"의 코드, 옛 브리핑엔 없음), `notes[]`(괄호 메모) |
| `us_review[]` | 🇺🇸 미장 리뷰 ①~⑥ | `{no, title, blocks[]}` · 블록은 `text` / `bullets` / `ordered` / `table` |
| `schedule` | 📅 오늘 밤 일정 | `note`, `events[]{date, time, when, title, expected, importance}`, `notes[]` |
| `scenarios[]` | 🔫 시나리오 | `{if, then}` |
| `master_table` | ⭐ ① 마스터 테이블 | `rows[]{ticker, price, flow, support[], resistance[], stop, action, action_type}` + `note`, `legend`, `extra` · `action_type`: 🔥 `take_profit`, 🚨·❌ `alert`, ⏳ `wait`, ✅ `buy`, 그 밖(⚠️ 추격 금지 등) `hold` · **12/14부터 새 열**(`종목 \| 섹터 \| 현재가 \| 전일비 \| VAL \| VAL 대비 \| ATR14 \| 판정`): 행에 `sector`, `change_pct`(전일비 %), `val`, `val_gap_pct`(VAL 대비 %), `atr14`(달러)가 붙고 `support`·`resistance`는 빈 배열, `stop`·`flow`는 null. 표 마지막 각주 \*(가격 YYYY-MM-DD 종가 · …)\* 는 행에서 빼고 `price_date`(가격 기준 거래일)와 `footnote`로 둔다. 있으면 `prev_close`(그 전 거래일 종가)도 받는다 |
| `themes[]` | ⭐ ② 테마 덱 | `{kind: lead/volatile, rank, name, score, size, summary, stocks[]}` · 종목 카드 `{rank, ticker, name, why, stats, flow, analyst, earnings, cost, verdict, materials, news}` |
| `theme_ranking[]`, `theme_neglected`, `theme_promotion[]` | ⭐ ③ 통합 데이터 표 | 랭킹 `{name, change, lead_score, volatile_score, size, pick}` |
| `flows` | ⭐ ④ 시장 수급 | `title`, `breadth{total, up, down, flat, up_ratio}`, `marketmap[]`, `market_lines[]`, `options{title, table, notes[]}` |
| `popular` | 🔥 실시간 인기 | `rows[]{rank, ticker, name, price, change, dir, turnover}`, `note` |
| `news` | 📰 오늘의 시장 뉴스 | `top[]`(핵심 5건), `groups[]{title, items[]}` |
| `beta` | 🎯 매크로 민감도 / 🎯 베타 매트릭스 | `note`, `columns[]`, `rows[]{ticker, values[]}`, `notes[]` · 12/14부터 QQQ 기준 회귀(`β · 상관 · 표본`)면 `basis: "QQQ"` |
| `signal_review` | 🧾 어제 신호 채점 | 글머리표 그대로 `[]` (12/14부터, 없으면 키가 없음) |
| `signals` | `## 🔔 신호` 섹션 (12/14 다시 만든 문서부터) | `[{id, date, ticker, kind: buy\|take_profit\|alert\|gate, price, rule}]` · 한 줄 모양 "- \`kind\` **TICKER** — 규칙". 시장 신호는 ticker `MARKET`(앱은 QQQ로 채점). price는 마스터 테이블 현재가, id는 `날짜-티커-kind`. 있으면 앱 신호 채점이 글에서 고르지 않고 이것만 쓴다 |
| `signals_note` | 신호 줄 끝 `*(…)*` 메모 | 문자열, 없으면 키 없음 |
| `pullback_candidates` | 🎯 눌림 매수 후보 | `note`, `rows[]{ticker, price, avg_cost, gap, val, profit_zone, m1, volatility, verdict}`, `notes[]`, `source` |
| `korea[]` | 🇰🇷 국장 한 줄 | 글자 목록 |
| `points[]` | 💡 오늘의 투자 포인트 | `{title, text}` |
| `closing_line` | ✍️ 비비의 한 줄 | 글자 |

필수: `schema_version, type, date, weekday, meta, summary, indicators, thermometer, regime, schedule, scenarios, master_table, closing_line`. 나머지 섹션은 없으면 앱이 그 칸을 건너뜁니다.

## 주간 (`type: "weekly"`) 필드

일간과 같은 `meta, summary, indicators, thermometer, schedule, scenarios, pullback_candidates, news, closing_line`에 더해:

- `regime`: 일간 형태 + `transition`(게이트 전환 안내), `history[]{date, score, ma200, signal, hy_oas, vix, spy_from_high, qqq}`, `history_note`, `commentary[]`
- `friday_review{title, items[]}`, `weekly_snapshot`, `sectors`, `watchlist`: `{title, table, notes[]}` 표 그대로
- `outlook[]`: 💡 다음 주 관점 `{title, text}`

## 목록 (`data/index.json`)

```json
{
  "schema_version": 1,
  "latest_daily": "2026-12-11",
  "latest_weekly": "2026-12-05",
  "daily":  [{ "date": "2026-12-11", "weekday": "금", "path": "briefing/2026-12-11.json", "summary": "…", "thermometer": "red", "gate": "매수기회" }],
  "weekly": [{ "date": "2026-12-05", "weekday": "토", "path": "weekly/2026-12-05.json", "summary": "…", "thermometer": "yellow", "gate": "매수기회" }]
}
```

직접 쓰지 않아도 됩니다. `python3 tools/build_index.py` 가 `data/` 를 훑어 다시 만듭니다.

## 지금 쓰는 방식: 드라이브 문서에서 가져오기

PC 스크립트는 그대로 두고, 스크립트가 구글 드라이브에 올리는 문서를 매일 아침 가져와 바꿉니다. 자세한 내용은 [DRIVE-IMPORT.md](DRIVE-IMPORT.md).

## (선택) PC 스크립트가 JSON을 직접 내보내는 방법

1. 브리핑 md를 쓰는 단계에서, 같은 내용을 위 형식의 JSON으로도 저장: `data/briefing/<날짜>.json` (토요일은 `data/weekly/<날짜>.json`).
   - 이미 스크립트 안에 있는 값(`regime_daily.py` 장세 점수, `pick_theme_cards.py` 테마 카드, 지표 표, 일정 등)은 **md로 바꾸기 전 값 그대로** 넣는 것이 가장 정확합니다.
   - `meta.generated_at`에 만든 시각, `meta.collection_failures`에 수집 실패 항목을 넣어 주세요.
2. `python3 tools/build_index.py` 로 목록 갱신.
3. `python3 tools/validate.py` 로 검사 (필요: `pip install jsonschema`). 통과할 때만 올리기.
4. `git add data && git commit && git push` → GitHub Actions 테스트 → Pages에 1~2분 안에 반영.

그때까지는 임시로 `tools/md_to_json.py` 가 md를 이 형식으로 바꿉니다 (샘플도 이 도구로 만들었습니다). md 형식이 바뀌면 이 도구가 틀릴 수 있으니, 직접 내보내기로 옮기는 것을 권합니다.
