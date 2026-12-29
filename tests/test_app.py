import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ.pop("GROQ_API_KEY", None)
os.environ.pop("VERCEL", None)
from fastapi.testclient import TestClient
import app as appmod
from backend import llm, budget
from tools import synth

c = TestClient(appmod.app)


def test_static_and_health():
    assert "DactyloVox" in c.get("/").text
    assert c.get("/core.mjs").status_code == 200
    h = c.get("/api/health").json()
    assert h["ok"] and h["llm"] is False


def test_fallbacks_without_key():
    assert c.post("/api/polish", json={"words": ["I", "Tired"]}).json() == {"sentence": "I am tired.", "engine": "rules"}
    ur = c.post("/api/polish", json={"words": ["Water", "Please"], "lang": "ur"}).json()["sentence"]
    assert "پانی" in ur
    assert len(c.post("/api/suggest", json={"heard": "Do you need water?"}).json()["replies"]) == 3
    assert c.post("/api/assistant", json={"message": "help"}).json()["engine"] == "rules"
    assert c.post("/api/translate", json={"text": "hi"}).json()["engine"] == "none"
    assert c.post("/api/transcribe", content=b"abc").status_code == 503


def test_groq_paths_mocked(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "x")
    monkeypatch.setattr(llm, "chat", lambda *a, **k: '{"replies": ["Yes, please.", "No, thanks.", "Maybe later."]}' if k.get("json_mode") else '"I would like some water, please."\nextra')
    assert c.post("/api/polish", json={"words": ["Water", "Please"], "context": "Need anything?"}).json() == {"sentence": "I would like some water, please.", "engine": "groq"}
    s = c.post("/api/suggest", json={"heard": "Need anything?"}).json()
    assert s["engine"] == "groq" and s["replies"][0] == "Yes, please."


def test_chat_retries_models(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "x")
    calls = []

    class R:
        def __init__(s, code, txt=""): s.status_code, s.t = code, txt
        def raise_for_status(s):
            if s.status_code >= 400: raise RuntimeError("bad")
        def json(s): return {"choices": [{"message": {"content": s.t}}]}

    def post(url, json=None, **k):
        calls.append(json["model"])
        return R(404) if json["model"] == llm.fast_model() else R(200, "ok!")

    monkeypatch.setattr(llm.httpx, "post", post)
    assert llm.chat([{"role": "user", "content": "x"}]) == "ok!"
    assert calls[0] == llm.fast_model() and calls[-1] == llm.smart_model()


def test_validation_and_rate_limit(monkeypatch):
    assert c.post("/api/polish", json={"words": ["a"] * 30}).status_code == 422
    monkeypatch.setattr(appmod, "LIMIT", 3); budget.reset()
    codes = [c.post("/api/suggest", json={"heard": "hi"}).status_code for _ in range(5)]
    assert codes[:3] == [200] * 3 and codes[-1] == 429
    budget.reset()


def test_seed_model_quality():
    out = synth.evaluate(n=40, quiet=True)
    assert out["heldout"][0] >= 0.95 and out["noise"][0.03] >= 0.95


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_js_python_feature_parity():
    """app.js core.mjs feat()/knn() must agree with the Python used to train/evaluate the seed."""
    rng = np.random.default_rng(3)
    tmp = Path(tempfile.mkdtemp()); shutil.copy(ROOT / "public" / "core.mjs", tmp / "core.mjs")
    P = synth.sample(synth.GESTURES["Peace"], rng)
    (tmp / "t.mjs").write_text(
        "import {feat,knn} from './core.mjs';import fs from 'fs';"
        f"const P={json.dumps(P.tolist())}.map(([x,y,z])=>({{x,y,z}}));"
        f"const S=JSON.parse(fs.readFileSync({json.dumps(str(ROOT / 'public' / 'seed.json'))}));"
        "console.log(JSON.stringify({f:feat(P,1),k:knn(feat(P,1),S).l}));")
    out = json.loads(subprocess.check_output(["node", str(tmp / "t.mjs")]))
    assert np.allclose(out["f"], synth.feat(P), atol=1e-9)
    F, L = synth.load_seed()
    assert out["k"] == synth.knn(synth.feat(P), F, L)


