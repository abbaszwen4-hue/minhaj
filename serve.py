#!/usr/bin/env python3
"""خادم تطوير محلي لمِنهاج.

    python3 serve.py [منفذ]

يطبع رابطاً لجهازك ورابطاً لشبكتك المحلية — افتح الثاني من جوالك
وأنت على نفس الواي فاي لتجربة التطبيق على شاشة حقيقية.
"""

import http.server
import socket
import socketserver
import sys
from pathlib import Path

ROOT = Path(__file__).parent / "www"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def end_headers(self):
        # لا تخزين أثناء التطوير — حتى تظهر تعديلاتك فوراً
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Service-Worker-Allowed", "/")
        super().end_headers()

    def guess_type(self, path):
        p = str(path)
        if p.endswith(".webmanifest"):
            return "application/manifest+json"
        if p.endswith(".js"):
            return "text/javascript"          # لازم لوحدات ES
        return super().guess_type(path)

    def log_message(self, fmt, *args):
        code = args[1] if len(args) > 1 else ""
        mark = "·" if str(code).startswith("2") else "!"
        print(f"  {mark} {args[0]}")


def lan_ip():
    """عنوان الجهاز على الشبكة المحلية (بلا اتصال فعلي)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


class Server(socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    if not (ROOT / "index.html").exists():
        sys.exit(f"لم أجد {ROOT}/index.html")

    try:
        httpd = Server(("0.0.0.0", PORT), Handler)
    except OSError as e:
        sys.exit(f"تعذّر فتح المنفذ {PORT}: {e}\nجرّب منفذاً آخر:  python3 serve.py 8081")

    ip = lan_ip()
    print(f"""
  مِنهاج يعمل الآن

    على هذا الجهاز   http://localhost:{PORT}
    من جوالك         http://{ip}:{PORT}

  افتح الرابط الثاني من جوالك وأنت على نفس الواي فاي،
  ثم من قائمة المتصفح اختر «إضافة إلى الشاشة الرئيسية».

  للإيقاف: Ctrl+C
""")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n  توقّف الخادم.")
        httpd.server_close()


if __name__ == "__main__":
    main()
