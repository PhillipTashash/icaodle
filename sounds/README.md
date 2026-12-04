# Sounds

Drop your audio files in this folder with **exactly these names** and a `.wav` (or `.mp3`) extension. Any file that's missing falls back to the built-in synthesized beeps, so you can add them one at a time. Reload the page after adding a file (Ctrl+Shift+R).

| File name | When it plays | Suggested feel |
|---|---|---|
| `streak1.wav` | You solve a round that is not part of a streak | Happy, short (about 1 second): a bright chime |
| `streak2.wav` to `streak4.wav` | You solve 2, 3 or 4 rounds in a row | Each a bit bigger than the one before |
| `streak5.wav` | You solve all 5 in a row (it is also the end-of-game sound) | The big one |
| `victorystreak1.wav`, `victorystreak2.wav` | One of the two, picked at random, plays together with `streak5` on a perfect run | |
| `end_game.wav` | The game ends and the last round was not a 5-in-a-row | A short sign-off |
| `correct.wav` | A right answer in the lobby trivia | Short and light |
| `wrong.wav` | A wrong guess, or a wrong trivia answer | "Bum-bump": two quick descending notes (about 0.5 s) |
| `skip.wav` | You press Skip (not on the last guess). Optional; if missing, `wrong` is used | Softer than `wrong`, like a "whoosh" or a single low note |
| `lost.wav` | You lose a round (4th wrong guess, or Skip on the last guess) | Worse "bum-bump-bummm": three slow descending low notes (about 1.5 s) |
| `flap.wav` | **Every flap flip** on the split-flap display (the answer spinning in). Optional; a synthesized click is used if missing | A very short mechanical "clack" or "tick", 30 to 80 ms. It fires about 25 times per letter, so keep it tiny and soft |
| `trivia_winner_announce.wav` | You win (or tie) the lobby trivia | |
| `trivia_loser_announce.wav` | You played the lobby trivia and somebody else won | |
| `horn1.wav` to `horn4.wav` | One of the four, picked at random, plays with the trivia winner announcement (tied winners hear the same one) | |
| `clouds_in.wav` | A sabotage: plays as the clouds appear and fades out between 4 and 6 seconds | Wind, rumble, whatever sells the clouds |
| `firework_light.wav` | A celebration firework goes up on the final standings, each at a random pitch | A short whoosh or whistle |
| `firework_explosion_1.wav` to `_4.wav` | That firework bursts: one of the four, picked at random | Bangs and crackles |
| `trivia_music.wav` | The three-question quiz at the start of a duel; it fades out as the countdown to the game starts (about 55 seconds is enough) | Quiz-show tension |
| `duel_song_loopable.wav` | A duel's rounds; it loops | Seamless loop |
| `duel_mid_results_into_main_loop.wav` | Once over each round's answer; the loop returns with the next map | About 4 s (the answer is up for 4.2 s) |
| `duel_outro.wav` | The end of a duel, in place of the win and lose stingers | |
| `countdown.wav` | Each of the last 3 seconds of the lobby countdown, and each of the last 5 seconds of a friend game. Optional; a short synthesized beep is used if missing | A quick, clear beep or tick, 100 to 200 ms |
| `minute.wav` | A friend game: each minute that runs out of the 5. Optional; a synthesized beep is used if missing | A clear, short beep, about 300 ms |
| `go.wav` | The moment a friend game starts. Optional; a longer, higher synthesized beep is used if missing | A start signal, up to about half a second |

Tips: keep each file short and small (16-bit, 48 kHz is plenty: 96 kHz / 24-bit files are four times the size for no audible gain). Normalize the volume so they all sound about equally loud.
