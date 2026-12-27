"""HTTP API for rooms. Mounted by app.py. Text only; the caller's role always comes from the member token."""
import hmac
import logging
import os
import re
import time
from collections import defaultdict, deque
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend import budget, rooms
from backend.rooms import RoomError, hash_token

log = logging.getLogger("dactylovox.rooms")
router = APIRouter(prefix="/api")

# ---------------------------------------------------------------------------------------------
# repository wiring (tests replace it with app.dependency_overrides[get_repo])
# ---------------------------------------------------------------------------------------------
_repo = None
_repo_ready = False


def get_repo() -> rooms.Repo:
    global _repo, _repo_ready
    if not _repo_ready:
        _repo, _repo_ready = rooms.repo_from_env(), True
    if _repo is None:
        raise HTTPException(503, "rooms_disabled")
    return _repo


def reset_repo():
    global _repo, _repo_ready
    _repo, _repo_ready = None, False


_avail = {"at": 0.0, "ok": False}


def rooms_available(force=False) -> bool:
    """Used by /api/health so the UI can hide the room features. Cached for 20 s."""
    if not force and time.time() - _avail["at"] < 20:
        return _avail["ok"]
    try:
        ok = get_repo().ping()
    except HTTPException:
        ok = False
    except Exception:
        ok = False
    _avail.update(at=time.time(), ok=ok)
    return ok


# ---------------------------------------------------------------------------------------------
# rate limits (best effort, per warm instance, separate buckets)
# ---------------------------------------------------------------------------------------------
_hits = defaultdict(deque)
LIMITS = {  # bucket -> (env var, default per minute)
    "create": ("ROOMS_CREATE_PER_MIN", 10),   # create + join: strict, per IP
    "poll": ("ROOMS_POLL_PER_MIN", 120),      # generous, per token
    "msg": ("ROOMS_MSG_PER_MIN", 60),         # moderate, per token
    "live": ("ROOMS_LIVE_PER_MIN", 240),      # live captions are throttled client-side to ~150/min
}


from backend.netutil import client_ip  # noqa: E402  (trusted client IP: see netutil.py)


def limit(bucket: str, by: str = "token"):
    env, default = LIMITS[bucket]

    def dep(request: Request):
        per_min = int(os.environ.get(env, default))
        if by == "ip":  # create / join: low volume, so the shared (database) counter is affordable and stops multi-instance bypass
            if budget.count("rooms_" + bucket, client_ip(request), budget.minute()) > per_min:
                raise HTTPException(429, "rate_limited", headers={"Retry-After": "30"})
            return
        key = request.headers.get("x-member-token") or client_ip(request)  # polls and messages: per instance, no extra DB round trip
        q, now = _hits[(bucket, key)], time.time()
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= per_min:
            raise HTTPException(429, "rate_limited", headers={"Retry-After": str(max(1, int(60 - (now - q[0]))))})
        q.append(now)
        if len(_hits) > 20000:  # keep memory bounded on a long-lived instance
            for k in [k for k, v in _hits.items() if not v or now - v[-1] > 60]:
                _hits.pop(k, None)
    return dep


# ---------------------------------------------------------------------------------------------
# models (extra fields are rejected: a client cannot smuggle in a role or room)
# ---------------------------------------------------------------------------------------------
Lang = Literal["en", "ur"]
_CTRL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f\u2028\u2029]")


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", _CTRL.sub(" ", s)).strip()


class CreateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["signer", "hearing"] = "signer"
    lang: Lang = "en"


class JoinIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lang: Lang = "en"


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    accept: bool


class MsgIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["sentence", "word", "caption", "reply", "sos", "ack", "board", "pain"]
    text: str = Field(min_length=1, max_length=rooms.MAX_TEXT)
    lang: Lang = "en"
    client_id: str = Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")

    @field_validator("text")
    @classmethod
    def _text(cls, v):
        v = _clean(v)
        if not v:
            raise ValueError("empty text")
        return v


class LiveIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(max_length=rooms.MAX_TEXT)

    @field_validator("text")
    @classmethod
    def _text(cls, v):
        return _clean(v)


# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------
def norm_code(code: str) -> str:
    c = (code or "").strip().upper()
    if len(c) != rooms.CODE_LEN or any(ch not in rooms.ALPHABET for ch in c):
        raise HTTPException(404, "room_not_found")
    return c


def member_hash(token: Optional[str]) -> str:
    if not token or len(token) > 128:
        raise HTTPException(401, "missing_token")
    return hash_token(token)


def run(fn, *a, **k):
    try:
        return fn(*a, **k)
    except RoomError as e:
        raise HTTPException(e.status, e.code)
    except HTTPException:
        raise
    except Exception:  # database down, timeout, ...
        log.exception("rooms backend failure")
        raise HTTPException(503, "db_unavailable")


