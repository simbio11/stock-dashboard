// 사용 안내: 처음 여는 사람에게 한 번 보여 주고, 설정에서 다시 열 수 있다.
import { icon } from '../format.js';

const step = (ic, title, body) => `<li class="guide-step"><span class="guide-ic">${icon(ic)}</span><div><b>${title}</b>${body}</div></li>`;

export function renderGuide({ hasKey = false } = {}) {
  return `<section class="card guide">
    <div class="guide-head">
      <img class="guide-mark" src="./icons/mark-192.png" alt="" width="56" height="56">
      <h1>Pythia에 오신 걸 환영해요</h1>
      <p class="muted">매일 아침 미국 주식 브리핑을 휴대폰으로 보고, 실시간 시세와 내 보유 종목 손익을 함께 보는 앱이에요.</p>
    </div>
    <ol class="guide-steps">
      ${step('briefing', '아침 브리핑', '<p>시장 지표, 위험 게이트, 오늘 밤 일정, 종목별 판정을 홈과 브리핑 탭에서 봐요.</p>')}
      ${step('lock', '내 데이터는 이 기기에만', '<p>보유 종목·매매 기록·API 키는 이 휴대폰 브라우저에만 저장되고 어디에도 보내지 않아요. 기기를 바꿀 땐 포트폴리오의 <b>기기 백업 받기</b>로 옮겨요.</p>')}
      ${step('bolt', `실시간 시세 ${hasKey ? '<span class="badge-ok">연결됨</span>' : '<small>선택</small>'}`, `<p>Finnhub 무료 키를 넣으면 미국 종목 가격이 실시간으로 바뀌어요. 키가 없으면 브리핑 기준 가격과 차트로 보여요.</p>
        <ol class="guide-sub">
          <li><a href="https://finnhub.io/" target="_blank" rel="noopener">finnhub.io</a>에서 무료로 가입해요.</li>
          <li>대시보드에 보이는 <b>API Key</b>를 복사해요.</li>
          <li><a href="#/settings">설정</a>의 <b>Finnhub API 키</b> 칸에 붙여 넣고 저장해요.</li>
        </ol>`)}
      ${step('download', '홈 화면에 설치', `<ul class="guide-sub">
          <li><b>안드로이드 크롬</b>: 오른쪽 위 ⋮ 메뉴 → <b>앱 설치</b> 또는 <b>홈 화면에 추가</b></li>
          <li><b>아이폰 사파리</b>: 아래 공유 버튼 → <b>홈 화면에 추가</b></li>
        </ul>`)}
      ${step('wallet', '보유 종목 넣기', '<p>포트폴리오에서 종목·수량·평단을 직접 넣거나, 토스증권 거래내역서 PDF를 골라 한 번에 넣어요.</p>')}
    </ol>
    <p class="guide-note small">${icon('info')}Pythia의 브리핑과 할 일은 참고용 정보이고 투자 조언이 아니에요. 투자 판단과 책임은 본인에게 있어요.</p>
    <div class="btn-row">
      <a class="btn primary" href="#/home">${icon('check')}시작하기</a>
      <a class="btn" href="#/portfolio">${icon('wallet')}종목 넣으러 가기</a>
    </div>
  </section>`;
}

// 보유 종목이 없을 때 홈에 보여 주는 첫 안내
export function welcomeCard() {
  return `<section class="card welcome">
    <p><b>처음이세요?</b> 보유 종목을 넣으면 이 자리에 평가금액과 오늘 할 일이 보여요.</p>
    <div class="btn-row">
      <a class="btn primary" href="#/portfolio">${icon('plus')}보유 종목 넣기</a>
      <a class="btn" href="#/guide">${icon('info')}사용 안내</a>
    </div>
  </section>`;
}
