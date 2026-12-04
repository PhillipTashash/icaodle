# Security review

Tested locally only. Nothing was sent to the production site. No key or secret appears in these reports or screenshots.

## Findings

| ID | Severity | Finding | Reproduction | Root cause | Action | Verification |
|---|---|---|---|---|---|---|
| SEC-01 | **High** | Behind Docker's port forwarding, every visitor can count as one address and share one rate limit | Against the local container, 32 requests each claiming a different `cf-connecting-ip` hit the single 30/min limit on the 31st | The proxy header is believed only from loopback; Docker forwarding presents a bridge address | **Fix available, not switched on.** New opt-in `TRUST_PROXY=1`. Enable only if the port is reachable by the tunnel alone (bind `127.0.0.1`). Needs the owner's decision: it is a deployment change | Reproduced on the running container |
| SEC-02 | **High** | Players behind one address (school, office) are rate limited out of duels | 3 full lobbies from one address: 505 of 1,290 check-ins refused | One per-address limit of 800/min for all duel traffic | Seated players are limited per seat (300/min); strangers, joins and creates stay limited per address | M03 fail → pass; `test/audit.test.mjs` confirms strangers and a flooding seat are still refused |
| SEC-03 | Medium | `/api/share` lets anyone host a PNG under the game's domain (10/min per address, newest 2,000 kept, 400 KB each) | Post any PNG to the route | By design, no account | Open. Consider rendering the card on the server, or a delete/report path | Code review |
| SEC-04 | Low | Daily scores can be forged; the daily answers are sent to the browser | Post any score with a new id | No accounts | Accepted and documented in the code. Revisit before any leaderboard or prize | Code review |
| SEC-05 | Low | A scripted client could find a duel answer from the photo's coordinates (nudged by about 400 m) | Match coordinates to a public airport list (the test harness does exactly this) | The satellite view reveals the place | Open. Only a server-rendered image would stop it | Playtest harness |
| SEC-06 | Info | The Google Maps key is visible to the browser | `/api/config` | Required by Maps JS | Restrict it by referrer and API in Google Cloud, and set a budget alert. Not checked (no access) | Code review |
| SEC-07 | Info | `/api/feedback`, `/api/reports`, `/api/reset` are local-only, so they refuse even the owner when run in Docker | Call from the host machine | Same cause as SEC-01 | Read the files from the volume | Code review |

## Rate limit change, in full

A request to `/api/duel` that names a duel in which the sender's id is already seated is counted per seat (300 a minute). Every other request is counted per address as before (800 a minute). Seats can only be obtained through create and join, which stay limited per address (and create to 20 a minute, 300 duels in all). The 900-per-address overall limit still applies to every other route.

## Checks that passed

| Area | Result |
|---|---|
| Server authority | Scores, timing, phases and answers are decided only on the server (G07–G10, C02) |
| Replay and duplicates | Repeated guesses, starts, trivia answers and joins are rejected or ignored (G03, G07, G08, G20, L10, L12) |
| Impersonation | Other players' ids are never sent to a client (G21); strangers with a code cannot act (G22) |
| Malformed input | Rejected without taking the server down (G23) |
| Cross-site requests | Refused (G24) |
| Injection | Names are letters and numbers only; text shown as HTML is escaped; page has a nonce Content-Security-Policy |
| Headers | `nosniff`, frame denial, referrer policy, permissions policy, HSTS when proxied over https |
| Container | Non-root user, `no-new-privileges`, memory and process limits |
| Secrets | `.env` is ignored by git and Docker; a search of the git history found no Google key |
| CORS | No cross-origin headers are sent |

## Not tested

Production, the Cloudflare configuration, Google Cloud key restrictions, dependency advisories (`npm audit` not run), denial-of-service resistance and any load beyond the sessions listed in the playtest report.
