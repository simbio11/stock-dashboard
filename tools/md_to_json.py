#!/usr/bin/env python3
"""브리핑 마크다운(구글 문서에서 내보낸 것) → briefing JSON 변환기.

PC의 브리핑 스크립트가 구글 드라이브에 올리는 문서("주식 브리핑-날짜",
"미장 주간 마감-날짜")를 마크다운(text/markdown)으로 내보내 그대로 넣으면 된다.
드라이브 내보내기에 생기는 역슬래시 이스케이프(\\+ \\~ 등)와 ~~ 는 unescape()가 되돌린다.

사용:
  python3 tools/md_to_json.py daily  <md 파일> <출력 json>
  python3 tools/md_to_json.py weekly <md 파일> <출력 json>
  python3 tools/md_to_json.py night  <md 파일> <출력 json>   (미장 전 보고서)
  python3 tools/md_to_json.py auto   <md 파일> <출력 json>   (제목으로 일간·주간·밤 구분)

새 브리핑을 앱에 올릴 때는 tools/publish.py 를 쓴다(변환·검사·목록 갱신을 한 번에).
"""
from __future__ import annotations

import json
import re
import sys
from typing import Any

SCHEMA_VERSION = 1
WEEKDAYS = {"월요일": "월", "화요일": "화", "수요일": "수", "목요일": "목",
            "금요일": "금", "토요일": "토", "일요일": "일"}
SIGNALS = {"🔴": "red", "🟡": "yellow", "🟢": "green"}


# ---------------------------------------------------------------- 정리 도구
def unescape(s: str) -> str:
    """구글 문서 내보내기 때 생긴 이스케이프를 원래 글자로 되돌린다."""
    s = re.sub(r"\\([+\-!\[\]*&$_<>~|#.()`{}=])", r"\1", s)
    s = s.replace("~~", "~")  # 원문 ~ 가 취소선 표시(~~)로 바뀐 것
    s = s.replace("\u00a0", " ")
    return s


def clean(s: str) -> str:
    s = unescape(s)
    s = s.strip()
    s = re.sub(r"\s+$", "", s)
    return s


def strip_md_trailing(s: str) -> str:
    return s.rstrip(" \t").rstrip("  ")


def num(s: str) -> float | None:
    s = s.replace(",", "").replace("$", "").replace("−", "-").strip()
    m = re.match(r"^[+-]?\d+(\.\d+)?$", s)
    return float(s) if m else None


def direction(text: str) -> str:
    if "🔴" in text:
        return "up"
    if "🔵" in text:
        return "down"
    t = text.replace("−", "-").strip()
    if t.startswith("+"):
        return "up"
    if t.startswith("-"):
        return "down"
    return "flat"


def strip_dir_emoji(s: str) -> str:
    return s.replace("🔴", "").replace("🔵", "").strip()


def plain(s: str) -> str:
    return re.sub(r"\*\*(.+?)\*\*", r"\1", s).strip()


# ---------------------------------------------------------------- 블록 파서
def split_sections(lines: list[str], level: int) -> list[tuple[str, list[str]]]:
    """'#'*level 제목 기준으로 나눈다. 첫 제목 앞 내용은 제목 '' 로."""
    prefix = "#" * level + " "
    out: list[tuple[str, list[str]]] = [("", [])]
    for ln in lines:
        if ln.startswith(prefix):
            out.append((clean(ln[len(prefix):]), []))
        else:
            out[-1][1].append(ln)
    return out


def is_table_line(ln: str) -> bool:
    return ln.strip().startswith("|") and ln.strip().endswith("|")


def parse_table(rows: list[str]) -> dict:
    cells = []
    for r in rows:
        r = r.strip()
        # 이스케이프된 \| 를 보호하고 나눈다
        r = r.replace("\\|", "\u0000")
        parts = [p.replace("\u0000", "|") for p in r.strip("|").split("|")]
        cells.append([clean(p) for p in parts])
    header, sep, body = cells[0], cells[1], cells[2:]
    align = []
    for s in sep:
        s = s.strip()
        align.append("right" if s.endswith(":") and not s.startswith(":") else
                     "center" if s.startswith(":") and s.endswith(":") else "left")
    return {"type": "table", "columns": header, "align": align, "rows": body}


def parse_blocks(lines: list[str]) -> list[dict]:
    """일반 마크다운 줄들을 블록(text/bullets/ordered/table)으로 바꾼다."""
    blocks: list[dict] = []
    i = 0
    in_code = False
    while i < len(lines):
        ln = lines[i].rstrip("\n")
        s = ln.strip()
        if s.startswith("```"):
            in_code = not in_code
            i += 1
            continue
        if in_code or not s or unescape(s).startswith("![[") or s == ">":
            i += 1
            continue
        if is_table_line(s):
            rows = []
            while i < len(lines) and is_table_line(lines[i].strip()):
                rows.append(lines[i])
                i += 1
            blocks.append(parse_table(rows))
            continue
        m_b = re.match(r"^(\s*)[-*] (.*)$", ln)
        m_o = re.match(r"^(\s*)\d+\. (.*)$", ln)
        if m_b or m_o:
            kind = "bullets" if m_b else "ordered"
            items: list[str] = []
            while i < len(lines):
                l2 = lines[i].rstrip("\n")
                mb = re.match(r"^(\s*)[-*] (.*)$", l2)
                mo = re.match(r"^(\s*)\d+\. (.*)$", l2)
                m = mb if kind == "bullets" else mo
                if m and len(m.group(1)) == 0:
                    items.append(clean(m.group(2)))
                elif (mb or mo) and items:  # 들여쓴 하위 항목은 앞 항목에 붙인다
                    items[-1] += "\n" + clean((mb or mo).group(2))
                else:
                    break
                i += 1
            blocks.append({"type": kind, "items": items})
            continue
        # 일반 문단
        blocks.append({"type": "text", "text": clean(s.lstrip("> ").strip())})
        i += 1
    return [b for b in blocks if not (b["type"] == "text" and not b["text"])]


def quote_text(lines: list[str]) -> str:
    """'> ' 인용 블록을 한 문자열로."""
    out = []
    for ln in lines:
        s = ln.strip()
        if s.startswith(">"):
            out.append(s.lstrip(">").strip())
    return clean(" ".join(x for x in out if x))


def first_quote_after(lines: list[str], marker: str) -> str | None:
    for ln in lines:
        if marker in ln:
            return clean(ln.split(marker, 1)[1])
    return None