def test_critical_words_never_reach_the_llm(monkeypatch):
    """Medical/safety words are spoken as signed; the model must not be called at all."""
    monkeypatch.setenv("GROQ_API_KEY", "x")
    def boom(*a, **k): raise AssertionError("LLM was called for a critical word")
    monkeypatch.setattr(llm, "chat", boom)
    r = c.post("/api/polish", json={"words": ["Pain"]}).json()
    assert r == {"sentence": "Pain.", "engine": "verbatim"}
    r = c.post("/api/polish", json={"words": ["I", "Help"], "context": "Are you ok?"}).json()
    assert r["engine"] == "verbatim"
    assert "درد" in c.post("/api/polish", json={"words": ["Pain"], "lang": "ur"}).json()["sentence"]
    # a non-critical sentence still uses the model
    monkeypatch.setattr(llm, "chat", lambda *a, **k: "I would like some food.")
    assert c.post("/api/polish", json={"words": ["Food"]}).json()["engine"] == "groq"


def test_privacy_page_names_every_processor():
    """Drift guard: every external host the code talks to must be named on /privacy.html, and
    removed services (edge-tts / Microsoft voices) must not be quietly back."""
    page = c.get("/privacy.html").text
    for name in ["Vercel", "Neon", "Groq", "jsDelivr", "Google Cloud Storage", "speech", "12 hours"]:
        assert name in page, name
    code = "\n".join(p.read_text("utf-8", errors="ignore") for p in
                     [ROOT / "backend" / "llm.py", ROOT / "public" / "app.js", ROOT / "public" / "room-ui.js"])
    assert "api.groq.com" in code and "Groq" in page
    assert "edge_tts" not in code and "/api/speak" not in code
    assert "Microsoft" not in page


def test_privacy_page_covers_voice_loss_mode_and_voice_ui_stays_offline():
    page = c.get("/privacy.html").text
    assert "Abuse limits" in page and "up to 2 days" in page
    assert "Voice-loss mode" in page and "localStorage" in page and "not saved at all" in page
    assert "connect a staff phone" in page.lower() and "never</b> sent to the AI model" in page and "Nothing from voice-loss mode" in page
    import re
    src = (ROOT / "public" / "voice-ui.js").read_text(encoding="utf-8")
    assert not re.search(r"fetch\(|XMLHttpRequest|sendBeacon|/api/|WebSocket", src), "voice-ui.js must not talk to a server"


def test_voice_strings_have_english_and_urdu_for_every_key():
    import subprocess
    out = subprocess.run(["node", "-e", "import('./public/strings.mjs').then(m=>{const e=Object.keys(m.VOICE_STR.en),u=Object.keys(m.VOICE_STR.ur);console.log(JSON.stringify([e.filter(k=>!u.includes(k)),u.filter(k=>!e.includes(k))]))})"],
                         cwd=ROOT, capture_output=True, text=True)
    assert out.stdout.strip() == "[[],[]]", out.stdout + out.stderr


def test_every_translation_key_used_by_the_pages_and_scripts_exists_in_english_and_urdu():
    import re
    html = (ROOT / "public" / "index.html").read_text(encoding="utf-8")
    used = set(re.findall(r'data-i18n(?:-aria|-ph|-title)?="([^"]+)"', html))
    for f in ("app.js", "room-ui.js", "voice-ui.js"):
        src = (ROOT / "public" / f).read_text(encoding="utf-8")
        used |= set(re.findall(r"\bT\('([a-z0-9_]+)'", src)) | set(re.findall(r"\bTL\('([a-z0-9_]+)'", src))
    out = subprocess.run(["node", "-e", "import('./public/strings.mjs').then(m=>console.log(JSON.stringify([Object.keys(m.STR.en),Object.keys(m.STR.ur)])))"],
                         cwd=ROOT, capture_output=True, text=True, check=True).stdout
    en, ur = map(set, json.loads(out))
    assert not (used - en), f"keys used but missing in English: {sorted(used - en)}"
    assert not (used - ur), f"keys used but missing in Urdu: {sorted(used - ur)}"
    solo = {k for k in en if k.startswith("s_")}
    assert solo and solo <= ur and {k for k in ur if k.startswith("s_")} <= en, "solo strings must exist in both languages"
