"""Rooms, members, messages and live captions: the shared conversation state.

TEXT ONLY. Video, audio and hand landmarks never reach this module.

Two interchangeable repositories sit behind the small `Repo` interface:
  * PgRepo     - Neon Postgres via psycopg 3 (use the POOLED connection string).
  * MemoryRepo - in-process fake used by the unit tests and by local two-window dev
                 (DEV_MEMORY_ROOMS=1). It is NOT for serverless: every instance would have its own memory.

Every method that needs a member takes the SHA-256 hash of the member token. The API layer hashes the
header value, so the database never holds a usable token. The role of the caller always comes from the
member row, never from the request body.
"""
import hashlib
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Callable, Dict, Optional

ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"  # no 0 O 1 I L: easy to read aloud and to type
CODE_LEN = 6
ROOM_TTL_HOURS = 12
ONLINE_SECS = 15       # peer counts as online if it polled this recently
LIVE_FRESH_SECS = 20   # interim captions / typing text older than this are not shown
ROLES = ("signer", "hearing")
KINDS = ("sentence", "word", "caption", "reply", "sos", "ack", "board", "pain")
# Who may post what (enforced server-side; the client's claimed role is never used).
# "board" = a phrase-board tap, "pain" = a structured pain report (voice-loss mode). Only the person who cannot speak posts them.
ROLE_KINDS = {"signer": {"word", "sentence", "reply", "sos", "board", "pain"}, "hearing": {"caption", "ack"}}
MAX_TEXT = 400


class RoomError(Exception):
    """Carries an HTTP status and a short machine code for the API layer."""

    def __init__(self, status: int, code: str):
        super().__init__(code)
        self.status, self.code = status, code


def new_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LEN))


def new_token() -> str:
    return secrets.token_urlsafe(24)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def other_role(role: str) -> str:
    return "hearing" if role == "signer" else "signer"


def _iso(dt) -> str:
    return dt.astimezone(timezone.utc).isoformat() if isinstance(dt, datetime) else str(dt)


class Repo:
    """Interface. All methods are synchronous and short; FastAPI runs them in its thread pool."""

    def ping(self) -> bool: raise NotImplementedError
    def purge_expired(self) -> int: raise NotImplementedError
    def hit(self, bucket: str, key: str, win: int) -> int: raise NotImplementedError  # shared counter: returns the new count
    def decide(self, code, token_hash, accept: bool) -> str: raise NotImplementedError  # room opener accepts/rejects the pending joiner
    def create_room(self, code: str, token_hash: str, role: str, lang: str) -> bool: raise NotImplementedError
    def join_room(self, code: str, token_hash: str, lang: str) -> dict: raise NotImplementedError
    def add_message(self, code, token_hash, kind, text, lang, client_id, allowed=ROLE_KINDS) -> int: raise NotImplementedError
    def poll(self, code, token_hash, after=0, seen=0, limit=100) -> dict: raise NotImplementedError
    def set_live(self, code, token_hash, text: str) -> None: raise NotImplementedError
    def leave(self, code, token_hash) -> None: raise NotImplementedError
    def delete_room(self, code, token_hash) -> None: raise NotImplementedError