# ---------------------------------------------------------------- 공통 항목
def parse_frontmatter_sources(lines: list[str]) -> list[str]:
    srcs = []
    in_fm = False
    for ln in lines:
        if ln.strip() == "---":
            if in_fm:
                break
            in_fm = True
            continue
        if in_fm:
            m = re.match(r"^- (.*)$", ln.strip())
            if m:
                srcs.append(clean(m.group(1)))
    return srcs


def parse_indicator_table(tbl: dict) -> list[dict]:
    out = []
    for row in tbl["rows"]:
        for k in range(0, len(row) - 2, 3):
            name, price, chg = row[k], row[k + 1], row[k + 2]
            if not name:
                continue
            out.append({"name": plain(name), "price": plain(price),
                        "change": plain(strip_dir_emoji(chg)), "dir": direction(chg)})
    return out


def parse_thermometer(line: str) -> dict:
    body = clean(line.split("체온계:", 1)[1])
    body = body.replace("\\[", "[").strip()
    # 12/14부터 신호가 굵게 나온다: **🔴 악재** — …
    body = re.sub(r"^\*\*\s*((?:🔴|🟡|🟢)[^*]*)\*\*", r"\1", body)
    m = re.match(r"^\[?\s*(🔴|🟡|🟢)\s*([^\]—]+?)\]?\s*—\s*(.*)$", body)
    if not m:
        raise ValueError("체온계 줄을 읽지 못함: " + body[:60])
    text = m.group(3).strip()
    hy = re.search(r"HY OAS ([\d.]+%)", text)
    return {"signal": SIGNALS[m.group(1)], "label": m.group(2).strip(),
            "text": text, "hy_oas": hy.group(1) if hy else None}


REGIME_KEYS = ["장세", "위험 게이트", "신용", "공포", "고점/바닥", "어떤 자산"]
CIRCLED = "①②③④⑤⑥"


def parse_regime_items(text: str) -> list[dict]:
    text = re.split(r"→\s*\*\*(?:오늘 )?행동(?: 코드)?\*\*|→\s*\*\(", text)[0]
    parts = re.split(r"\*\*([①②③④⑤⑥]) ([^*]+)\*\*", text)
    items = []
    for j in range(1, len(parts) - 1, 3):
        no = CIRCLED.index(parts[j]) + 1
        name = parts[j + 1].strip()
        body = parts[j + 2].strip()
        sig = None
        label = None
        m = re.match(r"^(🔴|🟡|🟢)\s*(\S+)\s*(.*)$", body)
        if m:
            sig = SIGNALS[m.group(1)]
            label = m.group(2)
            body = m.group(3).lstrip("— ").strip()
        items.append({"no": no, "name": name, "signal": sig, "label": label, "text": body})
    return items


def regime_from_quote(qtext: str, qlines: list[str]) -> dict:
    as_of = re.search(r"\(기준 ([\d\- :]+)\)", qtext)
    items = parse_regime_items(qtext)
    action = None
    action_code = None
    notes = []
    for ln in qlines:
        s = clean(ln.lstrip(">").strip())
        if s.startswith("→ **오늘 행동 코드**"):
            # 12/14부터: → **오늘 행동 코드** `SPLIT_BUY` — 설명
            rest = s.replace("→ **오늘 행동 코드**", "").strip()
            mc = re.match(r"^`([A-Z_]+)`\s*—?\s*(.*)$", rest)
            if mc:
                action_code = mc.group(1)
                action = mc.group(2).strip() or None
            else:
                action = rest
        elif s.startswith("→ **행동**"):
            action = s.replace("→ **행동**", "").strip()
            if " *(" in action:
                action, extra_note = action.split(" *(", 1)
                notes.append("(" + extra_note.rstrip("*").strip())
                action = action.strip()
        elif s.startswith("*(") or s.startswith("→ *("):
            notes.append(s.lstrip("→ ").strip("*").strip())
    gate = next((it for it in items if it["no"] == 2), None)
    return {
        "as_of": as_of.group(1).strip() if as_of else None,
        "items": items,
        "gate": {"signal": gate["signal"], "label": gate["label"]} if gate else None,
        "action": action,
        **({"action_code": action_code} if action_code else {}),
        "notes": notes,
    }


def parse_schedule_table(tbl: dict, base_date: str, year: int) -> list[dict]:
    events = []
    for row in tbl["rows"]:
        when, title, expect, imp = row[0], row[1], row[2], row[3]
        w = plain(when)
        m = re.match(r"^([\d:]+)(~)?\s*(?:\((\d+)/(\d+)[^)]*\))?\s*(.*)$", w)
        time = date = None
        if m:
            time = m.group(1) + ("~" if m.group(2) else "")
            if m.group(3):
                date = f"{year}-{int(m.group(3)):02d}-{int(m.group(4)):02d}"
            else:
                date = base_date
        events.append({"date": date, "time": time, "when": w, "title": title,
                       "expected": expect, "importance": importance(imp)})
    return events


def importance(s: str) -> int:
    if "🔥🔥🔥" in s or "높음" in s:
        return 3
    if "🔥" in s or "보통" in s:
        return 2
    return 1


def parse_scenarios(items: list[str]) -> list[dict]:
    out = []
    for it in items:
        m = re.match(r"^\*\*IF\*\*\s*(.*?)\s*\*\*THEN\*\*\s*(.*)$", it, re.S) or \
            re.match(r"^\*\*IF\s+(.*?)\s+THEN\*\*\s*(.*)$", it, re.S)
        if m:
            out.append({"if": m.group(1).strip(), "then": m.group(2).strip()})
        else:
            out.append({"if": "", "then": it})
    return out


def parse_points(items: list[str]) -> list[dict]:
    out = []
    for it in items:
        m = re.match(r"^\*\*(.+?)\*\*\s*[—:]\s*(.*)$", it, re.S)
        if m:
            out.append({"title": m.group(1).strip(), "text": m.group(2).strip()})
        else:
            out.append({"title": "", "text": it})
    return out


