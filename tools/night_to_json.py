"""'미장 전 보고서' 마크다운(평일 밤 23:10 KST) → night JSON.

md_to_json.convert() 가 제목을 보고 부른다. 값은 문서 그대로 싣고,
프리마켓 등락률 다시 계산과 표시는 앱(js/night.js)이 한다.
"""
from __future__ import annotations

import datetime
import re

from md_to_json import SCHEMA_VERSION, clean, num, parse_blocks, plain, split_sections

WEEKDAYS = "월화수목금토일"
TICKER = re.compile(r"^[A-Z][A-Z0-9.\-]{0,9}$")


def pct(s: str) -> float | None:
    """'-6.44%' → -6.44. 숫자가 아니면 None."""
    m = re.search(r"([+\-−]?)\s*(\d+(?:\.\d+)?)\s*%", s or "")
    if not m:
        return None
    v = float(m.group(2))
    return -v if v and m.group(1) in ("-", "−") else v


def tidy(s: str) -> str:
    """공개 리포라 문서가 부르는 이름은 뺀다."""
    return re.sub(r"\s*비오님\s*,?\s*", " ", s).strip()


def is_footnote(s: str) -> bool:
    return bool(re.match(r"^\*[^*].*\*$", s, re.S))


def night_blocks(lines: list[str]) -> tuple[list[dict], list[str]]:
    """블록으로 읽고, 표 마지막 줄이나 문단에 *…* 로 붙은 각주는 따로 모은다."""
    out, notes = [], []
    for b in parse_blocks(lines):
        if b["type"] == "table":
            rows = []
            for r in b["rows"]:
                if r and is_footnote(r[0]) and not any(c.strip() for c in r[1:]):
                    notes.append(tidy(r[0].strip("* ")))
                else:
                    rows.append([tidy(c) for c in r])
            out.append({**b, "rows": rows})
        elif b["type"] == "text":
            t = tidy(b["text"])
            if is_footnote(t):
                notes.append(t.strip("* "))
            elif t:
                out.append({**b, "text": t})
        else:
            out.append({**b, "items": [tidy(x) for x in b["items"]]})
    return out, notes


def texts(blocks: list[dict]) -> list[str]:
    out: list[str] = []
    for b in blocks:
        if b["type"] == "text":
            out.append(b["text"])
        elif b["type"] != "table":
            out += b["items"]
    return out


def with_notes(blocks: list[dict], notes: list[str]) -> list[dict]:
    return blocks + [{"type": "text", "text": "*(" + n.removeprefix("(").removesuffix(")") + ")*"} for n in notes]


def find_col(columns: list[str], *names: str) -> int | None:
    """열 이름으로 자리를 찾는다 (열이 늘거나 자리가 바뀌어도 밀리지 않게)."""
    cols = [plain(c) for c in columns]
    return next((cols.index(n) for n in names if n in cols), None)


def find_table(blocks: list[dict], *need: str) -> dict | None:
    return next((b for b in blocks if b["type"] == "table"
                 and all(find_col(b["columns"], n) is not None for n in need)), None)


def ticker_rows(tbl: dict | None, columns: dict[str, tuple[str, ...]]) -> list[dict]:
    """종목 표 → [{ticker, 칸 이름: 글자}]. 없는 열은 빈 글자."""
    if not tbl:
        return []
    at = {k: find_col(tbl["columns"], *names) for k, names in columns.items()}
    it = find_col(tbl["columns"], "종목")
    out = []
    for r in tbl["rows"]:
        tk = plain(r[it]) if it < len(r) else ""
        if TICKER.match(tk):
            out.append({"ticker": tk, **{k: (r[i] if i is not None and i < len(r) else "") for k, i in at.items()}})
    return out


def parse_futures(items: list[str]) -> tuple[list[dict], list[str]]:
    """'S&P선물 7,411.00 (+0.53%) · … · VIX 17.44 (+0.29%)' 줄 → 지표. 나머지 줄은 그대로."""
    found, rest = [], []
    for it in items:
        hits = re.findall(r"([^·()]+?)\s+([\d,]+(?:\.\d+)?)\s*\(([+\-−]?[\d.]+%)\)", plain(it))
        if found or len(hits) < 2 or "선물" not in it:
            rest.append(it)
            continue
        for name, price, chg in hits:
            v = pct(chg)
            found.append({"name": name.strip(), "price": price, "change": chg.replace("-", "−"),
                          "dir": "up" if v > 0 else "down" if v < 0 else "flat"})
    return found, rest