# --------------------------------------------------------------------------------------------------
# Neon Postgres
# --------------------------------------------------------------------------------------------------
class PgRepo(Repo):
    """One short-lived connection per call. The Neon pooler (pgbouncer, transaction mode) does not
    support prepared statements, so prepare_threshold=None. TLS is always required unless the URL
    sets sslmode itself (only useful for a local test database)."""

    def __init__(self, url: str):
        self.url = url

    def _conn(self):
        import psycopg
        from psycopg.rows import dict_row
        kw = dict(row_factory=dict_row, connect_timeout=5, prepare_threshold=None)
        if "sslmode=" not in self.url:
            kw["sslmode"] = "require"
        return psycopg.connect(self.url, **kw)

    @staticmethod
    def _auth(conn, code, th, touch=True, allow_pending=False):
        r = conn.execute(
            "select m.role, m.lang, m.status, (r.expires_at <= now()) as expired "
            "from members m join rooms r on r.code = m.room_code where m.token = %s and m.room_code = %s",
            (th, code)).fetchone()
        if not r:
            raise RoomError(401, "invalid_token")
        if r["expired"]:
            raise RoomError(410, "room_expired")
        if r["status"] != "active" and not allow_pending:
            raise RoomError(403, "pending_approval" if r["status"] == "pending" else "rejected")
        if touch:
            conn.execute("update members set last_seen = now() where token = %s", (th,))
        return r

    def ping(self) -> bool:
        try:
            with self._conn() as c:
                c.execute("select 1")
            return True
        except Exception:
            return False

    def purge_expired(self) -> int:
        with self._conn() as c:
            n = c.execute("delete from rooms where expires_at <= now()").rowcount
            c.execute("delete from rate_hits where at < now() - interval '2 days'")
            return n

    def hit(self, bucket, key, win) -> int:
        with self._conn() as c:
            return c.execute("insert into rate_hits(bucket, key, win, n) values (%s, %s, %s, 1) "
                             "on conflict (bucket, key, win) do update set n = rate_hits.n + 1 returning n", (bucket, key, win)).fetchone()["n"]

    def create_room(self, code, token_hash, role, lang) -> bool:
        with self._conn() as c:
            if not c.execute("insert into rooms(code) values (%s) on conflict do nothing returning code", (code,)).fetchone():
                return False
            c.execute("insert into members(token, room_code, role, lang) values (%s, %s, %s, %s)",
                      (token_hash, code, role, lang))
            return True

    def join_room(self, code, token_hash, lang) -> dict:
        with self._conn() as c:
            room = c.execute("select (expires_at <= now()) as expired from rooms where code = %s for update", (code,)).fetchone()
            if not room:
                raise RoomError(404, "room_not_found")
            if room["expired"]:
                raise RoomError(410, "room_expired")
            ms = c.execute(
                "select role, status, last_seen > now() - %s * interval '1 second' as online from members "
                "where room_code = %s and status <> 'rejected'", (ONLINE_SECS, code)).fetchall()
            if len(ms) >= 2:
                raise RoomError(409, "room_full")
            active = [m for m in ms if m["status"] == "active"]
            role = other_role(ms[0]["role"]) if ms else "signer"
            status = "pending" if active else "active"   # an empty room has nobody to ask
            c.execute("insert into members(token, room_code, role, lang, status) values (%s, %s, %s, %s, %s)",
                      (token_hash, code, role, lang, status))
            return {"role": role, "peer_online": bool(active and active[0]["online"]), "status": status}

    def decide(self, code, token_hash, accept) -> str:
        with self._conn() as c:
            self._auth(c, code, token_hash)  # only an active member can decide
            row = c.execute("select token from members where room_code = %s and status = 'pending' limit 1 for update", (code,)).fetchone()
            if not row:
                raise RoomError(404, "no_pending")
            c.execute("update members set status = %s where token = %s", ("active" if accept else "rejected", row["token"]))
            return "accepted" if accept else "rejected"

    def add_message(self, code, token_hash, kind, text, lang, client_id, allowed=ROLE_KINDS) -> int:
        with self._conn() as c:
            me = self._auth(c, code, token_hash)
            if kind not in allowed.get(me["role"], ()):
                raise RoomError(403, "kind_not_allowed")
            row = c.execute(
                "insert into messages(room_code, role, kind, text, lang, client_id) values (%s, %s, %s, %s, %s, %s) "
                "on conflict (room_code, client_id) do nothing returning id",
                (code, me["role"], kind, text, lang, client_id)).fetchone()
            if not row:  # same client_id again: idempotent, return the original id
                row = c.execute("select id from messages where room_code = %s and client_id = %s", (code, client_id)).fetchone()
            return int(row["id"])

    def poll(self, code, token_hash, after=0, seen=0, limit=100) -> dict:
        with self._conn() as c:
            me = self._auth(c, code, token_hash, touch=False, allow_pending=True)
            if me["status"] == "rejected":
                raise RoomError(403, "rejected")
            if me["status"] == "pending":  # waiting for the opener: see nothing, just keep the seat warm
                c.execute("update members set last_seen = now() where token = %s", (token_hash,))
                return {"status": "pending", "messages": [], "live": {}, "peer_online": False, "peer_cursor": {"delivered": 0, "seen": 0},
                        "role": me["role"], "server_time": datetime.now(timezone.utc).isoformat()}
            mx = c.execute("select coalesce(max(id), 0) as m from messages where room_code = %s", (code,)).fetchone()["m"]
            c.execute(
                "update members set last_seen = now(), delivered_id = greatest(delivered_id, %s), "
                "seen_id = greatest(seen_id, %s) where token = %s", (min(after, mx), min(seen, mx), token_hash))
            msgs = c.execute(
                "select id, role, kind, text, lang, client_id, created_at from messages "
                "where room_code = %s and id > %s order by id limit %s", (code, after, limit)).fetchall()
            live = c.execute(
                "select role, text from live where room_code = %s and text <> '' "
                "and updated_at > now() - %s * interval '1 second'", (code, LIVE_FRESH_SECS)).fetchall()
            peer = c.execute(
                "select last_seen > now() - %s * interval '1 second' as online, delivered_id, seen_id "
                "from members where room_code = %s and token <> %s and status = 'active'", (ONLINE_SECS, code, token_hash)).fetchone()
            pending = c.execute("select 1 from members where room_code = %s and status = 'pending' limit 1", (code,)).fetchone()
        return {
            "status": "active", "pending_join": bool(pending),
            "messages": [{**m, "created_at": _iso(m["created_at"])} for m in msgs],
            "live": {r["role"]: r["text"] for r in live},
            "peer_online": bool(peer and peer["online"]),
            "peer_cursor": {"delivered": int(peer["delivered_id"]) if peer else 0, "seen": int(peer["seen_id"]) if peer else 0},
            "role": me["role"],
            "server_time": datetime.now(timezone.utc).isoformat(),
        }

    def set_live(self, code, token_hash, text) -> None:
        with self._conn() as c:
            me = self._auth(c, code, token_hash)
            c.execute(
                "insert into live(room_code, role, text, updated_at) values (%s, %s, %s, now()) "
                "on conflict (room_code, role) do update set text = excluded.text, updated_at = now()",
                (code, me["role"], text))

    def leave(self, code, token_hash) -> None:
        with self._conn() as c:
            self._auth(c, code, token_hash, touch=False, allow_pending=True)
            c.execute("delete from members where token = %s", (token_hash,))
            if not c.execute("select 1 from members where room_code = %s limit 1", (code,)).fetchone():
                c.execute("delete from rooms where code = %s", (code,))

    def delete_room(self, code, token_hash) -> None:
        with self._conn() as c:
            self._auth(c, code, token_hash, touch=False)
            c.execute("delete from rooms where code = %s", (code,))  # cascades to members, messages, live

    # test helper (integration tests only)
    def force_expire(self, code) -> None:
        with self._conn() as c:
            c.execute("update rooms set expires_at = now() - interval '1 minute' where code = %s", (code,))