def parse_pullback(sec_lines: list[str]) -> dict:
    blocks = parse_blocks(sec_lines)
    note = None
    for ln in sec_lines:
        s = ln.strip()
        if s.startswith(">") and "[!info]" in unescape(s):
            note = clean(unescape(s).split("[!info]", 1)[1])
        elif s.startswith("*(") and note is None:
            note = clean(s.strip("*").strip("()"))
    rows = []
    tbl = next(b for b in blocks if b["type"] == "table")
    cols = [plain(c) for c in tbl["columns"]]

    def at(r, *names, default=None):
        for name in names:
            for i, c in enumerate(cols):
                if c.startswith(name) and i < len(r):
                    return r[i]
        return default

    for r in tbl["rows"]:
        gap_val = at(r, "VAL 대비")
        rows.append({"ticker": plain(r[0]), "price": num(plain(at(r, "현재가", default=r[1]))),
                     "avg_cost": num(plain(at(r, "평균 코스트", default=r[2]))), "gap": plain(at(r, "괴리", default=r[3])),
                     "val": num(plain(at(r, "VAL", default=r[4]))),
                     **({"val_gap": plain(gap_val)} if gap_val is not None else {}),
                     "profit_zone": at(r, "이익권"), "m1": at(r, "1개월"),
                     "volatility": at(r, "변동성"), "verdict": at(r, "판정", default=r[-1])})
    notes = [it for b in blocks if b["type"] == "bullets" for it in b["items"]]
    source = next((b["text"] for b in blocks if b["type"] == "text" and b["text"].startswith("*(출처")), None)
    return {"note": note, "rows": rows, "notes": notes,
            "source": source.strip("*()") if source else None}


def parse_news(sec_lines: list[str]) -> dict:
    top: list[str] = []
    groups: list[dict] = []
    cur: dict | None = None
    mode = None
    pending = "기타"
    for ln in sec_lines:
        s = unescape(ln.strip())
        if not s.startswith(">"):
            continue
        s = s.lstrip(">").strip()
        if "[!warning]" in s:
            mode = "top"
            continue
        if "[!note]" in s:
            mode = "groups"
            pending = s.split("[!note]", 1)[1].lstrip("-+ ").strip() or "기타"
            continue
        m = re.match(r"^#{2,4} (.*)$", s)
        if m:
            cur = {"title": m.group(1).strip(), "items": []}
            groups.append(cur)
            mode = "groups"
            continue
        m = re.match(r"^(?:-|\d+\.) (.*)$", s)
        if m:
            item = clean(m.group(1))
            if mode == "top":
                top.append(item)
            elif cur is not None:
                cur["items"].append(item)
            else:
                cur = {"title": pending, "items": [item]}
                groups.append(cur)
    return {"top": top, "groups": groups}


SIGNAL_KINDS = ("buy", "take_profit", "alert", "gate", "gate_go", "gate_red")


def parse_signals(sig_lines: list[str], date: str, rows: list[dict]) -> tuple[list[dict], str | None]:
    """'🔔 신호' 섹션: "- `kind` **TICKER** — 규칙". 가격은 마스터 테이블 현재가에서 채운다.
    끝에 붙은 *(…)* 괄호 메모는 규칙에서 떼어 따로 돌려준다."""
    price = {r["ticker"]: r.get("price") for r in rows if isinstance(r.get("price"), (int, float))}
    out, notes = [], []
    for ln in sig_lines:
        u = unescape(ln).strip()
        m = re.match(r"^[-*]\s+`([a-z_]+)`\s+\*\*([A-Z0-9.\-^=]+)\*\*\s*[—–-]\s*(.*)$", u)
        if not m or m.group(1) not in SIGNAL_KINDS:
            continue
        kind, ticker, rest = m.groups()
        nm = re.search(r"\s*\*\((.*)\)\*\s*$", rest)
        if nm:
            notes.append(plain(clean(nm.group(1))))
            rest = rest[: nm.start()]
        lv = re.search(r"\b(VAH|VAL)\s*([\d,]+(?:\.\d+)?)", unescape(rest))
        # 12/14 밤부터: "기준가 84.40 · VAL 82.95 — 규칙"
        bp = re.match(r"^\s*기준가\s*([\d,]+(?:\.\d+)?)\s*(?:·\s*(?:VAH|VAL)\s*[\d,]+(?:\.\d+)?)?\s*[—–-]\s*", unescape(rest))
        base = num(bp.group(1)) if bp else None
        if bp:
            rest = unescape(rest)[bp.end():]
        deep = "딥 밸류" in rest
        out.append({
            **({"level": num(lv.group(2)), "level_name": lv.group(1)} if lv else {}),
            "id": f"{date}-{ticker}-{kind}",
            "date": date,
            "ticker": ticker,
            "kind": kind,
            "price": base if base is not None else price.get(ticker),
            "rule": plain(clean(rest)) or None,
            **({"deep_value": True} if deep else {}),
        })
    return out, ("; ".join(notes) or None)



def parse_signal_scores(sec_lines: list[str]) -> list[dict] | None:
    """'🧾 어제 신호 채점' 표: 신호일 | 종목 | 종류 | 기준가 | 오늘 종가 | 등락 | 결과."""
    tbl = next((b for b in parse_blocks(sec_lines) if b["type"] == "table"), None)
    if not tbl:
        return None
    cols = [plain(c) for c in tbl["columns"]]
    if "종목" not in cols or "결과" not in cols:
        return None
    out = []
    for r in tbl["rows"]:
        c = {k: plain(r[i]) if i < len(r) else "" for i, k in enumerate(cols)}
        res = c.get("결과", "")
        if not re.search(r"[A-Za-z]", c["종목"]):
            continue  # "—" 같은 빈 줄
        out.append({"date": c.get("신호일") or None, "ticker": c["종목"], "kind": c.get("종류", "").replace("\\_", "_") or None,
                    "price": num(c.get("기준가", "")), "close": num(c.get("오늘 종가", "")),
                    "change_pct": pct_num(c.get("등락", "")),
                    "result": "hit" if "맞" in res else "miss" if "틀" in res else None})
    return out or None


def parse_app_data(sec_lines: list[str] | None) -> dict | None:
    """'📦 앱용 데이터' 의 ```json 블록. 앱이 쓰는 몇 칸만 꺼낸다(본문과 겹치는 신호·가격은 본문을 쓴다)."""
    if not sec_lines:
        return None
    t = unescape("\n".join(sec_lines))
    m = re.search(r"```json\s*\n(.*?)\n```", t, re.S)
    if not m:
        return None
    try:
        raw = json.loads(m.group(1).replace("\\_", "_"))
    except ValueError:
        return None
    if not isinstance(raw, dict):
        return None
    out = {}
    for k in ("updated_at", "price_date", "final_action"):
        if isinstance(raw.get(k), str):
            out[k] = raw[k]
    v = raw.get("vix")
    if isinstance(v, dict) and isinstance(v.get("value"), (int, float)):
        out["vix"] = {"value": v["value"], "as_of": v.get("as_of") if isinstance(v.get("as_of"), str) else None}
    return out or None


