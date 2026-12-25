#!/usr/bin/env python3
"""
Lustyx Local Preview Server (with COOP/COEP headers for SharedArrayBuffer)
=============================================================================
사용법:
    python web/serve.py              # 기본 빌드 후 http://127.0.0.1:8000 서빙
    python web/serve.py --port 4173  # 포트 지정
"""

from __future__ import annotations

import argparse
import functools
import http.server
import socketserver

try:
    from build import DIST_ROOT, build_site
except ImportError:
    from web.build import DIST_ROOT, build_site


class IsolatedHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    """Cross-Origin Isolation 헤더를 포함해 로컬에서도 SharedArrayBuffer를 즉시 활성화합니다."""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".json": "application/json; charset=utf-8",
        ".py": "text/plain; charset=utf-8",
        ".lx": "text/plain; charset=utf-8",
        ".wasm": "application/wasm",
    }

    def end_headers(self) -> None:
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "cross-origin")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> None:
    import sys

    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            try:
                _stream.reconfigure(encoding="utf-8")
            except Exception:
                pass
    parser = argparse.ArgumentParser(description="Lustyx 문서 + 웹 플레이그라운드 로컬 미리보기 서버")
    parser.add_argument("--host", default="127.0.0.1", help="바인딩 호스트 (기본: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="포트 번호 (기본: 8000)")
    parser.add_argument("--no-build", action="store_true", help="시작 전 자동 빌드 건너뛰기")
    args = parser.parse_args()

    if not args.no_build or not DIST_ROOT.exists():
        build_site()

    handler = functools.partial(IsolatedHTTPRequestHandler, directory=str(DIST_ROOT))
    with ReusableTCPServer((args.host, args.port), handler) as httpd:
        print(f"[serve] 문서 홈:         http://{args.host}:{args.port}/")
        print(f"[serve] 웹 플레이그라운드: http://{args.host}:{args.port}/playground/")
        print("[serve] 종료하려면 Ctrl+C를 누르세요.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n[serve] 서버를 종료합니다.")


if __name__ == "__main__":
    main()
