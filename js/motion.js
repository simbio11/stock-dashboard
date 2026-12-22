// 화면 움직임과 손으로 만지는 부분 (브라우저 전용)
// - 카드가 차례로 떠오르기, 숫자 올라가기, 탭 밑줄 미끄러지기, 접기/펼치기, 밝기 바꾸기
// - 기기 설정에서 '동작 줄이기'를 켜면 움직임 없이 바로 보여 준다

const TABS = ['home', 'briefing', 'stocks', 'chart', 'portfolio', 'assistant'];
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// 카드들이 위에서부터 차례로 떠오르게 순서값을 준다
function stagger(main) {
  let i = 0;
  for (const el of main.children) {
    el.style.setProperty('--d', `${Math.min(i, 10) * 45}ms`);
    i += 1;
  }
  main.classList.remove('enter');
  void main.offsetWidth; // 애니메이션 다시 시작
  main.classList.add('enter');
}

// "5,133.45" 같은 글자를 0에서부터 올라가게
function countUp(el) {
  const text = el.textContent;
  const m = text.match(/^([^\d]*)([\d,]+(?:\.\d+)?)(.*)$/s);
  const target = Number(el.dataset.count);
  if (!m || !Number.isFinite(target)) return;
  const [, pre, num, post] = m;
  const decimals = (num.split('.')[1] || '').length;
  const comma = num.includes(',') || (target >= 1000 && !num.includes('.') && text.includes(','));
  const fmt = (v) => {
    const s = v.toFixed(decimals);
    if (!comma) return s;
    const [a, b] = s.split('.');
    return a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? `.${b}` : '');
  };
  const dur = 720;
  const t0 = performance.now();
  const from = target * 0.6;
  const step = (now) => {
    const k = Math.max(0, Math.min(1, (now - t0) / dur)); // 첫 프레임 시각이 t0보다 빠를 때 음수가 보이지 않게
    const e = 1 - (1 - k) ** 3;
    el.textContent = pre + fmt(from + (target - from) * e) + post;
    if (k < 1) requestAnimationFrame(step);
    else el.textContent = text;
  };
  requestAnimationFrame(step);
}

let io = null;
function watchCounts(main) {
  if (reduced()) return;
  if (!io) {
    io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) { io.unobserve(en.target); countUp(en.target); }
      }
    }, { threshold: 0.4 });
  }
  main.querySelectorAll('[data-count]').forEach((el) => io.observe(el));
}

// 요약 글이 짧으면 '더 보기' 단추를 숨긴다
function checkClamps(main) {
  main.querySelectorAll('[data-clamp]').forEach((box) => {
    const btn = box.parentElement.querySelector('[data-expand]');
    if (btn && box.scrollHeight <= box.clientHeight + 2) { btn.hidden = true; box.classList.add('fits'); }
  });
}

function moveInk(route) {
  const bar = document.querySelector('.tabbar');
  if (!bar) return;
  bar.style.setProperty('--i', String(Math.max(0, TABS.indexOf(route.tab))));
}

export function afterRender(main, route) {
  moveInk(route);
  stagger(main);
  watchCounts(main);
  requestAnimationFrame(() => checkClamps(main));
}

function setTheme(next) {
  const root = document.documentElement;
  const apply = () => {
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) { /* 저장 못 해도 화면은 바뀜 */ }
  };
  if (document.startViewTransition && !reduced()) document.startViewTransition(apply);
  else apply();
}

function currentTheme() {
  const t = document.documentElement.dataset.theme;
  if (t === 'light' || t === 'dark') return t;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function setupChrome(doc) {
  doc.addEventListener('click', (e) => {
    const t = e.target.closest('[data-theme-toggle],[data-expand],[data-jump]');
    if (!t) return;
    if (t.hasAttribute('data-theme-toggle')) {
      setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
    } else if (t.hasAttribute('data-expand')) {
      const box = t.parentElement.querySelector('[data-clamp]');
      const open = !box.classList.contains('open');
      box.classList.toggle('open', open);
      t.setAttribute('aria-expanded', String(open));
    } else if (t.hasAttribute('data-jump')) {
      const target = doc.getElementById(t.dataset.jump);
      if (target) {
        if (target.tagName === 'DETAILS') target.open = true;
        const y = target.getBoundingClientRect().top + window.scrollY - 112;
        window.scrollTo({ top: y, behavior: reduced() ? 'auto' : 'smooth' });
      }
    }
  });
  // 스크롤하면 위쪽 막대에 옅은 그림자
  const bar = doc.querySelector('.topbar');
  const onScroll = () => bar && bar.classList.toggle('scrolled', window.scrollY > 4);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}
