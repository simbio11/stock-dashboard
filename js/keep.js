// 기기 저장소(localStorage)를 읽고 쓰는 규칙. 기록이 조용히 지워지지 않게 한다.
// 1) 기록이 없는 것과 읽지 못한 것은 다르다.
// 2) 읽지 못한 것 위에는 바로 쓰지 않는다. 글이라도 받았으면 옆 열쇠('…unread')에 남긴 뒤에만 쓴다.
export const UNREAD = '.unread';

// 읽기: { value, raw, error }. 없으면 셋 다 null. parse 는 모양이 다르면 던진다.
export function readKey(io, key, parse = (x) => x) {
  let raw = null;
  try {
    raw = io.getItem(key) ?? null;
    return { value: raw === null ? null : parse(JSON.parse(raw)), raw, error: null };
  } catch (error) { return { value: null, raw, error }; }
}

// 읽지 못한 글을 옆 열쇠에 남긴다. 남기지 못하면 던져서, 원래 것 위에 쓰지 않게 한다.
export function setAside(io, key, raw) {
  try { io.setItem(key + UNREAD, raw); } catch (e) { throw new Error('읽지 못한 기록을 따로 남겨 둘 공간이 없어서 아무것도 바꾸지 않았어요.'); }
}

// 쓰기: was 는 바로 앞에 readKey 로 읽은 결과
export function writeKey(io, key, value, was) {
  if (was.error) {
    if (was.raw === null) throw new Error('저장된 것을 읽지 못해서 바꾸지 않았어요. 앱을 완전히 닫았다가 다시 열어 주세요.');
    setAside(io, key, was.raw);
  }
  io.setItem(key, JSON.stringify(value));
}

// 여러 창(설치한 앱과 크롬 탭)이 같이 쓰는 기록 하나. 창마다 사본을 들고 있어서, 사본을 통째로 저장하면
// 그사이 다른 창이 저장한 것이 지워진다. 그래서 고칠 때마다 저장된 것을 다시 읽고 그 위에 이번에 바꾼 것만 얹는다.
// op: 기록 → 다음 기록. 저장하지 못한 op 는 todo 에 두었다가, 새로 읽은 것 위에 다시 얹는다.
// parse 는 모양이 다르면 던진다. dropped(글, 읽은 것): 알아보지 못해 빠진 줄이 있는지.
export function sharedRecord(io, key, { parse, blank, pack = (s) => s, dropped = () => false, initial = null }) {
  const first = initial ? { value: initial, raw: null, error: null } : readKey(io, key, parse);
  let state = first.value || blank();
  let seen = first.raw; // 이 창이 마지막으로 읽거나 쓴 글
  let loadError = first.error;
  let saveError = null;
  let aside = first.error || (seen !== null && dropped(seen, state)) ? seen : null; // 덮어쓰기 전에 따로 남겨 둘 글
  let todo = [];

  // 다른 창이 저장한 것이 있으면 받아들인다(바뀌었으면 true). 지금 읽을 수 없으면 던진다.
  const pull = () => {
    const now = readKey(io, key, parse);
    if (now.error && now.raw === null) throw now.error;
    const missed = !!loadError && seen === null; // 처음에 글조차 못 받았는데 이제 읽힘
    if (!missed && (now.raw === seen || now.raw === null)) return false; // 그대로거나, 저장소가 비워짐(들고 있는 사본을 지킨다)
    seen = now.raw;
    if (now.error) { // 망가진 글: 들고 있는 사본을 지키고, 그 글은 따로 남긴다
      aside = now.raw;
      if (loadError) loadError = now.error;
      return false;
    }
    state = now.value || blank();
    aside = now.value && dropped(now.raw, state) ? now.raw : null;
    loadError = null;
    for (const op of todo) { try { state = op(state); } catch (e) { /* 다른 창에서 지운 것에 하려던 일 */ } }
    return true;
  };
  const save = () => {
    try {
      if (aside !== null) { setAside(io, key, aside); aside = null; }
      const raw = JSON.stringify(pack(state));
      io.setItem(key, raw);
      seen = raw;
      todo = [];
      loadError = null;
      saveError = null;
    } catch (e) { saveError = e; } // 바꾼 내용은 이번 화면에 남아 있고, 다음에 저장되면 같이 들어간다
    return !saveError;
  };

  return {
    get: () => state,
    loadError: () => loadError, // 기록을 읽지 못했으면 그 오류
    saveError: () => saveError, // 마지막 저장이 실패했으면 그 오류
    hasAside: () => aside !== null,
    refresh() { try { return pull(); } catch (e) { return false; } },
    // 저장된 것을 읽을 수 없으면 덮어쓰지 않고, 바꾼 것은 이번 화면에만 둔다. op 가 던지면 아무것도 바뀌지 않는다.
    change(op) {
      let unread = null;
      try {
        if (loadError && seen === null) throw new Error('저장된 것을 읽지 못해서 저장하지 않았어요.');
        pull();
      } catch (e) { unread = e; }
      state = op(state);
      todo.push(op);
      if (!unread) return save();
      saveError = unread;
      return false;
    },
    retry() {
      try { pull(); } catch (e) { saveError = e; return false; }
      return save();
    },
    // 사용자가 일부러 통째로 바꿀 때. 읽지 못한 글은 따로 남긴 뒤에만 바꾼다(못 남기면 던진다).
    // forget: 따로 남겨 둔 글까지 지운다(읽을 수 있던 기록일 때만)
    replace(op, { forget = false } = {}) {
      const failed = loadError;
      try { pull(); } catch (e) { /* 지금도 읽을 수 없음: 사용자가 고른 대로 바꾼다 */ }
      if (failed && !loadError) throw new Error('기록이 다시 읽혀서 바꾸지 않았어요.');
      if (forget && !failed) {
        aside = null;
        try { io.removeItem(key + UNREAD); } catch (e) { /* 지울 것이 없거나, 바로 아래 저장 실패로 알려진다 */ }
      }
      if (aside !== null) { setAside(io, key, aside); aside = null; }
      state = op(state);
      todo = [op];
      loadError = null;
      return save();
    },
  };
}

