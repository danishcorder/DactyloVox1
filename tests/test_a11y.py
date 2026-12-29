"""Accessibility in a real browser (Playwright + Chromium + axe-core): WCAG 2.2 AA rules on every main screen in English
and Urdu, plus the things axe cannot see: dialog focus containment, inert background, focus return, arrow-key tabs and a
keyboard-operable SOS. Skipped when Playwright/Chromium or axe-core (npm install in tests/smoke) is missing; CI installs both."""
import os, socket, subprocess, sys, time, urllib.request
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parent.parent
AXE = ROOT / "tests" / "smoke" / "node_modules" / "axe-core" / "axe.min.js"
TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
sync_api = pytest.importorskip("playwright.sync_api")


@pytest.fixture(scope="module")
def base():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    env = {**os.environ, "DEV_MEMORY_ROOMS": "1"}; env.pop("VERCEL", None); env.pop("GROQ_API_KEY", None)
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--port", str(port), "--log-level", "warning"], cwd=ROOT, env=env)
    url = f"http://127.0.0.1:{port}"
    for _ in range(80):
        try: urllib.request.urlopen(url + "/api/health"); break
        except Exception: time.sleep(.2)
    yield url
    p.terminate()


@pytest.fixture(scope="module")
def browser():
    with sync_api.sync_playwright() as pw:
        try: b = pw.chromium.launch()
        except Exception as e: pytest.skip(f"no chromium: {e}")
        yield b
        b.close()


def page(browser, **kw):
    # bypass_csp only so the scanner can be injected; the app's own CSP is tested in test_security.py
    return browser.new_context(viewport={"width": 390, "height": 780}, bypass_csp=True, **kw).new_page()


def axe(pg, name, found):
    if not AXE.exists(): pytest.skip("axe-core not installed (cd tests/smoke && npm install)")
    if not pg.evaluate("typeof axe !== 'undefined'"): pg.add_script_tag(content=AXE.read_text())
    res = pg.evaluate("tags => axe.run(document, {runOnly: {type: 'tag', values: tags}})", TAGS)
    for v in res["violations"]:
        found.append(f"{name}: {v['id']} ({v['impact']}) x{len(v['nodes'])} e.g. {v['nodes'][0]['target'][0][:70]}: {v['help']}")


@pytest.mark.parametrize("lang", ["en", "ur"])
def test_axe_wcag22_aa_on_every_main_screen(base, browser, lang):
    found = []; pg = page(browser)
    pg.goto(base + "/"); pg.wait_for_selector("#pickVoice", state="visible")
    pg.click(f"#landing .seg button[data-l={lang}]"); assert pg.evaluate("document.documentElement.lang") == lang
    axe(pg, "landing", found)
    pg.click("#todayBtn"); pg.wait_for_timeout(150); axe(pg, "what-works-today", found); pg.keyboard.press("Escape")
    pg.click("#pickVoice")
    for tab in ("quick", "pain", "board"):
        pg.click(f"#vt-{tab}"); pg.wait_for_timeout(100); axe(pg, f"voice-{tab}", found)
    pg.click("#vBack"); pg.click("#pickSigner"); pg.wait_for_selector("#shShare", state="visible"); axe(pg, "share-sheet", found)
    code = pg.inner_text("#shareCode"); pg.keyboard.press("Escape"); pg.wait_for_timeout(150); axe(pg, "signer", found)
    pg2 = page(browser); pg2.goto(f"{base}/?room={code}"); pg2.wait_for_selector("#wStart", state="visible"); axe(pg2, "welcome", found)
    pg2.click("#wStart"); pg.wait_for_selector("#shJoin", state="visible"); axe(pg, "join-prompt", found); pg.click("#jnAccept")
    pg2.wait_for_selector("#tour", state="visible", timeout=8000); axe(pg2, "tour", found); pg2.click("#tourSkip")
    pg2.wait_for_timeout(300); axe(pg2, "hearing", found)
    pg.wait_for_selector("#tour", state="visible", timeout=8000); pg.click("#tourSkip"); pg.click("#sSosBtn"); pg.wait_for_timeout(300); axe(pg, "signer-sos-sent", found)
    pg2.wait_for_selector("#hSosView", state="visible", timeout=8000); axe(pg2, "hearing-sos-alert", found)
    assert found == [], "\n".join(found)


def test_dialog_traps_focus_makes_background_inert_and_returns_focus(base, browser):
    pg = page(browser); pg.goto(base + "/"); pg.wait_for_selector("#todayBtn", state="visible")
    pg.focus("#todayBtn"); pg.keyboard.press("Enter"); pg.wait_for_selector("#shToday", state="visible")
    assert pg.evaluate("document.querySelector('#landing').inert") is True
    for i in range(10):
        pg.keyboard.press("Tab"); assert pg.evaluate("!!document.activeElement.closest('#shToday')"), f"focus left the dialog on Tab {i + 1}"
    for i in range(10):
        pg.keyboard.press("Shift+Tab"); assert pg.evaluate("!!document.activeElement.closest('#shToday')"), f"focus left the dialog on Shift+Tab {i + 1}"
    pg.keyboard.press("Escape"); assert pg.evaluate("document.querySelector('#landing').inert") is False
    assert pg.evaluate("document.activeElement.id") == "todayBtn", "focus must return to the button that opened the dialog"


