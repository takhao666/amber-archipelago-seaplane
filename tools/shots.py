#!/usr/bin/env python3
"""Render the four deterministic ?shot= scenes to screenshots/ as 1280x720
JPEGs, using headless Chromium against a throwaway localhost server.
Each shot is the real game code in a real browser; nothing is composited.
"""
import functools
import glob
import http.server
import json
import os
import subprocess
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAME = os.path.join(ROOT, "game")
OUT = os.path.join(ROOT, "screenshots")


def find_chrome():
    hits = sorted(glob.glob(os.path.expanduser(
        "~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome")))
    if not hits:
        raise SystemExit("no playwright chromium found")
    return hits[-1]


def main():
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(ROOT, "shots.json")) as fh:
        shots = json.load(fh)

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=GAME)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    chrome = find_chrome()
    try:
        for shot in shots:
            dest = os.path.join(OUT, shot["name"])
            url = f"http://127.0.0.1:{port}/index.html{shot['query']}"
            cmd = [
                chrome, "--headless=new", "--disable-gpu", "--no-sandbox",
                "--hide-scrollbars", "--force-device-scale-factor=1",
                "--window-size=1280,720", "--timeout=7000",
                f"--screenshot={dest}", url,
            ]
            subprocess.run(cmd, check=True, capture_output=True, timeout=90)
            # Chromium writes PNG bytes whatever the extension; convert to a
            # quality-86 JPEG with ffmpeg if the header says PNG.
            with open(dest, "rb") as fh:
                magic = fh.read(4)
            if magic[:4] == b"\x89PNG":
                tmp = dest + ".png"
                os.replace(dest, tmp)
                subprocess.run(
                    ["ffmpeg", "-y", "-v", "error", "-i", tmp,
                     "-q:v", "4", dest],
                    check=True, timeout=60)
                os.remove(tmp)
            print(shot["name"], os.path.getsize(dest), "bytes")
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
