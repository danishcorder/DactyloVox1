"""Groq-powered GenAI layer (OpenAI-compatible API). Every function degrades to a rule-based fallback,
so the demo never dies on stage (no key, rate limit, model renamed, no internet)."""
import json, os, re
import httpx

from backend import budget

GROQ = "https://api.groq.com/openai/v1"
LANG = {"en": "English", "ur": "Urdu"}
ADJ = {"good", "tired", "hungry", "thirsty", "happy", "sad", "fine", "ready", "sick", "cold", "hot"}
# Words where a rewrite could change a medical or safety meaning: never sent through the LLM, spoken as signed.
CRITICAL = {"pain", "help", "doctor", "nurse", "medicine", "emergency", "sos", "toilet", "breathe", "cannot breathe"}
UR = {"hello": "السلام علیکم", "yes": "جی ہاں", "no": "نہیں", "good": "اچھا", "water": "پانی", "help": "مدد",
      "please": "براہ کرم", "thank you": "شکریہ", "i": "میں", "i love you": "مجھے آپ سے محبت ہے", "peace": "سلامتی",
      "food": "کھانا", "doctor": "ڈاکٹر", "medicine": "دوا", "call me": "مجھے فون کریں",
      "pain": "درد", "nurse": "نرس", "emergency": "ایمرجنسی"}


def fast_model(): return os.environ.get("GROQ_MODEL", "openai/gpt-oss-20b")
def smart_model(): return os.environ.get("GROQ_MODEL_SMART", "openai/gpt-oss-120b")
def configured(): return bool(os.environ.get("GROQ_API_KEY"))


def chat(messages, smart=False, max_tokens=700, json_mode=False, temperature=0.3):
    """Returns text or None. Tries the preferred model, then the other one."""
    key = os.environ.get("GROQ_API_KEY")
    if not key:
        return None
    order = [smart_model(), fast_model()] if smart else [fast_model(), smart_model()]
    for model in order:
        body = {"model": model, "messages": messages, "max_completion_tokens": max_tokens, "temperature": temperature}
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        variants = [{**body, "reasoning_effort": "low"}, body] if "gpt-oss" in model else [body]
        for b in variants:
            if not budget.allow_groq_call():  # hard daily cap spent: behave exactly like "no key"
                return None
            try:
                r = httpx.post(f"{GROQ}/chat/completions", json=b, timeout=12,
                               headers={"Authorization": f"Bearer {key}"})
                if r.status_code == 400 and len(variants) > 1 and b is variants[0]:
                    continue
                r.raise_for_status()
                txt = (r.json()["choices"][0]["message"].get("content") or "").strip()
                if txt:
                    return txt
            except Exception:
                break
    return None


def _json(txt):
    try:
        return json.loads(re.search(r"\{.*\}", txt, re.S).group(0))
    except Exception:
        return None


def _clean(s, n=220):
    lines = (s or "").strip().splitlines()
    return lines[0].strip().strip('"“”\'').strip()[:n] if lines else ""


# ---------- sentence builder ----------
def polish_fallback(words, lang="en"):
    ws = [w.strip() for w in words if w.strip()]
    if not ws:
        return ""
    if lang == "ur":
        return "۔ ".join([" ".join(UR.get(w.lower(), w) for w in ws)]) + "۔"
    out = ["I" if w.lower() == "i" else w.lower() for w in ws]
    if len(out) > 1 and out[0] == "I" and out[1] in ADJ:
        out.insert(1, "am")
    s = " ".join(out)
    s = s[0].upper() + s[1:]
    return s if s[-1] in ".!?" else s + "."


def polish(words, lang="en", context=""):
    words = [w for w in words if w.strip()][:20]
    if any(w.strip().lower() in CRITICAL for w in words):
        # verbatim path: no model touches the user's words when they may be medical or safety related
        return {"sentence": polish_fallback(words, lang), "engine": "verbatim"}
    sys_p = ("You are the voice of a person who communicates with hand-gesture keywords. Turn the keywords into ONE "
             f"short, natural, first-person sentence in {LANG.get(lang, 'English')}. If the other person's last message "
             "is given, make the sentence a fitting reply to it. Use only the meaning of the keywords: never add names, "
             "numbers, places or facts. Output the sentence only, no quotes.")
    user = "Keywords: " + ", ".join(words) + (f"\nOther person said: {context[:300]}" if context else "")
    txt = chat([{"role": "system", "content": sys_p}, {"role": "user", "content": user}], max_tokens=300) if words else None
    s = _clean(txt)
    if s:
        return {"sentence": s, "engine": "groq"}
    return {"sentence": polish_fallback(words, lang), "engine": "rules"}


