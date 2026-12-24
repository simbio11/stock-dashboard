# 구글 드라이브 동기화 설계 (아직 만들지 않음)

목표: 폰·PC 어디서 열어도 같은 보유 종목·매매 회차·설정을 보기.
공개 GitHub에는 절대 올리지 않고, 비오님 구글 드라이브의 **앱 전용 숨김 폴더(appDataFolder)** 에만 둡니다.

## 방식

- 로그인: Google Identity Services의 토큰 방식(`google.accounts.oauth2.initTokenClient`). 서버가 필요 없습니다.
- 권한 범위: `https://www.googleapis.com/auth/drive.appdata` 하나만. 이 앱이 만든 숨김 파일만 읽고 쓰며, 드라이브의 다른 파일은 볼 수 없습니다.
- 파일: appDataFolder 안 `pythia-state.json` 한 개. 내용은 앱 백업 파일과 같고 **Finnhub 키는 넣지 않습니다** (키는 기기마다 따로).
- 시점: 앱을 열 때 받기, 보유 종목·회차·설정을 바꾼 뒤 3초 모아서 올리기, 화면을 떠날 때 한 번 더.
- 충돌: 파일에 `updated_at`(저장 시각)과 기기 이름을 넣고, 더 늦은 쪽을 씁니다. 두 기기에서 같은 1분 안에 바꿨으면 "다른 기기 내용으로 바꿀까요?"를 묻습니다. 보유 종목은 id 단위로 합칠 수 있게 id를 이미 붙여 두었습니다.
- 계좌 추이(`history`, 날짜가 열쇠)는 더 늦은 쪽을 고르지 말고 `js/trend.js`의 `mergeHistory()`로 날짜마다 합칩니다. 다시 만들 수 없는 기록이라 한쪽에만 있는 날도 남겨야 합니다.
- 토큰은 메모리에만 두고(약 1시간), 끊기면 "다시 연결" 단추를 보여줍니다. 새로 고침 토큰은 쓰지 않습니다.
- 오프라인: 기기 저장(localStorage)이 늘 원본이고, 드라이브는 복사본입니다. 연결이 안 돼도 앱은 그대로 됩니다.

## 앱에 붙일 자리

- `js/store.js`의 `exportJson()` / `importJson()` / `onChange()`를 그대로 씁니다.
- 새 파일 `js/drive.js`: `connect()`, `pull()`, `push(state)` (fetch로 Drive API v3 호출)
  - 찾기: `GET https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='pythia-state.json'`
  - 처음 만들기: `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart` (parents: `appDataFolder`)
  - 고치기: `PATCH https://www.googleapis.com/upload/drive/v3/files/{id}?uploadType=media`
- 설정 화면에 "구글 드라이브 동기화" 칸: 연결/끊기, 마지막 동기화 시각.

## 비오님이 할 일 (Google Cloud 콘솔, 약 15분)

1. https://console.cloud.google.com 에서 새 프로젝트 만들기 (이름 예: pythia).
2. **API 및 서비스 → 라이브러리**에서 "Google Drive API" 사용 설정.
3. **OAuth 동의 화면**: 사용자 유형 "외부", 앱 이름 "Pythia", 범위에 `drive.appdata` 추가, **테스트 사용자**에 본인 구글 계정 추가 (게시 안 하고 테스트 상태로 두면 심사 필요 없음).
4. **사용자 인증 정보 → OAuth 클라이언트 ID 만들기**: 유형 "웹 애플리케이션", 승인된 자바스크립트 원본에 `https://simbio11.github.io` (내 컴퓨터에서 시험하려면 `http://localhost:8080`도).
5. 만들어진 **클라이언트 ID**(…apps.googleusercontent.com)를 알려주시면 앱에 넣습니다. 클라이언트 ID는 공개돼도 되는 값이고, 비밀번호(클라이언트 보안 비밀)는 필요 없습니다.
