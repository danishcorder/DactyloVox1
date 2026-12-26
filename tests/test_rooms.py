"""Rooms API tests. Run against the in-memory fake repo; set TEST_DATABASE_URL (use a Neon branch!) to run
the very same tests against the real PgRepo as well."""
import os, re, sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ.pop("GROQ_API_KEY", None)
os.environ.pop("VERCEL", None)
from fastapi.testclient import TestClient

import app as appmod
from backend import rooms, rooms_api, budget
from backend.rooms import MemoryRepo, PgRepo

PG_URL = os.environ.get("TEST_DATABASE_URL")


class Clock:
    def __init__(self): self.t = 1_000_000.0
    def __call__(self): return self.t


@pytest.fixture(params=["memory"] + (["pg"] if PG_URL else []))
def repo(request):
    if request.param == "memory":
        r = MemoryRepo(clock=Clock())
        yield r
    else:
        from tools import setup_db
        setup_db.main(PG_URL)
        r = PgRepo(PG_URL)
        yield r
        with r._conn() as c:  # leave the test branch clean
            c.execute("delete from rooms where created_at > now() - interval '1 hour'")


@pytest.fixture
def c(repo, monkeypatch):
    for env, _ in rooms_api.LIMITS.values():
        monkeypatch.delenv(env, raising=False)
    monkeypatch.delenv("CRON_SECRET", raising=False)
    rooms_api._hits.clear(); budget.reset()
    appmod.app.dependency_overrides[rooms_api.get_repo] = lambda: repo
    yield TestClient(appmod.app)
    appmod.app.dependency_overrides.clear()
    rooms_api._hits.clear(); budget.reset()


def H(tok): return {"X-Member-Token": tok}
def cid(n="a"): return f"cid-{n}-{os.urandom(4).hex()}"
def new_room(c, role="signer", lang="en"):
    r = c.post("/api/rooms", json={"role": role, "lang": lang}); assert r.status_code == 200, r.text
    return r.json()
def pair(c, creator="signer"):
    a = new_room(c, creator)
    b = c.post(f"/api/rooms/{a['code']}/join", json={}).json()
    return a, b
def say(c, room, kind, text, n="a", **kw):
    return c.post(f"/api/rooms/{room['code']}/messages", headers=H(room["token"]),
                  json={"kind": kind, "text": text, "client_id": cid(n), **kw})
def poll(c, room, after=0, seen=0):
    r = c.get(f"/api/rooms/{room['code']}/poll", params={"after": after, "seen": seen}, headers=H(room["token"]))
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------------- create / join / roles
def test_code_alphabet_and_length():
    seen = {rooms.new_code() for _ in range(300)}
    assert all(len(x) == 6 and not set(x) & set("01OIL") for x in seen)
    assert set("".join(seen)) <= set(rooms.ALPHABET)


def test_create_join_roles_both_directions(c):
    a, b = pair(c, "signer")
    assert a["role"] == "signer" and b["role"] == "hearing" and b["token"] != a["token"]
    a2, b2 = pair(c, "hearing")
    assert a2["role"] == "hearing" and b2["role"] == "signer"
    assert len(a["code"]) == 6


def test_room_full_unknown_and_malformed_code(c):
    a, _ = pair(c)
    assert c.post(f"/api/rooms/{a['code']}/join", json={}).status_code == 409
    assert c.post("/api/rooms/ZZZZZZ/join", json={}).status_code == 404
    assert c.post("/api/rooms/abc/join", json={}).status_code == 404
    assert c.post("/api/rooms/0OIL10/join", json={}).status_code == 404


def test_join_is_case_insensitive_and_reports_peer_online(c):
    a = new_room(c)
    poll(c, a)  # the creator is polling
    j = c.post(f"/api/rooms/{a['code'].lower()}/join", json={"lang": "ur"}).json()
    assert j["role"] == "hearing" and j["peer_online"] is True


def test_token_is_not_stored_in_clear(c, repo):
    if not isinstance(repo, MemoryRepo):
        pytest.skip("memory repo introspection")
    a = new_room(c)
    assert a["token"] not in repo.members and rooms.hash_token(a["token"]) in repo.members


