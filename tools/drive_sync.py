#!/usr/bin/env python3
"""구글 드라이브 브리핑 폴더에서 새 판을 골라 받아 publish.py 로 올린다 (GitHub Actions 용).

규칙
- 문서 이름 "주식 브리핑-YYYY-MM-DD"(일간), "미장 주간 마감-YYYY-MM-DD"(주간),
  "미장 전 보고서-YYYY-MM-DD"(평일 밤)만 본다.
- 같은 날짜 문서가 여럿이면 고친 시각(modifiedTime)이 가장 늦은 것 하나.
- data/sources.json 에 적힌 그 날짜의 drive_modified 보다 늦게 고친 문서만 다시 올린다
  (처음 보는 날짜는 올린다). 최근 LOOKBACK_DAYS 일 안에 고친 문서만 본다.
- 문서는 하나씩 올린다. 하나가 변환에 실패해도 나머지는 올리고, 실패한 이름은
  failed 로 내보내 워크플로가 마지막에 실패로 끝나게 한다(깃허브가 메일로 알린다).

필요한 환경 변수 (리포 비밀값)
- GOOGLE_SA_KEY: 구글 서비스 계정 키 JSON 전체
- DRIVE_FOLDER_ID: 브리핑 폴더 id (공개 리포라 파일에 적지 않는다)

추가 패키지 없이 표준 라이브러리 + openssl 명령만 쓴다(서명용).
끝나면 GITHUB_OUTPUT 에 changed=true|false, failed=이름들 을 적는다.
"""
from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
LOOKBACK_DAYS = 10
NAME_RE = re.compile(r"^(주식 브리핑|미장 주간 마감|미장 전 보고서)-(\d{4}-\d{2}-\d{2})$")
FOLDERS = {"주식 브리핑": "briefing", "미장 주간 마감": "weekly", "미장 전 보고서": "night"}
DOC_MIME = "application/vnd.google-apps.document"
SCOPE = "https://www.googleapis.com/auth/drive.readonly"


# ---- 규칙 (테스트 대상, 네트워크 없음) ----

def key_of(name: str) -> str | None:
    """문서 이름 → sources.json 키 (briefing/날짜, weekly/날짜, night/날짜). 모르는 이름은 None."""
    m = NAME_RE.match(name.strip())
    if not m:
        return None
    return f"{FOLDERS[m.group(1)]}/{m.group(2)}"


def pick(files: list[dict], sources: dict) -> list[dict]:
    """날짜마다 가장 늦게 고친 문서 하나, 그중 이미 올린 판보다 늦게 고친 것만."""
    best: dict[str, dict] = {}
    for f in files:
        k = key_of(f.get("name", ""))
        if not k:
            continue
        if k not in best or f.get("modifiedTime", "") > best[k].get("modifiedTime", ""):
            best[k] = f
    out = []
    for k in sorted(best):
        f = best[k]
        done = (sources.get(k) or {}).get("drive_modified", "")
        if not done or iso(f["modifiedTime"]) > iso(done):
            out.append({**f, "key": k})
    return out


def iso(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


# ---- 구글 드라이브 ----

def b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def access_token(sa: dict) -> str:
    now = int(time.time())
    head = b64(json.dumps({"alg": "RS256", "typ": "JWT"}).encode())
    body = b64(json.dumps({"iss": sa["client_email"], "scope": SCOPE, "aud": sa["token_uri"],
                           "iat": now, "exp": now + 3600}).encode())
    with tempfile.NamedTemporaryFile("w", suffix=".pem", delete=False) as k:
        k.write(sa["private_key"])
        key_path = k.name
    try:
        sig = subprocess.run(["openssl", "dgst", "-sha256", "-sign", key_path],
                             input=f"{head}.{body}".encode(), capture_output=True, check=True).stdout
    finally:
        os.unlink(key_path)
    data = urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                                   "assertion": f"{head}.{body}.{b64(sig)}"}).encode()
    with urllib.request.urlopen(urllib.request.Request(sa["token_uri"], data=data), timeout=30) as r:
        return json.load(r)["access_token"]


def get(url: str, token: str) -> bytes:
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def list_docs(folder: str, token: str) -> list[dict]:
    since = (datetime.now(timezone.utc) - timedelta(days=LOOKBACK_DAYS)).strftime("%Y-%m-%dT%H:%M:%S")
    q = f"'{folder}' in parents and trashed = false and mimeType = '{DOC_MIME}' and modifiedTime > '{since}'"
    files, page = [], None
    while True:
        params = {"q": q, "fields": "nextPageToken,files(id,name,createdTime,modifiedTime)", "pageSize": "100",
                  "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}
        if page:
            params["pageToken"] = page
        res = json.loads(get("https://www.googleapis.com/drive/v3/files?" + urllib.parse.urlencode(params), token))
        files += res.get("files", [])
        page = res.get("nextPageToken")
        if not page:
            return files


def export_md(file_id: str, token: str) -> str:
    url = f"https://www.googleapis.com/drive/v3/files/{file_id}/export?mimeType=text%2Fmarkdown"
    return get(url, token).decode("utf-8")


# ---- 실행 ----

def set_output(changed: bool, failed: list[str] | None = None) -> None:
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write(f"changed={'true' if changed else 'false'}\n")
            f.write(f"failed={', '.join(failed or [])}\n")


def publish_all(items: list[tuple[str, list[str]]], run=subprocess.run) -> tuple[int, list[str]]:
    """[(이름, publish.py 인자)] 를 하나씩 올린다. (올린 수, 실패한 이름)"""
    ok, failed = 0, []
    for key, args in items:
        r = run([sys.executable, os.path.join(HERE, "publish.py"), *args])
        if r.returncode == 0:
            ok += 1
        else:
            failed.append(key)
            print(f"✗ {key}: 올리지 못함 (나머지는 계속)")
    return ok, failed


def main() -> None:
    key_json, folder = os.environ.get("GOOGLE_SA_KEY", ""), os.environ.get("DRIVE_FOLDER_ID", "")
    if not key_json or not folder:
        print("· GOOGLE_SA_KEY 또는 DRIVE_FOLDER_ID 비밀값이 없어 건너뜀")
        set_output(False)
        return
    token = access_token(json.loads(key_json))
    files = list_docs(folder.strip(), token)
    try:
        with open(os.path.join(ROOT, "data", "sources.json"), encoding="utf-8") as f:
            sources = json.load(f)
    except FileNotFoundError:
        sources = {}
    todo = pick(files, sources)
    print(f"· 최근 {LOOKBACK_DAYS}일 문서 {len(files)}개 중 올릴 것 {len(todo)}개")
    if not todo:
        set_output(False)
        return
    tmp = tempfile.mkdtemp(prefix="briefing-")
    items = []
    for f in todo:
        path = os.path.join(tmp, f"{f['name']}.md")
        with open(path, "w", encoding="utf-8") as out:
            out.write(export_md(f["id"], token))
        print(f"· {f['key']}: 고친 시각 {f['modifiedTime']}")
        items.append((f["key"], [path, "--created", f["createdTime"], "--modified", f["modifiedTime"]]))
    ok, failed = publish_all(items)
    set_output(ok > 0, failed)


if __name__ == "__main__":
    main()
