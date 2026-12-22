#!/usr/bin/env python3
"""data/briefing/*.json, data/weekly/*.json, data/night/*.json 을 훑어 data/index.json 을 다시 만든다.

PC 스크립트는 새 브리핑 JSON을 쓴 뒤 이 스크립트를 그대로 돌리면 된다.
사용: python3 tools/build_index.py [data 폴더]
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys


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


if __name__ == "__main__":
    main()