def parse_beta(sec_lines: list[str]) -> dict:
    blocks = parse_blocks(sec_lines)
    tbl = next(b for b in blocks if b["type"] == "table")
    note = None
    for ln in sec_lines:
        if ln.strip().startswith(">"):
            note = clean(ln.strip().lstrip(">").strip())
            break
    rows = [{"ticker": plain(r[0]), "values": r[1:]} for r in tbl["rows"]]
    notes = [it for b in blocks if b["type"] == "bullets" for it in b["items"]]
    cols = [plain(c) for c in tbl["columns"][1:]]
    out = {"note": note, "columns": cols, "rows": rows, "notes": notes}
    # 12/14부터: QQQ 기준 회귀 베타 한 열(β · 상관 · 표본)
    if cols and cols[0] == "β" and note and "QQQ" in note:
        out["basis"] = "QQQ"
    return out


def closing_line(lines: list[str]) -> str | None:
    for ln in lines:
        s = unescape(ln)
        if "비비의 한 줄" in s:
            return clean(s.split("비비의 한 줄", 1)[1])
    return None


# ---------------------------------------------------------------- 일간
def master_row(r: list[str]) -> dict:
    ticker = plain(r[0])
    sup_res = r[3]
    sup, res = (sup_res.split(" / ") + [""])[:2]
    sup_vals = [x for x in (num(v) for v in re.sub(r"^지지\s*", "", sup).split("·")) if x is not None]
    res_vals = [x for x in (num(v) for v in re.sub(r"^저항\s*", "", res).split("·")) if x is not None]
    action = r[4]
    if action.startswith("🔥"):
        atype = "take_profit"
    elif action.startswith("🚨"):
        atype = "alert"
    elif action.startswith("⏳"):
        atype = "wait"
    else:
        atype = "hold"
    stop = re.search(r"([\d,]+\.\d+) 손절", action)
    flow = r[2] if r[2] not in ("—", "-", "") else None
    return {"ticker": ticker, "price": num(r[1]), "flow": flow,
            "support": sup_vals, "resistance": res_vals,
            "action": action, "action_type": atype,
            "stop": num(stop.group(1)) if stop else None}


def verdict_type(action: str) -> str:
    """판정 글의 첫 표시로 종류를 가른다."""
    if action.startswith("🔥"):
        return "take_profit"
    if action.startswith("🚨") or action.startswith("❌"):
        return "alert"
    if action.startswith("⏳"):
        return "wait"
    if action.startswith("✅"):
        return "buy"
    return "hold"


def pct_num(s: str) -> float | None:
    return num(plain(s).replace("%", ""))


def master_row_v2(cols: list[str], r: list[str]) -> dict:
    """12/14부터의 마스터 테이블: 종목 | 섹터 | 현재가 | 전일비 | VAL | VAL 대비 | ATR14 | 판정"""
    cell = {c: (r[i] if i < len(r) else "") for i, c in enumerate(cols)}
    action = cell.get("판정", "")
    return {"ticker": plain(cell["종목"]), "sector": plain(cell.get("섹터", "")) or None,
            "price": num(plain(cell.get("현재가", ""))), "change_pct": pct_num(cell.get("전일비", "")),
            "val": num(plain(cell.get("VAL", ""))), "val_gap_pct": pct_num(cell.get("VAL 대비", "")),
            "atr14": num(plain(cell.get("ATR14", ""))),
            **({"prev_close": num(plain(cell["전일 종가"]))} if "전일 종가" in cell else {}),
            **({"vah": num(plain(cell["VAH"]))} if "VAH" in cell else {}),
            **valuation_cell(cell.get("밸류")),
            "flow": None, "support": [], "resistance": [],
            "action": action, "action_type": verdict_type(action),
            "stop": num(plain(cell["손절선"])) if "손절선" in cell else None}


VALUATION_TYPES = (("저평가", "under"), ("고평가", "over"), ("보류", "skip"), ("적정", "fair"))


def valuation_label(s: str | None) -> tuple[str | None, str | None]:
    """'🟢 저평가' · '▫️ 적정' · '🔴 고평가' · '⚠️ 보류(EPS 왜곡)' → (글, 종류). '—'·빈칸은 (None, None)."""
    t = re.sub(r"^[^\w(가-힣]+", "", plain(s or "")).strip()
    if not t or t in ("—", "-"):
        return None, None
    for word, kind in VALUATION_TYPES:
        if word in t:
            return t, kind
    return t, None


def valuation_cell(s: str | None) -> dict:
    """12/14 저녁 문서부터 마스터 테이블에 붙은 '밸류' 열. 열이 없으면 아무것도 안 넣는다."""
    if s is None:
        return {}
    label, kind = valuation_label(s)
    return {"valuation": label, "valuation_type": kind}


def parse_valuation(sec_lines: list[str]) -> dict | None:
    """'🏷️ 밸류에이션 (기업 조사)': 종목 | PER | PEG | 목표가 여력 | 애널 | ROE | 판정 + 요약·출처 줄."""
    blocks = parse_blocks(sec_lines)
    tbl = next((b for b in blocks if b["type"] == "table"), None)
    if not tbl:
        return None
    cols = [plain(c) for c in tbl["columns"]]
    rows = []
    for r in tbl["rows"]:
        cell = {c: (r[i] if i < len(r) else "") for i, c in enumerate(cols)}
        t = plain(cell.get("종목", ""))
        if not t or t.startswith("("):
            continue
        an = re.match(r"^\s*([A-Za-z]+)\s*\((\d+)\)", plain(cell.get("애널", "")))
        label, kind = valuation_label(cell.get("판정"))
        rows.append({
            "ticker": t,
            "per": num(plain(cell.get("PER", ""))),
            "peg": num(plain(cell.get("PEG", ""))),
            "upside_pct": pct_num(cell.get("목표가 여력", "")),
            "analyst": an.group(1) if an else (plain(cell.get("애널", "")) or None),
            "analyst_count": int(an.group(2)) if an else None,
            "roe_pct": pct_num(cell.get("ROE", "")),
            "verdict": label,
            "verdict_type": kind,
        })
    summary = source = as_of = None
    for ln in sec_lines:
        u = clean(unescape(ln))
        if u.startswith("요약") or plain(u).startswith("요약"):
            summary = plain(u).replace("요약:", "").strip()
        elif "출처" in u:
            source = u.strip("*()").strip()
            m = re.search(r"(\d{4}-\d{2}-\d{2} \d{2}:\d{2}) KST", u)
            as_of = m.group(1) if m else None
    return {"rows": rows, "summary": summary, "source": source, "as_of": as_of}


