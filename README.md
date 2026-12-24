# Pythia

매일 아침 주식 브리핑, 실시간 시세, 내 포트폴리오를 폰에서 앱처럼 보는 PWA입니다. 빌드 없이 GitHub Pages에서 그대로 열립니다.

- 앱: https://simbio11.github.io/stock-dashboard/ (안드로이드 크롬 메뉴 → **앱 설치** 또는 **홈 화면에 추가**)
- 홈: 내 계좌 한 줄(실시간 평가금액·오늘 손익) + 내 전략 오늘 할 일 + 오늘 브리핑 요약
- 브리핑: 일간 전체 섹션, 날짜 넘기기, 밤(미장 전 보고서)·주간·채점 탭
- 실적 발표일: 보유·관심 종목 전체의 D-n (브리핑 예상 기간 + 기기에서 받는 Finnhub 날짜)
- 종목: 마스터 테이블 종목 카드(익절·이탈·대기 필터), 테마 덱, 상세
- 차트: 실시간 시세 (내 종목·관심 종목, 비트코인, 미국 지수·선물·VIX·금리·환율·국장 지수), 종목 상세에 TradingView 차트
- 올해 실현손익(포트폴리오): 토스증권 거래내역서로 그해 판 해외주식의 원화 손익과 250만 원 공제까지 남은 금액을 어림 (`js/tax.js` 맨 위에 규칙과 출처). 파일이 빠진 기간, 산 값을 모르는 종목, 읽지 못하는 증권사를 화면에 적습니다
- 포트폴리오: 직접 입력(종목·수량·평단·계좌), 평가금액·오늘 손익·계좌별 합계, 손절선 근처 표시, QLD 글라이드 회차·SGOV 비중·게이트별 오늘 할 일
- 설정(오른쪽 위 톱니): Finnhub 키, 중계 서버 주소, 환율, QLD 규칙, 게이트별 할 일
- 예시로 보기: `?demo=1#/portfolio` (저장 안 되는 가짜 보유 종목)

## 실시간 시세

| 무엇 | 어디서 | 필요한 것 |
|---|---|---|
| 미국 종목 | Finnhub 웹소켓(체결가) + REST(전일 종가), 앱이 직접 연결 | 설정에 Finnhub 무료 키 |
| 비트코인 | Coinbase 공개 웹소켓 | 없음 |
| 지수·선물·VIX·금리·환율·국장 지수 | 중계 서버(`worker/`, Cloudflare Workers)가 야후 1분 봉 | 중계 서버 배포 후 주소 입력 |

미국 장 시간은 `js/live/markets.js`가 거래소 달력으로 셉니다: 정규장, 13시에 일찍 끝나는 날, 프리·애프터마켓, 밤 세션(한국 낮, 2026-12-07부터). 휴장일과 일찍 끝나는 날은 2028년까지 적혀 있어 그 뒤는 해마다 늘려 적습니다. 정규장 밖 체결의 등락은 직전 정규장 종가와 견주고, 계좌의 하루 손익은 마지막 정규장 것으로 셉니다. Finnhub 무료 시세가 밤 세션 체결을 주는지는 확인하지 못해서, 가격마다 체결 시각이 어느 때인지 적습니다.

키나 서버가 없으면 브리핑 값(직전 마감)을 "브리핑 기준"으로 보여줍니다. 출처 표시: 실시간 · 중계 · 브리핑 기준.
중계 서버 배포는 [worker/README.md](worker/README.md).

## 내 데이터 (공개 리포에 올라가지 않음)

- 보유 종목·매매 회차·설정·API 키는 **이 기기 브라우저(localStorage)에만** 저장됩니다. 리포와 사이트에는 없습니다.
- 포트폴리오 → 백업 내보내기로 파일을 받아 둘 수 있습니다. 백업 파일엔 API 키가 빠집니다.
- 기록을 읽지 못하면 빈 기록으로 열지 않고 고치기·저장을 막은 채 안내를 보여 줍니다. 저장이 실패하면 화면 위에 띠로 알립니다 (`js/keep.js`, `js/store.js`). 안내 모양 보기: `?demo=1&fail=read`, `?demo=1&fail=save`
- 앱과 크롬 탭을 같이 열어 둬도 됩니다. 저장할 때마다 저장된 것을 다시 읽어 그 위에 바꾼 것만 얹고, 다른 창이 저장하면 화면도 따라 바뀝니다(적던 글이 있으면 그대로 둠). 기록을 바꾸는 코드는 `js/keep.js`의 `sharedRecord`를 거쳐야 합니다.
- 증권사 파일 가져오기는 기기 안에서만 읽습니다. 지금은 `티커·수량·평단` 열이 있는 CSV만 읽고, 토스증권·삼성증권 파일 형식은 샘플을 받아 맞출 예정입니다 (`js/importers.js`).
- 구글 드라이브 동기화 설계: [docs/DRIVE-SYNC.md](docs/DRIVE-SYNC.md)

## 디자인

- 색·간격은 `css/app.css` 맨 위 변수(토큰)에서 바꿉니다. 밝게/어둡게 두 벌, 위쪽 단추로 바꾸고 기기 설정을 기본으로 따릅니다.
- 한국식 색: 오름 빨강(`--up`), 내림 파랑(`--down`). 강조색은 둘과 헷갈리지 않게 청록(`--accent`).
- 아이콘은 `index.html` 안의 SVG 묶음(`#i-이름`)을 `icon('이름')`으로 씁니다.
- 움직임(`js/motion.js`): 카드 차례 등장, 숫자 올라가기, 탭 밑줄, 접기/펼치기, 불러오는 중 뼈대. 기기에서 '동작 줄이기'를 켜면 모두 꺼집니다.
- 글꼴: Pretendard (jsDelivr). 못 불러오면 기기 기본 글꼴.
- 폰 크기 미리보기: `tools/phone-preview.html` (`?theme=dark`, `?pages=home,briefing`)

## 데이터

`data/` 의 JSON을 읽습니다. 형식은 [docs/SCHEMA.md](docs/SCHEMA.md).

```
data/index.json
data/briefing/YYYY-MM-DD.json
data/weekly/YYYY-MM-DD.json
```

## 테스트

```
npm install
npm test                    # 스키마 검사 + 화면 그리기 + 실시간·포트폴리오·중계 서버 테스트
python3 tools/validate.py   # 파이썬으로 스키마 검사 (pip install jsonschema)
python3 -m unittest discover -s tests/py   # 드라이브 문서 변환 시험
```

푸시할 때마다 GitHub Actions가 같은 테스트를 돌립니다.

## 도구

- `tools/publish.py` — 드라이브에서 받은 브리핑 md를 변환·검사해 `data/`에 넣고 목록 갱신 ([docs/DRIVE-IMPORT.md](docs/DRIVE-IMPORT.md))
- `tools/md_to_json.py` — 브리핑 md(드라이브 마크다운 내보내기)를 JSON으로 바꾸는 변환기
- `tools/build_index.py` — `data/index.json` 다시 만들기
- `tools/validate.py` — 스키마 검사
- `worker/` — 시세 중계 서버 (Cloudflare Workers)

로컬에서 보기: `npx http-server -c-1 .` 후 http://localhost:8080
