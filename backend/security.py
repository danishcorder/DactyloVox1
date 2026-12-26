"""Security headers. One source of truth: the FastAPI middleware (API + local dev) and vercel.json (static files
served by the CDN) must carry the same values; tests/test_security.py fails if they drift apart.

CSP notes (what the app really loads):
  * scripts: our own files, plus the MediaPipe code from cdn.jsdelivr.net (wasm needs 'wasm-unsafe-eval')
  * connect: our API, jsDelivr (MediaPipe wasm), storage.googleapis.com (hand model)
  * no inline script anywhere; inline *style* is allowed because the UI sets style properties from script
  * no framing (frame-ancestors), no <base>, no plugins, forms only to ourselves
Referrer-Policy is no-referrer because room codes travel in the URL (?room=CODE).
"""
CSP = "; ".join([
    "default-src 'self'",
    "script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://cdn.jsdelivr.net https://storage.googleapis.com",
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
])
HEADERS = {
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Strict-Transport-Security": "max-age=31536000",
}


def headers(report_only: bool = False) -> dict:
    h = dict(HEADERS)
    if report_only:  # CSP_REPORT_ONLY=1: log violations in the browser console instead of blocking
        h["Content-Security-Policy-Report-Only"] = h.pop("Content-Security-Policy")
    return h
