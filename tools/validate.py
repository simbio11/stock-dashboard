#!/usr/bin/env python3
"""PC 스크립트용 검사기: data/ 아래 모든 JSON이 schema/ 에 맞는지 확인한다.

필요: pip install jsonschema
사용: python3 tools/validate.py            (전체 검사, 틀리면 종료 코드 1)
      python3 tools/validate.py 파일.json  (파일 하나만, type 값으로 일간·주간·밤 구분)
"""
from __future__ import annotations

import glob
import json
import os
import sys

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def load(path: str) -> dict:
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def validators() -> dict[str, Draft202012Validator]:
    common = load(os.path.join(ROOT, "schema", "common.schema.json"))
    registry = Registry().with_resource("common.schema.json", Resource.from_contents(common))
    out = {}
    for key, name in [("daily", "briefing"), ("weekly", "weekly"), ("night", "night"), ("index", "index")]:
        schema = load(os.path.join(ROOT, "schema", f"{name}.schema.json"))
        schema = dict(schema)
        schema.pop("$id", None)  # 상대 참조를 로컬 레지스트리로 풀기 위해
        out[key] = Draft202012Validator(schema, registry=registry)
    return out


def check(v: Draft202012Validator, path: str) -> int:
    errors = sorted(v.iter_errors(load(path)), key=lambda e: list(e.path))
    for e in errors[:10]:
        loc = "/".join(str(p) for p in e.path) or "(최상위)"
        print(f"  ✗ {os.path.relpath(path, ROOT)} · {loc}: {e.message[:160]}")
    return len(errors)


def main() -> None:
    v = validators()
    bad = 0
    if len(sys.argv) > 1:
        for path in sys.argv[1:]:
            d = load(path)
            bad += check(v["index"] if "latest_daily" in d else v[d.get("type", "daily")], path)
    else:
        for path in sorted(glob.glob(os.path.join(ROOT, "data", "briefing", "*.json"))):
            bad += check(v["daily"], path)
        for path in sorted(glob.glob(os.path.join(ROOT, "data", "weekly", "*.json"))):
            bad += check(v["weekly"], path)
        for path in sorted(glob.glob(os.path.join(ROOT, "data", "night", "*.json"))):
            bad += check(v["night"], path)
        bad += check(v["index"], os.path.join(ROOT, "data", "index.json"))
    print("통과" if bad == 0 else f"오류 {bad}건")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