def night(md: str) -> dict:
    lines = md.split("\n")
    title = next(ln for ln in lines if ln.startswith("# "))
    m = re.search(r"\d{4}-\d{2}-\d{2}", title)
    if not m:
        raise ValueError("미장 전 보고서 제목에 날짜가 없음")
    date = m.group(0)
    sections = split_sections(lines, 2)

    def find(word: str) -> tuple[list[dict], list[str]]:
        return next((night_blocks(b) for t, b in sections[1:] if word in t), ([], []))

    action: dict = {"code": None, "text": None, "notes": []}
    for it in texts(find("행동 코드")[0]):
        mc = re.match(r"^\*\*최종 행동:?\*\*:?\s*`?([A-Z_]+)`?\s*(?:—\s*(.*))?$", it, re.S)
        if mc and not action["code"]:
            action["code"], action["text"] = mc.group(1), (mc.group(2) or "").strip() or None
        else:
            action["notes"].append(it)

    pre, pre_foot = find("프리마켓")
    futures, pre_notes = parse_futures(texts(pre))
    premarket = [{"ticker": r["ticker"], "price": num(plain(r["price"])), "change_pct": pct(r["change"]),
                  "time": plain(r["time"]) or None}
                 for r in ticker_rows(find_table(pre, "종목", "전일 종가 대비"), {
                     "price": ("확장시간 최종", "프리마켓", "가격"), "change": ("전일 종가 대비",), "time": ("시각",)})]

    lev, lev_foot = find("레벨 보드")
    levels = [{"ticker": r["ticker"], **{k: num(plain(r[k])) for k in ("price", "val", "vah", "atr", "stop")},
               "gap_pct": pct(r["gap"]), "verdict": r["verdict"] or None,
               "valuation": r["valuation"] if r["valuation"] not in ("", "—", "-") else None}
              for r in ticker_rows(find_table(lev, "종목", "VAL"), {
                  "price": ("프리마켓", "현재가"), "val": ("VAL",), "gap": ("프리마켓 vs VAL",), "vah": ("VAH",),
                  "atr": ("ATR14", "ATR"), "stop": ("손절선",), "verdict": ("판정",), "valuation": ("밸류",)})]

    strat, _ = find("오늘의 전략")
    plans, top, strat_notes = [], None, []
    for b in strat:
        if b["type"] == "table" and b["columns"][0].startswith("IF") and not plans:
            plans = [dict(zip(("if", "then", "basis", "invalid"), [*r, "", "", ""])) for r in b["rows"]]
    for x in texts(strat):
        mt = re.match(r"^\*\*오늘의 1순위 행동:?\*\*:?\s*(.+)$", x, re.S)
        if mt and not top:
            top = mt.group(1).strip()
        else:
            strat_notes.append(x)

    if not (levels or plans or premarket):
        raise ValueError("미장 전 보고서에서 프리마켓·레벨 보드·전략을 하나도 읽지 못함")

    as_of = next((tidy(clean(ln.lstrip("> "))) for ln in sections[0][1] if "기준:" in ln), None)
    return {
        "schema_version": SCHEMA_VERSION,
        "type": "night",
        "date": date,
        "weekday": WEEKDAYS[datetime.date.fromisoformat(date).weekday()],
        "meta": {"title": tidy(clean(title[2:])), "as_of": as_of},
        "action": action,
        "top": top,
        "futures": futures,
        "premarket": {"rows": premarket, "notes": pre_notes + pre_foot},
        "levels": {"rows": levels, "notes": texts(lev) + lev_foot},
        "strategy": {"rows": plans, "notes": strat_notes},
        "scenarios": texts(find("시나리오")[0]),
        "risks": texts(find("리스크")[0]),
        "schedule": with_notes(*find("오늘 밤 일정")),
        "korea": with_notes(*find("국장 마감")),
        "report": with_notes(*find("데일리리포트")),
        "pullback": with_notes(*find("눌림 후보")),
        "closing": " ".join(texts(find("한 줄")[0])) or None,
    }