# ---------------------------------------------------------------- token required
def test_room_code_alone_cannot_post_or_read(c):
    a, b = pair(c)
    url = f"/api/rooms/{a['code']}"
    body = {"kind": "sentence", "text": "hi", "client_id": cid()}
    assert c.post(url + "/messages", json=body).status_code == 401                 # no token
    assert c.post(url + "/messages", json=body, headers=H("x" * 32)).status_code == 401  # wrong token
    assert c.get(url + "/poll").status_code == 401
    assert c.put(url + "/live", json={"text": "hi"}).status_code == 401
    assert c.post(url + "/leave").status_code == 401
    assert c.delete(url).status_code == 401
    other = new_room(c)  # a valid token of ANOTHER room must not work here either
    assert c.post(url + "/messages", json=body, headers=H(other["token"])).status_code == 401
    assert poll(c, a)["messages"] == []  # nothing leaked in


def test_role_comes_from_token_not_body(c):
    a, b = pair(c)
    bad = c.post(f"/api/rooms/{a['code']}/messages", headers=H(a["token"]),
                 json={"kind": "sentence", "text": "x", "client_id": cid(), "role": "hearing"})
    assert bad.status_code == 422                       # extra fields (role, room) are rejected
    assert say(c, a, "caption", "I am hearing").status_code == 403   # signer cannot speak as hearing
    assert say(c, b, "sentence", "I am signer").status_code == 403
    assert say(c, b, "sos", "x").status_code == 403 and say(c, b, "word", "x").status_code == 403
    assert say(c, a, "sentence", "ok").status_code == 200 and say(c, b, "caption", "ok").status_code == 200
    assert {m["role"] for m in poll(c, a)["messages"]} == {"signer", "hearing"}


# ---------------------------------------------------------------- messages
def test_idempotent_by_client_id(c):
    a, b = pair(c)
    body = {"kind": "sentence", "text": "I need water.", "client_id": "same-client-id-1"}
    i1 = c.post(f"/api/rooms/{a['code']}/messages", headers=H(a["token"]), json=body).json()["id"]
    i2 = c.post(f"/api/rooms/{a['code']}/messages", headers=H(a["token"]), json=body).json()["id"]
    assert i1 == i2 and len(poll(c, b)["messages"]) == 1


def test_poll_cursor_returns_only_new(c):
    a, b = pair(c)
    ids = [say(c, a, "word", w, n=w).json()["id"] for w in ("Hello", "I", "Water")]
    assert ids == sorted(ids)
    assert [m["text"] for m in poll(c, b)["messages"]] == ["Hello", "I", "Water"]
    assert [m["text"] for m in poll(c, b, after=ids[0])["messages"]] == ["I", "Water"]
    assert poll(c, b, after=ids[-1])["messages"] == []
    say(c, a, "sentence", "Hello, I want water.")
    assert [m["kind"] for m in poll(c, b, after=ids[-1])["messages"]] == ["sentence"]


def test_receipts_delivered_and_seen_from_peer_cursor(c):
    a, b = pair(c)
    mid = say(c, a, "sentence", "Hello").json()["id"]
    assert poll(c, a)["peer_cursor"] == {"delivered": 0, "seen": 0}      # Sent only
    poll(c, b, after=mid)                                                 # peer received it
    assert poll(c, a)["peer_cursor"] == {"delivered": mid, "seen": 0}    # Delivered
    poll(c, b, after=mid, seen=mid)                                       # peer's screen showed it
    assert poll(c, a)["peer_cursor"] == {"delivered": mid, "seen": mid}  # Seen
    poll(c, b, after=0, seen=0)                                           # cursors never go backwards
    assert poll(c, a)["peer_cursor"]["seen"] == mid
    poll(c, b, after=10**9, seen=10**9)                                   # nor beyond what exists
    assert poll(c, a)["peer_cursor"] == {"delivered": mid, "seen": mid}


def test_live_upsert_clear_and_isolation(c):
    a, b = pair(c)
    assert c.put(f"/api/rooms/{b['code']}/live", headers=H(b["token"]), json={"text": "Do you"}).status_code == 200
    assert poll(c, a)["live"] == {"hearing": "Do you"}
    c.put(f"/api/rooms/{b['code']}/live", headers=H(b["token"]), json={"text": "Do you need water"})
    assert poll(c, a)["live"] == {"hearing": "Do you need water"}
    c.put(f"/api/rooms/{a['code']}/live", headers=H(a["token"]), json={"text": "Hello | I"})
    assert poll(c, b)["live"] == {"hearing": "Do you need water", "signer": "Hello | I"}
    c.put(f"/api/rooms/{b['code']}/live", headers=H(b["token"]), json={"text": ""})
    assert "hearing" not in poll(c, a)["live"]
    assert not any(m["kind"] == "caption" for m in poll(c, a)["messages"])  # interim text never hits the messages table


