# Code review

Scope: `server.js` and the duel client were read line by line. The single-player client, `sfx.mjs`, `style.css`, build scripts and tests were covered by one read-only review pass whose findings are listed here; those marked **verified** were also reproduced in a browser or test.

"Before" and "after" playtest IDs refer to `audit/03-testing/PLAYTEST_REPORT.md`.

## Fixed

| ID | Severity | Component | Description and reproduction | Root cause | Fix | Verification |
|---|---|---|---|---|---|---|
| CR-01 | **High** | Duel over plain http on a network address | Open `http://<server-ip>:3000` as the README says and press Create: "bad request". No duel is possible | `crypto.randomUUID` only exists on https and localhost; the fallback `"x"+Math.random()` contains a dot, which the server rejects | Ids from `crypto.getRandomValues` | I07 fail → pass; `test/audit.test.mjs` |
| CR-02 | **High** | Duel client | A slow reply to an earlier check-in redraws over a newer one: your guess vanishes, the screen steps back | Replies applied in arrival order | Requests are numbered; older replies ignored | G11 fail → pass |
| CR-03 | **High** | Duel client | One request that never returns stops all further check-ins; the game freezes | `fetch` without a timeout inside a sequential loop | 8 s timeout | G12 fail → pass |
| CR-04 | Medium | Duel client | With the network down the screen looks live; nothing says why nothing happens | Errors from check-ins were swallowed | "Connection lost. Reconnecting…" notice | G14 fail → pass, G15 pass |
| CR-05 | Medium | Server | `KLAXZZZZZZZZZZ` is accepted as KLAX | Input cut to 4 characters before validation | Validate the whole input | G05 fail → pass |
| CR-06 | Medium | Results screen | With everyone else gone, the host's "Play again" stays enabled and only then errors; the lobby code is hidden behind the popup | Button state ignored player count | Disabled, shows "Waiting for players · code XXXX" | C03 fail → pass |
| CR-07 | **High** | Single player, narrow window or 200% zoom | A missed guess is spent and nothing visible happens: no clue, no history | Clues on the map are hidden under 821 px and the side strip is off for players | The strip is shown in narrow windows | I08 fail → pass (**verified**) |
| CR-08 | Low | Countdown | The number's pop animation never plays | `@keyframes hpop` missing | Added | Present in `style.css` |
| CR-09 | Low | Start-up | If `/api/states` fails or is rate limited, invite and "play again" links do nothing | No error handling | Falls back to an empty list | Code review; `npm test` |
| CR-10 | Medium | Daily score over plain http | Score is never posted | Same cause as CR-01 | Same fix | `test/audit.test.mjs` |

Security fixes (SEC-01, SEC-02) are in `SECURITY_REVIEW.md`; UX changes in `../04-design/UX_REVIEW.md`; performance in `../05-performance/PERFORMANCE_REPORT.md`.

## Open (not fixed)

| ID | Severity | Where | Description | Recommended fix |
|---|---|---|---|---|
| CR-11 | Medium | `index.html` map loading | If Google Maps fails and the player presses Cancel, the game screen stays with no map and later clicks throw; "same airports" is not true for custom games and replays | Keep the fetched set for retry; return to the menu on Cancel |
| CR-12 | Medium | Airport search box | Arrow-key selection is not announced to screen readers | Give options ids and set `aria-activedescendant` |
| CR-13 | Medium | Clue button | Icon only; its cost is in text that is not shown | Put the cost in the tooltip and label |
| CR-14 | Low | Late joiner | Someone joining after a game ends sees the standings of a game they were not in | Send `board` only to players listed in it, and show the waiting room to others |
| CR-15 | Low | Background tabs | Browsers can slow a long-hidden tab's timers to once a minute, near the 20 s / 60 s removal limits. Not reproduced | Test with a 5+ minute hidden tab; consider a Web Worker timer |
| CR-16 | Low | Tab open past midnight | Yesterday is still labelled today | Reload the menu when the day changes |
| CR-17 | Low | ZIP and List popups | Closing during "Looking…" still starts the game | Ignore the reply if the popup was closed |
| CR-18 | Low | Sharing | The result picture uploads on every popup open; slow uploads lose the click permission for copy | Upload when a share button is pressed |
| CR-19 | Low | Input | Too-short airport input is cleared without feedback | Show the existing "bad code" message |
| CR-20 | Low | Trivia card | Rebuilt on every change, dropping keyboard focus | Restore focus after rebuild |
| CR-21 | Info | Dead code | `noise` helpers in `sfx.mjs`; unused CSS (`rfade`, `.note`, `.code`, hidden `#menuBack` rules, overridden popup and menu styles); `/api/learn` and `/api/report` are never called by the page | Delete after a visual check; decide whether the two endpoints are still wanted |
| CR-22 | Info | Docs | README does not mention Duel, ZIP game, Custom List or the phone block; `npm test` description is out of date | Update |

## Structure and maintainability

- `index.html` (about 1,400 lines, one script of globals) and `style.css` (about 950 lines, later blocks overriding earlier ones) are the main maintenance cost. No rewrite is recommended now: there is no build step, and the gain would not be visible to players.
- Many tests slice source text by line prefix. They catch real behaviour but break on reformatting.
- No linter or type checker is configured, so none was run. Syntax is checked with `node --check` and a whole-page compile test (added).
- One runtime dependency (`uisfx` 0.4.0, MIT). `npm audit` was not run, to avoid sending the project's dependency tree to an outside service without being asked.
