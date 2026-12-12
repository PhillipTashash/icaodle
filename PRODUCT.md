# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Both aviation fans (pilots, controllers, plane spotters, airline staff who already know ICAO codes) and casual daily-puzzle players with little aviation knowledge, in roughly equal numbers. Experts compete; newcomers learn as they play.

## Product Purpose
ICAOdle is a daily airport guessing game: players see a US airport on a satellite map (or only its city and state) and guess its ICAO code. Success is a fun daily ritual: a quick, satisfying game people come back to every day and share.

## Positioning
A Wordle-style daily puzzle built on real satellite imagery of real airports, with the same daily set for everyone and a live multiplayer duel against friends.

## Operating Context
- Daily: five major airports a day, the same for everyone, with a date picker to replay earlier days (archive grows one day at a time from when the database was created). New sets at midnight UTC.
- Custom game: random practice rounds by difficulty (Normal, Hard, Extra Hard), optionally limited to one state; a hand-picked list; airports near the player.
- Duel: up to 5 players by invite code or link. Opens with a short trivia quiz whose winner earns a sabotage (cloud cover over the others' map), then five timed rounds scored by speed, with hot/cold distance hints, clues revealed over time (state, then city and nearby airports, then name), reactions, and a final standings podium.
- Played on desktop and laptop browsers today; phones are currently blocked.

## Capabilities and Constraints
- Single page (`index.html`, `style.css`) on a small Node server (`server.js`); duel state by HTTP polling. Runs in Docker.
- Satellite imagery from the Google Maps JavaScript API (key required, billing enabled).
- Airport data from OurAirports (`airports.json`, rebuilt by `build-airports.js`).
- Sound: built-in sound pack plus optional user sound files in `sounds/`, with mute and volume settings.
- Undecided: phone support. Computers come first now; phones should be supported later.

## Brand Commitments
- Name: ICAOdle, with the split-flap "ICAO" letter tiles in the logo.

## Evidence on Hand
- Real airport data and satellite imagery for every round.
- Player feedback has come in informally (for example, duel controls felt scattered; players like seeing others' guesses on the map). No testimonials, user counts or press exist; do not invent any.

## Product Principles
1. A daily ritual first: quick to start, satisfying to finish, worth coming back to tomorrow.
2. Fair to both experts and newcomers: hints and clues let newcomers get there; speed and fewer guesses reward experts.
3. Playing together is part of the fun: show what other players are doing.
4. Keep players' eyes on the airport: controls should be where players expect them, not scattered.

## Accessibility & Inclusion
Respect reduced-motion preferences and keep controls usable by keyboard (existing behavior). No formal standard has been set.
