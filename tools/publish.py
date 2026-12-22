#!/usr/bin/env python3
"""드라이브에서 받은 브리핑 마크다운을 앱 데이터로 올린다.

하는 일: 제목으로 일간·주간·밤(미장 전 보고서) 구분 → JSON 변환 → 스키마 검사 →
data/briefing(또는 weekly·night)/날짜.json 저장 → data/index.json 다시 만들기. 변환이나 검사에서 하나라도
틀리면 아무 파일도 쓰지 않고 종료 코드 1로 끝난다.

사용: python3 tools/publish.py <md 파일> [--created ISO] [--modified ISO] [<md 파일> ...]

--created / --modified 는 바로 앞 파일의 드라이브 문서 만든 시각·고친 시각(RFC 3339).
주면 data/sources.json 에 날짜별로 적어 둔다(문서 id 는 공개 리포라 적지 않는다).
같은 날짜 문서를 여러 개 주면 고친 시각(없으면 만든 시각)이 가장 늦은 것,
시각이 없으면 뒤에 준 것 하나만 쓴다.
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


FOLDERS = {"daily": "briefing", "weekly": "weekly", "night": "night"}


def target_path(data: dict, data_dir: str) -> str:
    return os.path.join(data_dir, FOLDERS[data["type"]], f"{data['date']}.json")


def schema_errors(data: dict) -> list[str]:
    try:
        import validate
    except ImportError:  # jsonschema 가 없는 환경
        return []
    v = validate.validators()[data["type"]]
    return [f"{'/'.join(map(str, e.path)) or '(최상위)'}: {e.message[:160]}"
            for e in v.iter_errors(data)]


def parse_args(argv: list[str]) -> list[dict]:
    """파일과 그 뒤 --created/--modified 를 묶는다."""
    items: list[dict] = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ("--created", "--modified"):
            if not items or i + 1 >= len(argv):
                raise SystemExit(f"✗ {a} 는 파일 뒤에 시각과 함께 써요")
            items[-1][a[2:]] = argv[i + 1]
            i += 2
            continue
        items.append({"path": a})
        i += 1
    return items


def stamp(item: dict) -> str:
    return item.get("modified") or item.get("created") or ""


def pick_latest(results: list[tuple[str, dict, dict]]) -> list[tuple[str, dict, dict]]:
    """같은 날짜(같은 저장 경로)는 가장 늦게 고친 문서 하나만 남긴다."""
    best: dict[str, tuple[int, tuple[str, dict, dict]]] = {}
    for order, r in enumerate(results):
        path = r[0]
        if path in best:
            prev_order, prev = best[path]
            keep_new = (stamp(r[2]), order) >= (stamp(prev[2]), prev_order)
            loser = prev if keep_new else r
            print(f"· 같은 날짜 문서가 둘이라 {os.path.basename((r if keep_new else prev)[2]['path'])} 을 쓰고 "
                  f"{os.path.basename(loser[2]['path'])} 은 건너뜀")
            if not keep_new:
                continue
        best[path] = (order, r)
    return [r for _, r in sorted(best.values(), key=lambda x: x[0])]


def build(md_paths: list, data_dir: str) -> list[tuple[str, dict]]:
    return [(p, d) for p, d, _ in build_items([x if isinstance(x, dict) else {"path": x} for x in md_paths], data_dir)]


def build_items(items: list[dict], data_dir: str) -> list[tuple[str, dict, dict]]:
    out = []
    for item in items:
        src = item["path"]
        with open(src, encoding="utf-8") as f:
            md = f.read()
        try:
            data = md_to_json.convert(md)
        except Exception as e:  # 문서 모양이 바뀐 경우
            raise SystemExit(f"✗ {src}: 변환 실패 ({type(e).__name__}: {e})")
        errs = schema_errors(data)
        if errs:
            raise SystemExit(f"✗ {src}: 스키마 오류 {len(errs)}건\n  " + "\n  ".join(errs[:10]))
        out.append((target_path(data, data_dir), data, item))
    return pick_latest(out)


def record_sources(results: list[tuple[str, dict, dict]], data_dir: str) -> None:
    path = os.path.join(data_dir, "sources.json")
    try:
        with open(path, encoding="utf-8") as f:
            src = json.load(f)
    except FileNotFoundError:
        src = {}
    changed = False
    for _, data, item in results:
        if not (item.get("created") or item.get("modified")):
            continue
        key = f"{FOLDERS[data['type']]}/{data['date']}"
        src[key] = {k: v for k, v in (("drive_created", item.get("created")), ("drive_modified", item.get("modified"))) if v}
        changed = True
    if changed:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(dict(sorted(src.items())), f, ensure_ascii=False, indent=2)
            f.write("\n")


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    data_dir = os.path.join(ROOT, "data")
    results = build_items(parse_args(sys.argv[1:]), data_dir)
    for path, data, _ in results:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"✓ {os.path.relpath(path, ROOT)} ({data['type']}, {data['date']})")
    record_sources(results, data_dir)
    sys.argv = [sys.argv[0], data_dir]
    build_index.main()
    print("✓ data/index.json 갱신")


if __name__ == "__main__":
    main()