RADAR_TYPES = (("고점", "top"), ("바닥", "bottom"), ("중립", "neutral"))


def radar_type(s: str) -> str | None:
    for word, kind in RADAR_TYPES:
        if word in s:
            return kind
    return None


def parse_radar(sec_lines: list[str]) -> dict | None:
    """'🚨 고점/바닥 레이더': 축 | 현재 수치 | 판정 | 근거, '종합:' 줄, 경계 목록, 출처."""
    blocks = parse_blocks(sec_lines)
    tbl = next((b for b in blocks if b["type"] == "table"), None)
    if not tbl:
        return None
    axes = []
    for r in tbl["rows"]:
        if len(r) < 3 or not plain(r[0]):
            continue
        verdict = re.sub(r"^[^\w가-힣]+", "", plain(r[2])).strip()
        axes.append({"axis": plain(r[0]), "value": plain(r[1]) or None, "verdict": verdict or None,
                     "verdict_type": radar_type(verdict), "reason": plain(r[3]) if len(r) > 3 else None})
    overall = overall_note = source = as_of = None
    flags, cur = [], None
    for ln in sec_lines:
        u = clean(unescape(ln)).strip()
        pu = plain(u)
        if pu.startswith("종합:"):
            body = pu.split(":", 1)[1].strip()
            head, _, tail = body.partition(" — ")
            overall, overall_note = head.strip() or None, tail.strip() or None
        elif "출처" in u and u.startswith("*("):
            source = u.strip("*()").strip()
            m = re.search(r"(\d{4}-\d{2}-\d{2} \d{2}:\d{2}) KST", u)
            as_of = m.group(1) if m else None
        elif re.match(r"^\S*\s*\*\*(고점|바닥)", u) or re.match(r"^[^\w가-힣]*(고점|바닥)\s*(경계|신호)", pu):
            cur = radar_type(pu)
        elif u.startswith(("- ", "* ")) and cur:
            flags.append({"type": cur, "text": plain(u[2:])})
    return {"axes": axes, "overall": overall, "overall_type": radar_type(overall or ""),
            "overall_note": overall_note, "flags": flags, "source": source, "as_of": as_of}


def parse_master_table(tbl: dict, lines: list[str] | None = None) -> dict:
    """표 머리로 옛 모양(지지/저항·손절)과 새 모양(섹터·VAL·ATR14)을 가른다.
    새 모양은 표 마지막 줄 *(가격 YYYY-MM-DD 종가 · …)* 에서 가격 기준일을 읽는다."""
    cols = [plain(c) for c in tbl["columns"]]
    if "VAL" in cols and "섹터" in cols:
        rows, price_date, foot = [], None, None
        for r in tbl["rows"]:
            first = r[0].strip()
            if first.startswith("*(") or not plain(first):
                foot = first.strip("*").strip()
                m = re.search(r"가격 (\d{4}-\d{2}-\d{2})", first)
                if m:
                    price_date = m.group(1)
                continue
            rows.append(master_row_v2(cols, r))
        # 12/14 밤부터: 표 위 한 줄 "가격 기준일: YYYY-MM-DD (정규장 종가) · …"
        for ln in lines or []:
            u = plain(clean(unescape(ln)))
            m = re.match(r"^가격 기준일:\s*(\d{4}-\d{2}-\d{2})", u)
            if m:
                price_date, foot = m.group(1), foot or u
                break
        return {"price_date": price_date, "footnote": foot, "rows": rows}
    return {"rows": [master_row(r) for r in tbl["rows"]]}


def parse_theme_stock(title: str, lines: list[str]) -> dict:
    m = re.match(r"^(🥇|🥈|🥉)\s*(\S+)\s*·\s*(.*?)\s*\(테마 (\d)위\)$", title)
    rank = int(m.group(4)) if m else None
    st: dict[str, Any] = {"rank": rank, "ticker": m.group(2) if m else title,
                          "name": m.group(3) if m else ""}
    keymap = {"왜": "why", "수치": "stats", "수급": "flow", "애널": "analyst",
              "실적": "earnings", "코스트": "cost", "판정": "verdict",
              "📰 태그 뉴스": "news", "📄 자료": "materials"}
    for b in parse_blocks(lines):
        if b["type"] != "bullets":
            continue
        for it in b["items"]:
            mm = re.match(r"^\*\*(.+?)\*\*:\s*(.*)$", it, re.S)
            if mm and mm.group(1) in keymap:
                st[keymap[mm.group(1)]] = mm.group(2).strip()
    return st


def parse_themes(sec_lines: list[str]) -> dict:
    themes = []
    for title, body in split_sections(sec_lines, 4)[1:]:
        m = re.match(r"^(🎯|⚡) (주도|변동) 테마 (\d) — (.+?) \(점수 ([\d.]+) · 구성 (\d+)종목 중 상위 (\d+)\)$", title)
        if not m:
            continue
        subs = split_sections(body, 5)
        summary = None
        for b in parse_blocks(subs[0][1]):
            if b["type"] == "bullets":
                for it in b["items"]:
                    if it.startswith("**테마 요약**"):
                        summary = it.split(":", 1)[1].strip()
        themes.append({
            "kind": "lead" if m.group(2) == "주도" else "volatile",
            "rank": int(m.group(3)), "name": m.group(4), "score": float(m.group(5)),
            "size": int(m.group(6)), "summary": summary,
            "stocks": [parse_theme_stock(t, ls) for t, ls in subs[1:]],
        })
    return themes


