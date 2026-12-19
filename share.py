#!/usr/bin/env python3
"""Share this site through a temporary public link. Run: python3 share.py  (Ctrl+C stops it)"""
import http.client
import os
import re
import signal
import socket
import subprocess
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent
WRANGLER = ROOT / "server/node_modules/.bin/wrangler"
MAX_BODY = 1_000_000
# Only these are public. Everything else (.git, this script, ...) returns 404.
PUBLIC = {"index.html", "style.css", "script.js", "i18n.js", "images", "blogs", "fundraise"}


def start_api(data=None):
    """Run the gift tree server (server/worker.js) on this computer. Returns (process, port)."""
    if not WRANGLER.exists():
        sys.exit("The tree server is not installed. Run: cd server && npm install")
    where = ["--persist-to", str(data)] if data else []
    env = {**os.environ, "WRANGLER_SEND_METRICS": "false", "CI": "1"}
    quiet = {"cwd": ROOT / "server", "env": env, "stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL}
    subprocess.run([WRANGLER, "d1", "migrations", "apply", "trees", "--local", *where], check=True, **quiet)
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    # Its own process group, so stopping it also stops the helpers it starts.
    api = subprocess.Popen([WRANGLER, "dev", "--ip", "127.0.0.1", "--port", str(port), *where],
                           stderr=subprocess.DEVNULL, start_new_session=True, **quiet)
    for _ in range(300):
        if api.poll() is not None:
            sys.exit("The tree server could not start. Try: cd server && npm run dev")
        with socket.socket() as probe:
            if probe.connect_ex(("127.0.0.1", port)) == 0:
                return api, port
        time.sleep(0.1)
    stop_api(api)
    sys.exit("The tree server took too long to start.")


def stop_api(api):
    try:
        os.killpg(api.pid, signal.SIGTERM)
        api.wait(10)
    except ProcessLookupError:
        pass
    except subprocess.TimeoutExpired:
        os.killpg(api.pid, signal.SIGKILL)


def connect_real_site(url):
    """Let rabinpande.com.np reach this computer, unless it already has a permanent tree server."""
    page = ROOT / "fundraise/index.html"
    old = page.read_text(encoding="utf-8")
    new = re.sub(r'(<meta name="tree-api" content=")(?:https://[\w-]+\.trycloudflare\.com)?"', rf'\g<1>{url}"', old)
    if new != old:
        page.write_text(new, encoding="utf-8")
        print("Trees on rabinpande.com.np need this new address. To connect them, commit and push fundraise/index.html.", flush=True)


class SiteHandler(SimpleHTTPRequestHandler):
    api_port = None

    def do_GET(self):
        self.pass_on() if self.path.startswith("/api/") else super().do_GET()

    def pass_on(self):
        """Hand /api/ requests to the tree server."""
        size = self.headers.get("Content-Length", "0")
        if not self.path.startswith("/api/") or not self.api_port or not size.isdigit():
            self.send_error(404)
            return
        if int(size) > MAX_BODY:
            self.send_error(413)
            return
        wanted = ("Authorization", "Content-Type", "CF-Connecting-IP")
        headers = {name: self.headers[name] for name in wanted if self.headers[name]}
        link = http.client.HTTPConnection("127.0.0.1", self.api_port, timeout=30)
        try:
            link.request(self.command, self.path, self.rfile.read(int(size)) or None, headers)
            answer = link.getresponse()
            body = answer.read()
        except (OSError, http.client.HTTPException):
            self.send_error(502)
            return
        finally:
            link.close()
        self.send_response(answer.status)
        for name in ("Content-Type", "Access-Control-Allow-Origin", "Access-Control-Allow-Methods",
                     "Access-Control-Allow-Headers", "X-Content-Type-Options", "Content-Security-Policy", "Referrer-Policy"):
            if answer.headers[name]:
                self.send_header(name, answer.headers[name])
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_POST = do_PATCH = do_DELETE = do_OPTIONS = pass_on

    def send_head(self):
        parts = [p for p in unquote(urlsplit(self.path).path).split("/") if p]
        if any(p.startswith(".") for p in parts) or (parts and parts[0] not in PUBLIC):
            self.send_error(404)
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")  # edits show on refresh
        super().end_headers()

    def log_message(self, *args):
        pass


def main():
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    print("Starting the tree server...", flush=True)
    api, SiteHandler.api_port = start_api()
    tunnel = None
    try:
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SiteHandler, directory=str(ROOT)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        local = f"http://127.0.0.1:{server.server_port}"
        print(f"Local:  {local}", flush=True)
        try:
            tunnel = subprocess.Popen(
                ["cloudflared", "tunnel", "--no-autoupdate", "--url", local],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
            )
        except FileNotFoundError:
            sys.exit("cloudflared is not installed.")
        url = None
        for line in tunnel.stdout:
            found = re.search(r"https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com", line)
            if found and not url:
                url = found.group()
                print(f"Public: {url}", flush=True)
                connect_real_site(url)
            elif "Registered tunnel connection" in line:
                print("Connected. Press Ctrl+C to stop sharing.", flush=True)
            elif " ERR " in line:
                print(line.rstrip(), flush=True)
        sys.exit(f"Tunnel stopped (exit code {tunnel.wait()}).")
    except KeyboardInterrupt:
        print("\nStopped sharing.")
    finally:
        if tunnel:
            tunnel.terminate()
            tunnel.wait()
        stop_api(api)


if __name__ == "__main__":
    main()
