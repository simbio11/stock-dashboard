"""드라이브 브리핑 문서(마크다운 내보내기) → JSON 변환 시험.

실행: python3 -m unittest discover -s tests/py -v
"""
from __future__ import annotations

import json
import os
import re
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
DAILY_1214_FIRST = os.path.join(FIX, "주식 브리핑-2026-12-14-첫판.md")
DAILY_1214_SECOND = os.path.join(FIX, "주식 브리핑-2026-12-14-둘째판.md")  # 11:41 판 (밸류·레이더 전)
DAILY_1214_THIRD = os.path.join(FIX, "주식 브리핑-2026-12-14-셋째판.md")  # 22:54 판 (밸류·레이더, 앱용 데이터 전)
DAILY_1215 = os.path.join(FIX, "주식 브리핑-2026-12-15.md")
# 테스트는 data/ 대신 고정 사본과 비교한다 (자동으로 다시 올라온 판에 테스트가 깨지지 않게)
SNAP = os.path.join(ROOT, "tests", "fixtures", "data")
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
        with open(os.path.join(SNAP, "briefing", "2026-12-11.json"), encoding="utf-8") as f:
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
        with open(os.path.join(SNAP, "briefing", "2026-12-14.json"), encoding="utf-8") as f:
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
        self.assertNotIn("signals", old)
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

    def test_action_code_line(self):
        # 12/26부터 주간 마감도 "→ **오늘 행동 코드** `NORMAL` — …" 꼴로 나온다 (그 전엔 → **행동**)
        md = read(WEEKLY).replace(
            "→ **행동** 정상 집행하되",
            "→ **오늘 행동 코드** `NORMAL` — 정상 집행하되", 1)
        d = md_to_json.convert(md)
        self.assertEqual(d["regime"]["action_code"], "NORMAL")
        self.assertTrue(d["regime"]["action"].startswith("정상 집행하되"), d["regime"]["action"])
        self.assertEqual(publish.schema_errors(d), [])
        self.assertNotIn("action_code", self.d["regime"])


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


class Signals1214(unittest.TestCase):
    """12/14 다시 만든 문서(11:41 판)부터 들어온 '🔔 신호' 섹션."""

    def setUp(self):
        self.d = md_to_json.convert(read(DAILY_1214_SECOND))

    def test_signals(self):
        sig = self.d["signals"]
        self.assertEqual(sig[0], {"id": "2026-12-14-MARKET-gate", "date": "2026-12-14", "ticker": "MARKET",
                                  "kind": "gate", "price": None, "rule": "게이트 매수기회 — 신규 위험자산 분할 매수 허용(추격 금지)"})
        self.assertEqual([s["ticker"] for s in sig if s["kind"] == "buy"],
                         ["NBIS", "SMCI", "JPM", "MSTR", "QLD", "QQQ", "SPY"])
        nvda = next(s for s in sig if s["ticker"] == "NVDA")
        self.assertEqual((nvda["kind"], nvda["price"]), ("alert", 127.53))
        for s in sig:  # 괄호 메모와 굵게 표시는 규칙에서 빠진다
            self.assertNotIn("*", s["rule"])
            self.assertNotIn("take_profit", s["rule"])
        self.assertIn("take_profit", self.d["signals_note"])

    def test_first_version_has_no_signals(self):
        d = md_to_json.convert(read(DAILY_1214_FIRST))
        self.assertNotIn("signals", d)
        self.assertNotIn("signals_note", d)
        self.assertEqual(publish.schema_errors(d), [])

    def test_fake_lines(self):
        lines = ["- `buy` **AAA** — 가짜 규칙 **굵게**", "- `nope` **BBB** — 모르는 종류", "그냥 글", "- `alert` **CCC** — 이탈"]
        rows = [{"ticker": "AAA", "price": 10.0}]
        sig, note = md_to_json.parse_signals(lines, "2026-01-05", rows)
        self.assertEqual([(s["ticker"], s["kind"], s["price"], s["rule"]) for s in sig],
                         [("AAA", "buy", 10.0, "가짜 규칙 굵게"), ("CCC", "alert", None, "이탈")])
        self.assertIsNone(note)