// 폼에서 이 창이 고친 칸만 고른다. was: 폼이 그려졌을 때의 값(없으면 모두).
// 안 고친 칸까지 저장하면, 그사이 다른 창이 바꾼 칸을 옛 값으로 되돌린다.
export const edited = (now, was) => (was ? Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k]))) : now);

// 관심 종목 (티커 목록)
export const FAV_KEY = 'favs';
export const readFavs = (io) => readKey(io, FAV_KEY, (x) => {
  if (!Array.isArray(x)) throw new Error('관심 종목 모양이 아니에요.');
  return x.filter((t) => typeof t === 'string');
});
export function toggleFav(io, ticker) {
  const was = readFavs(io);
  const cur = was.value || [];
  const on = !cur.includes(ticker);
  try { writeKey(io, FAV_KEY, on ? [...cur, ticker] : cur.filter((x) => x !== ticker), was); } catch (e) {
    throw new Error(was.error ? e.message : '관심 종목을 저장하지 못했어요. 기기 저장 공간이 모자랄 수 있어요.');
  }
  return on;
}

// 따로 남겨 둔 글 모으기 → 파일로 받을 글. 없으면 ''. API 키는 백업 파일처럼 뺀다.
export function unreadFile(io, keys) {
  const out = {};
  for (const k of keys) {
    let raw = null;
    try { raw = io.getItem(k + UNREAD); } catch (e) { /* 지금은 읽을 수 없음 */ }
    if (raw) out[k] = raw.replace(/("(?:finnhubKey|aiKey)"\s*:\s*")[^"]*/g, '$1');
  }
  return Object.keys(out).length ? JSON.stringify(out, null, 2) : '';
}

// localStorage 자체를 못 쓰는 브라우저(사이트 데이터 막힘)에서도 앱은 열리게
export function deviceStorage(win) {
  try { if (win.localStorage) return win.localStorage; } catch (e) { /* 아래로 */ }
  const no = () => { throw new Error('이 브라우저가 기기 저장을 막고 있어요.'); };
  return { getItem: no, setItem: no, removeItem: no };
}
