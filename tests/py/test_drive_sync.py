"""drive_sync: 드라이브 문서 중 무엇을 올릴지 고르는 규칙 (가짜 목록, 네트워크 없음)."""
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import drive_sync  # noqa: E402


def doc(name, modified, i="x"):
    return {"id": i, "name": name, "createdTime": modified, "modifiedTime": modified}


class Pick(unittest.TestCase):
    def test_names(self):
        self.assertEqual(drive_sync.key_of("주식 브리핑-2026-12-15"), "briefing/2026-12-15")
        self.assertEqual(drive_sync.key_of("미장 주간 마감-2026-12-12"), "weekly/2026-12-12")
        self.assertIsNone(drive_sync.key_of("주식 브리핑-2026-12-15 사본"))
        self.assertIsNone(drive_sync.key_of("메모"))

    def test_new_date_is_uploaded(self):
        out = drive_sync.pick([doc("주식 브리핑-2026-12-16", "2026-12-16T00:10:00Z")], {})
        self.assertEqual([x["key"] for x in out], ["briefing/2026-12-16"])

    def test_latest_of_same_date(self):
        files = [doc("주식 브리핑-2026-12-16", "2026-12-16T00:10:00Z", "a"),
                 doc("주식 브리핑-2026-12-16", "2026-12-16T05:00:00Z", "b"),
                 doc("주식 브리핑-2026-12-16", "2026-12-16T01:00:00Z", "c")]
        self.assertEqual([x["id"] for x in drive_sync.pick(files, {})], ["b"])

    def test_only_if_edited_after_published(self):
        src = {"briefing/2026-12-15": {"drive_modified": "2026-12-15T00:14:07.881Z"}}
        same = [doc("주식 브리핑-2026-12-15", "2026-12-15T00:14:07.881Z")]
        self.assertEqual(drive_sync.pick(same, src), [])
        later = [doc("주식 브리핑-2026-12-15", "2026-12-15T09:00:00.000Z")]
        self.assertEqual(len(drive_sync.pick(later, src)), 1)
        # 자릿수가 달라도 시각으로 비교
        older = [doc("주식 브리핑-2026-12-15", "2026-12-15T00:14:07Z")]
        self.assertEqual(drive_sync.pick(older, src), [])

    def test_no_secrets_skips(self):
        env = {k: os.environ.pop(k) for k in ("GOOGLE_SA_KEY", "DRIVE_FOLDER_ID") if k in os.environ}
        try:
            drive_sync.main()  # 예외 없이 건너뜀
        finally:
            os.environ.update(env)


if __name__ == "__main__":
    unittest.main()
