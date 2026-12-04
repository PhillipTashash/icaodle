# ICAOdle audit: executive summary

December 2026.

## What was reviewed

The duel (multiplayer) from lobby to rematch, the server, a read-through of the single-player code, security of the server and container, the interface on desktop, narrow windows and an emulated phone, and basic performance.

## The original

A working five-round duel for 2 to 5 players with a strong identity, and the server correctly in charge of scores, timing and answers. The weak points were what happened when things went wrong: slow or lost connections, shared networks, play over a local network, and smaller windows.

## Result

| | Before | After |
|---|---|---|
| Playtests passed | 44 of 54 | 54 of 54 |
| Automated tests | 44 | 48 |
| Sound downloaded after the first click | 8.7 MB | 4.2 MB |
| Findings fixed / open | | 11 / 18 |

## Before and after

Screenshots are in `evidence/before` and `evidence/after` under the same file names.

| Screen | Problem | Change | Why | Files |
|---|---|---|---|---|
| Main menu | None found that needed changing | None | The identity and entry points work | `01` |
| Creating and joining a lobby | Over plain http on a local network, no duel could be created | Player ids work without https | The setup the README describes now works | `02`–`05` |
| Waiting room | Empty clock bar and zero scores | Hidden until the game starts | Code, players and Start stand out | `06`, `07` |
| Gameplay at 1280×800 | Clue map ran off the screen | Photo and map sized to the window | No scrolling mid-round | `09`, `10` |
| Answer submission | A miss shows only in small type at the side | None: an added sentence under the answer box was removed at the owner's request | | `11` |
| Score and opponent feedback | A slow reply could erase a guess; a hung request froze the game | Replies ordered; requests time out | The screen stays truthful | `12`–`16` |
| Match completion | "Play again" offered with nobody left | Disabled, with the lobby code. The podium shown in both captures was added just before this audit | No dead-end button | `17`, `18` |
| Rematch | Worked | Unchanged | | `19` |
| Lost connection | Nothing on screen | "Connection lost. Reconnecting…" | The player knows why | `20` |
| Mobile | Invite on a phone showed no code | Code shown; phones still blocked | The invitation is not lost | `24`, `25` |
| Narrow window, solo | A miss showed nothing | Guesses and clues strip | The game is playable | `28` |

## Also changed

Players behind one address are no longer rate limited out of duels; over-long answers are rejected; static files are compressed once and reused; a missing countdown animation and a failed state-list request are handled.

## How it was tested

Real, isolated, headless Edge sessions and direct requests against a private local server, plus the unit tests and a rebuild of the container. Details and limits: `03-testing/PLAYTEST_REPORT.md`, `06-validation/FINAL_VALIDATION.md`.

## Unresolved

- **Shared rate limit behind Docker (High).** A fix is ready but off; it needs your confirmation of the deployment.
- Share-image uploads are open to anyone (Medium); daily scores can be forged (accepted for now).
- No phone version. Duels live in memory and end on restart.
- Accessibility gaps in airport search and the clue button.
- Not tested: production, load, real phones, other browsers, Lighthouse, `npm audit`. No video was recorded and no lint or type check exists.

## Next priorities

1. Decide on the proxy setting.
2. A phone layout for the duel.
3. Accessibility fixes (CR-12, CR-13) and the Google Maps failure path (CR-11).
4. Restrict the Maps key and set a billing alert.
5. Basic, privacy-respecting usage counts, so product decisions have evidence.

Before showing the screenshots or deck outside the team, check Google Maps' terms for imagery reuse.

## Documents

- [Architecture](01-architecture/ARCHITECTURE.md)
- [Code review](02-code-review/CODE_REVIEW.md) and [security review](02-code-review/SECURITY_REVIEW.md)
- [Playtest report](03-testing/PLAYTEST_REPORT.md)
- [UX review](04-design/UX_REVIEW.md)
- [Performance](05-performance/PERFORMANCE_REPORT.md)
- [Final validation](06-validation/FINAL_VALIDATION.md)
- [Investor presentation](../investor-presentation/) (PowerPoint and PDF)
