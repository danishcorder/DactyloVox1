"""Client IP for rate limiting. Never trust a header the client can set.

* On Vercel the platform overwrites X-Forwarded-For (documented: https://vercel.com/docs/headers/request-headers),
  so its first entry is the real client.
* Anywhere else X-Forwarded-For is client-controlled and is IGNORED, unless you declare how many trusted proxies
  sit in front of the app with TRUSTED_PROXY_HOPS=n; then the n-th entry from the RIGHT is used (the one your
  own proxy appended).
* Otherwise the socket address is used.
"""
import os
from fastapi import Request


def client_ip(request: Request, env=None) -> str:
    env = env if env is not None else os.environ
    xff = [p.strip() for p in (request.headers.get("x-forwarded-for") or "").split(",") if p.strip()]
    if env.get("VERCEL"):
        return request.headers.get("x-vercel-forwarded-for", "").split(",")[0].strip() or (xff[0] if xff else "") or _socket(request)
    try:
        hops = int(env.get("TRUSTED_PROXY_HOPS", "0"))
    except ValueError:
        hops = 0
    if hops > 0 and len(xff) >= hops:
        return xff[-hops]
    return _socket(request)


def _socket(request: Request) -> str:
    return request.client.host if request.client else "?"
