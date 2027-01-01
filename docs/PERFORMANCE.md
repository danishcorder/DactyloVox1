# Performance: start-up

Measured 2027-01-01 on a build machine, **not on a real phone**. Server: `node server.js` behind a test proxy that gzips text the
way Vercel's CDN does. Vercel cold starts and real mobile networks are not included.

## Time until the landing buttons are usable (splash gone)
Headless Chromium, cold cache, CPU slowed 4x, 150 ms latency, 1.6 Mbps down. Median of 7 loads.

| Build | Time |
|---|---|
| Before (main at the merge of PR #3) | 2318 ms |
| + starter signs load in parallel | 1847 ms |
| + `modulepreload` for boot modules | 1602 ms |
| + vocabulary cards drawn only when visible | 1476 ms |

## Lighthouse 12, mobile preset, median of 3
| | Before | After |
|---|---|---|
| Performance score | 0.82 | 0.95 |
| Largest contentful paint | 2.7 s | 2.3 s |
| Total blocking time | 549 ms | 192 ms |
| Accessibility score (landing page only) | 1.0 | 1.0 |

Single runs vary by a few hundred milliseconds. Re-measure on a low-end Android phone before quoting these to customers.

## Health check no longer blocks start-up
Same setup, measured in one later session (this machine varies by about 250 ms between sessions).

| Time until the buttons are usable | Before | After |
|---|---|---|
| Normal server | 1721 ms | 1475 ms |
| `/api/health` answers after 5 s (weak signal, stalled request) | 6659 ms | 1558 ms |

## Not done
On Vercel every request, including static files, goes through `server.js` (see `vercel.json`), so a serverless cold start still
delays the first page load. Serving `public/` from the CDN would avoid that; it needs the security headers moved into
`vercel.json` and a deploy to verify, so it is not changed here.
