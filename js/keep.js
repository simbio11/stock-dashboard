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
