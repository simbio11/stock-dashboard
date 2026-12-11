// 다음 단계에서 채울 탭
import { icon } from '../format.js';

// 선이 그려지는 작은 차트 그림
const CHART_ART = `<svg class="art" viewBox="0 0 240 120" aria-hidden="true">
  <g class="art-grid"><path d="M0 30h240M0 60h240M0 90h240"/></g>
  <g class="art-candles">
    <path d="M30 40v50M70 30v40M110 55v45M150 25v45M190 15v40"/>
    <rect x="24" y="52" width="12" height="26" rx="2" class="dn"/>
    <rect x="64" y="38" width="12" height="22" rx="2" class="up"/>
    <rect x="104" y="64" width="12" height="24" rx="2" class="dn"/>
    <rect x="144" y="34" width="12" height="26" rx="2" class="up"/>
    <rect x="184" y="22" width="12" height="22" rx="2" class="up"/>
  </g>
  <path class="art-line" d="M10 80 C40 70 55 50 80 52 S120 85 140 60 S180 25 230 20"/>
</svg>`;

const WALLET_ART = `<svg class="art" viewBox="0 0 240 120" aria-hidden="true">
  <rect class="art-card c1" x="62" y="20" width="116" height="70" rx="12"/>
  <rect class="art-card c2" x="52" y="34" width="136" height="74" rx="14"/>
  <circle class="art-coin" cx="160" cy="71" r="8"/>
  <path class="art-line short" d="M70 56h50M70 72h30"/>
</svg>`;

function soon(title, ic, art, lead, plan) {
  return `<section class="card soon">
    <h2 class="card-title"><span class="title-ic">${icon(ic)}</span><span class="title-text">${title}</span><small>준비 중</small></h2>
    ${art}
    <p class="soon-lead"><b>${lead}</b></p>
    <ul class="plan">${plan.map((p) => `<li>${icon('check')}<span>${p}</span></li>`).join('')}</ul>
  </section>`;
}

export function renderChart() {
  return soon('차트', 'chart', CHART_ART, '실시간 차트는 다음 단계에서 붙여요.', [
    '미국 종목은 Finnhub 무료 웹소켓으로 실시간',
    '비트코인은 Coinbase 공개 시세',
    '지수·선물·VIX는 무료 중계 서버로 받아 위아래 넘기며 보기',
  ]);
}

export function renderPortfolio() {
  return soon('포트폴리오', 'wallet', WALLET_ART, '내 계좌 연결은 아직 설정 전이에요.', [
    '매매 직접 입력과 토스증권·삼성증권 파일 업로드',
    '기록은 구글 드라이브에 동기화',
    'QLD 글라이드 회차·SGOV 비중·게이트별 오늘 할 일 추적',
  ]);
}
