# Playtest report

## How it was tested

- Real browser sessions: the installed Microsoft Edge (Edg/158.0.4370.45), headless, driven over the DevTools protocol. Every player is a separate browser context with its own storage, and clicks are real mouse events that fail if the target is covered.
- Request-level checks (marked "api") call the game server directly, for cases a well-behaved page cannot produce.
- Each run starts a private copy of the server on 127.0.0.1 with temporary data files. The live game and its data were not touched.
- "Before" is the working tree as it stood before this audit (git ref `refs/audit/baseline`). "After" is the current code. Same scripts, same machine, Node v24.16.0.

Reproduce from the repository root (needs Edge and a Maps key in `.env`; each run uses Google Maps loads on that key):

```
node audit/03-testing/tests/scenarios.mjs after
node audit/03-testing/tests/scenarios.mjs after "^G1"   # one subset
node audit/03-testing/tests/capture.mjs after           # full two-player match with screenshots
```

## Totals

| Run | Total | Passed | Failed | Blocked |
|---|---|---|---|---|
| Before | 54 | 44 | 10 | 0 |
| After | 54 | 54 | 0 | 0 |

Bugs found by these playtests: 10. Resolved: 10. Regressions (passed before, not after): 0.

Automated tests (`npm test`): 48 passed, 0 failed.

## Bugs found, and their result

| ID | Scenario | What happened before | Change | After |
|---|---|---|---|---|
| G05 | A very long answer is rejected, not cut down to something valid | Expected values to be strictly equal: 200 !== 400 | CR: long guesses are rejected, not cut to four characters | PASS |
| G11 | A delayed, older server reply never rolls the screen back | the guess vanished when the old reply arrived | Requests are numbered; older replies are ignored | PASS |
| G12 | One check-in that never comes back does not freeze the game | guest: timed out waiting for DUD.phase=='round' | Each check-in is given up after 8 s | PASS |
| G14 | A lost connection is shown to the player | guest: timed out waiting for /reconnect/connection/offline/i.test($('duel').innerText) | Connection lost notice | PASS |
| C03 | A guest can leave from the final standings and the host sees them go | Play again should be unavailable with one player false !== true | Play again disabled until a second player is there | PASS |
| M03 | Three full lobbies behind one shared address (a school or office) are not rate-limited | 505 of 1290 check-ins refused 505 !== 0 | Seated players limited per seat | PASS |
| I02 | 1280×800: the photo, the answer box and the clue map are on screen together | bottom edges [558,665,946] of 800 | Photo and clue map sized to the window | PASS |
| I05 | A friend who opens the invite link on a phone learns the duel code and what to do | the phone screen says only: ICAOdle isn't ready for phones yet We're still working on it. For now, please play on a computer. | Phone screen shows the duel code | PASS |
| I07 | Played over plain http on the local network (as the README describes), a guest stays in the duel | host: timed out waiting for DUD&&DUD.phase=='wait'&&DUD.code | Player ids made with crypto.getRandomValues, which works over plain http | PASS |
| I08 | In a 700 px window, a missed guess in a solo game shows feedback | nothing on screen shows the miss | Guesses and clues strip in narrow windows | PASS |

## Every scenario