class Evening1214(unittest.TestCase):
    """12/14 저녁(22:54) 판: 종목표 '밸류' 열, '🏷️ 밸류에이션', '🚨 고점/바닥 레이더', VAH 익절 신호."""

    def setUp(self):
        self.d = md_to_json.convert(read(DAILY_1214_THIRD))

    def test_frozen_json_for_js_tests(self):
        """JS 테스트(evening1214)가 읽는 22:54 판 JSON이 변환기 결과와 같다."""
        with open(os.path.join(ROOT, "tests", "fixtures", "briefing", "2026-12-14-셋째판.json"), encoding="utf-8") as f:
            self.assertEqual(self.d, json.load(f))

    def test_pullback_columns_by_name(self):
        """'VAL 대비' 열이 끼어도 이익권·1개월·변동성·판정이 밀리지 않는다."""
        r = {x["ticker"]: x for x in self.d["pullback_candidates"]["rows"]}["MSTR"]
        self.assertEqual((r["val"], r["val_gap"], r["profit_zone"], r["m1"], r["volatility"]),
                         (60.13, "+0.1%", "0%", "-47.4%", "107%"))
        self.assertIn("보류", r["verdict"])

    def test_master_valuation_column(self):
        by = {r["ticker"]: r for r in self.d["master_table"]["rows"]}
        self.assertEqual((by["PG"]["valuation"], by["PG"]["valuation_type"]), ("고평가", "over"))
        self.assertEqual((by["NVDA"]["valuation"], by["NVDA"]["valuation_type"]), ("저평가", "under"))
        self.assertEqual((by["DIS"]["valuation"], by["DIS"]["valuation_type"]), ("적정", "fair"))
        self.assertEqual(by["MSTR"]["valuation_type"], "skip")
        self.assertIsNone(by["QLD"]["valuation"])  # '—'
        self.assertEqual(len(by), 30)

    def test_valuation_section(self):
        v = self.d["valuation"]
        self.assertEqual(len(v["rows"]), 26)
        mu = v["rows"][0]
        self.assertEqual(mu, {"ticker": "MU", "per": 5.8, "peg": 0.01, "upside_pct": 88.0, "analyst": "strongBuy",
                              "analyst_count": 49, "roe_pct": 32.0, "verdict": "저평가", "verdict_type": "under"})
        nbis = next(r for r in v["rows"] if r["ticker"] == "NBIS")
        self.assertIsNone(nbis["per"])
        self.assertIsNone(nbis["roe_pct"])
        counts = {}
        for r in v["rows"]:
            counts[r["verdict_type"]] = counts.get(r["verdict_type"], 0) + 1
        self.assertEqual(counts, {"under": 7, "skip": 2, "fair": 9, "over": 8})
        self.assertIn("총 26종목", v["summary"])
        self.assertEqual(v["as_of"], "2026-12-14 22:46")

    def test_radar(self):
        r = self.d["radar"]
        self.assertEqual([a["axis"] for a in r["axes"]], ["장단기 금리차", "변동성", "유동성", "신용 양극화", "채권변동성(MOVE)"])
        vol = r["axes"][1]
        self.assertEqual((vol["verdict"], vol["verdict_type"]), ("고점 경계", "top"))
        self.assertIn("VIX 23.68", vol["value"])
        self.assertEqual((r["overall"], r["overall_type"]), ("중립(경계 1)", "neutral"))
        self.assertEqual(r["overall_note"], "고점 경계 1개 — 추격매수 자제")
        self.assertEqual(r["flags"], [{"type": "top", "text": "변동성: VVIX 106.2 — 100 이상"}])

    def test_take_profit_signals(self):
        tp = [s for s in self.d["signals"] if s["kind"] == "take_profit"]
        self.assertEqual([(s["ticker"], s["level"]) for s in tp],
                         [("PG", 157.25), ("COST", 1021.15), ("DIS", 111.65), ("META", 678.16), ("LLY", 1240.97)])
        for s in self.d["signals"]:  # 괄호 안 괄호가 있는 메모도 규칙에서 떨어진다
            self.assertNotIn("*", s["rule"])
            self.assertNotIn("평단 미입력", s["rule"])
        self.assertIn("VAL 재안착", self.d["signals_note"])
        self.assertNotIn("**", self.d["signals_note"])

    def test_schema(self):
        self.assertEqual(publish.schema_errors(self.d), [])


