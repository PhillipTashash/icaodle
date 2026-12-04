# Final validation

Run on the final code on 4 December 2026, on one Windows 11 machine.

| Check | Result |
|---|---|
| Automated tests (`npm test`) | 48 passed, 0 failed |
| Browser and request playtests (`scenarios.mjs after`) | 54 of 54 passed (44 of 54 before); no regressions |
| Full two-player, five-round match and rematch (`capture.mjs after`) | Completed; no script errors in any browser |
| Syntax: `server.js`, `sfx.mjs`, the page script in `index.html` | Pass |
| Lint and type check | **Not run**: the project has neither and no tool was installed |
| Production build | `docker compose up -d --build` succeeded; container reports healthy |
| Container routes | `/`, `/style.css`, `/sfx.js`, `/api/config`, `/api/dots`, `/api/states` answer 200; compressed responses decompress to the working-tree stylesheet |
| Container log | No errors or exceptions in the lines checked after the rebuild |
| Browser console on the container | No errors on the menu or while starting a practice map game |
| Desktop 1280×800 duel | Photo, answer box and clue map on screen (I02) |
| 700 px window and 200% zoom | Pass (I03, I04, I08) |
| Phone | Still blocked by design; the invite screen now shows the code (I05, emulated) |
| Data compatibility | No change to the format of the stored files; no migration |

Later changes the owner asked for (one sabotage button for everyone, a countdown notice, no miss sentence, no outline on the clue map, a centred podium) were followed by a new full playtest run (54 of 54) and a new match capture. The cloud animation was restyled after that run; it was checked with the unit tests and captured frames, not with another full run. The narrow-window pair (`28`) predates these changes.

## Full match lifecycle covered

Create, invite, join, start, countdown, five rounds, simultaneous and repeated answers, timeout, reveal, final standings, leave, rematch, host leaving, refresh and reconnect, server restart, lobby expiry. Scenario numbers are in `../03-testing/PLAYTEST_REPORT.md`.

## Not validated

- The production site and the Cloudflare tunnel. Nothing was deployed there by this work beyond rebuilding the local container; if the tunnel points at this container, it now serves the new code.
- Real phones, Firefox, Safari, screen readers, colour contrast.
- Load beyond 20 concurrent sessions; long-running stability.
- Dependency advisories (`npm audit`) and Lighthouse.
- Single-player formats beyond what the playtests and tests touch.

## Open items that need a decision

1. **SEC-01**: behind Docker every visitor can share one rate limit. Turning on `TRUST_PROXY=1` is safe only if the port is reachable by the tunnel alone. Not switched on.
2. The remaining open findings in `../02-code-review/`.
3. Nothing from this work is committed.
