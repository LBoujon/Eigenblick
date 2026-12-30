#!/usr/bin/env python3
"""Eigenblick desktop entrypoint.

Without arguments: serves the built Vite app in dist/ on a local ephemeral port
and opens it in a standalone browser window (or the default browser).
With --screenshot <file.png>: renders the real dist/ React + Three.js WebGL app
with headless Chrome/Chromium, writes the PNG screenshot, and exits cleanly.
"""

from __future__ import annotations

import argparse
import functools
import http.server
import os
import shutil
import socketserver
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
DIST_DIR = APP_DIR / "dist"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


def start_server(directory: Path) -> tuple[socketserver.TCPServer, int]:
    if not (directory / "index.html").is_file():
        raise FileNotFoundError(
            f"Built app not found at {directory / 'index.html'}. Run 'npm run build' in app/ first."
        )
    handler = functools.partial(QuietHandler, directory=str(directory))
    server = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = int(server.server_address[1])
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def find_browser() -> str | None:
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        found = shutil.which(name)
        if found:
            return found
    for candidate in (
        "/usr/bin/google-chrome",
        "/usr/bin/google-chrome-stable",
        "/opt/google/chrome/chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
    ):
        if Path(candidate).is_file() and os.access(candidate, os.X_OK):
            return candidate
    pw_cache = Path.home() / ".cache" / "ms-playwright"
    if pw_cache.is_dir():
        for pattern in ("chromium-*/chrome-linux64/chrome", "chromium-*/chrome-linux/chrome"):
            matches = sorted(pw_cache.glob(pattern), reverse=True)
            for match in matches:
                if match.is_file() and os.access(match, os.X_OK):
                    return str(match)
    return None


def capture_screenshot(target: Path, width: int = 1440, height: int = 860) -> int:
    browser = find_browser()
    if not browser:
        print("Error: google-chrome or chromium is required to capture a screenshot.", file=sys.stderr)
        return 1

    target = target.resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        target.unlink()

    server, port = start_server(DIST_DIR)
    url = f"http://127.0.0.1:{port}/index.html"
    try:
        cmd = [
            browser,
            "--headless=new",
            "--no-sandbox",
            "--disable-gpu-sandbox",
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            "--hide-scrollbars",
            f"--window-size={width},{height}",
            "--virtual-time-budget=3500",
            f"--screenshot={target}",
            url,
        ]
        proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
        if not target.is_file() or target.stat().st_size == 0:
            print(f"Error: screenshot was not written (exit {proc.returncode}).", file=sys.stderr)
            return proc.returncode or 1
        return 0
    finally:
        server.shutdown()
        server.server_close()


def find_electron() -> str | None:
    local = APP_DIR / "node_modules" / ".bin" / "electron"
    if local.is_file() and os.access(local, os.X_OK):
        return str(local)
    return shutil.which("electron")


def launch_desktop() -> int:
    electron_bin = find_electron()
    if electron_bin:
        env = dict(os.environ)
        env.pop("ELECTRON_RUN_AS_NODE", None)
        proc = subprocess.run([electron_bin, str(APP_DIR)], env=env, check=False)
        return proc.returncode

    server, port = start_server(DIST_DIR)
    url = f"http://127.0.0.1:{port}/index.html"
    browser = find_browser()
    try:
        if browser:
            proc = subprocess.run(
                [browser, f"--app={url}", "--window-size=1440,860"],
                check=False,
            )
            return proc.returncode
        webbrowser.open(url)
        # Keep local server alive until interrupted
        try:
            threading.Event().wait()
        except KeyboardInterrupt:
            return 0
        return 0
    finally:
        server.shutdown()
        server.server_close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Eigenblick — Molecular visualization at a glance")
    parser.add_argument("--screenshot", metavar="FILE.PNG", help="Render the app, save a PNG screenshot, and exit.")
    args = parser.parse_args()

    if args.screenshot:
        return capture_screenshot(Path(args.screenshot))
    return launch_desktop()


if __name__ == "__main__":
    # Avoid writing __pycache__ noise into app/
    os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")
    raise SystemExit(main())
