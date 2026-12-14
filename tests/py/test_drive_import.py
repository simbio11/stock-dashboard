"""드라이브 브리핑 문서(마크다운 내보내기) → JSON 변환 시험.

실행: python3 -m unittest discover -s tests/py -v
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import md_to_json  # noqa: E402
import publish  # noqa: E402

FIX = os.path.join(ROOT, "tests", "fixtures", "drive")
DAILY = os.path.join(FIX, "주식 브리핑-2026-12-11.md")
DAILY_1214 = os.path.join(FIX, "주식 브리핑-2026-12-14.md")
WEEKLY = os.path.join(FIX, "미장 주간 마감-2026-12-12.md")


def read(path: str) -> str:
    with open(path, encoding="utf-8") as f:
        return f.read()


class DetectKind(unittest.TestCase):
    def test_titles(self):
        self.assertEqual(md_to_json.detect_kind(read(DAILY)), "daily")
        self.assertEqual(md_to_json.detect_kind(read(WEEKLY)), "weekly")

    def test_unknown_title(self):
        with self.assertRaises(ValueError):
            md_to_json.detect_kind("# 장보기 목록\n")


class DailyFromDrive(unittest.TestCase):
    def test_same_as_published_json(self):
        with open(os.path.join(ROOT, "data", "briefing", "2026-12-11.json"), encoding="utf-8") as f:
            expected = json.load(f)
        self.assertEqual(md_to_json.convert(read(DAILY)), expected)

    def test_bom_and_crlf(self):
        md = "﻿" + read(DAILY).replace("\n", "\r\n")
        self.assertEqual(md_to_json.convert(md), md_to_json.convert(read(DAILY)))

    def test_no_leftover_escapes(self):
        text = json.dumps(md_to_json.convert(read(DAILY)), ensure_ascii=False)
        for bad in ("\\\\+", "\\\\~", "~~", "�", "\\\\[", "&amp;"):
            self.assertNotIn(bad, text, bad)


class NewFields1214(unittest.TestCase):
    """12/14부터 바뀐 모양: 굵은 체온계, 오늘 행동 코드, 종목표 새 열(섹터·전일비·VAL·ATR14), QQQ 베타, 어제 신호 채점."""

    def setUp(self):
        self.d = md_to_json.convert(read(DAILY_1214))

    def test_same_as_published_json(self):
        with open(os.path.join(ROOT, "data", "briefing", "2026-12-14.json"), encoding="utf-8") as f:
            self.assertEqual(self.d, json.load(f))

    def test_schema(self):
        self.assertEqual(publish.schema_errors(self.d), [])

    def test_thermometer_and_action_code(self):
        self.assertEqual(self.d["thermometer"]["signal"], "red")
        self.assertEqual(self.d["regime"]["action_code"], "SPLIT_BUY")
        self.assertFalse(self.d["regime"]["action"].startswith("`"))

    def test_master_table(self):
        mt = self.d["master_table"]
        self.assertEqual(mt["price_date"], "2026-12-11")
        self.assertEqual(len(mt["rows"]), 30)  # 각주 줄은 빠진다
        for r in mt["rows"]:
            self.assertIsInstance(r["val"], float)
            self.assertIsInstance(r["change_pct"], float)
            self.assertIn(r["action_type"], ("buy", "hold", "wait", "alert", "take_profit"))
        self.assertEqual({r["action_type"] for r in mt["rows"]} >= {"buy", "hold", "wait", "alert"}, True)

    def test_beta_and_review(self):
        self.assertEqual(self.d["beta"]["basis"], "QQQ")
        self.assertEqual(self.d["beta"]["columns"][0], "β")
        self.assertGreaterEqual(len(self.d["signal_review"]), 1)

    def test_old_briefing_has_no_new_keys(self):
        old = md_to_json.convert(read(DAILY))
        self.assertNotIn("action_code", old["regime"])
        self.assertNotIn("price_date", old["master_table"])
        self.assertNotIn("signal_review", old)
        self.assertNotIn("basis", old["beta"])


class MasterTableV2(unittest.TestCase):
    """같은 모양의 가짜 표로 열 읽기를 따로 본다."""

    def test_fake_rows(self):
        tbl = {
            "columns": ["종목", "섹터", "현재가", "전일비", "VAL", "VAL 대비", "ATR14", "판정"],
            "rows": [
                ["**AAA**", "가짜 섹터", "10.50", "\\+1.20%", "10.00", "\\+5.0%", "0.40", "✅ VAL 지지 — 분할 매수 가능"],
                ["**BBB**", "가짜", "1,234.00", "−2.00%", "1,300.00", "−5.1%", "20.00", "❌ VAL 이탈"],
                ["**CCC**", "가짜", "5", "0.00%", "4", "\\+25.0%", "0.1", "⏳ 눌림 대기"],
                ["*(가격 2026-01-02 종가 · VAL=하단)*", "", "", "", "", "", "", ""],
            ],
        }
        tbl["rows"] = [[md_to_json.unescape(c) for c in r] for r in tbl["rows"]]
        mt = md_to_json.parse_master_table(tbl)
        self.assertEqual(mt["price_date"], "2026-01-02")
        a, b, c = mt["rows"]
        self.assertEqual((a["ticker"], a["price"], a["change_pct"], a["val"], a["val_gap_pct"], a["atr14"], a["action_type"]),
                         ("AAA", 10.5, 1.2, 10.0, 5.0, 0.4, "buy"))
        self.assertEqual((b["price"], b["change_pct"], b["action_type"]), (1234.0, -2.0, "alert"))
        self.assertEqual(c["action_type"], "wait")
        self.assertIsNone(a["stop"])


class WeeklyFromDrive(unittest.TestCase):
    def setUp(self):
        self.d = md_to_json.convert(read(WEEKLY))

    def test_basics(self):
        self.assertEqual(self.d["type"], "weekly")
        self.assertEqual(self.d["date"], "2026-12-12")
        self.assertEqual(self.d["weekday"], "토")
        self.assertEqual(len(self.d["indicators"]), 10)
        self.assertEqual(len(self.d["regime"]["history"]), 10)
        self.assertEqual(len(self.d["watchlist"]["table"]["rows"]), 16)
        self.assertEqual(len(self.d["sectors"]["table"]["rows"]), 11)
        self.assertGreaterEqual(len(self.d["schedule"]["events"]), 5)
        self.assertEqual(len(self.d["outlook"]), 5)

    def test_gate_kept_note(self):
        # 게이트가 그대로인 주는 [!info] 상자로 나온다
        t = self.d["regime"]["transition"]
        self.assertIsNotNone(t)
        self.assertTrue(t.startswith("주중 2×2 위험 게이트 유지"), t)

    def test_schema(self):
        self.assertEqual(publish.schema_errors(self.d), [])


class GateNote(unittest.TestCase):
    def test_important_wins(self):
        lines = ["> \\[\\!important\\] 주중 게이트 전환: 🟢 → 🟡"]
        self.assertEqual(md_to_json.week_gate_note(lines), "주중 게이트 전환: 🟢 → 🟡")

    def test_other_info_ignored(self):
        self.assertIsNone(md_to_json.week_gate_note(["> \\[\\!info\\] 참고: 수치는 종가 기준"]))


class Publish(unittest.TestCase):
    def test_paths(self):
        with tempfile.TemporaryDirectory() as d:
            out = publish.build([DAILY, WEEKLY], d)
        self.assertEqual([os.path.relpath(p, d) for p, _ in out],
                         [os.path.join("briefing", "2026-12-11.json"),
                          os.path.join("weekly", "2026-12-12.json")])

    def test_broken_doc_stops(self):
        with tempfile.TemporaryDirectory() as d:
            bad = os.path.join(d, "bad.md")
            with open(bad, "w", encoding="utf-8") as f:
                f.write("# 🌙 미장 주간 마감 ｜ 2026-12-19 (토)\n\n본문이 비었음\n")
            with self.assertRaises(SystemExit):
                publish.build([bad], d)


if __name__ == "__main__":
    unittest.main()
