#!/usr/bin/env python3
"""지난 브리핑 보관본(9~11월 md) → 신호 채점에 필요한 숫자만 모은 data/signal-archive.json.

보관본 전체를 공개 리포에 올리지 않으려고, 날짜마다 다음만 남긴다.
- 종목표: 티커·가격·판정 종류(action_type)
- 눌림 표: 티커·가격·매수 가능 여부(판정이 ✅ 이거나 "매수 가능")
- 위험 게이트: 신호 색과 이름
문장(행동 계획·비중·뉴스)은 하나도 넣지 않는다.

사용: python3 tools/archive_signals.py <md 폴더 또는 파일...> [--out data/signal-archive.json]
같은 날짜가 여럿이면 뒤에 준 파일을 쓴다. 아침 브리핑("# 📈 주식 브리핑")만 읽고
미장 프리뷰·주간 요약은 건너뛴다. 종목표가 없는 날(9/21까지)도 건너뛴다.
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import md_to_json as m  # noqa: E402

TICKER = re.compile(r"^[A-Z][A-Z0-9.\-]{0,9}$")
BUY = re.compile(r"매수\s*가능")


def is_buy(verdict: str) -> bool:
    """눌림 표 판정이 '지금 살 수 있음'인지. 표현이 날마다 달라 ✅ 로 시작하는 것도 받는다."""
    v = m.plain(verdict)
    return v.startswith("✅") or bool(BUY.search(v) and "아님" not in v and "불가" not in v)


def tables(lines: list[str]) -> list[dict]:
    out, i = [], 0
    while i < len(lines):
        if m.is_table_line(lines[i]):
            rows = []
            while i < len(lines) and m.is_table_line(lines[i]):
                rows.append(lines[i])
                i += 1
            if len(rows) >= 3:
                out.append(m.parse_table(rows))
        else:
            i += 1
    return out


def gate_of(md: str) -> dict | None:
    """'**② 위험 게이트** 🟢 통과 (…)' 줄에서 색과 이름만."""
    g = re.search(r"②\s*위험 게이트\**\s*(🔴|🟡|🟢)\s*([^\s(（·—]+)", m.unescape(md))
    return {"signal": m.SIGNALS[g.group(1)], "label": g.group(2).strip("*")} if g else None


def extract(md: str) -> dict | None:
    md = md.lstrip("\ufeff").replace("\r\n", "\n")
    h1 = re.search(r"^# .*주식 브리핑.*?(\d{4}-\d{2}-\d{2})", m.unescape(md), re.M)
    if not h1:
        return None
    master, pull = [], []
    for t in tables(md.split("\n")):
        cols = [m.plain(c) for c in t["columns"]]
        if not cols or cols[0] != "종목":
            continue
        if "액션 플랜" in cols and not master:
            for r in t["rows"]:
                row = m.master_row(r) if len(r) >= 5 else None
                if row and TICKER.match(row["ticker"]) and isinstance(row["price"], float):
                    master.append({"ticker": row["ticker"], "price": row["price"], "action_type": row["action_type"]})
        elif len(cols) > 3 and cols[1] == "현재가" and cols[-1] == "판정" and any("VAL" in c or "평균 코스트" in c for c in cols) and not pull:
            for r in t["rows"]:
                tk, price = m.plain(r[0]), m.num(m.plain(r[1]))
                if TICKER.match(tk) and price:
                    pull.append({"ticker": tk, "price": price, "buy": is_buy(r[-1])})
    if not master:
        return None
    out = {"date": h1.group(1), "master": master, "pullback": pull}
    g = gate_of(md)
    if g:
        out["gate"] = g
    return out


def main() -> None:
    args = sys.argv[1:]
    out_path = os.path.join(ROOT, "data", "signal-archive.json")
    if "--out" in args:
        i = args.index("--out")
        out_path = args[i + 1]
        del args[i:i + 2]
    if not args:
        raise SystemExit(__doc__)
    files = [f for a in args for f in (sorted(glob.glob(os.path.join(a, "*.md"))) if os.path.isdir(a) else [a])]
    days: dict[str, dict] = {}
    for f in files:
        with open(f, encoding="utf-8") as fh:
            d = extract(fh.read())
        if d is None:
            print(f"· {os.path.basename(f)}: 아침 브리핑 종목표가 없어 건너뜀")
            continue
        days[d["date"]] = d
    # 줄 수를 줄이려고 날짜마다 한 줄로 적는다
    body = ",\n".join("  " + json.dumps(days[k], ensure_ascii=False, separators=(",", ":")) for k in sorted(days))
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write('{"schema_version": 1, "days": [\n' + body + "\n]}\n")
    print(f"✓ {os.path.relpath(out_path, ROOT)}: {len(days)}일 ({min(days)}~{max(days)})")


if __name__ == "__main__":
    main()
