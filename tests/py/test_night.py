"""미장 전 보고서(밤) 변환과 올리기."""
import json
import os
import sys
import tempfile
import types
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import build_index  # noqa: E402
import drive_sync  # noqa: E402
import md_to_json  # noqa: E402
import night_to_json  # noqa: E402
import publish  # noqa: E402

FIX = os.path.join(ROOT, "tests", "fixtures", "drive")
D1221 = os.path.join(FIX, "미장 전 보고서-2026-12-21.md")
D1215 = os.path.join(FIX, "미장 전 보고서-2026-12-15.md")


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


class Night(unittest.TestCase):
    def test_1221(self):
        d = md_to_json.convert(read(D1221))
        self.assertEqual((d["type"], d["date"], d["weekday"]), ("night", "2026-12-21", "월"))
        self.assertEqual(publish.schema_errors(d), [])
        self.assertEqual(d["action"]["code"], "SPLIT_BUY")
        self.assertTrue(d["top"].startswith("JPM 1차 1/3 분할"))
        self.assertEqual([x["name"] for x in d["futures"]], ["S&P선물", "나스닥선물", "다우선물", "러셀선물", "VIX"])
        self.assertEqual(d["premarket"]["rows"][0], {"ticker": "MU", "price": 804.44, "change_pct": -6.44, "time": "12-21 23:10 KST"})
        self.assertEqual(len(d["levels"]["rows"]), 14)
        jpm = next(r for r in d["levels"]["rows"] if r["ticker"] == "JPM")
        self.assertEqual((jpm["price"], jpm["val"], jpm["gap_pct"], jpm["vah"], jpm["atr"], jpm["stop"]), (304.23, 304.59, -0.1, 359.22, 7.10, 295.45))
        self.assertEqual(len(d["strategy"]["rows"]), 6)
        self.assertEqual(d["strategy"]["rows"][0]["invalid"], "나스닥선물 마이너스 전환")
        self.assertEqual((len(d["scenarios"]), len(d["risks"])), (3, 4))

    def test_first_format_1215(self):
        """첫날 판: 각주가 표 마지막 줄에 있고, 행동 코드가 글머리표 없이 나온다."""
        d = md_to_json.convert(read(D1215))
        self.assertEqual(publish.schema_errors(d), [])
        self.assertEqual(d["action"]["code"], "SPLIT_BUY")
        self.assertEqual([len(d["premarket"]["rows"]), len(d["levels"]["rows"])], [5, 14])
        self.assertIn("프리마켓은 유동성이 얇아", " ".join(d["premarket"]["notes"]))
        with open(os.path.join(ROOT, "tests", "fixtures", "data", "night", "2026-12-15.json"), encoding="utf-8") as f:
            self.assertEqual(d, json.load(f))

    def test_name_is_dropped(self):
        self.assertEqual(night_to_json.tidy("근거는 이거예요. 비오님, 오늘은 천천히 가요"), "근거는 이거예요. 오늘은 천천히 가요")

    def test_column_order_and_missing_section(self):
        md = ("# 🌙 미장 전 보고서 — 2026-12-22(화)\n\n## 🧮 레벨 보드\n\n"
              "| 종목 | 판정 | VAL | 새 열 | 프리마켓 |\n| :-- | :-- | --: | :-- | --: |\n| **NVDA** | ✅ VAL 지지 | 155.79 | x | 156.10 |\n")
        d = md_to_json.convert(md)
        self.assertEqual(publish.schema_errors(d), [])
        r = d["levels"]["rows"][0]
        self.assertEqual((r["price"], r["val"], r["verdict"], r["stop"]), (156.10, 155.79, "✅ VAL 지지", None))
        self.assertIsNone(d["top"])

    def test_empty_doc_fails(self):
        with self.assertRaises(ValueError):
            md_to_json.convert("# 🌙 미장 전 보고서 — 2026-12-22(화)\n\n(준비 중)\n")


class Upload(unittest.TestCase):
    def test_name(self):
        self.assertEqual(drive_sync.key_of("미장 전 보고서-2026-12-21"), "night/2026-12-21")
        self.assertIsNone(drive_sync.key_of("미장 전 보고서-2026-12-21 (1)"))

    def test_one_bad_doc_does_not_block_others(self):
        calls = []

        def run(cmd):
            calls.append(cmd[2])
            return types.SimpleNamespace(returncode=1 if "bad" in cmd[2] else 0)
        ok, failed = drive_sync.publish_all([("night/2026-12-21", ["bad.md"]), ("briefing/2026-12-22", ["good.md"])], run=run)
        self.assertEqual((ok, failed, calls), (1, ["night/2026-12-21"], ["bad.md", "good.md"]))

    def test_index_lists_night(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.makedirs(os.path.join(tmp, "night"))
            d = md_to_json.convert(read(D1221))
            path = publish.target_path(d, tmp)
            self.assertEqual(path, os.path.join(tmp, "night", "2026-12-21.json"))
            with open(path, "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False)
            e = build_index.night_entries(tmp)
        self.assertEqual((e[0]["date"], e[0]["path"]), ("2026-12-21", "night/2026-12-21.json"))
        self.assertTrue(e[0]["summary"].startswith("JPM 1차"))


if __name__ == "__main__":
    unittest.main()