def parse_theme_ranking(lines: list[str]) -> dict:
    out: dict[str, Any] = {"ranking": [], "neglected": None, "promotion": []}
    for title, body in split_sections(lines, 4)[1:]:
        blocks = parse_blocks(body)
        if title.startswith("📊 테마 랭킹"):
            tbl = next(b for b in blocks if b["type"] == "table")
            for r in tbl["rows"]:
                name = r[0]
                pick = "lead" if "🎯" in name else "volatile" if "⚡" in name else None
                out["ranking"].append({"name": name.replace("🎯", "").replace("⚡", "").strip(),
                                       "change": r[1], "lead_score": num(r[2]),
                                       "volatile_score": num(r[3]), "size": int(r[4]),
                                       "pick": pick})
        elif title.startswith("🗜️"):
            items = [it for b in blocks if b["type"] == "bullets" for it in b["items"]]
            out["neglected"] = items[0] if items else None
        elif title.startswith("🚨 승격"):
            out["promotion"] = [it for b in blocks if b["type"] == "bullets" for it in b["items"]]
        elif title.startswith("🏭 시장 수급"):
            out["market_lines"] = [it for b in blocks if b["type"] == "bullets" for it in b["items"]]
    return out


def parse_flows(title: str, lines: list[str], market_lines: list[str]) -> dict:
    flows: dict[str, Any] = {"title": title, "market_lines": market_lines}
    head, *subs = split_sections(lines, 4)
    text = "\n".join(head[1])
    m = re.search(r"총 \*\*([\d,]+)\*\*종목 · 상승 \*\*([\d,]+)\*\* · 하락 \*\*([\d,]+)\*\* · 보합 ([\d,]+) → \*\*상승비율 ([\d.]+)%\*\*", unescape(text))
    if m:
        flows["breadth"] = {"total": int(m.group(1).replace(",", "")), "up": int(m.group(2).replace(",", "")),
                            "down": int(m.group(3).replace(",", "")), "flat": int(m.group(4).replace(",", "")),
                            "up_ratio": float(m.group(5))}
    flows["marketmap"] = [b["text"] for b in parse_blocks(head[1]) if b["type"] == "text"]
    for t, body in subs:
        if t.startswith("🧾"):
            blocks = parse_blocks(body)
            flows["options"] = {"title": t,
                                "table": next((b for b in blocks if b["type"] == "table"), None),
                                "notes": [it for b in blocks if b["type"] == "bullets" for it in b["items"]]}
    return flows


def parse_popular(lines: list[str]) -> dict:
    blocks = parse_blocks(lines)
    tbl = next(b for b in blocks if b["type"] == "table")
    rows = [{"rank": int(r[0]), "ticker": plain(r[1]), "name": r[2], "price": r[3],
             "change": strip_dir_emoji(r[4]), "dir": direction(r[4]), "turnover": r[5]} for r in tbl["rows"]]
    note = next((b["text"].strip("*") for b in blocks if b["type"] == "text"), None)
    return {"rows": rows, "note": note}


def parse_us_review(lines: list[str]) -> list[dict]:
    out = []
    for title, body in split_sections(lines, 3)[1:]:
        m = re.match(r"^([①②③④⑤⑥⑦])\s*(.*)$", title)
        no = CIRCLED.index(m.group(1)) + 1 if m and m.group(1) in CIRCLED else (7 if m else None)
        out.append({"no": no, "title": m.group(2) if m else title, "blocks": parse_blocks(body)})
    return out