def test_live_text_goes_stale(c, repo):
    if not isinstance(repo, MemoryRepo):
        pytest.skip("needs the fake clock")
    a, b = pair(c)
    c.put(f"/api/rooms/{b['code']}/live", headers=H(b["token"]), json={"text": "typing"})
    repo.clock.t += rooms.LIVE_FRESH_SECS + 1
    assert poll(c, a)["live"] == {}


def test_peer_online_window(c, repo):
    if not isinstance(repo, MemoryRepo):
        pytest.skip("needs the fake clock")
    a, b = pair(c)
    poll(c, b); assert poll(c, a)["peer_online"] is True
    repo.clock.t += rooms.ONLINE_SECS + 1
    assert poll(c, a)["peer_online"] is False


# ---------------------------------------------------------------- validation
@pytest.mark.parametrize("body", [
    {"kind": "sentence", "text": "x" * 401},
    {"kind": "sentence", "text": ""},
    {"kind": "sentence", "text": "   \n\t  "},
    {"kind": "nope", "text": "x"},
    {"kind": "sentence", "text": "x", "lang": "fr"},
    {"kind": "sentence", "text": "x", "room_code": "AAAAAA"},
])
def test_message_validation(c, body):
    a, _ = pair(c)
    r = c.post(f"/api/rooms/{a['code']}/messages", headers=H(a["token"]), json={"client_id": cid(), **body})
    assert r.status_code == 422


@pytest.mark.parametrize("client_id", ["short", "has space here!", "x" * 65, ""])
def test_client_id_validation(c, client_id):
    a, _ = pair(c)
    r = c.post(f"/api/rooms/{a['code']}/messages", headers=H(a["token"]), json={"kind": "word", "text": "x", "client_id": client_id})
    assert r.status_code == 422


def test_exactly_400_chars_ok_and_control_chars_cleaned(c):
    a, b = pair(c)
    assert say(c, a, "sentence", "y" * 400).status_code == 200
    say(c, a, "sentence", "line1\x00\x07\nline2\u2028end")
    texts = [m["text"] for m in poll(c, b)["messages"]]
    assert texts[0] == "y" * 400 and texts[1] == "line1 line2 end"
    assert c.put(f"/api/rooms/{a['code']}/live", headers=H(a["token"]), json={"text": "z" * 401}).status_code == 422


def test_create_validation(c):
    assert c.post("/api/rooms", json={"role": "admin"}).status_code == 422
    assert c.post("/api/rooms", json={"lang": "xx"}).status_code == 422
    assert c.post("/api/rooms", json={"token": "abc"}).status_code == 422
    assert c.get("/api/rooms/ABCDEF/poll?after=-1", headers=H("x" * 20)).status_code == 422


# ---------------------------------------------------------------- text is never rendered as HTML
EVIL = '<img src=x onerror="alert(1)"><script>alert(2)</script> & "quotes"'


def test_text_is_stored_and_returned_as_plain_text(c):
    a, b = pair(c)
    say(c, a, "sentence", EVIL)
    r = c.get(f"/api/rooms/{a['code']}/poll", headers=H(b["token"]))
    assert r.headers["content-type"].startswith("application/json")  # never text/html
    assert r.json()["messages"][0]["text"] == EVIL                    # verbatim; the client renders with textContent


def test_frontend_never_assigns_message_text_to_innerhtml():
    """Every innerHTML assignment in the room UI must be marked /*static*/ (icons and fixed markup only)."""
    for f in ("room-ui.js", "roomclient.mjs", "strings.mjs", "voice-ui.js", "voice.mjs"):
        src = (ROOT / "public" / f).read_text(encoding="utf-8")
        for n, line in enumerate(src.splitlines(), 1):
            if re.search(r"innerHTML|insertAdjacentHTML|outerHTML|document\.write", line):
                assert "/*static*/" in line, f"{f}:{n} uses HTML injection without /*static*/ review mark: {line.strip()[:100]}"


