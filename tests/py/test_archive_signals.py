"""보관본(9~11월) → 신호 채점용 숫자만 뽑기."""
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import archive_signals as a  # noqa: E402

MD = """# 📈 주식 브리핑 2026-10-20 (화요일)

> **② 위험 게이트** 🟢 통과 (VIX 15)

| 종목 | 현재가 | 지지 | 저항 | 액션 플랜 |
|---|---:|---|---|---|
| **NVDA** | 200.10 | 190.00 | 210.00 | 🔥 저항 돌파 — 20% 익절, 계좌 비중 5% 유지 |
| **CAT** | 600.00 | 610.00 | 700.00 | 🚨 VAL 이탈 — 신규 보류 |

## 🎯 눌림 매수 후보

| 종목 | 현재가 | 평단 대비 | VAL | POC / VAH | 판정 |
|---|---|---|---|---|---|
| ASTS | 28.58 | −45.4% | 28.47 | 36.88 / 44.41 | ✅ **VAL 28.47 지지 확인** — 27.62 손절 |
| COIN | 119.84 | −25.9% | 125.69 | 194.42 / 225.24 | ⛔ **VAL 아래** — 매수 자리 아님 |
| NBIS | 107.12 | −47.9% | 103.70 | 127.41 / 153.35 | ⏳ VAL 지지 확인 후 |
"""


class Archive(unittest.TestCase):
    def test_numbers_only(self):
        d = a.extract(MD)
        self.assertEqual(d["date"], "2026-10-20")
        self.assertEqual(d["gate"], {"signal": "green", "label": "통과"})
        self.assertEqual([(r["ticker"], r["price"], r["action_type"]) for r in d["master"]],
                         [("NVDA", 200.10, "take_profit"), ("CAT", 600.0, "alert")])
        self.assertEqual({r["ticker"]: r["buy"] for r in d["pullback"]}, {"ASTS": True, "COIN": False, "NBIS": False})
        self.assertNotIn("비중", json.dumps(d, ensure_ascii=False))

    def test_other_docs_are_skipped(self):
        self.assertIsNone(a.extract(MD.replace("# 📈 주식 브리핑", "# 🌆 미장 프리뷰")))
        self.assertIsNone(a.extract("# 📈 주식 브리핑 2026-09-11 (금요일)\n\n표 없음\n"))

    def test_buy_wording(self):
        for t, want in (("✅ 지금 분할매수 가능 (코스트 하단 지지)", True), ("✅ 지금 분할 가능(VAL 지지)", True),
                        ("⏳ VAL 지지 확인 후", False), ("⛔ 매수 가능 자리 아님", False)):
            self.assertEqual(a.is_buy(t), want, t)


if __name__ == "__main__":
    unittest.main()