def daily(md: str) -> dict:
    lines = md.split("\n")
    title_line = next(ln for ln in lines if ln.startswith("# "))
    m = re.search(r"(\d{4}-\d{2}-\d{2}) \((\S+)\)", title_line)
    date, wd = m.group(1), WEEKDAYS.get(m.group(2), m.group(2))
    year = int(date[:4])
    sections = split_sections(lines, 2)
    head = sections[0][1]
    sec = {t: b for t, b in sections[1:]}

    def find(prefix: str) -> tuple[str, list[str]]:
        for t, b in sections[1:]:
            if t.startswith(prefix):
                return t, b
        raise KeyError(prefix)

    def find_any(*prefixes: str) -> list[str] | None:
        for t, b in sections[1:]:
            if any(t.startswith(p) for p in prefixes):
                return b
        return None

    summary = first_quote_after([unescape(x) for x in head], "☀️ 오늘의 한 줄")

    # 시장 지표 · 체온계 · 장세 온도계
    _, ind_lines = find("📊 시장 지표")
    ind_blocks = parse_blocks(ind_lines)
    indicators = parse_indicator_table(next(b for b in ind_blocks if b["type"] == "table"))
    extra = notes = None
    for ln in ind_lines:
        u = unescape(ln)
        if "[!info] 추가 지표" in u:
            extra = clean(u.split("[!info] 추가 지표", 1)[1])
        if "[!warning] 수치 기준 안내" in u:
            notes = clean(u.split("[!warning] 수치 기준 안내", 1)[1])
    therm = parse_thermometer(next(ln for ln in ind_lines if ln.startswith("🧭 체온계")))
    qlines = [ln for ln in ind_lines if ln.strip().startswith(">") and ("장세 온도계" in ln or "**①" in ln or "행동" in ln or "*(" in ln or "→" in ln)]
    regime_q = [ln for ln in ind_lines[ind_lines.index(next(ln for ln in ind_lines if "🌡️" in ln)):] if ln.strip().startswith(">")]
    regime = regime_from_quote(clean(" ".join(x.lstrip("> ").strip() for x in regime_q)), regime_q)
    # 장세 온도계 밖에 붙은 괄호 메모
    for ln in ind_lines:
        s = clean(ln)
        if s.startswith("*(2×2") and s.strip("*") not in regime["notes"]:
            regime["notes"].append(s.strip("*"))

    failures = []
    if extra:
        failures = [f"{a.strip()}: {b.strip()}" for a, b in re.findall(r"([^·]+?)\s*`?\[수집 실패:\s*([^\]]+)\]`?", extra)]

    us_t, us_lines = find("🇺🇸 미장 리뷰")
    sch_t, sch_lines = find("📅 오늘 밤")
    sch_blocks = parse_blocks(sch_lines)
    sch_note = next((clean(unescape(ln).split("[!info]", 1)[1]) for ln in sch_lines if "[!info]" in unescape(ln)), None)
    schedule = {
        "note": sch_note,
        "events": parse_schedule_table(next(b for b in sch_blocks if b["type"] == "table"), date, year),
        "notes": [it for b in sch_blocks if b["type"] == "bullets" for it in b["items"]],
    }
    _, scen_lines = find("🔫")
    scen_items = [it for b in parse_blocks(scen_lines) if b["type"] == "ordered" for it in b["items"]]

    # 관심 종목 & 테마 덱
    _, deck = find("⭐ 관심 종목")
    deck_note = next((clean(ln.lstrip("> ")) for ln in deck if ln.startswith(">")), None)
    subs = split_sections(deck, 3)
    sub = {t: b for t, b in subs[1:]}
    mt_lines = next(b for t, b in subs[1:] if "마스터 테이블" in t)
    mt_blocks = parse_blocks(mt_lines)
    mt_tbl = next(b for b in mt_blocks if b["type"] == "table")
    mt_legend = next((clean(ln.lstrip("> ")) for ln in mt_lines if ln.startswith("> 지지")), None)
    mt_extra = next((it for b in mt_blocks if b["type"] == "bullets" for it in b["items"]), None)
    theme_lines = next(b for t, b in subs[1:] if "테마 덱" in t)
    rank_lines = next(b for t, b in subs[1:] if "통합 데이터 표" in t)
    flows_t, flows_lines = next((t, b) for t, b in subs[1:] if t.startswith("④ 🌊"))
    ranking = parse_theme_ranking(rank_lines)

    _, pop_lines = find("🔥 실시간 인기")
    _, news_lines = find("📰")
    beta_lines = find_any("🎯 매크로 민감도", "🎯 베타 매트릭스")
    review_lines = find_any("🧾 어제 신호 채점")
    sig_lines = find_any("🔔 신호")
    val_lines = find_any("🏷️ 밸류에이션")
    radar_lines = find_any("🚨 고점/바닥 레이더")
    _, pb_lines = find("🎯 눌림 매수")
    _, kr_lines = find("🇰🇷 국장 한 줄")
    _, pt_lines = find("💡 오늘의 투자 포인트")

    mt = parse_master_table(mt_tbl, mt_lines)
    app_data = parse_app_data(find_any("📦 앱용 데이터"))
    if app_data and not mt.get("price_date") and app_data.get("price_date"):
        mt["price_date"] = app_data["price_date"]
    updated = next((clean(unescape(ln).lstrip("> ").split("갱신:", 1)[1]) for ln in head if "갱신:" in unescape(ln)), None)
    signals, signals_note = parse_signals(sig_lines, date, mt["rows"]) if sig_lines else ([], None)

    return {
        "schema_version": SCHEMA_VERSION,
        "type": "daily",
        "date": date,
        "weekday": wd,
        "meta": {"title": clean(title_line[2:]), "sources": parse_frontmatter_sources(lines),
                 "collection_failures": failures, "data_notes": notes,
                 **({"updated": updated} if updated else {}),
                 **({"updated_at": app_data["updated_at"]} if app_data and app_data.get("updated_at") else {})},
        **({"final_action": app_data["final_action"]} if app_data and app_data.get("final_action") else {}),
        "summary": summary,
        "indicators": indicators,
        "indicators_extra": extra,
        "thermometer": therm,
        "regime": regime,
        "us_review": parse_us_review(us_lines),
        "schedule": schedule,
        "scenarios": parse_scenarios(scen_items),
        "master_table": {"note": deck_note, "legend": mt_legend, "extra": mt_extra, **mt},
        "themes": parse_themes(theme_lines),
        "theme_ranking": ranking["ranking"],
        "theme_neglected": ranking["neglected"],
        "theme_promotion": ranking["promotion"],
        "flows": parse_flows(clean(flows_t[2:].strip()), flows_lines, ranking.get("market_lines", [])),
        "popular": parse_popular(pop_lines),
        "news": parse_news(news_lines),
        "beta": parse_beta(beta_lines) if beta_lines else None,
        **({"signal_review": [it for b in parse_blocks(review_lines) if b["type"] == "bullets" for it in b["items"]]} if review_lines else {}),
        **({"signal_scores": sc} if review_lines and (sc := parse_signal_scores(review_lines)) else {}),
        **({"signals": signals} if sig_lines else {}),
        **({"signals_note": signals_note} if signals_note else {}),
        **({"valuation": v} if val_lines and (v := parse_valuation(val_lines)) else {}),
        **({"radar": rd} if radar_lines and (rd := parse_radar(radar_lines)) else {}),
        "pullback_candidates": parse_pullback(pb_lines),
        "korea": [it for b in parse_blocks(kr_lines) if b["type"] == "bullets" for it in b["items"]],
        "points": parse_points([it for b in parse_blocks(pt_lines) if b["type"] == "ordered" for it in b["items"]]),
        "closing_line": closing_line(lines),
    }


# ---------------------------------------------------------------- 주간
def week_gate_note(rg_lines: list[str]) -> str | None:
    """주중 게이트 안내 상자. 게이트가 바뀐 주는 [!important], 유지된 주는 [!info] 로 나온다."""
    for ln in rg_lines:
        u = unescape(ln)
        for tag in ("[!important]", "[!info]"):
            if tag in u:
                rest = clean(u.split(tag, 1)[1])
                if tag == "[!important]" or rest.startswith("주중"):
                    return rest
    return None


