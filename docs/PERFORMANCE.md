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

## Not done
Start-up still waits for `/api/health`. On a slow serverless cold start the splash can stay up until `boot.js` removes it at 8 s.
