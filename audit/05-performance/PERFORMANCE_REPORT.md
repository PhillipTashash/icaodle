# Performance

Method: `audit/03-testing/tests/perf.mjs`, run once on each copy of the game, back to back, on the same Windows 11 machine against a local server, with headless Edge 158 and Node 24. Raw numbers: `measurements-before.json`, `measurements-after.json`. Server times are medians of 40 requests; menu load is the median of 5 cold loads. Lighthouse was not available and was not installed. A local server removes real network delay, so treat timings as comparisons only.

| Measure | Before | After | Reading |
|---|---|---|---|
| Sound data downloaded after the first click | 8,740,712 B | 4,200,398 B | **52 % less.** The audio is identical after decompression (tested) |
| `style.css` on the wire / server time | 22,344 B / 2.84 ms | 21,985 B / 0.40 ms | Compressed once instead of on every request |
| `sfx.js` server time | 1.17 ms | 0.37 ms | Same |
| `uisfx.js` server time | 1.05 ms | 0.38 ms | Same |
| All 18 sounds, first request each | 34 ms | 188 ms | **Cost of the change:** each file is compressed once after a restart, then served from memory (about 5 MB) |
| Menu: first contentful paint | 100 ms | 92 ms | No meaningful change |
| Menu: requests / bytes (own files) | 7 / 101,405 | 7 / 100,841 | No change |
| One player, 20 s of a round: check-ins / bytes | 28 / 34,824 | 28 / 34,796 | No change |
| Same 20 s: main thread busy / script | 0.79 s / 0.05 s | 0.90 s / 0.06 s | **Not improved.** Single samples; the difference is within what one run can distinguish |
| Same 20 s: layouts / JS heap | 1,236 / 7.0 MB | 1,237 / 6.9 MB | No change |

## Observations and next steps (not done)

1. **Sounds are still the heaviest download** (4.2 MB, all fetched at the first click). The sources are 24-bit, 96 kHz stereo WAV. Re-exporting them as Ogg or MP3 would likely cut most of it. This changes the audio files, so it is the owner's call. No encoder is installed here.
2. **About 62 layouts a second during a round**: the clock bar is resized every animation frame. Animating `transform` instead would avoid layout. Measure first; the script cost is small.
3. **`/` and `/api/dots` are still compressed on each request** (about 6–8 ms locally). The page carries a fresh nonce each time; `/api/dots` (73 KB) could be cached like the static files.
4. **Polling** costs about 1.7 KB a second per player in a round. WebSockets are not justified at five players a game.
5. **`data.json` is rewritten synchronously** for each new daily score. It will block the server as it grows.
6. **Google Maps** dominates real page weight and cost, and is outside the game's control.

No capacity or scalability claim is made: nothing beyond the sessions in the playtest report was load tested.

## Match timings (one scripted five-round duel per version)

| Step | Before | After |
|---|---|---|
| Create a lobby | 711 ms | 687 ms |
| Join it | 605 ms | 571 ms |
| Start to first round (includes the 3 s countdown) | 3,990 ms | 3,924 ms |
| Own guess shown | 97 ms | 98 ms |
| Guess seen by the opponent | 656 ms | 751 ms |
| Rematch seen by the guest | 87 ms | 1,108 ms |
| Whole match | 169.9 s | 170.3 s |

No change is claimed from these. The opponent and rematch figures depend on when the other browser's next check-in falls: it asks every 0.7 s during a round and every 1.2 s on the results screen, and neither interval was changed. The rematch pair is a short and a long sample of that wait.
