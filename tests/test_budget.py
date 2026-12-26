"""Hard Groq budget, shared counters (database), per-IP daily cap, fallback when the database is down."""
import os, sys
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from fastapi.testclient import TestClient
import app as appmod
from backend import budget, llm, rooms, rooms_api

c = TestClient(appmod.app)


class FakeResp:
    status_code = 200
    def raise_for_status(self): pass
    def json(self): return {"choices": [{"message": {"content": "Hello there."}}]}


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    budget.reset(); rooms_api.reset_repo()
    monkeypatch.setenv("GROQ_API_KEY", "test-key"); monkeypatch.delenv("DATABASE_URL", raising=False); monkeypatch.delenv("DEV_MEMORY_ROOMS", raising=False)
    yield
    budget.reset(); rooms_api.reset_repo()


@pytest.fixture
def groq(monkeypatch):
    calls = []
    monkeypatch.setattr(llm.httpx, "post", lambda *a, **k: (calls.append(1), FakeResp())[1])
    return calls


def test_daily_cap_is_hard_and_falls_back_like_no_key(monkeypatch, groq):
    monkeypatch.setenv("GROQ_DAILY_CAP", "2")
    out = [llm.chat([{"role": "user", "content": "hi"}]) for _ in range(5)]
    assert out[:2] == ["Hello there.", "Hello there."] and out[2:] == [None, None, None]
    assert len(groq) == 2, "no HTTP call may leave after the cap"
    r = c.post("/api/polish", json={"words": ["water", "please"], "lang": "en"})
    assert r.status_code == 200 and r.json()["engine"] in ("rules", "verbatim")   # user still gets a sentence
    assert len(groq) == 2


def test_cap_zero_switches_the_model_off(monkeypatch, groq):
    monkeypatch.setenv("GROQ_DAILY_CAP", "0")
    assert llm.chat([{"role": "user", "content": "hi"}]) is None and groq == []
    assert c.post("/api/transcribe?lang=en", content=b"x" * 100, headers={"content-type": "audio/webm"}).status_code == 503


def test_every_groq_call_is_counted_including_retries(monkeypatch):
    # a 400 on the first variant triggers a second HTTP call for gpt-oss models: both must count
    class R400(FakeResp):
        status_code = 400
    seq = [R400(), FakeResp()]; calls = []
    monkeypatch.setattr(llm.httpx, "post", lambda *a, **k: (calls.append(1), seq[min(len(calls) - 1, 1)])[1])
    monkeypatch.setenv("GROQ_DAILY_CAP", "100"); monkeypatch.setenv("GROQ_MODEL", "openai/gpt-oss-20b")
    assert llm.chat([{"role": "user", "content": "x"}]) == "Hello there."
    assert budget.count("groq_day", "all", budget.day()) == len(calls) + 1   # +1 is this probe


def test_counters_are_shared_through_the_repo_not_the_process():
    repo = rooms.MemoryRepo(); rooms_api._repo, rooms_api._repo_ready = repo, True
    assert [budget.count("b", "1.2.3.4", 7) for _ in range(3)] == [1, 2, 3]
    assert repo.hits[("b", "1.2.3.4", 7)] == 3, "the counter must live in the shared store"
    # a second 'instance' with no local memory sees the same number
    budget.reset(); assert budget.count("b", "1.2.3.4", 7) == 4


def test_database_failure_falls_back_to_local_counting_instead_of_crashing():
    class Broken(rooms.MemoryRepo):
        def hit(self, *a): raise RuntimeError("db down")
    rooms_api._repo, rooms_api._repo_ready = Broken(), True
    assert [budget.count("b", "k", 1) for _ in range(3)] == [1, 2, 3]
    assert c.post("/api/translate", json={"text": "hello"}).status_code == 200


def test_per_ip_daily_cap(monkeypatch):
    monkeypatch.setenv("LLM_IP_DAILY", "2"); monkeypatch.setattr(appmod, "LIMIT", 1000)
    codes = [c.post("/api/translate", json={"text": "hello"}).status_code for _ in range(4)]
    assert codes == [200, 200, 429, 429]


def test_pg_counter_uses_one_atomic_upsert():
    seen = []
    class Cur:
        rowcount = 0
        def fetchone(self): return {"n": 5}
    class Conn:
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def execute(self, sql, params=None): seen.append((" ".join(sql.split()), params)); return Cur()
    repo = rooms.PgRepo("postgresql://example/none"); repo._conn = lambda: Conn()
    assert repo.hit("groq_day", "all", 20000) == 5
    sql, params = seen[0]
    assert "insert into rate_hits" in sql and "on conflict (bucket, key, win) do update set n = rate_hits.n + 1 returning n" in sql
    assert params == ("groq_day", "all", 20000)
    repo.purge_expired(); assert any("delete from rate_hits" in s for s, _ in seen)


def test_migration_004_matches_the_code():
    sql = (ROOT / "migrations" / "004_rate_hits.sql").read_text().lower()
    for part in ("create table if not exists rate_hits", "primary key (bucket, key, win)", "at timestamptz"):
        assert part in sql
    assert "ip" in sql and "2 days" in (ROOT / "backend" / "rooms.py").read_text()


def test_create_limit_is_per_ip_and_not_dodged_by_spoofed_header(monkeypatch):
    repo = rooms.MemoryRepo(); appmod.app.dependency_overrides[rooms_api.get_repo] = lambda: repo
    monkeypatch.setenv("ROOMS_CREATE_PER_MIN", "2")
    try:
        codes = [c.post("/api/rooms", json={"role": "signer", "lang": "en"}, headers={"X-Forwarded-For": f"9.9.9.{i}"}).status_code for i in range(4)]
    finally:
        appmod.app.dependency_overrides.clear()
    assert codes[:2] == [200, 200] and codes[2:] == [429, 429], codes