class AppData1215(unittest.TestCase):
    """12/14 밤(23:21)·12/15 판: 전일 종가·VAH·손절선 열, 가격 기준일 줄, 기준가 신호, 딥 밸류, 채점 표, 앱용 데이터 블록."""

    def setUp(self):
        self.d = md_to_json.convert(read(DAILY_1215))
        self.d14 = md_to_json.convert(read(DAILY_1214))

    def test_same_as_published_json(self):
        for d, day in ((self.d, "2026-12-15"), (self.d14, "2026-12-14")):
            with open(os.path.join(SNAP, "briefing", day + ".json"), encoding="utf-8") as f:
                self.assertEqual(d, json.load(f), day)

    def test_schema(self):
        self.assertEqual(publish.schema_errors(self.d), [])
        self.assertEqual(publish.schema_errors(self.d14), [])

    def test_master_new_columns(self):
        mt = self.d["master_table"]
        self.assertEqual(mt["price_date"], "2026-12-14")
        self.assertTrue(mt["footnote"].startswith("가격 기준일"))
        rows = mt["rows"]
        self.assertEqual(len(rows), 31)
        for r in rows:
            for k in ("prev_close", "vah", "stop"):
                self.assertIsInstance(r[k], float, (r["ticker"], k))
            # 손절선 = VAL −3%
            self.assertAlmostEqual(r["stop"], r["val"] * 0.97, delta=0.02)

    def test_signals_base_price_and_deep_value(self):
        s = {x["ticker"]: x for x in self.d["signals"]}
        self.assertEqual(s["NBIS"]["price"], 84.40)
        self.assertEqual(s["NBIS"]["rule"], "VAL 지지 — 분할 매수 구간 · 밸류 보류")
        self.assertTrue(s["NVDA"]["deep_value"])
        self.assertTrue(s["NVDA"]["rule"].startswith("딥 밸류 후보"))
        self.assertNotIn("deep_value", s["NBIS"])
        for x in self.d["signals"]:
            self.assertNotIn("기준가", x["rule"] or "")
        t14 = {x["ticker"] for x in self.d14["signals"]}
        self.assertTrue({"CAT", "SLB"} <= t14)

    def test_signal_scores(self):
        sc = self.d["signal_scores"]
        self.assertEqual(len(sc), 16)
        self.assertEqual(sc[1], {"date": "2026-12-14", "ticker": "NBIS", "kind": "buy", "price": 84.29,
                                 "close": 84.4, "change_pct": 0.13, "result": "hit"})
        self.assertEqual({x["result"] for x in sc} - {"hit", "miss", None}, set())
        self.assertNotIn("signal_scores", self.d14)  # 12/14엔 채점할 전날 신호가 없음

    def test_app_data_and_updated(self):
        self.assertEqual(self.d["final_action"], "SPLIT_BUY")
        self.assertEqual(self.d["meta"]["updated_at"], "2026-12-15T09:08:35+09:00")
        self.assertTrue(self.d14["meta"]["updated"].startswith("2026-12-14 23:25 KST"))

    def test_fake_doc(self):
        md = read(DAILY_1215)
        # 가격 기준일 줄이 없으면 앱용 데이터 블록의 price_date를 쓴다
        md2 = re.sub(r"^.*가격 기준일:.*$", "", md, count=1, flags=re.M)
        self.assertEqual(md_to_json.convert(md2)["master_table"]["price_date"], "2026-12-14")


class SameDatePick(unittest.TestCase):
    """같은 날짜 문서가 둘이면 가장 늦게 고친 것만 쓰고, 시각을 data/sources.json 에 적는다."""

    def test_latest_modified_wins(self):
        with tempfile.TemporaryDirectory() as d:
            items = [{"path": DAILY_1214, "modified": "2026-12-14T02:41:36Z"},
                     {"path": DAILY_1214_FIRST, "modified": "2026-12-14T00:15:00Z"}]
            out = publish.build_items(items, d)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0][2]["path"], DAILY_1214)
        self.assertIn("signals", out[0][1])

    def test_no_times_last_wins(self):
        with tempfile.TemporaryDirectory() as d:
            out = publish.build_items([{"path": DAILY_1214}, {"path": DAILY_1214_FIRST}], d)
        self.assertEqual(out[0][2]["path"], DAILY_1214_FIRST)

    def test_args_and_sources(self):
        items = publish.parse_args(["a.md", "--created", "C1", "--modified", "M1", "b.md"])
        self.assertEqual(items, [{"path": "a.md", "created": "C1", "modified": "M1"}, {"path": "b.md"}])
        with self.assertRaises(SystemExit):
            publish.parse_args(["--modified", "M1"])
        with tempfile.TemporaryDirectory() as d:
            out = publish.build_items([{"path": DAILY_1214, "created": "C", "modified": "M"}, {"path": WEEKLY}], d)
            publish.record_sources(out, d)
            with open(os.path.join(d, "sources.json"), encoding="utf-8") as f:
                src = json.load(f)
        self.assertEqual(src, {"briefing/2026-12-14": {"drive_created": "C", "drive_modified": "M"}})
        self.assertNotIn("1m13", json.dumps(src))  # 문서 id 는 적지 않는다


if __name__ == "__main__":
    unittest.main()
