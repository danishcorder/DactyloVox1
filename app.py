"""DactyloVox API (FastAPI). Vercel auto-detects `app` here; static files live in public/."""
import os, time
from pathlib import Path
from typing import List, Optional

try:
    from dotenv import load_dotenv
    load_dotenv()
except Exception:
    pass

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend import budget, llm, rooms_api, security
from backend.netutil import client_ip

# API docs are closed in production (they list every endpoint for free); set ENABLE_DOCS=1 locally if you want them
_docs = os.environ.get("ENABLE_DOCS") == "1" and not os.environ.get("VERCEL")
app = FastAPI(title="DactyloVox", version="3.0", docs_url="/api/docs" if _docs else None, redoc_url=None,
              openapi_url="/api/openapi.json" if _docs else None)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    for k, v in security.headers(os.environ.get("CSP_REPORT_ONLY") == "1").items():
        resp.headers.setdefault(k, v)
    if "Cache-Control" not in resp.headers and request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"  # room messages and health must never be cached
    return resp


# ---- abuse guard for the LLM-backed endpoints: per IP per minute, per IP per day (shared across instances through the
# database when there is one, see backend/budget.py). The global Groq budget is enforced separately in llm.py.
LIMIT = int(os.environ.get("RATE_LIMIT_PER_MIN", "45"))


def limiter(request: Request):
    ip = client_ip(request)
    if budget.count("llm_min", ip, budget.minute()) > LIMIT:
        raise HTTPException(429, "Too many requests, slow down a little.", headers={"Retry-After": "30"})
    if budget.count("llm_day", ip, budget.day()) > budget.ip_daily_cap():
        raise HTTPException(429, "Daily limit reached for this connection. Try again tomorrow.", headers={"Retry-After": "3600"})


class Polish(BaseModel):
    words: List[str] = Field(max_length=20)
    lang: str = "en"
    context: str = Field("", max_length=400)


class Suggest(BaseModel):
    heard: str = Field(min_length=1, max_length=400)
    lang: str = "en"


class Translate(BaseModel):
    text: str = Field(min_length=1, max_length=400)
    to: str = "ur"


class Turn(BaseModel):
    role: str
    content: str


class Chat(BaseModel):
    message: str = Field(min_length=1, max_length=800)
    history: Optional[List[Turn]] = None
    lang: str = "en"


app.include_router(rooms_api.router)  # two-device rooms (Neon Postgres); /api/rooms/*, /api/cron/cleanup


@app.get("/api/health")
def health():
    return {"ok": True, "llm": llm.configured(), "model": llm.fast_model() if llm.configured() else None,
            # false when DATABASE_URL is missing or the database is down: the UI then hides the room features
            "rooms": rooms_api.rooms_available(),
            "feedback_url": os.environ.get("FEEDBACK_URL", "")}


@app.post("/api/polish", dependencies=[Depends(limiter)])
def polish(b: Polish):
    return llm.polish(b.words, b.lang, b.context)


@app.post("/api/suggest", dependencies=[Depends(limiter)])
def suggest(b: Suggest):
    return llm.suggest(b.heard, b.lang)


@app.post("/api/translate", dependencies=[Depends(limiter)])
def translate(b: Translate):
    return llm.translate(b.text, b.to)


@app.post("/api/assistant", dependencies=[Depends(limiter)])
def assistant(b: Chat):
    return llm.assist(b.message, [t.model_dump() for t in b.history] if b.history else None, b.lang)


@app.post("/api/transcribe", dependencies=[Depends(limiter)])
async def transcribe(request: Request, lang: str = "en"):
    audio = await request.body()
    if not audio or len(audio) > 3_500_000:
        raise HTTPException(413, "audio missing or too large")
    try:
        text = await run_in_threadpool(llm.transcribe, audio, request.headers.get("content-type", "audio/webm"), lang)
    except Exception as e:
        raise HTTPException(503, f"transcription unavailable: {e}")
    return {"text": text}


# Local dev only: on Vercel the CDN serves public/ directly.
if not os.environ.get("VERCEL"):
    app.mount("/", StaticFiles(directory=Path(__file__).parent / "public", html=True), name="public")
