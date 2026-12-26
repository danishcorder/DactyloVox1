"""Trusted client IP, rate limit not bypassable by a spoofed header, security headers (and no drift from vercel.json),
closed API docs, no inline scripts (CSP), pinned dependencies, and no CSP violations in a real browser."""
import json, os, re, socket, subprocess, sys, time, urllib.request
from pathlib import Path
import pytest
from starlette.requests import Request

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ.pop("GROQ_API_KEY", None)
from fastapi.testclient import TestClient
import app as appmod
from backend import security
from backend.netutil import client_ip

c = TestClient(appmod.app)


def req(headers=None, host="10.0.0.9"):
    h = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({"type": "http", "headers": h, "client": (host, 1234), "method": "GET", "path": "/", "query_string": b""})


def test_client_ip_ignores_a_spoofed_header_by_default():
    assert client_ip(req({"x-forwarded-for": "1.2.3.4"}), env={}) == "10.0.0.9"


def test_client_ip_on_vercel_uses_the_platform_header():
    env = {"VERCEL": "1"}
    assert client_ip(req({"x-vercel-forwarded-for": "5.6.7.8", "x-forwarded-for": "9.9.9.9"}), env=env) == "5.6.7.8"
    assert client_ip(req({"x-forwarded-for": "5.6.7.8, 10.1.1.1"}), env=env) == "5.6.7.8"


def test_client_ip_with_declared_trusted_proxies_takes_the_entry_the_proxy_added():
    r = req({"x-forwarded-for": "6.6.6.6, 7.7.7.7"})  # 6.6.6.6 is client-supplied junk, 7.7.7.7 was appended by our proxy
    assert client_ip(r, env={"TRUSTED_PROXY_HOPS": "1"}) == "7.7.7.7"
    assert client_ip(r, env={"TRUSTED_PROXY_HOPS": "5"}) == "10.0.0.9"      # fewer entries than hops: do not guess
    assert client_ip(r, env={"TRUSTED_PROXY_HOPS": "abc"}) == "10.0.0.9"


def test_rate_limit_cannot_be_dodged_by_rotating_x_forwarded_for(monkeypatch):
    monkeypatch.setattr(appmod, "LIMIT", 3); appmod._hits.clear(); monkeypatch.delenv("VERCEL", raising=False)
    codes = [c.post("/api/translate", json={"text": "hello"}, headers={"X-Forwarded-For": f"8.8.8.{i}"}).status_code for i in range(6)]
    assert codes[:3] == [200, 200, 200] and set(codes[3:]) == {429}, codes
    appmod._hits.clear()


def test_security_headers_on_api_and_match_vercel_json():
    r = c.get("/api/health")
    for k, v in security.HEADERS.items():
        assert r.headers.get(k) == v, k
    assert r.headers["cache-control"] == "no-store"
    cfg = json.loads((ROOT / "vercel.json").read_text())
    vh = {h["key"]: h["value"] for rule in cfg["headers"] if rule["source"] == "/(.*)" for h in rule["headers"]}
    assert vh == security.HEADERS, "vercel.json headers drifted from backend/security.py"
    assert "frame-ancestors 'none'" in vh["Content-Security-Policy"] and "unsafe-eval" not in vh["Content-Security-Policy"].replace("wasm-unsafe-eval", "")
    assert "script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'" in vh["Content-Security-Policy"]
    assert vh["Referrer-Policy"] == "no-referrer"  # room codes are in the URL


def test_report_only_mode(monkeypatch):
    monkeypatch.setenv("CSP_REPORT_ONLY", "1")
    r = c.get("/api/health"); assert "content-security-policy-report-only" in r.headers and "content-security-policy" not in r.headers


def test_api_docs_are_closed():
    for path in ("/api/docs", "/api/openapi.json", "/docs", "/redoc", "/openapi.json"):
        assert c.get(path).status_code in (404, 405), path


def test_no_inline_script_in_any_page():
    for f in (ROOT / "public").glob("*.html"):
        for m in re.finditer(r"<script\b([^>]*)>", f.read_text(encoding="utf-8")):
            assert "src=" in m.group(1), f"{f.name} has an inline <script>; CSP forbids it"
        assert not re.search(r"\son[a-z]+\s*=\s*[\"']", f.read_text(encoding="utf-8")), f"{f.name} has an inline event handler attribute"


def test_python_dependencies_are_pinned():
    lines = [l.strip() for l in (ROOT / "requirements.txt").read_text().splitlines() if l.strip() and not l.startswith("#")]
    assert lines and all("==" in l for l in lines), lines


def test_no_csp_violations_in_a_real_browser():
    sync_api = pytest.importorskip("playwright.sync_api")
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    env = {**os.environ, "DEV_MEMORY_ROOMS": "1"}; env.pop("VERCEL", None)
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--port", str(port), "--log-level", "warning"], cwd=ROOT, env=env)
    base = f"http://127.0.0.1:{port}"
    try:
        for _ in range(80):
            try: urllib.request.urlopen(base + "/api/health"); break
            except Exception: time.sleep(.2)
        with sync_api.sync_playwright() as pw:
            try: b = pw.chromium.launch()
            except Exception as e: pytest.skip(f"no chromium: {e}")
            pg = b.new_page(); msgs = []
            pg.on("console", lambda m: msgs.append(m.text)); pg.on("pageerror", lambda e: msgs.append(str(e)))
            pg.goto(base + "/"); pg.wait_for_selector("#pickVoice", state="visible"); pg.click("#pickVoice"); pg.click("#vTiles [data-id=yes]")
            pg.click("#vBack"); pg.click("#todayBtn"); pg.wait_for_timeout(300)
            pg.goto(base + "/?solo=1"); pg.wait_for_timeout(1500)       # solo page (CDN fetches fail offline here; that is a network error, not CSP)
            pg.goto(base + "/privacy.html"); pg.wait_for_timeout(200)
            csp = [m for m in msgs if "Content Security Policy" in m and "cdn.jsdelivr.net" not in m and "storage.googleapis.com" not in m]
            assert csp == [], csp
            b.close()
    finally:
        p.terminate()
