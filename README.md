# 주식 대시보드

매일 아침 주식 브리핑을 폰에서 앱처럼 보는 PWA입니다. 빌드 없이 GitHub Pages에서 그대로 열립니다.

- 앱: https://simbio11.github.io/stock-dashboard/
- 홈: 내 계좌 한 줄(설정 전) + 오늘 브리핑 요약 (오늘의 한 줄, 체온계·위험 게이트, 오늘 할 행동, 오늘 밤 일정, 시나리오)
- 브리핑: 일간 전체 섹션, 날짜 넘기기, 주간 탭
- 종목: 마스터 테이블 종목 카드(익절·이탈·대기 필터), 테마 덱
- 차트·포트폴리오: 다음 단계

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
npm test                    # 스키마 검사 + 화면 그리기 테스트
python3 tools/validate.py   # 파이썬으로 스키마 검사 (pip install jsonschema)
```

푸시할 때마다 GitHub Actions가 같은 테스트를 돌립니다.

## 도구

- `tools/md_to_json.py` — 브리핑 md를 JSON으로 바꾸는 임시 변환기
- `tools/build_index.py` — `data/index.json` 다시 만들기
- `tools/validate.py` — 스키마 검사

로컬에서 보기: `npx http-server -c-1 .` 후 http://localhost:8080
