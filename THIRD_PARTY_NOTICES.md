# Third-party notices

Licences below are as recorded by each upstream project. Re-check them before redistributing
this project or shipping a build that bundles any of these.

## Bundled in this repository
| Component | Licence | Where |
|---|---|---|
| qrcode-generator 1.4.4 (Kazuhiko Arase) | MIT. "QR Code" is a registered trademark of Denso Wave Incorporated. | `public/vendor/qrcode-generator-1.4.4.js`, unmodified |

## Loaded at runtime from third-party hosts (not bundled)
| Component | Host | Licence |
|---|---|---|
| MediaPipe Tasks Vision 0.10.14 (JS + WASM) | cdn.jsdelivr.net | Apache-2.0 (verify before self-hosting) |
| MediaPipe hand_landmarker model (float16) | storage.googleapis.com | Google model licence: **verify** the model card before self-hosting or redistributing |

## Python runtime dependencies (installed, not bundled)
FastAPI (MIT), Uvicorn (BSD-3-Clause), httpx (BSD-3-Clause), python-dotenv (BSD-3-Clause),
psycopg 3 (LGPL-3.0, used unmodified as a library).

## Development and test dependencies
pytest (MIT), NumPy (BSD-3-Clause), jsdom (MIT).

## Hosted services (terms apply to what we send them; see `public/privacy.html`)
Groq API (models openai/gpt-oss-20b, openai/gpt-oss-120b, whisper-large-v3-turbo), Neon, Vercel.

## Not used, removed
`edge-tts` (an unofficial client for a Microsoft online voice service) was removed.