# ---------------------------------------------------------------------------------------------
# endpoints
# ---------------------------------------------------------------------------------------------
_purge = {"at": 0.0}


def maybe_purge(repo, every: float = 60.0, force: bool = False):
    """Expired rooms are deleted on create, on join and (at most once a minute per instance) on poll; the daily cron is the safety net."""
    now = time.time()
    if not force and now - _purge["at"] < every:
        return
    _purge["at"] = now
    try:
        repo.purge_expired()
    except Exception:
        log.warning("purge failed", exc_info=True)


@router.post("/rooms", dependencies=[Depends(limit("create", "ip"))])
def create_room(b: CreateIn, repo: rooms.Repo = Depends(get_repo)):
    maybe_purge(repo, force=True)
    token = rooms.new_token()
    for _ in range(8):
        code = rooms.new_code()
        if run(repo.create_room, code, hash_token(token), b.role, b.lang):
            return {"code": code, "token": token, "role": b.role, "ttl_hours": rooms.ROOM_TTL_HOURS}
    raise HTTPException(503, "no_free_code")


@router.post("/rooms/{code}/decision", dependencies=[Depends(limit("msg"))])
def decide_join(code: str, b: DecisionIn, x_member_token: Optional[str] = Header(None), repo: rooms.Repo = Depends(get_repo)):
    """The person who opened the room accepts or rejects whoever joined with the code."""
    code, th = norm_code(code), member_hash(x_member_token)
    return {"result": run(repo.decide, code, th, b.accept)}


@router.post("/rooms/{code}/join", dependencies=[Depends(limit("create", "ip"))])
def join_room(code: str, b: JoinIn, repo: rooms.Repo = Depends(get_repo)):
    code = norm_code(code)
    maybe_purge(repo, force=True)
    token = rooms.new_token()
    r = run(repo.join_room, code, hash_token(token), b.lang)
    return {"token": token, "role": r["role"], "peer_online": r["peer_online"], "code": code, "status": r["status"]}


@router.post("/rooms/{code}/messages", dependencies=[Depends(limit("msg"))])
def post_message(code: str, b: MsgIn, x_member_token: Optional[str] = Header(None), repo: rooms.Repo = Depends(get_repo)):
    code, th = norm_code(code), member_hash(x_member_token)
    return {"id": run(repo.add_message, code, th, b.kind, b.text, b.lang, b.client_id)}


@router.get("/rooms/{code}/poll", dependencies=[Depends(limit("poll"))])
def poll(code: str, after: int = Query(0, ge=0, le=2**62), seen: int = Query(0, ge=0, le=2**62),
         x_member_token: Optional[str] = Header(None), repo: rooms.Repo = Depends(get_repo)):
    code, th = norm_code(code), member_hash(x_member_token)
    maybe_purge(repo)
    return run(repo.poll, code, th, after, seen)


@router.put("/rooms/{code}/live", dependencies=[Depends(limit("live"))])
def put_live(code: str, b: LiveIn, x_member_token: Optional[str] = Header(None), repo: rooms.Repo = Depends(get_repo)):
    code, th = norm_code(code), member_hash(x_member_token)
    run(repo.set_live, code, th, b.text)
    return {"ok": True}


@router.post("/rooms/{code}/leave", dependencies=[Depends(limit("msg"))])
def leave(code: str, x_member_token: Optional[str] = Header(None), repo: rooms.Repo = Depends(get_repo)):
    code, th = norm_code(code), member_hash(x_member_token)
    run(repo.leave, code, th)
    return {"ok": True}


@router.delete("/rooms/{code}", dependencies=[Depends(limit("msg"))])
def delete_conversation(code: str, x_member_token: Optional[str] = Header(None), repo: rooms.Repo = Depends(get_repo)):
    """'Delete this conversation now': removes the room and, by cascade, every message and live caption."""
    code, th = norm_code(code), member_hash(x_member_token)
    run(repo.delete_room, code, th)
    return {"ok": True}


@router.get("/cron/cleanup")
def cron_cleanup(authorization: Optional[str] = Header(None), repo: rooms.Repo = Depends(get_repo)):
    """Daily Vercel cron. Vercel sends 'Authorization: Bearer $CRON_SECRET' when CRON_SECRET is set."""
    secret = os.environ.get("CRON_SECRET")
    if not secret:
        raise HTTPException(503, "cron_disabled")
    if not hmac.compare_digest((authorization or "").encode(), f"Bearer {secret}".encode()):
        raise HTTPException(401, "unauthorized")
    return {"deleted": run(repo.purge_expired)}