def test_arrow_keys_move_between_tabs_solo_and_voice(base, browser):
    pg = page(browser); pg.goto(base + "/?solo=1"); pg.wait_for_selector("#guideTab", state="visible")
    assert pg.evaluate("[...document.querySelectorAll('.tabs [role=tab]')].filter(t => t.tabIndex === 0).length") == 1
    pg.focus("#guideTab"); pg.keyboard.press("ArrowRight"); assert pg.evaluate("document.activeElement.id") == "teachTab"
    assert pg.evaluate("document.querySelector('[role=tab][aria-selected=true]').id") == "teachTab"
    pg.keyboard.press("End"); assert pg.evaluate("document.activeElement.id") == "coachTab"
    pg.keyboard.press("ArrowRight"); assert pg.evaluate("document.activeElement.id") == "callTab"      # wraps
    pg.keyboard.press("Home"); assert pg.evaluate("document.activeElement.id") == "callTab"
    pg.goto(base + "/"); pg.wait_for_selector("#pickVoice", state="visible"); pg.click("#pickVoice"); pg.focus("#vt-quick"); pg.keyboard.press("ArrowRight")
    assert pg.evaluate("document.activeElement.id") == "vt-pain"


def test_sos_is_keyboard_operable_and_an_incoming_alert_holds_focus(base, browser):
    a = page(browser); a.goto(base + "/"); a.wait_for_selector("#pickSigner", state="visible"); a.focus("#pickSigner"); a.keyboard.press("Enter")
    a.wait_for_selector("#shShare", state="visible"); code = a.inner_text("#shareCode")
    b = page(browser); b.goto(f"{base}/?room={code}"); b.wait_for_selector("#wStart", state="visible"); b.keyboard.press("Enter") if False else b.click("#wStart")
    a.wait_for_selector("#shJoin", state="visible"); a.focus("#jnAccept"); a.keyboard.press("Enter")
    a.wait_for_selector("#tour", state="visible", timeout=8000); a.keyboard.press("Escape") if False else a.click("#tourSkip")
    a.focus("#sSosBtn"); a.keyboard.press("Enter")                       # Enter on the focused button, no pointer needed
    b.wait_for_selector("#hSosView", state="visible", timeout=8000)
    assert b.evaluate("document.activeElement.id") == "hHelping"
    for _ in range(4): b.keyboard.press("Tab"); assert b.evaluate("document.activeElement.id") == "hHelping", "focus must stay on the alert"
    b.keyboard.press("Enter"); b.wait_for_selector("#hSosView", state="hidden")


LATIN_OK = {"DactyloVox", "Dactylo", "Vox", "AI", "Groq", "MediaPipe", "SOS", "Esc", "GPU", "CPU", "ms", "A", "A+", "English", "Urdu"}
# starter sign labels are the identifiers of the signs (content, not interface text); the spoken sentence is what gets translated
SIGN_LABELS = {"Hello", "Yes", "No", "Help", "Water", "Food", "Peace", "Please", "Thank", "you", "Doctor", "Call", "me", "Good", "love", "Stop", "Sorry", "Wait", "More"}


@pytest.mark.parametrize("lang", ["en", "ur"])
def test_solo_screen_is_fully_translated_and_accessible(base, browser, lang):
    import re
    pg = page(browser); pg.goto(base + "/?solo=1"); pg.wait_for_selector("#start", state="visible")
    pg.click("#callTab"); pg.select_option("#lang", lang)
    assert pg.evaluate("document.documentElement.lang") == lang and pg.evaluate("document.documentElement.dir") == ("rtl" if lang == "ur" else "ltr")
    found = []
    for tab in ("guide", "converse", "teach", "practice", "coach"):
        pg.click(f"#{ {'guide':'guideTab','converse':'callTab','teach':'teachTab','practice':'learnTab','coach':'coachTab'}[tab] }"); pg.wait_for_timeout(100)
        text = pg.evaluate("""() => { const out = [];
            for (const e of document.querySelectorAll('#solo *')) { if (!e.offsetParent && e.tagName !== 'BODY') continue; for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) out.push(n.textContent.trim()); 
              for (const a of ['aria-label','placeholder','title']) if (e.getAttribute(a)) out.push(e.getAttribute(a)); } return out.join(' | '); }""")
        if lang == "ur":
            stray = sorted({w for w in re.findall(r"[A-Za-z][A-Za-z'+-]{1,}", text)} - LATIN_OK - SIGN_LABELS)
            assert stray == [], f"English left on the Urdu {tab} screen: {stray}"
        axe(pg, f"{lang}/solo-{tab}", found)
    pg.click("#sos"); assert pg.inner_text("#sosView h1").strip() == ("بولنا میرے لیے ممکن نہیں۔\nمجھے مدد چاہیے۔" if lang == "ur" else "I CANNOT SPEAK.\nI NEED HELP.")
    assert pg.evaluate("document.querySelector('#sosView').lang") == lang
    axe(pg, f"{lang}/solo-sos", found)
    assert found == [], "\n".join(found)
