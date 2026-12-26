"""Shared counters for abuse limits and the hard Groq budget.

Counters live in the same Postgres as the rooms (table rate_hits, migration 004), so every serverless instance
sees the same numbers. If the database is unavailable the counters fall back to per-instance memory: still a
limit, just not a shared one. Nothing here stores anything but a bucket name, an IP (or "all") and a count.
"""
import logging
import os
import threading
import time

log = logging.getLogger("dactylovox.budget")
_lock = threading.Lock()
_mem: dict = {}


def reset():  # tests
    with _lock:
        _mem.clear()


def _repo():
    from backend import rooms_api
    try:
        return rooms_api.get_repo()
    except Exception:
        return None


def count(bucket: str, key: str, win: int) -> int:
    """Increment and return the counter for (bucket, key, window)."""
    r = _repo()
    if r is not None:
        try:
            return r.hit(bucket, key, win)
        except Exception as e:  # database hiccup: do not take the API down, fall back to local memory
            log.warning("shared counter unavailable, using local memory: %s", e)
    with _lock:
        if len(_mem) > 50000:
            _mem.clear()
        k = (bucket, key, win)
        _mem[k] = _mem.get(k, 0) + 1
        return _mem[k]


def minute() -> int: return int(time.time() // 60)
def day() -> int: return int(time.time() // 86400)


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def groq_daily_cap() -> int: return _int("GROQ_DAILY_CAP", 1500)       # HTTP calls to Groq per UTC day, all users together
def ip_daily_cap() -> int: return _int("LLM_IP_DAILY", 300)           # LLM-backed requests per IP per UTC day


def allow_groq_call() -> bool:
    """Called before EVERY HTTP request to Groq. False = budget spent: callers behave exactly as if no key were set."""
    cap = groq_daily_cap()
    if cap <= 0:
        return False
    return count("groq_day", "all", day()) <= cap
