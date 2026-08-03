#!/usr/bin/env python3
"""يولّد أيقونات التطبيق — PNG خالص بلا مكتبات خارجية.

الشعار: خط زمني رأسي بثلاث نقاط وثلاثة أشرطة — رمز الجدول اليومي.
"""

import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).parent / "www" / "icons"

# تدرّج الهوية: أزرق بنفسجي
C1 = (0x6D, 0x8B, 0xFF)
C2 = (0xC0, 0x84, 0xFC)


# ---------- دوال المسافة (SDF) ----------

def sd_round_box(px, py, hw, hh, r):
    """مسافة موقّعة إلى مستطيل بزوايا دائرية، مركزه (0,0)."""
    qx = abs(px) - hw + r
    qy = abs(py) - hh + r
    outside = math.hypot(max(qx, 0.0), max(qy, 0.0))
    return outside + min(max(qx, qy), 0.0) - r


def sd_capsule(px, py, ax, ay, bx, by, r):
    """مسافة موقّعة إلى كبسولة بين نقطتين."""
    pax, pay = px - ax, py - ay
    bax, bay = bx - ax, by - ay
    denom = bax * bax + bay * bay
    t = 0.0 if denom == 0 else max(0.0, min(1.0, (pax * bax + pay * bay) / denom))
    return math.hypot(pax - bax * t, pay - bay * t) - r


def coverage(dist, aa):
    """يحوّل المسافة إلى شفافية ناعمة الحواف."""
    return max(0.0, min(1.0, 0.5 - dist / aa))


# ---------- الرسم ----------

def draw(size, pad=0.0):
    """يرسم الأيقونة ويُعيد صفوف بكسل RGBA.

    pad: هامش داخلي (0.0–0.25) للنسخة القابلة للقص maskable.
    """
    aa = 1.6 / size          # عرض التنعيم بوحدات مُطبَّعة
    inner = 1.0 - 2 * pad    # حجم اللوحة الفعلي بعد الهامش
    rows = []

    for y in range(size):
        # إحداثيات مُطبَّعة من -0.5 إلى 0.5
        v = (y + 0.5) / size - 0.5
        row = []
        for x in range(size):
            u = (x + 0.5) / size - 0.5

            # داخل اللوحة، بعد استبعاد الهامش
            bu, bv = u / inner, v / inner

            # الخلفية: مربع بزوايا دائرية
            d_bg = sd_round_box(bu, bv, 0.5, 0.5, 0.22)
            a_bg = coverage(d_bg * inner, aa)

            if a_bg <= 0.002:
                row.append((0, 0, 0, 0))
                continue

            # تدرّج قطري
            t = max(0.0, min(1.0, (bu + bv) / 1.4 + 0.5))
            r = round(C1[0] + (C2[0] - C1[0]) * t)
            g = round(C1[1] + (C2[1] - C1[1]) * t)
            b = round(C1[2] + (C2[2] - C1[2]) * t)

            # --- العلامة: خط زمني بثلاث نقاط وثلاثة أشرطة ---
            LINE_X = 0.20          # الخط على اليمين (اتجاه عربي)
            ys = (-0.20, 0.0, 0.20)
            bar_lens = (0.30, 0.20, 0.26)

            d_mark = sd_capsule(bu, bv, LINE_X, ys[0] - 0.02,
                                LINE_X, ys[2] + 0.02, 0.017)

            for yy, blen in zip(ys, bar_lens):
                # النقطة على الخط
                d_dot = math.hypot(bu - LINE_X, bv - yy) - 0.055
                d_mark = min(d_mark, d_dot)
                # الشريط يمتد يساراً
                d_bar = sd_capsule(bu, bv, LINE_X - 0.11, yy,
                                   LINE_X - 0.11 - blen, yy, 0.032)
                d_mark = min(d_mark, d_bar)

            a_mark = coverage(d_mark * inner, aa)

            # الأبيض فوق التدرّج
            if a_mark > 0:
                r = round(r + (255 - r) * a_mark)
                g = round(g + (255 - g) * a_mark)
                b = round(b + (255 - b) * a_mark)

            row.append((r, g, b, round(a_bg * 255)))
        rows.append(row)

    return rows


# ---------- كتابة PNG ----------

def write_png(path, rows):
    size = len(rows)
    raw = bytearray()
    for row in rows:
        raw.append(0)                       # نوع الترشيح: بلا
        for px in row:
            raw.extend(px)

    def chunk(tag, data):
        out = struct.pack(">I", len(data)) + tag + data
        return out + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")

    path.write_bytes(png)
    return len(png)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [
        ("icon-192.png", 192, 0.0),
        ("icon-512.png", 512, 0.0),
        ("icon-maskable.png", 512, 0.11),   # هامش آمن لقصّ أندرويد
    ]
    for name, size, pad in jobs:
        n = write_png(OUT / name, draw(size, pad))
        print(f"  {name:22} {size}×{size}  {n / 1024:6.1f} كب")


if __name__ == "__main__":
    print("توليد الأيقونات…")
    main()
    print("تم.")
