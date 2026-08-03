#!/usr/bin/env python3
"""يجمع التطبيق في ملف HTML واحد مكتفٍ بذاته.

    python3 build.py

المُخرَج: dist/minhaj.html — ملف واحد بلا أي طلبات خارجية.
يصلح للنشر على أي استضافة، أو للفتح مباشرة من الملفات، أو للمشاركة.

الوحدات تُدمج في نطاق واحد، فتُحذف أسطر import وكلمات export.
هذا يتطلب ألا تتصادم الأسماء بين الملفات — ولذلك سُمّيت
دالتا التوجيه في app.js باسمي renderApp/goApp.
"""

import base64
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent
WWW = ROOT / "www"
DIST = ROOT / "dist"

# ترتيب الدمج = ترتيب الاعتماد
MODULES = ["store.js", "engine.js", "ui.js", "app.js"]

RE_IMPORT = re.compile(
    r"^[ \t]*import\s[\s\S]*?from\s*['\"][^'\"]+['\"]\s*;?[ \t]*\r?\n",
    re.M,
)
RE_EXPORT = re.compile(
    r"^([ \t]*)export\s+(?=(?:const|let|var|function|async|class)\b)",
    re.M,
)


def strip_module(src: str) -> str:
    """يحوّل وحدة ES إلى كود يعمل داخل نطاق مشترك."""
    src = RE_IMPORT.sub("", src)
    src = RE_EXPORT.sub(r"\1", src)
    # export { a, b };  →  محذوف (غير مستخدم حالياً لكن للأمان)
    src = re.sub(r"^[ \t]*export\s*\{[^}]*\}\s*;?[ \t]*\r?\n", "", src, flags=re.M)
    return src


def data_uri(path: Path) -> str:
    b64 = base64.b64encode(path.read_bytes()).decode()
    return f"data:image/png;base64,{b64}"


def build() -> Path:
    html = (WWW / "index.html").read_text(encoding="utf-8")
    css = (WWW / "css" / "app.css").read_text(encoding="utf-8")

    js_parts = []
    for name in MODULES:
        src = (WWW / "js" / name).read_text(encoding="utf-8")
        js_parts.append(f"/* ===== {name} ===== */\n{strip_module(src)}")
    js = "\n\n".join(js_parts)

    if "import " in js or re.search(r"^export ", js, re.M):
        sys.exit("بقيت عبارات import/export بعد التجميع — راجع strip_module()")

    icon = data_uri(WWW / "icons" / "icon-192.png")

    # استبدال الروابط الخارجية بمحتواها
    html = html.replace(
        '<link rel="manifest" href="manifest.webmanifest">', ""
    ).replace(
        '<link rel="stylesheet" href="css/app.css">',
        f"<style>\n{css}\n</style>",
    ).replace(
        '<link rel="icon" href="icons/icon-192.png">',
        f'<link rel="icon" href="{icon}">',
    ).replace(
        '<link rel="apple-touch-icon" href="icons/icon-192.png">', ""
    ).replace(
        # سكربت عادي لا وحدة: بعد حذف import/export لم تعد الوحدات لازمة،
        # والسكربت العادي يعمل حتى عند فتح الملف مباشرة من القرص (file://)
        # حيث تمنع سياسة المصدر تحميل الوحدات.
        '<script type="module" src="js/app.js"></script>',
        f"<script>\n{js}\n</script>",
    )

    # الإشعارات تشير إلى ملف أيقونة غير موجود في النسخة المدمجة
    html = html.replace("icons/icon-192.png", icon)

    DIST.mkdir(exist_ok=True)
    out = DIST / "minhaj.html"
    out.write_text(html, encoding="utf-8")
    return out


def build_fragment(full_html: str) -> Path:
    """نسخة للنشر كصفحة مستضافة تُدرَج داخل هيكل جاهز.

    المستضيف يوفّر <html>/<head>/<body> بنفسه، فنسلّمه المحتوى فقط:
    العنوان، الأنماط، ثم الواجهة والسكربت. اتجاه الصفحة ولغتها كانا
    على وسم <html> المحذوف، فنضبطهما من جافاسكربت بدلاً عنه.
    """
    title = re.search(r"<title>(.*?)</title>", full_html, re.S)
    style = re.search(r"<style>(.*?)</style>", full_html, re.S)
    body = re.search(r"<body[^>]*>(.*?)</body>", full_html, re.S)
    if not (title and style and body):
        sys.exit("تعذّر تفكيك الصفحة إلى أجزاء")

    frag = (
        f"<title>{title.group(1)}</title>\n"
        f"<style>\n{style.group(1)}\n</style>\n"
        "<script>\n"
        "  // كانت على الوسم الجذر قبل التفكيك\n"
        "  document.documentElement.lang = 'ar';\n"
        "  document.documentElement.dir  = 'rtl';\n"
        "</script>\n"
        f"{body.group(1)}"
    )
    out = DIST / "minhaj-online.html"
    out.write_text(frag, encoding="utf-8")
    return out


def main():
    out = build()
    frag = build_fragment(out.read_text(encoding="utf-8"))
    for p in (out, frag):
        print(f"  {str(p.relative_to(ROOT)):26} {p.stat().st_size / 1024:5.0f} كب")
    print("\n  minhaj.html        صفحة كاملة — للاستضافة أو الفتح المباشر")
    print("  minhaj-online.html محتوى فقط — للنشر على منصّة تضيف الهيكل")


if __name__ == "__main__":
    main()