# ---------------------------------------------------------------- expiry / cleanup / cron
def test_expired_room_is_gone_and_purged_on_next_create(c, repo):
    a, b = pair(c)
    say(c, a, "sentence", "bye")
    repo.force_expire(a["code"])
    assert c.get(f"/api/rooms/{a['code']}/poll", headers=H(a["token"])).status_code == 410
    assert say(c, a, "sentence", "late").status_code == 410
    assert c.post(f"/api/rooms/{a['code']}/join", json={}).status_code in (404, 409, 410)
    new_room(c)  # every create deletes expired rooms (cascade)
    assert c.get(f"/api/rooms/{a['code']}/poll", headers=H(a["token"])).status_code == 401  # member row is gone too
    assert c.post(f"/api/rooms/{a['code']}/join", json={}).status_code == 404


def test_cron_cleanup_is_protected_by_secret(c, repo, monkeypatch):
    assert c.get("/api/cron/cleanup").status_code == 503               # no CRON_SECRET configured: disabled
    monkeypatch.setenv("CRON_SECRET", "s3cret-value")
    assert c.get("/api/cron/cleanup").status_code == 401
    assert c.get("/api/cron/cleanup", headers={"Authorization": "Bearer wrong"}).status_code == 401
    a, _ = pair(c); repo.force_expire(a["code"])
    keep = new_room(c)  # note: this create already purges; make another expired one to test the cron itself
    repo.force_expire(keep["code"])
    r = c.get("/api/cron/cleanup", headers={"Authorization": "Bearer s3cret-value"})
    assert r.status_code == 200 and r.json()["deleted"] >= 1


def test_delete_conversation_and_leave(c):
    a, b = pair(c)
    say(c, a, "sentence", "private")
    assert c.delete(f"/api/rooms/{a['code']}", headers=H(a["token"])).status_code == 200
    assert c.get(f"/api/rooms/{a['code']}/poll", headers=H(b["token"])).status_code == 401  # peer learns it is gone
    x, y = pair(c)
    assert c.post(f"/api/rooms/{x['code']}/leave", headers=H(x["token"])).status_code == 200
    assert c.get(f"/api/rooms/{x['code']}/poll", headers=H(x["token"])).status_code == 401
    assert poll(c, y)["peer_online"] in (True, False)  # the other member can still use the room
    assert c.post(f"/api/rooms/{x['code']}/leave", headers=H(y["token"])).status_code == 200  # last one out deletes the room
    assert c.post(f"/api/rooms/{x['code']}/join", json={}).status_code == 404


# ---------------------------------------------------------------- rate limits
def test_create_and_join_limit_is_strict_per_ip(c):
    codes = [c.post("/api/rooms", json={}).status_code for _ in range(11)]
    assert codes[:10] == [200] * 10 and codes[10] == 429
    r = c.post("/api/rooms", json={}); assert r.status_code == 429 and int(r.headers["Retry-After"]) >= 1
    assert c.post("/api/rooms/ABCDEF/join", json={}).status_code == 429   # join shares the strict bucket


def test_poll_limit_per_token_and_buckets_are_separate(c, monkeypatch):
    monkeypatch.setenv("ROOMS_POLL_PER_MIN", "4"); monkeypatch.setenv("ROOMS_MSG_PER_MIN", "3")
    a, b = pair(c)
    url = f"/api/rooms/{a['code']}/poll"
    assert [c.get(url, headers=H(a["token"])).status_code for _ in range(5)] == [200] * 4 + [429]
    assert c.get(url, headers=H(b["token"])).status_code == 200            # other token has its own budget
    assert say(c, a, "word", "ok", n="1").status_code == 200               # polling exhaustion does not block messages
    say(c, a, "word", "ok", n="2"); say(c, a, "word", "ok", n="3")
    assert say(c, a, "word", "ok", n="4").status_code == 429
    assert c.put(f"/api/rooms/{a['code']}/live", headers=H(a["token"]), json={"text": "x"}).status_code == 200  # live has its own bucket


def test_default_limits_are_sane():
    assert rooms_api.LIMITS["create"][1] == 10 and rooms_api.LIMITS["poll"][1] == 120
    assert rooms_api.LIMITS["create"][1] < rooms_api.LIMITS["msg"][1] < rooms_api.LIMITS["poll"][1]