# ---------- smart replies ----------
def suggest_fallback(heard, lang="en"):
    h = heard.lower()
    if lang == "ur":
        return ["جی ہاں", "نہیں", "براہ کرم انتظار کریں"] if "?" in h or "؟" in heard else ["شکریہ", "ٹھیک ہے", "مجھے مدد چاہیے"]
    if "?" in h or h.split(" ")[0] in {"do", "are", "is", "can", "will", "did", "would", "how", "what", "where", "when", "who"}:
        return ["Yes.", "No.", "Please wait a moment."]
    return ["Thank you.", "Okay.", "I need some help, please."]


def suggest(heard, lang="en"):
    sys_p = ("A person with limited speech replies by tapping short phrases. Given what the other person just said, "
             f"write 3 distinct, very short (max 7 words), polite replies in {LANG.get(lang, 'English')}. "
             'Return JSON only: {"replies": ["...", "...", "..."]}')
    d = _json(chat([{"role": "system", "content": sys_p}, {"role": "user", "content": heard[:400]}],
                   json_mode=True, max_tokens=400) or "")
    reps = [_clean(x, 80) for x in (d or {}).get("replies", []) if isinstance(x, str)][:3]
    if len(reps) >= 2:
        return {"replies": reps, "engine": "groq"}
    return {"replies": suggest_fallback(heard, lang), "engine": "rules"}


# ---------- translate / coach / speech-to-text ----------
def translate(text, to="ur"):
    txt = chat([{"role": "system", "content": f"Translate to {LANG.get(to, 'English')}. Output only the translation."},
                {"role": "user", "content": text[:400]}], max_tokens=400)
    return {"text": _clean(txt, 400) or text, "engine": "groq" if txt else "none"}


COACH_HELP = ("Tips: keep your whole hand in frame with good light, teach each word with 30 samples while slowly "
              "rotating the sign a little, make signs clearly different from each other, and re-teach any sign that "
              "gets confused. Add GROQ_API_KEY to enable the full AI coach.")


def assist(message, history=None, lang="en"):
    msgs = [{"role": "system", "content": (
        "You are the DactyloVox coach for people with hearing or speech disabilities and their helpers. DactyloVox reads "
        "hand shapes with a webcam, lets users teach new signs with ~30 samples, builds sentences with AI and speaks them "
        "in English or Urdu. Give short, warm, practical answers (max 120 words): which phrases to teach first, practice "
        f"plans, how to make signs more distinct, accessibility tips. Reply in {LANG.get(lang, 'English')}.")}]
    for h in (history or [])[-8:]:
        if h.get("role") in ("user", "assistant"):
            msgs.append({"role": h["role"], "content": str(h.get("content", ""))[:600]})
    msgs.append({"role": "user", "content": message})
    txt = chat(msgs, smart=True, max_tokens=900, temperature=0.5)
    return {"reply": txt, "engine": "groq"} if txt else {"reply": COACH_HELP, "engine": "rules"}


def transcribe(audio, content_type="audio/webm", lang="en"):
    key = os.environ.get("GROQ_API_KEY")
    if not key:
        raise RuntimeError("GROQ_API_KEY not set")
    if not budget.allow_groq_call():
        raise RuntimeError("daily budget reached")
    ext = "mp4" if "mp4" in content_type else "ogg" if "ogg" in content_type else "wav" if "wav" in content_type else "webm"
    r = httpx.post(f"{GROQ}/audio/transcriptions", headers={"Authorization": f"Bearer {key}"}, timeout=25,
                   files={"file": (f"audio.{ext}", audio, content_type)},
                   data={"model": "whisper-large-v3-turbo", "language": lang[:2], "response_format": "json", "temperature": "0"})
    r.raise_for_status()
    return r.json().get("text", "").strip()
