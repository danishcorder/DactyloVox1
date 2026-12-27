"""Real-browser checks of the voice-loss screen on a small phone (needs Playwright + Chromium; skipped otherwise).
One-hand / low-mobility rules: every control is a >=48 px target, nothing scrolls sideways, the tab bar stays inside
the screen, and the screen never needs long-press, drag, double-tap or hover (static check on the source)."""
import os, re, socket, subprocess, sys, time, urllib.request
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parent.parent


def test_no_gesture_dependence_in_source():
    src = (ROOT / "public" / "voice-ui.js").read_text(encoding="utf-8")
    for bad in ["pointerdown", "touchstart", "touchmove", "contextmenu", "dblclick", "mouseover", "mouseenter", "draggable", "ondrag", "mousedown", "wheel"]:
        assert bad not in src, f"voice-ui.js must not depend on {bad}"
    css = (ROOT / "public" / "voice.css").read_text(encoding="utf-8")
    screen_css = "\n".join(l for l in css.splitlines() if not l.startswith(".rolecard"))  # the landing card keeps its decorative hover shadow
    assert ":hover" not in screen_css, "no hover-only styling on the voice screen"
    for cls, px in [(".vtile{", 100), (".vphrase{", 60), (".vtabs [role=tab]{", 56), (".vicon{", 56)]:
        m = re.search(re.escape(cls) + r"[^}]*min-(?:height|width):(\d+)px", css)
        assert m and int(m.group(1)) >= px, f"{cls} needs min-height >= {px}px"


@pytest.fixture(scope="module")
def server():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    env = {**os.environ, "DEV_MEMORY_ROOMS": "1"}; env.pop("GROQ_API_KEY", None); env.pop("VERCEL", None)
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--port", str(port), "--log-level", "warning"], cwd=ROOT, env=env)
    base = f"http://127.0.0.1:{port}"
    for _ in range(80):
        try: urllib.request.urlopen(base + "/api/health"); break
        except Exception: time.sleep(.2)
    yield base
    p.terminate()


def test_voice_screen_on_a_small_phone(server):
    sync_api = pytest.importorskip("playwright.sync_api")
    with sync_api.sync_playwright() as p:
        try:
            b = p.chromium.launch()
        except Exception as e:  # browser binary not installed
            pytest.skip(f"no chromium: {e}")
        ctx = b.new_context(viewport={"width": 360, "height": 640}, has_touch=True, is_mobile=True)
        pg = ctx.new_page(); errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(server + "/"); pg.wait_for_selector("#pickVoice", state="visible"); pg.click("#pickVoice")
        for lang in ("en", "ur"):
            pg.click("#vEn" if lang == "en" else "#vUr")
            for tab in ("quick", "pain", "board"):
                pg.click(f"#vt-{tab}"); pg.wait_for_timeout(100)
                small = pg.evaluate("""() => [...document.querySelectorAll('#voice button, #voice input, #voice select')].filter(e => e.offsetParent)
                    .map(e => { const r = e.getBoundingClientRect(); return [e.id || e.className, Math.round(r.width), Math.round(r.height)]; }).filter(x => x[1] < 48 || x[2] < 48)""")
                assert small == [], f"{lang}/{tab}: targets under 48px: {small}"
                assert pg.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth") == 0, f"{lang}/{tab}: sideways scroll"
                box = pg.evaluate("() => { const r = document.querySelector('#vTabs').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }")
                assert 0 <= box[0] and box[1] <= box[2] + 1, f"{lang}/{tab}: tab bar is outside the screen {box}"
        assert errors == []
        b.close()
