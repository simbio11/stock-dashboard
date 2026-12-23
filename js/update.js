// 새 버전 적용: 서비스 워커가 새 파일을 받으면 바로 쓰게 한다.
// 앱을 막 연 참이거나 화면이 안 보일 때는 조용히 새로고침, 쓰는 중이면 "눌러서 적용" 띠를 띄운다.
export const QUIET_RELOAD_MS = 15000;

export function updateAction({ uptimeMs = 0, hidden = false, dirty = false } = {}) {
  if (dirty) return 'prompt';
  if (hidden || uptimeMs < QUIET_RELOAD_MS) return 'reload';
  return 'prompt';
}

// 브라우저 전용
export function watchUpdates({ swUrl = './sw.js', onPrompt, unsaved = () => false, checkEveryMs = 30 * 60 * 1000 } = {}) {
  if (!('serviceWorker' in navigator)) return null;
  const bootAt = Date.now();
  const hadController = !!navigator.serviceWorker.controller;
  let dirty = false;
  let reloading = false;
  document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('form')) dirty = true; });
  document.addEventListener('submit', () => { dirty = false; });
  window.addEventListener('hashchange', () => { dirty = false; });
  const reload = () => { if (reloading) return; reloading = true; location.reload(); };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // 처음 설치: 이미 새 파일로 열려 있음
    const act = updateAction({ uptimeMs: Date.now() - bootAt, hidden: document.visibilityState === 'hidden', dirty: dirty || unsaved() });
    if (act === 'reload') reload(); else onPrompt && onPrompt(reload);
  });

  let reg = null;
  const check = () => (reg ? reg.update().catch(() => {}) : Promise.resolve());
  navigator.serviceWorker.register(swUrl, { updateViaCache: 'none' }).then((r) => { reg = r; check(); }).catch(() => {});
  // 폰에서 앱을 다시 켜면(백그라운드에서 돌아오면) 새 버전이 있는지 본다
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  setInterval(check, checkEveryMs);
  return { check: () => check() };
}