def weekly(md: str) -> dict:
    lines = md.split("\n")
    title_line = next(ln for ln in lines if ln.startswith("# "))
    m = re.search(r"(\d{4}-\d{2}-\d{2}) \((\S+)\)", title_line)
    date, wd = m.group(1), m.group(2)
    year = int(date[:4])
    sections = split_sections(lines, 2)
    head = sections[0][1]

    def find(prefix: str) -> tuple[str, list[str]]:
        for t, b in sections[1:]:
            if t.startswith(prefix):
                return t, b
        raise KeyError(prefix)

    summary = first_quote_after([unescape(x) for x in head], "☀️ 이번 주 미장 한 줄")
    ind_t, ind_lines = find("📊 마감 지표")
    ind_blocks = parse_blocks(ind_lines)
    notes = next((clean(unescape(ln).split("[!warning] 수치 기준 안내", 1)[1]) for ln in ind_lines if "[!warning]" in unescape(ln)), None)
    therm = parse_thermometer(next(ln for ln in ind_lines if ln.startswith("🧭 체온계")))

    rg_t, rg_lines = find("🌡️ 장세 온도계")
    transition = week_gate_note(rg_lines)
    body_line = next(ln for ln in rg_lines if ln.startswith("**①"))
    items = parse_regime_items(clean(body_line))
    action_line = next((clean(ln) for ln in rg_lines if ln.startswith(("→ **행동**", "→ **오늘 행동 코드**"))), None)
    action, action_code = None, None
    if action_line and action_line.startswith("→ **오늘 행동 코드**"):
        # 12/26부터 주간 마감도: → **오늘 행동 코드** `NORMAL` — 설명
        rest = action_line.replace("→ **오늘 행동 코드**", "").strip()
        mc = re.match(r"^`([A-Z_]+)`\s*—?\s*(.*)$", rest)
        action, action_code = (mc.group(2).strip() or None, mc.group(1)) if mc else (rest, None)
    elif action_line:
        action = action_line.replace("→ **행동**", "").strip()
    rg_blocks = parse_blocks(rg_lines)
    hist_tbl = next(b for b in rg_blocks if b["type"] == "table")
    history = []
    for r in hist_tbl["rows"]:
        history.append({"date": r[0], "score": r[1], "ma200": r[2], "signal": SIGNALS.get(r[3].strip(), None),
                        "hy_oas": r[4], "vix": r[5], "spy_from_high": r[6], "qqq": r[7]})
    hist_note = next((clean(ln.lstrip("> ")) for ln in rg_lines if ln.startswith("> 주중 변화")), None)
    texts = [b["text"] for b in rg_blocks if b["type"] == "text"]
    commentary = [t for t in texts if not t.startswith(("**①", "→", "**📋", "[!", "주중 변화", "![["))]
    gate = next((it for it in items if it["no"] == 2), None)
    regime = {"as_of": None, "items": items,
              "gate": {"signal": gate["signal"], "label": gate["label"]} if gate else None,
              "action": action,
              **({"action_code": action_code} if action_code else {}),
              "notes": [], "transition": transition, "history": history,
              "history_note": hist_note, "commentary": commentary}

    def blocks_of(prefix: str) -> tuple[str, list[dict]]:
        t, ls = find(prefix)
        return t, parse_blocks(ls)

    fr_t, fr_blocks = blocks_of("🇺🇸 금요일 미장 리뷰")
    snap_t, snap_blocks = blocks_of("📊 주간 시장 스냅샷")
    sec_t, sec_blocks = blocks_of("🏭 섹터별 주간 성과")
    wl_t, wl_blocks = blocks_of("⭐ 관심종목 주간 성과")
    sch_t, sch_lines = find("📅 다음 주")
    sch_blocks = parse_blocks(sch_lines)
    sch_tbl = next(b for b in sch_blocks if b["type"] == "table")
    events = []
    for r in sch_tbl["rows"]:
        day = plain(r[0])
        mday = re.search(r"\((\d+)/(\d+)\)", day)
        when = plain(r[1])
        mw = re.match(r"^(?:(\d+)/(\d+) )?([\d:]+)(~)?", when)
        d = None
        t = None
        if mw:
            t = mw.group(3) + ("~" if mw.group(4) else "")
            if mw.group(1):
                d = f"{year}-{int(mw.group(1)):02d}-{int(mw.group(2)):02d}"
        if d is None and mday:
            d = f"{year}-{int(mday.group(1)):02d}-{int(mday.group(2)):02d}"
        events.append({"date": d, "time": t, "when": f"{day} {when}", "title": r[2],
                       "expected": None, "importance": importance(r[3])})
    sch_note = next((clean(ln.lstrip("> ")) for ln in sch_lines if ln.startswith("> 참고")), None)
    _, scen_lines = find("🔫")
    scen_items = [it for b in parse_blocks(scen_lines) if b["type"] == "ordered" for it in b["items"]]
    _, pb_lines = find("🎯 눌림 매수")
    _, news_lines = find("📰")
    _, out_lines = find("💡 다음 주 관점")

    def tbl(blocks: list[dict]) -> dict | None:
        return next((b for b in blocks if b["type"] == "table"), None)

    def bullets(blocks: list[dict]) -> list[str]:
        return [it for b in blocks if b["type"] == "bullets" for it in b["items"]]

    source = next((clean(ln.strip("*")) for ln in lines if ln.startswith("*출처")), None)
    return {
        "schema_version": SCHEMA_VERSION,
        "type": "weekly",
        "date": date,
        "weekday": wd,
        "meta": {"title": clean(title_line[2:]), "sources": [source] if source else [],
                 "collection_failures": [], "data_notes": notes},
        "summary": summary,
        "indicators_title": ind_t,
        "indicators": parse_indicator_table(tbl(ind_blocks)),
        "thermometer": therm,
        "regime": regime,
        "friday_review": {"title": fr_t, "items": bullets(fr_blocks)},
        "weekly_snapshot": {"title": snap_t, "table": tbl(snap_blocks)},
        "sectors": {"title": sec_t, "table": tbl(sec_blocks), "notes": bullets(sec_blocks)},
        "watchlist": {"title": wl_t, "table": tbl(wl_blocks)},
        "schedule": {"note": sch_note, "events": events, "notes": []},
        "scenarios": parse_scenarios(scen_items),
        "pullback_candidates": parse_pullback(pb_lines),
        "news": parse_news(news_lines),
        "outlook": parse_points([it for b in parse_blocks(out_lines) if b["type"] == "ordered" for it in b["items"]]),
        "closing_line": closing_line(lines),
    }


def detect_kind(md: str) -> str:
    """제목 줄로 일간·주간을 가린다. 드라이브 문서 이름과 같은 규칙이다."""
    title = next((ln for ln in md.split("\n") if ln.startswith("# ")), "")
    if "주간 마감" in title:
        return "weekly"
    if "미장 전 보고서" in title:
        return "night"
    if "브리핑" in title:
        return "daily"
    raise ValueError(f"브리핑 제목을 찾지 못했습니다: {title[:60]!r}")


def convert(md: str, kind: str = "auto") -> dict:
    """구글 드라이브에서 마크다운으로 내보낸 브리핑 문서를 JSON으로 바꾼다."""
    md = md.lstrip("\ufeff").replace("\r\n", "\n")
    if kind == "auto":
        kind = detect_kind(md)
    if kind == "night":
        from night_to_json import night  # 서로 부르는 모듈이라 여기서 부른다
        return night(md)
    return daily(md) if kind == "daily" else weekly(md)


def main() -> None:
    kind, src, dst = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(src, encoding="utf-8") as f:
        md = f.read()
    data = convert(md, kind)
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
