// 다음 단계에서 채울 탭
import { card } from './parts.js';

export function renderChart() {
  return card('📈 차트', `<div class="placeholder">
    <p><b>실시간 차트는 다음 단계에서 붙여요.</b></p>
    <p class="muted small">계획: 미국 종목은 Finnhub 무료 웹소켓, 비트코인은 Coinbase, 지수·선물·VIX는 무료 중계 서버로 받아 위아래 넘기며 보기.</p>
  </div>`);
}

export function renderPortfolio() {
  return card('💼 포트폴리오', `<div class="placeholder">
    <p><b>내 계좌 연결은 아직 설정 전이에요.</b></p>
    <p class="muted small">계획: 매매 직접 입력과 토스증권·삼성증권 파일 업로드, 기록은 구글 드라이브에 동기화. QLD 글라이드 회차·SGOV 비중·게이트별 오늘 할 일 추적.</p>
  </div>`);
}