# --------------------------------------------------------------------------------------------------
# In-memory fake (tests + local dev)
# --------------------------------------------------------------------------------------------------
class MemoryRepo(Repo):
    def __init__(self, clock: Callable[[], float] = time.time):
        self.clock = clock
        self.lock = threading.RLock()
        self.rooms: Dict[str, dict] = {}
        self.members: Dict[str, dict] = {}   # token_hash -> member
        self.messages: Dict[str, list] = {}  # code -> [msg]
        self.live: Dict[tuple, dict] = {}    # (code, role) -> {text, at}
        self._next_id = 0
        self.hits: Dict[tuple, int] = {}

    def ping(self) -> bool:
        return True

    def _auth(self, code, th, touch=True, allow_pending=False):
        m = self.members.get(th)
        if not m or m["room"] != code or code not in self.rooms:
            raise RoomError(401, "invalid_token")
        if self.rooms[code]["expires"] <= self.clock():
            raise RoomError(410, "room_expired")
        if m.get("status", "active") != "active" and not allow_pending:
            raise RoomError(403, "pending_approval" if m["status"] == "pending" else "rejected")
        if touch:
            m["last_seen"] = self.clock()
        return m

    def _drop(self, code):
        self.rooms.pop(code, None)
        self.messages.pop(code, None)
        for k in [k for k in self.live if k[0] == code]:
            del self.live[k]
        for t in [t for t, m in self.members.items() if m["room"] == code]:
            del self.members[t]

    def hit(self, bucket, key, win) -> int:
        with self.lock:
            if len(self.hits) > 50000:
                self.hits.clear()  # the fake is for tests and local dev only
            self.hits[(bucket, key, win)] = self.hits.get((bucket, key, win), 0) + 1
            return self.hits[(bucket, key, win)]

    def purge_expired(self) -> int:
        with self.lock:
            dead = [c for c, r in self.rooms.items() if r["expires"] <= self.clock()]
            for c in dead:
                self._drop(c)
            return len(dead)

    def create_room(self, code, token_hash, role, lang) -> bool:
        with self.lock:
            if code in self.rooms:
                return False
            now = self.clock()
            self.rooms[code] = {"created": now, "expires": now + ROOM_TTL_HOURS * 3600}
            self.messages[code] = []
            self.members[token_hash] = {"room": code, "role": role, "lang": lang, "last_seen": now, "delivered": 0, "seen": 0, "status": "active"}
            return True

    def join_room(self, code, token_hash, lang) -> dict:
        with self.lock:
            room = self.rooms.get(code)
            if not room:
                raise RoomError(404, "room_not_found")
            if room["expires"] <= self.clock():
                raise RoomError(410, "room_expired")
            ms = [m for m in self.members.values() if m["room"] == code and m["status"] != "rejected"]
            if len(ms) >= 2:
                raise RoomError(409, "room_full")
            active = [m for m in ms if m["status"] == "active"]
            role = other_role(ms[0]["role"]) if ms else "signer"
            status = "pending" if active else "active"
            online = bool(active and self.clock() - active[0]["last_seen"] <= ONLINE_SECS)
            self.members[token_hash] = {"room": code, "role": role, "lang": lang, "last_seen": self.clock(), "delivered": 0, "seen": 0, "status": status}
            return {"role": role, "peer_online": online, "status": status}

    def decide(self, code, token_hash, accept) -> str:
        with self.lock:
            self._auth(code, token_hash)
            pend = next((m for m in self.members.values() if m["room"] == code and m["status"] == "pending"), None)
            if not pend:
                raise RoomError(404, "no_pending")
            pend["status"] = "active" if accept else "rejected"
            return "accepted" if accept else "rejected"

    def add_message(self, code, token_hash, kind, text, lang, client_id, allowed=ROLE_KINDS) -> int:
        with self.lock:
            me = self._auth(code, token_hash)
            if kind not in allowed.get(me["role"], ()):
                raise RoomError(403, "kind_not_allowed")
            for m in self.messages[code]:
                if m["client_id"] == client_id:
                    return m["id"]
            self._next_id += 1
            self.messages[code].append({"id": self._next_id, "role": me["role"], "kind": kind, "text": text, "lang": lang,
                                        "client_id": client_id, "created_at": _iso(datetime.fromtimestamp(self.clock(), timezone.utc))})
            return self._next_id

    def poll(self, code, token_hash, after=0, seen=0, limit=100) -> dict:
        with self.lock:
            me = self._auth(code, token_hash, touch=False, allow_pending=True)
            if me["status"] == "rejected":
                raise RoomError(403, "rejected")
            if me["status"] == "pending":
                me["last_seen"] = self.clock()
                return {"status": "pending", "messages": [], "live": {}, "peer_online": False, "peer_cursor": {"delivered": 0, "seen": 0},
                        "role": me["role"], "server_time": datetime.now(timezone.utc).isoformat()}
            msgs = self.messages[code]
            mx = msgs[-1]["id"] if msgs else 0
            me["last_seen"] = self.clock()
            me["delivered"] = max(me["delivered"], min(after, mx))
            me["seen"] = max(me["seen"], min(seen, mx))
            peer = next((m for t, m in self.members.items() if m["room"] == code and t != token_hash and m["status"] == "active"), None)
            pending = any(m["room"] == code and m["status"] == "pending" for m in self.members.values())
            live = {r: v["text"] for (c, r), v in self.live.items()
                    if c == code and v["text"] and self.clock() - v["at"] <= LIVE_FRESH_SECS}
            return {
                "status": "active", "pending_join": pending,
                "messages": [dict(m) for m in msgs if m["id"] > after][:limit],
                "live": live,
                "peer_online": bool(peer and self.clock() - peer["last_seen"] <= ONLINE_SECS),
                "peer_cursor": {"delivered": peer["delivered"] if peer else 0, "seen": peer["seen"] if peer else 0},
                "role": me["role"],
                "server_time": datetime.now(timezone.utc).isoformat(),
            }

    def set_live(self, code, token_hash, text) -> None:
        with self.lock:
            me = self._auth(code, token_hash)
            self.live[(code, me["role"])] = {"text": text, "at": self.clock()}

    def leave(self, code, token_hash) -> None:
        with self.lock:
            self._auth(code, token_hash, touch=False, allow_pending=True)
            del self.members[token_hash]
            if not any(m["room"] == code for m in self.members.values()):
                self._drop(code)

    def delete_room(self, code, token_hash) -> None:
        with self.lock:
            self._auth(code, token_hash, touch=False)
            self._drop(code)

    def force_expire(self, code) -> None:
        with self.lock:
            self.rooms[code]["expires"] = self.clock() - 60


def repo_from_env(env=None) -> Optional[Repo]:
    """DATABASE_URL -> Neon. DEV_MEMORY_ROOMS=1 -> in-memory (local dev only, ignored on Vercel). Else None."""
    import os
    env = env if env is not None else os.environ
    if env.get("DEV_MEMORY_ROOMS") == "1" and not env.get("VERCEL"):
        return MemoryRepo()
    url = env.get("DATABASE_URL")
    return PgRepo(url) if url else None
