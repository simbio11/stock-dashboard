# 브리핑 자동 올리기 깨우기

`.github/workflows/briefing.yml`("브리핑 자동 올리기")은 GitHub 예약 실행(`schedule`)에 맡기면
몇 시간씩 늦거나 건너뛰는 날이 많다(12/15~12/17: 하루 13번 예정 중 0~3번).
그래서 구글 Apps Script가 10분마다 드라이브 브리핑 폴더를 보고, 새 문서나 고친 문서가 생기면
워크플로를 `workflow_dispatch`로 바로 깨운다. 예약 실행은 예비로 그대로 둔다.

- 코드: `tools/apps-script/briefing-wake.gs` (폴더 id는 비워 둠, 비오님 스크립트에만 넣음)
- 비용: 없음 (구글 계정의 Apps Script, GitHub 공개 리포 Actions)
- 토큰: GitHub 세분화 토큰, 이 리포 하나만, **Actions 읽기·쓰기**만. 스크립트 속성 `GH_TOKEN`에만 둔다.
- 실패하면 Apps Script가 구글 메일로 알려 주고, 10분 뒤 다시 시도한다.

## 설정 (한 번만)

1. GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
   이름 `pythia-wake`, 만료 1년, Repository access "Only select repositories" → `stock-dashboard`,
   Repository permissions → Actions: Read and write. 다른 권한은 주지 않는다.
2. script.google.com → 새 프로젝트, 이름 `Pythia 브리핑 깨우기`. `briefing-wake.gs` 내용을 붙여 넣고 `FOLDER_ID`를 채운다.
3. 프로젝트 설정(톱니) → 스크립트 속성 → `GH_TOKEN` = 1번 토큰.
4. 편집기에서 함수 `setup` 선택 → 실행 → 권한 허락(드라이브 보기, 외부 요청).
   실행하면 10분마다 도는 트리거가 생기고, 한 번 바로 깨운다.
