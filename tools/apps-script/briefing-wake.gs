/**
 * Pythia 브리핑 깨우기 (구글 Apps Script, 무료)
 *
 * GitHub 예약 실행은 몇 시간씩 늦거나 건너뛰어서, 구글 쪽에서 10분마다 드라이브
 * 브리핑 폴더를 보고 새 문서나 고친 문서가 생기면 "브리핑 자동 올리기" 워크플로를
 * 바로 깨운다. 바뀐 게 없으면 아무것도 안 한다.
 *
 * 설정 (한 번만)
 * 1. 아래 FOLDER_ID 에 브리핑 폴더 id 를 넣는다.
 * 2. 프로젝트 설정 > 스크립트 속성에 GH_TOKEN 을 넣는다
 *    (GitHub 세분화 토큰: 이 리포 하나만, Actions 읽기·쓰기).
 * 3. 함수 setup 을 한 번 실행하고 권한을 허락한다.
 */
const FOLDER_ID = '여기에_폴더_id';
const REPO = 'simbio11/stock-dashboard';
const WORKFLOW = 'briefing.yml';
const QUIET_MS = 3 * 60 * 1000; // 문서를 막 고치는 중이면 3분 기다렸다 다음 차례에 깨운다

function setup() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'checkBriefing')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('checkBriefing').timeBased().everyMinutes(10).create();
  checkBriefing();
}

function newestDocTime_() {
  let newest = 0;
  const files = DriveApp.getFolderById(FOLDER_ID).getFilesByType(MimeType.GOOGLE_DOCS);
  while (files.hasNext()) {
    const f = files.next();
    if (f.isTrashed()) continue;
    const t = f.getLastUpdated().getTime();
    if (t > newest) newest = t;
  }
  return newest;
}

function checkBriefing() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('GH_TOKEN');
  if (!token) throw new Error('스크립트 속성 GH_TOKEN 이 없어요');
  const last = Number(props.getProperty('LAST_SEEN') || 0);
  const newest = newestDocTime_();
  if (newest <= last) return 'no-change';
  if (Date.now() - newest < QUIET_MS) return 'editing';
  const res = UrlFetchApp.fetch(
    'https://api.github.com/repos/' + REPO + '/actions/workflows/' + WORKFLOW + '/dispatches', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      payload: JSON.stringify({ ref: 'main' }),
      muteHttpExceptions: true,
    });
  const code = res.getResponseCode();
  if (code !== 204) throw new Error('GitHub 응답 ' + code + ': ' + res.getContentText().slice(0, 200));
  props.setProperty('LAST_SEEN', String(newest));
  return 'dispatched';
}
