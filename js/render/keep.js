// 기기 기록을 읽지 못했거나 저장하지 못했을 때 보여 주는 안내 (화면 위 띠, 포트폴리오 자리의 카드)
import { esc, icon } from '../format.js';
import { card } from './parts.js';

const NAMES = { record: '보유 종목·설정', favs: '관심 종목', ai: '비서 대화' };
// '보유 종목·설정, 비서 대화' + 이/가·을/를
const list = (ks, [has, no]) => ks.map((k) => NAMES[k]).join(', ') + (ks[ks.length - 1] === 'ai' ? no : has);

// unread: 읽지 못한 것들, unsaved: 저장하지 못한 것들 ('record'·'favs'·'ai'), full: 저장 공간이 모자란지
export function keepBar({ unread = [], unsaved = [], full = false } = {}) {
  const box = (title, text, buttons) => `<div class="keep-msg">${icon('alert')}<div><b>${title}</b><p>${text}</p><div class="keep-btns">${buttons}</div></div></div>`;
  const out = [];
  if (unsaved.length) {
    const rec = unsaved.includes('record');
    out.push(box(`${list(unsaved, ['이', '가'])} 저장되지 않았어요`,
      `방금 바꾼 것만 빠졌고 전에 저장한 기록은 그대로예요. 앱을 닫으면 방금 바꾼 것은 사라져요.${full ? ' 앱이 쓸 저장 공간이 모자라서예요. 비서 대화를 지우면 자리가 생길 수 있어요. 브라우저의 사이트 데이터를 지우면 기록까지 없어지니 지우지 마세요.' : ''}`,
      `<button class="mini-btn" type="button" data-keep-retry>다시 저장</button>${rec ? '<button class="mini-btn" type="button" data-backup="export">기기 백업 받기</button>' : ''}`));
  }
  if (unread.length) {
    const rec = unread.includes('record');
    out.push(box(`기기에 저장된 ${list(unread, ['을', '를'])} 읽지 못했어요`,
      `저장된 것은 지우지 않고 그대로 뒀어요. ${rec ? '브리핑은 볼 수 있지만, 다시 읽힐 때까지 보유 종목과 설정은 바꿀 수 없어요.' : ''}`,
      `<button class="mini-btn" type="button" data-keep-reload>다시 읽기</button>${rec ? '<a class="mini-btn" href="#/portfolio">자세히</a>' : ''}`));
  }
  return out.join('');
}

// 포트폴리오·설정·비서 자리: 기록을 읽지 못했을 때 할 일. canKeep: 읽지 못한 글을 따로 남길 수 있는지
export function loadFailCard(error, { canKeep = true } = {}) {
  return card('기기 기록을 읽지 못했어요', `
    <p><b>저장된 보유 종목과 설정은 지우거나 바꾸지 않았어요.</b> 빈 화면에서 고치면 원래 기록이 지워질 수 있어서 여기서 멈췄어요.</p>
    <ol class="keep-steps"><li><b>다시 읽기</b>를 눌러 보세요.</li><li>그래도 이 화면이면 앱을 완전히 닫았다가 다시 열어 보세요.</li></ol>
    <button class="btn primary wide" type="button" data-keep-reload>${icon('history')}다시 읽기</button>
    <details class="keep-more"><summary>계속 안 되면</summary>
      <p class="small">받아 둔 백업 파일이 있으면 그 파일로 시작하고, 없으면 빈 기록으로 시작할 수 있어요. ${canKeep
    ? '읽지 못한 기록은 이 기기에 따로 남겨 두고, 설정 아래쪽에서 파일로 받을 수 있어요.'
    : '이번에는 읽지 못한 기록을 따로 남길 수 없어서, 바꾸면 되돌릴 수 없어요.'} API 키는 다시 넣어야 해요.</p>
      <div class="btn-row">
        <label class="btn file-btn"><input type="file" accept=".json,application/json" data-backup="import">${icon('upload')}백업 되살리기</label>
        <button class="btn danger" type="button" data-keep-blank>빈 기록으로 시작</button>
      </div></details>
    <p class="small muted">오류: ${esc((error && (error.message || error.name)) || '알 수 없음')}</p>`, { icon: 'alert', id: 'load-fail' });
}
