#!/usr/bin/env python3
"""data/briefing/*.json, data/weekly/*.json, data/night/*.json 을 훑어 data/index.json 을 다시 만든다.

PC 스크립트는 새 브리핑 JSON을 쓴 뒤 이 스크립트를 그대로 돌리면 된다.
브리핑에 적힌 "실적 02/23–03/01" 기간은 종목별로 모아 data/earnings.json 에 적는다.
사용: python3 tools/build_index.py [data 폴더]
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys
from datetime import date, timedelta


def plain(s: str | None) -> str:
    if not s:
        return ""
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
    s = re.sub(r"\*\*(.+?)\*\*", r"\1", s)
    s = s.replace("`", "")
    return s.strip()


def entries(data_dir: str, sub: str) -> list[dict]:
    out = []
    for path in sorted(glob.glob(os.path.join(data_dir, sub, "*.json")), reverse=True):
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        e = {
            "date": d["date"],
            "weekday": d["weekday"],
            "path": f"{sub}/{d['date']}.json",
            "summary": plain(d.get("summary"))[:120],
            "thermometer": d["thermometer"]["signal"],
        }
        gate = (d.get("regime") or {}).get("gate")
        if gate:
            e["gate"] = gate["label"]
        out.append(e)
    return out


def night_entries(data_dir: str) -> list[dict]:
    """미장 전 보고서 목록. 한 줄 요약은 1순위 행동."""
    out = []
    for path in sorted(glob.glob(os.path.join(data_dir, "night", "*.json")), reverse=True):
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        out.append({"date": d["date"], "weekday": d["weekday"], "path": f"night/{d['date']}.json",
                    "summary": plain(d.get("top"))[:120]})
    return out


EARN = re.compile(r"실적 (\d{1,2})/(\d{1,2})(?:\s*[–~\-]\s*(\d{1,2})/(\d{1,2}))?")
EARN_LOOKBACK = 30  # 최근 브리핑 몇 개에서 찾을지


def earning_window(text: str | None, base: date) -> tuple[str, str] | None:
    """'… 실적 02/23–03/01 D-63' → (시작, 끝). 해가 안 적혀 있어 브리핑 날짜 뒤로 가장 가까운 날로 본다."""
    m = EARN.search(text or "")
    if not m:
        return None
    try:
        def after(mm: str, dd: str, ref: date) -> date:
            d = date(ref.year, int(mm), int(dd))
            return d if d >= ref else date(ref.year + 1, int(mm), int(dd))
        start = after(m.group(1), m.group(2), base - timedelta(days=3))
        end = after(m.group(3), m.group(4), start) if m.group(3) else start
    except ValueError:
        return None
    return (start.isoformat(), end.isoformat()) if (end - start).days <= 21 else None


def earnings(data_dir: str) -> dict:
    """종목 → 다음 실적 예상 기간. 가장 최근에 적힌 값을 쓰고, 이미 지난 기간은 뺀다."""
    paths = sorted(glob.glob(os.path.join(data_dir, "briefing", "*.json")), reverse=True)[:EARN_LOOKBACK]
    out: dict[str, dict] = {}
    as_of = None
    for path in paths:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        as_of = as_of or d["date"]
        base = date.fromisoformat(d["date"])
        found: list[tuple[str, str]] = []
        for line in [d["master_table"].get("extra") or "", *(d.get("theme_promotion") or [])]:
            found += re.findall(r"`([A-Z][A-Z0-9.\-]{0,9})`([^`]*)", line)
        found += [(s["ticker"], s.get("earnings") or "") for t in d.get("themes") or [] for s in t.get("stocks") or []]
        for ticker, text in found:
            w = earning_window(text, base)
            if w and w[1] >= as_of and ticker not in out:
                out[ticker] = {"from": w[0], "to": w[1], "seen": d["date"]}
    return {"schema_version": 1, "as_of": as_of, "tickers": dict(sorted(out.items()))}


def main() -> None:
    data_dir = sys.argv[1] if len(sys.argv) > 1 else "data"
    daily = entries(data_dir, "briefing")
    weekly = entries(data_dir, "weekly")
    night = night_entries(data_dir)
    index = {
        "schema_version": 1,
        "latest_daily": daily[0]["date"] if daily else None,
        "latest_weekly": weekly[0]["date"] if weekly else None,
        "daily": daily,
        "weekly": weekly,
        "latest_night": night[0]["date"] if night else None,
        "night": night,
    }
    with open(os.path.join(data_dir, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=2)
        f.write("\n")
    with open(os.path.join(data_dir, "earnings.json"), "w", encoding="utf-8") as f:
        json.dump(earnings(data_dir), f, ensure_ascii=False, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
