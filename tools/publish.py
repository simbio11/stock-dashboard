#!/usr/bin/env python3
"""드라이브에서 받은 브리핑 마크다운을 앱 데이터로 올린다.

하는 일: 제목으로 일간·주간 구분 → JSON 변환 → 스키마 검사 → data/briefing(또는
weekly)/날짜.json 저장 → data/index.json 다시 만들기. 변환이나 검사에서 하나라도
틀리면 아무 파일도 쓰지 않고 종료 코드 1로 끝난다.

사용: python3 tools/publish.py <md 파일> [<md 파일> ...]
"""
from __future__ import annotations

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import build_index  # noqa: E402
import md_to_json  # noqa: E402


def target_path(data: dict, data_dir: str) -> str:
    sub = "weekly" if data["type"] == "weekly" else "briefing"
    return os.path.join(data_dir, sub, f"{data['date']}.json")


def schema_errors(data: dict) -> list[str]:
    try:
        import validate
    except ImportError:  # jsonschema 가 없는 환경
        return []
    v = validate.validators()["weekly" if data["type"] == "weekly" else "daily"]
    return [f"{'/'.join(map(str, e.path)) or '(최상위)'}: {e.message[:160]}"
            for e in v.iter_errors(data)]


def build(md_paths: list[str], data_dir: str) -> list[tuple[str, dict]]:
    out = []
    for src in md_paths:
        with open(src, encoding="utf-8") as f:
            md = f.read()
        try:
            data = md_to_json.convert(md)
        except Exception as e:  # 문서 모양이 바뀐 경우
            raise SystemExit(f"✗ {src}: 변환 실패 ({type(e).__name__}: {e})")
        errs = schema_errors(data)
        if errs:
            raise SystemExit(f"✗ {src}: 스키마 오류 {len(errs)}건\n  " + "\n  ".join(errs[:10]))
        out.append((target_path(data, data_dir), data))
    return out


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    data_dir = os.path.join(ROOT, "data")
    results = build(sys.argv[1:], data_dir)
    for path, data in results:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"✓ {os.path.relpath(path, ROOT)} ({data['type']}, {data['date']})")
    sys.argv = [sys.argv[0], data_dir]
    build_index.main()
    print("✓ data/index.json 갱신")


if __name__ == "__main__":
    main()
