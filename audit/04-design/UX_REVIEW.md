# UX review of the duel and its entry points

Evidence: `../evidence/before/` and `../evidence/after/` (same script, same viewports, real Edge sessions). Satellite imagery differs between runs because airports are picked at random.

## What already works

Clear dark theme and amber accent; a 4-letter code and invite link; the three-column duel (you, the airport, everyone else); a countdown, a visible answer lock, and an answer banner each round; keyboard-only play (I01).

## Changed

| ID | Problem (screenshot) | Change | Why it helps |
|---|---|---|---|
| UX-01 | At 1280×800 the clue map starts below the answer box and runs off the screen: bottom edge at 946 px of 800 (`before/09`) | In a duel on computers the logo shrinks and the photo and clue map are sized to the window. The layout is otherwise unchanged (`after/09`) | Photo, answer box and clues are visible together; no scrolling during a 60 s round (I02) |
| UX-02 | A miss is reported only in small type in the far-left column (`before/11`) | The result is also said under the answer box: "KLAX is cold: 2,449 mi away, look northeast" | Feedback appears where the player is looking, in words |
| UX-03 | The waiting room shows an empty clock bar and "0 pts" for everyone (`before/06`) | Both hidden until the game starts | Less to read; the code, players and Start stand out |
| UX-04 | Losing the network changes nothing on screen (`before/20`) | A "Connection lost. Reconnecting…" pill (`after/20`) | The player knows what is happening |
| UX-05 | An invite opened on a phone is a dead end with no code (`before/25`) | The same screen now shows the duel code and says to open it on a computer (`after/25`) | The invitation is not lost. Phones are still not supported |
| UX-06 | Final standings with nobody left offers "Play again", which fails | "Waiting for players · code XXXX", disabled | Says what is needed to continue |
| UX-07 | Narrow windows show no clues or history in solo games | The guesses-and-clues strip appears | The game is playable at 700 px and 200% zoom |

## Mobile

The game deliberately blocks phones ("isn't ready for phones yet"). That decision was **not** overridden. Before lifting it, these need design and testing on real devices: the three-column duel, the on-screen keyboard covering the photo, pinch and pan on the map, the trivia card (desktop only today), and the clue map's label size.

## Recommended next (not done)

1. A phone layout for the duel, then lift the gate. Today an invited friend on a phone cannot play. There are no analytics to say how often that happens.
2. A visible "ready" state in the lobby, if hosts report starting too early. There is none today; the host decides.
3. Make the Sabotage button say what it does ("Cloud cover"), and explain the reward before the trivia starts.
4. Show round-by-round points for the podium's top three.
5. Accessibility: announce airport search selection (CR-12), label the Clue button's cost (CR-13), run a contrast and screen-reader pass.

## Not assessed

Colour contrast with a measuring tool, screen readers, real touch devices, browsers other than Edge (Chromium).
