"""브리핑에 적힌 실적 예상 기간 모으기 (build_index.earnings)."""
import json
import os
import sys
import tempfile
import unittest
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import build_index as b  # noqa: E402

BASE = date(2026, 12, 22)


class Window(unittest.TestCase):
    def test_year(self):
        self.assertEqual(b.earning_window("목표 1 · 실적 02/23–03/01 D-63", BASE), ("2027-02-23", "2027-03-01"))
        self.assertEqual(b.earning_window("다음 실적 12/28–01/03 **D-6**", BASE), ("2026-12-28", "2027-01-03"))
        self.assertEqual(b.earning_window("실적 12/22 D-0", BASE), ("2026-12-22", "2026-12-22"))

    def test_not_a_window(self):
        for t in (None, "", "2026 Q3 매출 14.57B", "실적 02/30–03/01", "실적 02/01–06/01"):
            self.assertIsNone(b.earning_window(t, BASE), t)


class Collect(unittest.TestCase):
    def write(self, tmp, day, extra=None, promo=(), stocks=()):
        os.makedirs(os.path.join(tmp, "briefing"), exist_ok=True)
        d = {"date": day, "master_table": {"extra": extra}, "theme_promotion": list(promo),
             "themes": [{"stocks": [{"ticker": t, "earnings": e} for t, e in stocks]}]}
        with open(os.path.join(tmp, "briefing", f"{day}.json"), "w", encoding="utf-8") as f:
            json.dump(d, f)

    def test_newest_wins_and_past_is_dropped(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.write(tmp, "2026-12-11", extra="`MSFT` 목표 1 · 실적 01/20–01/22 D-40 · `OLD` 실적 12/15–12/18 D-4")
            self.write(tmp, "2026-12-22", promo=["**카드 밖 종목 애널·실적**: `NVDA` 목표 2 · `MSFT` 목표 1 · 실적 01/26–02/01 D-35"],
                       stocks=[("BA", "매출 · 다음 실적 01/25–01/29 **D-34**"), ("BRK-B", None)])
            e = b.earnings(tmp)
        self.assertEqual(e["as_of"], "2026-12-22")
        self.assertEqual(e["tickers"], {
            "BA": {"from": "2027-01-25", "to": "2027-01-29", "seen": "2026-12-22"},
            "MSFT": {"from": "2027-01-26", "to": "2027-02-01", "seen": "2026-12-22"},
        })


if __name__ == "__main__":
    unittest.main()