# ---------------------------------------------------------------- disabled / DB down / Neon connection settings
def test_rooms_disabled_without_database(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False); monkeypatch.delenv("DEV_MEMORY_ROOMS", raising=False)
    appmod.app.dependency_overrides.clear(); rooms_api.reset_repo()
    cl = TestClient(appmod.app)
    r = cl.post("/api/rooms", json={}); assert r.status_code == 503 and r.json()["detail"] == "rooms_disabled"
    assert rooms_api.rooms_available(force=True) is False
    assert cl.get("/api/health").json()["rooms"] is False
    assert cl.get("/api/health").json()["ok"] is True       # single-device mode keeps working
    assert cl.post("/api/polish", json={"words": ["I", "Tired"]}).json()["sentence"] == "I am tired."
    rooms_api.reset_repo()


def test_database_down_is_a_503_not_a_crash():
    class Down(MemoryRepo):
        def ping(self): return False
        def create_room(self, *a, **k): raise ConnectionError("db down")
        def poll(self, *a, **k): raise TimeoutError("db down")
    appmod.app.dependency_overrides[rooms_api.get_repo] = lambda: Down()
    cl = TestClient(appmod.app); rooms_api._hits.clear(); budget.reset()
    assert cl.post("/api/rooms", json={}).json()["detail"] == "db_unavailable"
    assert cl.get("/api/rooms/ABCDEF/poll", headers=H("x" * 20)).status_code == 503
    assert rooms_api.rooms_available(force=True) is False and cl.get("/api/health").json()["rooms"] is False
    appmod.app.dependency_overrides.clear()


def test_dev_memory_flag_is_ignored_on_vercel():
    assert isinstance(rooms.repo_from_env({"DEV_MEMORY_ROOMS": "1"}), MemoryRepo)
    assert rooms.repo_from_env({"DEV_MEMORY_ROOMS": "1", "VERCEL": "1"}) is None
    assert isinstance(rooms.repo_from_env({"DATABASE_URL": "postgresql://u:p@h/db"}), PgRepo)
    assert rooms.repo_from_env({}) is None


def test_pg_connection_uses_pooler_safe_settings(monkeypatch):
    import psycopg
    seen = {}
    monkeypatch.setattr(psycopg, "connect", lambda url, **kw: seen.update(url=url, **kw) or "conn")
    PgRepo("postgresql://u:p@ep-x-pooler.neon.tech/db")._conn()
    assert seen["sslmode"] == "require" and seen["connect_timeout"] == 5 and seen["prepare_threshold"] is None
    seen.clear(); PgRepo("postgresql://u:p@localhost/db?sslmode=disable")._conn()
    assert "sslmode" not in seen          # an explicit sslmode in the URL (local test DB) is respected


def test_migrations_match_the_specified_schema():
    sql = (ROOT / "migrations" / "001_init.sql").read_text().lower()
    for needle in ["create table rooms(", "expires_at timestamptz not null default now() + interval '12 hours'",
                   "role text check (role in ('signer','hearing'))", "check (length(text) <= 400)",
                   "kind in ('sentence','word','caption','reply','sos','ack')", "unique(room_code, client_id)",
                   "primary key(room_code, role)", "create index on messages(room_code, id)"]:
        assert needle in sql, needle
    assert (ROOT / "migrations" / "002_receipts.sql").exists() and "supabase" not in sql


# ---------------------------------------------------------------- voice-loss mode: board + pain kinds
def test_board_and_pain_kinds_only_for_the_person_who_cannot_speak(c):
    a, b = pair(c, "signer")
    for kind in ("board", "pain"):
        assert say(c, a, kind, "I need the nurse").status_code == 200
        r = say(c, b, kind, "I need the nurse")           # staff (hearing role) may not post them
        assert r.status_code == 403 and r.json()["detail"] == "kind_not_allowed"
    got = [m["kind"] for m in poll(c, b)["messages"]]
    assert got == ["board", "pain"]


def test_board_and_pain_are_plain_text_and_length_limited(c):
    a, _ = pair(c)
    assert say(c, a, "pain", "x" * 400).status_code == 200
    assert say(c, a, "pain", "x" * 401).status_code == 422
    assert say(c, a, "board", "   ").status_code == 422


def test_migration_003_allows_the_new_kinds_and_matches_the_code():
    sql = (ROOT / "migrations" / "003_board_kinds.sql").read_text().lower()
    assert "'board'" in sql and "'pain'" in sql and "drop constraint if exists messages_kind_check" in sql
    assert set(rooms.KINDS) == {"sentence", "word", "caption", "reply", "sos", "ack", "board", "pain"}
    for k in rooms.KINDS:
        assert f"'{k}'" in sql