| ID | Group | Type | Scenario | Before | After |
|---|---|---|---|---|---|
| L01 | Lobby | browser | A player creates a lobby and gets a 4-letter code | PASS | PASS |
| L02 | Lobby | browser | A second player joins by code and both screens show two players | PASS | PASS |
| L03 | Lobby | browser | An invalid code is refused with a clear message | PASS | PASS |
| L04 | Lobby | api | A closed (expired) lobby cannot be joined | PASS | PASS |
| L05 | Lobby | api | Eight simultaneous joins: exactly four are let in (five seats) | PASS | PASS |
| L06 | Lobby | browser | A guest joins and immediately leaves: the host is back to one player | PASS | PASS |
| L07 | Lobby | browser | The host leaves before the start: the guest is told the lobby closed | PASS | PASS |
| L08 | Lobby | browser | The host refreshes in the lobby: same lobby, same seat, guest unaffected | PASS | PASS |
| L09 | Lobby | browser | The host closes the tab: the guest is told within 15 seconds | PASS | PASS |
| L10 | Lobby | api | Only the host can start, and a repeated start is refused | PASS | PASS |
| L11 | Lobby | browser | Double-clicking Create makes one lobby | PASS | PASS |
| L12 | Lobby | api | Joining twice with the same player id takes one seat | PASS | PASS |
| L13 | Lobby | api | Names keep letters and numbers only; a symbols-only name is refused | PASS | PASS |
| L14 | Lobby | browser | A lobby shows who else is in it by name | PASS | PASS |
| G01 | Gameplay | browser | Both players answer at the same moment: both score, both screens agree | PASS | PASS |
| G02 | Gameplay | browser | A second answer within 3 seconds is locked, with the wait shown | PASS | PASS |
| G03 | Gameplay | api | Repeating the same wrong airport is refused and not counted twice | PASS | PASS |
| G04 | Gameplay | browser | An empty answer sends nothing and costs nothing | PASS | PASS |
| G05 | Gameplay | api | A very long answer is rejected, not cut down to something valid | FAIL | PASS |
| G06 | Gameplay | api | Invalid characters and unknown codes are refused without a lock | PASS | PASS |
| G07 | Gameplay | api | Twenty rapid submissions: only one is accepted | PASS | PASS |
| G08 | Gameplay | api | A correct answer cannot be scored twice | PASS | PASS |
| G09 | Gameplay | api | The answer is not sent to players during the round | PASS | PASS |
| G10 | Gameplay | api | An answer at the very end of the timer scores at least one point; after it, refused | PASS | PASS |
| G11 | Gameplay | browser | A delayed, older server reply never rolls the screen back | FAIL | PASS |
| G12 | Gameplay | browser | One check-in that never comes back does not freeze the game | FAIL | PASS |
| G13 | Gameplay | browser | A refresh during a round brings the player back with the same score | PASS | PASS |
| G14 | Gameplay | browser | A lost connection is shown to the player | FAIL | PASS |
| G15 | Gameplay | browser | After a short disconnection the game carries on and the notice clears | PASS | PASS |
| G16 | Gameplay | browser | A player gone for 25 seconds is shown as gone, then rejoins their seat | PASS | PASS |
| G17 | Gameplay | browser | A server restart mid-game ends the duel with an explanation on both screens | PASS | PASS |
| G18 | Gameplay | browser | 800 ms of network delay: the game is still playable | PASS | PASS |
| G19 | Gameplay | api | Sabotage cannot be sent without winning it, and forged fields are ignored | PASS | PASS |
| G20 | Gameplay | api | A trivia answer cannot be changed by sending it again | PASS | PASS |
| G21 | Security | api | Other players' ids are never sent, so a player cannot act as someone else | PASS | PASS |
| G22 | Security | api | A stranger with the code cannot guess, start or read the game | PASS | PASS |
| G23 | Security | api | Malformed and oversized requests are rejected and the server stays up | PASS | PASS |
| G24 | Security | api | A request from another website is refused | PASS | PASS |
| C01 | Completion | api | One player abandons mid-game: the other carries on to the next round | PASS | PASS |
| C02 | Completion | api | The last two answers together end the round once | PASS | PASS |
| C03 | Completion | browser | A guest can leave from the final standings and the host sees them go | FAIL | PASS |
| C04 | Completion | api | Rematch needs two players and resets every score | PASS | PASS |
| C05 | Completion | api | Everyone goes silent: the lobby closes by itself | PASS | PASS |
| M01 | Concurrency | api | Ten lobbies of two (20 sessions) play at once without crossing over | PASS | PASS |
| M02 | Concurrency | api | Sixty rapid join-and-leave cycles leave the lobby clean | PASS | PASS |
| M03 | Concurrency | api | Three full lobbies behind one shared address (a school or office) are not rate-limited | FAIL | PASS |
| I01 | Devices | browser | A lobby can be created and started with the keyboard alone | PASS | PASS |
| I02 | Devices | browser | 1280×800: the photo, the answer box and the clue map are on screen together | FAIL | PASS |
| I03 | Devices | browser | 700 px wide window: no sideways scrolling and the answer box is reachable | PASS | PASS |
| I04 | Devices | browser | 200% zoom (640×400 CSS px): Start and Main Menu can be clicked | PASS | PASS |
| I05 | Devices | browser | A friend who opens the invite link on a phone learns the duel code and what to do | FAIL | PASS |
| I06 | Devices | browser | No script errors during a duel | PASS | PASS |
| I07 | Devices | browser | Played over plain http on the local network (as the README describes), a guest stays in the duel | FAIL | PASS |
| I08 | Devices | browser | In a 700 px window, a missed guess in a solo game shows feedback | FAIL | PASS |

## Full match captured in two browsers

`capture.mjs` played a five-round duel with a host and a guest on both versions, with no script errors in either. Screenshots: `../evidence/before`, `../evidence/after`; the match in order, with timings: `../evidence/gameplay-before`, `../evidence/gameplay-after` (`timeline.json`).

## Limitations

- One machine and a local server: no real network latency, packet loss or Cloudflare tunnel. Network faults were simulated in the browser.
- Edge (Chromium) only. No Firefox, Safari or real phones; phone cases use an emulated screen.
- No video: no recording tool is installed. The gameplay evidence is a sequence of screenshots.
- Concurrency went up to 20 sessions in 10 lobbies, 8 simultaneous joins, 60 join/leave cycles and 15 players behind one address. This is not a load test.
- Airports are random, so screenshots differ in imagery between runs.
- The production site was not tested.
