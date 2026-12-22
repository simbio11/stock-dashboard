"""Pythia 앱 아이콘 — 신화 시리즈(미다스 금 · 므네메 파랑 · 헬리오스 빨강) 기준에 맞춰 다시 그림.
기준 = simbio11/simbio-don docs/icon-series.md
  - 바탕 흰색 #FFFFFF, 선은 먹 #1E1B16(판화 톤 그대로), 장식(화관·귀걸이) 한 가지 색, HSL s≈44% l≈40%
  - 108dp 판에서 얼굴 기준점 A(눈 가운데와 코끝의 중간점)를 T=(73,57)dp에, 눈–코끝 ≈12.5dp
  - 웹 아이콘은 보이는 72dp 칸(18–90dp)을 둥근네모(반지름 0.32)로 키운 것
  - maskable은 108dp 판의 가운데 82.5dp(12.75–95.25dp)만 (2026-12-22): 안드로이드 크롬은 maskable 그림의 80% 안전 원을
    적응형 아이콘의 66dp 안전 원에 맞춰 줄이므로, 108dp 판 전체를 넣으면 폰에서 얼굴이 다른 세 앱의 약 0.75배로 작게 보였다
    (폰 캡처로 잼: maskable 그림 전체가 적응형 판 81.4dp에 해당). 82.5dp만 넣으면 폰에서 세 앱과 같은 크기·자리
원본: 비오님이 준 Pythia 그림(2048px, 크림 바탕 둥근네모 + 갈색 선 + 산호색 꽃·귀걸이).
각 점을 '종이 + 갈색 먹 + 산호색'으로 풀어(언믹스) 먹 양·장식 양을 얻고 시리즈 색으로 다시 칠한다.

  python3 tools/icon/make_icon.py tools/icon/pythia_source.png icons   # 장식 색 기본 = 초록 #3A9458 (2026-12-21 비오님 선택)
  만드는 파일: icon-192 · icon-512 · mark-192 · favicon-32(둥근네모) · apple-touch-icon(네모) · icon-512-maskable(108dp 판 전체)
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

INK = np.array([0x1E, 0x1B, 0x16], float)        # 시리즈 먹
WHITE = np.array([255, 255, 255], float)
SRC_PAPER = np.array([245, 240, 228], float)     # 원본 종이(가운데 값)
SRC_INK = np.array([78, 31, 26], float)          # 원본 갈색 먹(가장 진한 곳 가운데 값)
SRC_ACC = np.array([195, 102, 87], float)        # 원본 산호색 꽃·귀걸이
TILE = (313, 220, 1735, 1641, 300)               # 원본 둥근네모 칸 (x0,y0,x1,y1,반지름) — 바깥 어두운 틀은 버림
EYE, NOSE = (1300.0, 865.0), (1501.0, 1000.0)    # 원본에서 눈 가운데 · 코끝 (눈금 그림으로 잼)
PX_PER_DP = 19.4                                 # 원본 19.4px = 1dp → 눈–코끝 12.5dp (시리즈 12.1–12.5)
FACE_AT = (73.0, 57.0)                           # 108dp 판 얼굴 기준점 (시리즈 공통)
TONE_GAMMA = 1.6                                 # 판화 톤을 조금 진하게 (Helios와 같은 값)
THICKEN = 3                                      # 원본 2048px에서 먹선을 3px 창으로 살짝 굵게 (다른 셋처럼 진한 선)
PAPER_FLOOR = 0.07                               # 종이 결(얼룩)은 지움
TILE_R = 0.32
MASK_LO, MASK_HI = 54 - 82.5 / 2, 54 + 82.5 / 2   # maskable에 넣을 판 범위(dp) — 크롬이 80% 안전 원을 66dp에 맞춤


def hex2rgb(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def unmix(src: Image.Image) -> tuple[np.ndarray, np.ndarray]:
    """원본 → (먹 양, 장식 양) 0..1, 원본 크기."""
    a = np.asarray(src.convert("RGB")).astype(float)
    h, w, _ = a.shape
    M = np.stack([SRC_INK - SRC_PAPER, SRC_ACC - SRC_PAPER], 1)          # 3×2
    d = (a - SRC_PAPER).reshape(-1, 3)
    sol, *_ = np.linalg.lstsq(M, d.T, rcond=None)                         # 2×N
    ink, acc = np.clip(sol, 0, None)
    # 둘 다 음수 쪽으로 튄 점은 한쪽만으로 다시 풀기 (비음수 최소제곱 대신 간단히)
    tot = ink + acc
    over = tot > 1
    ink[over] /= tot[over]
    acc[over] /= tot[over]
    ink = ink.reshape(h, w)
    acc = acc.reshape(h, w)
    # 종이 결 지우기
    ink = np.clip((ink - PAPER_FLOOR) / (1 - PAPER_FLOOR), 0, 1)
    acc = np.clip((acc - PAPER_FLOOR * 1.5) / (1 - PAPER_FLOOR * 1.5), 0, 1)
    # 칸 바깥 버림
    m = Image.new("L", (w, h), 0)
    x0, y0, x1, y1, r = TILE
    ImageDraw.Draw(m).rounded_rectangle((x0 + 40, y0 + 40, x1 - 40, y1 - 40), r - 40, fill=255)
    m = np.asarray(m.filter(ImageFilter.GaussianBlur(4))).astype(float) / 255
    return ink * m, acc * m


def board(src: Image.Image, accent: np.ndarray, px: int = 432) -> Image.Image:
    """108dp 판 전체를 px 크기 RGB(흰 바탕)로."""
    ink, acc = unmix(src)
    if THICKEN > 1:
        thick = np.asarray(Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(THICKEN))).astype(float) / 255
        ink = np.maximum(ink, thick * 0.85)
    ink = 1 - (1 - ink) ** TONE_GAMMA
    A = ((EYE[0] + NOSE[0]) / 2, (EYE[1] + NOSE[1]) / 2)
    size = int(round(108 * PX_PER_DP))
    ox = int(round(A[0] - FACE_AT[0] * PX_PER_DP))
    oy = int(round(A[1] - FACE_AT[1] * PX_PER_DP))
    big = []
    for ch in (ink, acc):
        im = Image.fromarray((ch * 255).astype(np.uint8))
        canvas = Image.new("L", (size, size), 0)
        canvas.paste(im, (-ox, -oy))
        big.append(np.asarray(canvas.resize((px, px), Image.LANCZOS)).astype(float) / 255)
    i, a = big
    # 장식은 위에, 먹선은 장식 위에 덮임: 흰 바탕 → 장식색 → 먹
    col = WHITE * (1 - a[..., None]) + accent * a[..., None]
    col = col * (1 - i[..., None]) + INK * i[..., None]
    return Image.fromarray(np.clip(col, 0, 255).astype(np.uint8))


def tile_from_board(b: Image.Image, out_px: int, rounded: bool = True) -> Image.Image:
    n = b.size[0]
    lo, hi = round(n * 18 / 108), round(n * 90 / 108)
    t = b.crop((lo, lo, hi, hi)).resize((out_px, out_px), Image.LANCZOS).convert("RGBA")
    if rounded:
        s = 4
        m = Image.new("L", (out_px * s, out_px * s), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, out_px * s - 1, out_px * s - 1), TILE_R * out_px * s, fill=255)
        t.putalpha(m.resize((out_px, out_px), Image.LANCZOS))
    return t


def small(im: Image.Image) -> Image.Image:
    """256색 팔레트로 줄여 파일 크기를 낮춤 (먹·흰·장식 세 계열이라 차이가 거의 안 보임)."""
    return im.quantize(256, method=Image.FASTOCTREE if im.mode == "RGBA" else Image.MEDIANCUT, dither=Image.FLOYDSTEINBERG)


def write_web(src: Image.Image, accent: np.ndarray, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    b = board(src, accent, 2048)                   # 108dp 판 2048px (72dp 칸 ≈ 1365px, maskable 82.5dp ≈ 1564px)
    n = b.size[0]
    lo, hi = round(n * MASK_LO / 108), round(n * MASK_HI / 108)
    small(b.crop((lo, lo, hi, hi)).resize((512, 512), Image.LANCZOS)).save(out / "icon-512-maskable.png", optimize=True)
    for name, px in (("icon-512.png", 512), ("icon-192.png", 192), ("mark-192.png", 192), ("favicon-32.png", 32)):
        small(tile_from_board(b, px)).save(out / name, optimize=True)
    small(tile_from_board(b, 180, rounded=False).convert("RGB")).save(out / "apple-touch-icon.png", optimize=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--accent", default="#3A9458")
    a = ap.parse_args()
    write_web(Image.open(a.src), hex2rgb(a.accent), Path(a.out))


if __name__ == "__main__":
    main()
