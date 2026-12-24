// 시세 출처 연결: Coinbase(비트코인, 키 없음), Finnhub(미국 종목, 무료 키), 중계 서버(지수·선물·환율).
// 웹소켓·fetch를 바깥에서 넣어 주므로 시험에선 가짜로 바꿔 끼운다.

import { usMarket, lastSessionDate } from './markets.js';

const backoff = (n) => Math.min(30000, 1000 * 2 ** n);

// 비트코인: Coinbase 공개 웹소켓. 24시간 전 가격을 '전일'로 쓴다.
export function connectCoinbase(hub, { WS = globalThis.WebSocket, products = ['BTC-USD'], timer = globalThis.setTimeout } = {}) {
  let ws = null;
  let tries = 0;
  let closed = false;
  const open = () => {
    if (closed || !WS) return;
    hub.setStatus('coinbase', 'connecting');
    ws = new WS('wss://ws-feed.exchange.coinbase.com');
    ws.onopen = () => {
      tries = 0;
      ws.send(JSON.stringify({ type: 'subscribe', product_ids: products, channels: ['ticker'] }));
      hub.setStatus('coinbase', 'live');
    };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.type !== 'ticker') return;
      hub.set(m.product_id, { price: Number(m.price), prev: Number(m.open_24h), source: 'coinbase', ts: Date.parse(m.time) || undefined });
    };
    ws.onclose = () => { if (!closed) { hub.setStatus('coinbase', 'retry'); timer(open, backoff(tries++)); } };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* 이미 닫힘 */ } };
  };
  open();
  return { close() { closed = true; if (ws) ws.close(); } };
}

// 미국 종목: Finnhub. 웹소켓으로 체결가, REST로 전일 종가(분당 60회 한도라 천천히 차례로).
export const FINNHUB_MAX = 50;
export function connectFinnhub(hub, { key, WS = globalThis.WebSocket, fetchFn = globalThis.fetch, timer = globalThis.setTimeout, gapMs = 1100, now = () => Date.now() } = {}) {
  if (!key) { hub.setStatus('finnhub', 'nokey'); return { subscribe() {}, close() {} }; }
  let ws = null;
  let tries = 0;
  let closed = false;
  const wanted = new Set();
  const sent = new Set();
  const queue = [];
  const quoted = new Map(); // 종목 → 받은 때(phase)
  let pumping = false;
  // 정규장이 열리거나 끝나면 종가와 전일 종가가 바뀌므로 다시 받는다. 종가가 자리 잡게 2분 늦춘다.
  const phase = () => { const t = now() - 120000; return `${lastSessionDate(t)}:${usMarket(t) === 'open'}`; };
  const ask = (s) => { const p = phase(); if (quoted.get(s) !== p) { quoted.set(s, p); if (!queue.includes(s)) queue.push(s); } };

  const pump = async () => {
    if (pumping) return;
    pumping = true;
    while (queue.length && !closed) {
      const sym = queue.shift();
      try {
        const res = await fetchFn(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(sym)}&token=${encodeURIComponent(key)}`);
        if (res.status === 401 || res.status === 403) { hub.setStatus('finnhub', 'badkey'); queue.length = 0; break; }
        if (res.status === 429) { queue.unshift(sym); await new Promise((r) => timer(r, 10000)); continue; }
        const j = await res.json();
        // c: 현재가(정규장이 끝나면 다음 개장까지 종가), pc: c가 난 거래일의 전 거래일 종가, t: 체결 시각(종가면 16:00)
        if (j && j.c > 0) hub.set(sym, { price: j.c, prev: j.pc, source: 'finnhub', ts: j.t ? j.t * 1000 : undefined });
      } catch (e) { quoted.delete(sym); /* 다음 종목으로. 이 종목은 다음에 다시 받는다 */ }
      await new Promise((r) => timer(r, gapMs));
    }
    pumping = false;
  };

  const sendSubs = () => {
    if (!ws || ws.readyState !== 1) return;
    for (const s of wanted) {
      if (sent.has(s) || sent.size >= FINNHUB_MAX) continue;
      ws.send(JSON.stringify({ type: 'subscribe', symbol: s }));
      sent.add(s);
    }
  };

  const open = () => {
    if (closed || !WS) return;
    hub.setStatus('finnhub', 'connecting');
    ws = new WS(`wss://ws.finnhub.io?token=${encodeURIComponent(key)}`);
    ws.onopen = () => { tries = 0; sent.clear(); hub.setStatus('finnhub', 'live'); sendSubs(); };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.type === 'trade') {
        const last = {};
        for (const t of m.data || []) last[t.s] = t; // 같은 묶음에선 마지막 체결만
        for (const t of Object.values(last)) { hub.set(t.s, { price: t.p, source: 'finnhub', ts: t.t }); if (wanted.has(t.s)) ask(t.s); }
        pump();
      } else if (m.type === 'error') {
        hub.setStatus('finnhub', /token|auth|key/i.test(m.msg || '') ? 'badkey' : 'error');
      }
    };
    ws.onclose = () => { if (!closed) { if (hub.status.finnhub !== 'badkey') hub.setStatus('finnhub', 'retry'); timer(open, backoff(tries++)); } };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* 이미 닫힘 */ } };
  };
  open();

  return {
    subscribe(symbols) {
      for (const raw of symbols) {
        const s = String(raw).toUpperCase();
        if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(s)) continue; // 미국 종목 모양만
        wanted.add(s);
        ask(s);
      }
      sendSubs();
      pump();
    },
    close() { closed = true; if (ws) ws.close(); },
  };
}

// 중계 서버(Cloudflare Worker): 1분마다 지수·선물·VIX·환율 등을 받아 온다.
// 응답 모양: { updated, quotes: { "^GSPC": { price, prev, time, delay } } }
export function pollRelay(hub, { url, fetchFn = globalThis.fetch, timer = globalThis.setTimeout, every = 60000 } = {}) {
  if (!url) { hub.setStatus('relay', 'nourl'); return { setSymbols() {}, refresh() {}, close() {} }; }
  let symbols = [];
  let closed = false;
  let handle = null;
  const tick = async () => {
    if (closed) return;
    try {
      const res = await fetchFn(`${url}/quotes?s=${encodeURIComponent(symbols.join(','))}`);
      if (!res.ok) throw new Error(String(res.status));
      const j = await res.json();
      for (const [sym, q] of Object.entries(j.quotes || {})) {
        hub.set(fromYahoo(sym), { price: q.price, prev: q.prev, source: 'relay', delay: q.delay || 0, ts: q.time ? q.time * 1000 : undefined });
      }
      hub.setStatus('relay', 'live');
    } catch (e) {
      hub.setStatus('relay', 'error');
    }
    if (!closed) handle = timer(tick, every);
  };
  return {
    setSymbols(list) {
      const next = [...new Set(list.map(toYahoo))].sort();
      const changed = next.join() !== symbols.join();
      symbols = next;
      if (changed) this.refresh();
    },
    refresh() { if (handle && globalThis.clearTimeout) globalThis.clearTimeout(handle); tick(); },
    close() { closed = true; },
  };
}

// 야후 기호와 앱 기호: 미국 종목 BRK.B ↔ BRK-B, 지수(^GSPC)·선물(ES=F)은 그대로
export const toYahoo = (s) => (/^[A-Z]+\.[A-Z]$/.test(s) ? s.replace('.', '-') : s);
export const fromYahoo = (s) => (/^[A-Z]+-[A-Z]$/.test(s) ? s.replace('-', '.') : s);
