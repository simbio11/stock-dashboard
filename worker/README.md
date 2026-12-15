# Pythia 시세 중계 서버 (Cloudflare Workers)

앱의 **지수·선물·VIX·금리·환율·국장 지수** 실시간 칸을 채우는 작은 서버입니다.
브라우저는 야후 파이낸스를 직접 못 읽어서(CORS), 이 서버가 대신 1분마다 받아 앱에 넘겨줍니다.
보유 종목·API 키 같은 개인 정보는 받지도 저장하지도 않습니다. 기호 목록(`^GSPC` 같은 것)만 받습니다.

- 무료 요금제로 충분합니다: 하루 10만 번 요청까지 무료, 앱은 1분에 한 번 부릅니다.
- 같은 기호는 60초 동안 Cloudflare가 저장해 두어 야후에 자주 가지 않습니다.
- 지연: 지수 실시간~수 초, 선물 약 10분, VIX 약 15분, 국장 지수 약 20분 (야후 기준).

## 배포 (처음 한 번, 약 10분)

컴퓨터에 Node.js가 있어야 합니다.

1. https://dash.cloudflare.com 에서 무료 계정을 만듭니다.
2. 이 폴더에서 아래를 차례로 실행합니다.
   ```
   cd worker
   npx wrangler login
   npx wrangler deploy
   ```
   `login`은 브라우저에서 Cloudflare 허용 화면을 띄웁니다.
3. 끝나면 `https://pythia-relay.<내 이름>.workers.dev` 같은 주소가 나옵니다.
4. 확인: 브라우저에서 `주소/quotes?s=^GSPC,KRW=X` 를 열면 숫자가 보여야 합니다.
5. Pythia 앱 → 오른쪽 위 톱니(설정) → **중계 서버 주소**에 그 주소를 붙여 넣고 저장합니다.

## 주소

| 주소 | 하는 일 |
|---|---|
| `GET /quotes?s=^GSPC,ES=F,KRW=X` | 기호별 `{ price, prev, time, delay }`. `s`가 없으면 기본 목록. 한 번에 40개까지 |
| `GET /health` | `{ ok: true }` |

## 바꿀 수 있는 것

- `wrangler.toml`의 `ALLOWED_ORIGINS`: 앱 주소가 바뀌면 여기를 고칩니다.
- 시험: 리포 맨 위에서 `npm test` (가짜 응답으로 `parseChart`·`handle`을 검사)
