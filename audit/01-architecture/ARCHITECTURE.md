# ICAOdle architecture (as found, 4 December 2026)

Baseline audited: the working tree on branch `icaodle-game` at commit `9b72d5b` plus the uncommitted work of that day, saved as git ref `refs/audit/baseline`.

## System overview

ICAOdle is an airport-guessing game: the player sees a satellite photo and names the airport's ICAO code. It has a daily puzzle, three practice formats and a live **Duel** for 2–5 players.

| Area | What it is |
|---|---|
| Frontend | One page, `index.html` (one inline script, no framework, no build step), `style.css`, `sfx.mjs` |
| Backend | `server.js`, Node's `http` module, one process |
| Database | None. `data.json` (daily sets and scores), `feedback.jsonl`, `reports.jsonl`, `shares/` on disk. Duels live in memory |
| Accounts / auth | None. A random player id in `sessionStorage` (duel seat) or `localStorage` (daily score) |
| Real-time transport | HTTP polling of `POST /api/duel`: every 0.7 s in a round, 1.2 s otherwise. No WebSockets |
| Matchmaking | None. A host creates a lobby and shares a 4-letter code or invite link |
| Third parties | Google Maps JavaScript API (imagery), zippopotam.us (ZIP lookup, server side), `uisfx` (the only npm dependency) |
| Deployment | Docker (`node:22-alpine`, non-root, `/data` volume), intended to sit behind a Cloudflare tunnel |
| Build | None. `build-*.js` are manual data generators |
| Tests | `node --test`, five files. No lint or type checking |
| Logging / monitoring | `console.error` for failures; Docker healthcheck on `/api/states` |

## Components

```mermaid
flowchart LR
  subgraph Browser
    UI[index.html<br/>screens, duel client, trivia] --> SFX[sfx.mjs + uisfx]
    UI --> GM[Google Maps JS]
  end
  UI -- "GET page, static, /api/*" --> S[server.js]
  UI -- "POST /api/duel (polling)" --> S
  S --> MEM[(Duels, rate limits, ZIP cache<br/>in memory)]
  S --> DISK[(data.json, feedback.jsonl,<br/>reports.jsonl, shares/)]
  S --> JSON[(airports, trivia, learn,<br/>state shapes, water)]
  S -- ZIP lookup --> Z[zippopotam.us]
  GM --> G[Google]
```

| Component | Responsibility |
|---|---|
| `server.js` `handle()` | Security headers, rate limits, routing |
| `duelTick(d)` | The only place a duel changes phase; run on every request and every 30 s |
| `duelView(d, id)` | Builds what one player may see (answer hidden until the round ends) |
| `triviaTick` / `triviaAct` | Waiting-room quiz; the winner earns a sabotage |
| `sabAct` | Validates and records a sabotage |
| Client `duLoop` → `duPost` → `duShow` | Poll, then redraw the whole duel screen from the reply |
| Client `duTick` | Per animation frame: clock, countdown, submit lock |

## Multiplayer flow

```mermaid
sequenceDiagram
  participant H as Host page
  participant S as Server (authoritative)
  participant G as Guest page
  H->>S: create {id, name}
  S-->>H: view (phase wait, code)
  G->>S: join {id, code, name}
  loop every 0.7–1.2 s
    H->>S: sync
    G->>S: sync
    S-->>H: view for host
    S-->>G: view for guest
  end
  H->>S: start (host only, 2+ players)
  G->>S: guess {g}
  S-->>G: scored by the server, or refused (409 / 429 / 400)
  H-)S: bye (sendBeacon when the page closes)
```

## Game state lifecycle

```mermaid
stateDiagram-v2
  [*] --> wait: create
  wait --> cd: host starts (2+)
  cd --> round: 3 s
  round --> pause: 60 s, or everyone solved
  pause --> round: 6 s, rounds left
  pause --> over: after round 5
  round --> over: everyone gone
  over --> cd: host plays again
  wait --> closed: host leaves, closes the page (8 s) or is silent (60 s)
  closed --> [*]: deleted after 30 s
```

**Authority.** All game state, timing, answers and scores are on the server. The client only sends intentions. Conflicting updates cannot interleave on the server: Node runs each request body handler to completion.

**Reconnection.** The seat (player id) is remembered per tab, and in `localStorage` for 20 minutes with browser locks so a second tab is a new player. A silent player is marked gone after 20 s in a game (kept on the board) or removed in the lobby.

## Data relationships

There is no database. In memory: `duels[code] → {players[id], order[], phase, round state, trivia, reactions, sabotage effects}`. On disk: `data.json = {first, sets["day:mode"], used[mode], scores["day:mode"][playerId], right[...]}`.

## Why it is built this way (kept as is)

- **Polling instead of WebSockets**: no dependency, works through the tunnel, and at five players per game the cost is small. Not changed.
- **One file front end, one file server**: no build step to run or break. Not changed.
- **In-memory duels**: games are short. The cost is that a restart ends them (documented in the code).

## Critical dependencies

Google Maps (the game cannot be played without imagery, and each page load is billable beyond the free tier), a single Node process, and the local disk for scores.

## Architectural risks

| Risk | Effect |
|---|---|
| One process, memory-only duels | A restart or crash ends every duel; cannot run two instances |
| Rate limits keyed on client address | Behind Docker's port forwarding every visitor can share one address (confirmed, see SEC-01) |
| `data.json` rewritten synchronously on each new score | Blocks the event loop as it grows |
| The satellite photo itself gives the place away | A scripted client could look it up (acknowledged in `server.js`) |
| Daily answers are sent to the browser | Daily scores are not cheat-proof (acknowledged in `server.js`) |
| Tests slice source text by line prefixes | Reformatting can break tests without a defect |

## Not investigated

The production deployment behind Cloudflare (no access, and out of bounds), Google Cloud key restrictions, and real phone hardware.
