// sfx.mjs — all game audio, in one place. ES module; nothing touches window/document at import time, so it is SSR-safe.
//
// Pack: "mechanical" (uisfx). The game is styled as an airport departure board (split-flap tiles, signage amber), and this
// pack's switches, relays and firm detents match that. Your own files in /sounds (correct, wrong, lost, skip, flap, streak1-5, victorystreak1-2, end_game)
// still win over the pack when they exist; the pack's cues cover everything else and replace the old synthesized beeps.
export const PACK = "mechanical";
export const KEY = "icaodle:sound"; // localStorage: { enabled, volume }, saved on every change
export const DEFAULT_VOLUME = 0.2; // first visit: 20%

// What happened -> which sound. `file` = optional user-supplied /sounds/<file>.(wav|mp3|ogg); `cue` = uisfx semantic cue.
// One sound per interaction; outcomes are played by the caller only after the state change really happened.
export const EVENTS = {
  start: { cue: "start" },            // a game begins (daily difficulty or custom game)
  open: { cue: "open" },              // custom setup panel, results screen, review board
  back: { cue: "back" },              // custom setup -> menu, review Back, results -> menu
  forward: { cue: "forward" },        // review Next
  correct: { file: "correct", cue: "success" },   // a right trivia answer (a solved round uses streak1)
  streak1: { file: "streak1", cue: "success" },   // round solved, not on a streak yet
  streak2: { file: "streak2", cue: "streak" },    // 2 solved in a row
  streak3: { file: "streak3", cue: "streak" },    // 3 in a row
  streak4: { file: "streak4", cue: "streak" },    // 4 in a row
  streak5: { file: "streak5", cue: "achievement" }, // all 5 in a row (the end-of-game sound for a perfect run)
  victorystreak1: { file: "victorystreak1", cue: "achievement" }, victorystreak2: { file: "victorystreak2", cue: "achievement" }, // ...with one of these on top
  endGame: { file: "end_game", cue: "complete" }, // the game is over and the last round wasn't a 5-in-a-row
  wrong: { file: "wrong", cue: "error" },         // wrong guess
  skip: { file: "skip", cue: "skip-next" },       // a guess passed with Skip
  lost: { file: "lost", cue: "blocked" },         // round lost (4th miss, or Skip on the last guess)
  flap: { file: "flap", cue: "typing", volume: 0.3 }, // each split-flap flip (typing = a brief key contact, never throttled)
  preview: { cue: "volume-change" },              // a short blip while dragging the volume slider, so you hear the level you are choosing
  tick: { file: "countdown", cue: "progress-step", tone: { freq: 660, dur: 0.14 } },   // lobby countdown: one beep each of the last 3 seconds
  minute: { file: "minute", cue: "notification", tone: { freq: 880, dur: 0.3 } }, // friend game: one beep as each minute of the 5 runs out
  go: { file: "go", cue: "start", tone: { freq: 1320, dur: 0.5 } },            // the lobby countdown hits zero and the friend game starts (a longer, higher beep)
  triviaWinner: { file: "trivia_winner_announce", cue: "notification" }, // the lobby trivia winner is announced...
  triviaLoser: { file: "trivia_loser_announce", cue: "blocked" }, // ...and what everyone else who played hears instead
  horn1: { file: "horn1", cue: "achievement" }, horn2: { file: "horn2", cue: "achievement" }, horn3: { file: "horn3", cue: "achievement" }, horn4: { file: "horn4", cue: "achievement" }, // ...with one of these horns on top
  quizMusic: { file: "trivia_music", cue: "notification", volume: 0.2 }, // the opening duel quiz, for as long as it lasts (stop("quizMusic") ends it)
  duelMain: { file: "duel_song_loopable", cue: "notification" }, // the duel's music, through music() below: this loops during the rounds,
  duelResults: { file: "duel_mid_results_into_main_loop", cue: "notification" }, // this plays once over each round's answer and leads back into it,
  duelOutro: { file: "duel_outro", cue: "notification" }, // and this ends the game
  cloudsIn: { file: "clouds_in", cue: "notification", fade: [4, 6] }, // a sabotage, as the clouds appear: it fades from 4 s and is silent by 6 s, with them
  fwLight: { file: "firework_light", cue: "notification", volume: 1.6 }, // a celebration firework going up (a quiet recording, so turned up)
  fwBoom1: { file: "firework_explosion_1", cue: "notification", volume: 0.5 }, fwBoom2: { file: "firework_explosion_2", cue: "notification", volume: 0.5 }, // ...and bursting: one of these four
  fwBoom3: { file: "firework_explosion_3", cue: "notification", volume: 0.5 }, fwBoom4: { file: "firework_explosion_4", cue: "notification", volume: 0.5 },
  soundOn: { cue: "toggle-on" },                  // sound switched back on (muting is silent: mute must be immediate)
};

const clamp = (v) => Math.min(1, Math.max(0, Number.isFinite(+v) ? +v : DEFAULT_VOLUME));
const fileNames = [...new Set(Object.values(EVENTS).map((e) => e.file).filter(Boolean))];

export function createSound({ createUISFX, storage = null, AudioContextCtor = null, fetchFile = (u) => globalThis.fetch?.(u) } = {}) {
  let saved = {};
  try { saved = JSON.parse(storage?.getItem(KEY) || "null") || {}; } catch {}
  // the older on/off toggle stored localStorage.muted = "1"
  try { if (saved.enabled === undefined && storage?.getItem("muted") === "1") saved.enabled = false; } catch {}
  let enabled = saved.enabled !== false, volume = clamp(saved.volume ?? DEFAULT_VOLUME);
  let ui = null, ctx = null;
  const files = new Map(), active = new Set(), playing = new Map(); // playing: the latest file source of each event, so one can be stopped. files: decoded user files; user-file sources currently sounding
  const save = () => { try { storage?.setItem(KEY, JSON.stringify({ enabled, volume })); } catch {} };

  // Ask the server which files exist in /sounds (no 404 probing), then decode the ones the game uses.
  async function loadFiles(c) {
    let present = [];
    try { const r = await fetchFile("/api/sounds"); present = r?.ok ? await r.json() : []; } catch {}
    if (!Array.isArray(present)) present = []; // a non-list reply must not throw out of this background task
    for (const n of fileNames) {
      const f = ["wav", "mp3", "ogg"].map((e) => `${n}.${e}`).find((x) => present.includes(x));
      if (!f) continue;
      try {
        const r = await fetchFile(`/sounds/${f}`);
        if (r?.ok) { const buf = await c.decodeAudioData(await r.arrayBuffer()); if (c === ctx) files.set(n, buf); }
      } catch {}
    }
  }
  function playFile(n, vol = 1, fade, rate = 1) { // rate: playback speed, which is also the pitch // fade: [from, to] in seconds, down to silence
    const b = files.get(n);
    if (!b || !ctx) return false;
    try {
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = b; if (rate !== 1) s.playbackRate.value = rate; g.gain.value = vol * volume; if (fade) { g.gain.setValueAtTime(vol * volume, ctx.currentTime + fade[0]); g.gain.linearRampToValueAtTime(0, ctx.currentTime + fade[1]); } s.connect(g); g.connect(ctx.destination);
      active.add(s); s.onended = () => active.delete(s); s.start();
      return { s, g };
    } catch { return false; }
  }

  // A short synthesized beep for events with a `tone` and no file of their own (the cue is the fallback if the beep can't play): a square wave with a quick fade-out.
  function beep({ freq, dur }, vol = 1) {
    if (!ctx) return false;
    try {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.type = "square"; o.frequency.value = freq;
      g.gain.setValueAtTime(0.25 * vol * volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(ctx.destination); active.add(o); o.onended = () => active.delete(o); o.start(t); o.stop(t + dur); // tracked so mute cuts it off at once
      return true;
    } catch { return false; }
  }

  // Lobby and round-map sounds, made here (no files) and kept quiet, since the map replays them. Filtered noise for the airy parts, soft sine and
  // triangle tones for the ticks and chimes. Each is tracked in `active`, so muting cuts it off at once.
  let noise = null;
  const noiseBuf = () => { if (noise && noise.sampleRate === ctx.sampleRate) return noise; noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 1.5), ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return noise; };
  const run = (src, t, end) => { active.add(src); src.onended = () => active.delete(src); src.start(t); src.stop(end); };
  function tone(freq, t, peak, a, d, type = "sine", to) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + a + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * volume), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    o.connect(g); g.connect(ctx.destination); run(o, t, t + a + d + 0.02);
  }
  const ok = () => !!ctx && enabled;
  const extra = {
    // the duel: the game is on (two notes up), an opponent guesses, or one of them gets it (a high tick)
    lobby(kind) { if (!ok()) return; const t = ctx.currentTime; try {
      if (kind === "join") { tone(660, t, 0.16, 0.005, 0.18, "triangle"); tone(990, t + 0.09, 0.14, 0.005, 0.22, "triangle"); }
      else if (kind === "opp") { tone(520, t, 0.13, 0.004, 0.09, "square"); tone(390, t + 0.07, 0.11, 0.004, 0.12, "square"); } // the duel opponent submitted a guess
      else tone(1320, t, 0.14, 0.003, 0.08); } catch {} },
  };

  // The trivia results: the winner's lightning strike.
  function hiss(t, peak, decay, type, freq) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf(); f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(Math.max(0.0001, peak * volume), t); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    s.connect(f); f.connect(g); g.connect(ctx.destination); run(s, t, t + decay + 0.02);
  }
  // the winner's crown lands: a soft pop, then a bright two-note ping
  extra.ping = () => { if (!ok()) return; const t = ctx.currentTime; try { tone(220, t, 0.4, 0.003, 0.09, "sine", 520); tone(1568, t + 0.08, 0.3, 0.004, 0.7); tone(2349, t + 0.14, 0.18, 0.004, 0.6); } catch {} };
  extra.zap = () => { if (!ok()) return; const t = ctx.currentTime; try { tone(1800, t, 0.25, 0.004, 0.25, "sawtooth", 90); hiss(t, 0.5, 0.35, "highpass", 2500); } catch {} };

  // The duel's music. music(kind) is asked at every check-in and does nothing if that is already what's playing, so a file still loading, a page
  // reloaded mid-game or sound switched back on all catch up by themselves. "main" loops. "results" (one per round: id) plays once while the loop
  // fades away under it, timed from `secs` (how long until the next map) so that its ending, with the swell it finishes on, is still sounding when the
  // map appears: the loop then starts over and fades up across it. "outro" comes in at full strength and always plays to its own end; "quiz" is the
  // opening quiz's tune and keeps its place, so after a mute it comes back where it would have been by then. Anything else fades the music away.
  const SONG = { quiz: "quizMusic", main: "duelMain", results: "duelResults", outro: "duelOutro" }, SONG_VOL = 0.1;
  let song = null, tracks = [], quizAt = null;
  const TAIL = 0.8; // seconds of the results song left when the next map appears: the overlap with the loop
  const buffer = (kind) => files.get(EVENTS[SONG[kind]].file);
  function fadeOut(t, secs) {
    for (const { s, g } of tracks) { try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value || 0, t); g.gain.linearRampToValueAtTime(0, t + secs); s.stop(t + secs + 0.05); } catch {} }
    tracks = [];
  }
  function track(buf, at, secs, loop, vol = SONG_VOL, from = 0) {
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; s.loop = loop;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol * volume, at + secs); s.connect(g); g.connect(ctx.destination);
    active.add(s); s.onended = () => active.delete(s); s.start(at, from); tracks.push({ s, g });
  }
  extra.music = (kind, id, secs = 0) => {
    if (kind !== "quiz") quizAt = null; else if (ctx) quizAt ??= ctx.currentTime;
    if (!ok()) { song = null; return; }
    const token = !SONG[kind] ? null : kind === "results" ? kind + id : kind;
    if (token === song) return;
    const t = ctx.currentTime;
    try {
      if (!token) { if (song !== "outro") fadeOut(t, song === "quiz" ? 2.5 : 1.5); song = null; return; } // an outro is left to finish, also into a rematch
      const buf = buffer(kind); if (!buf) return; // not loaded yet: asked again at the next check-in
      const over = kind === "main" && song?.startsWith("results"), lead = kind === "results" ? secs - ((buf.duration || 0) - TAIL) : 0;
      const from = kind === "quiz" ? t - quizAt : Math.max(0, -lead);
      if (from >= buf.duration) return;
      if (over) tracks = []; else fadeOut(t, kind === "main" ? 0.5 : 1.2); // the results song is left to play out under the returning loop
      track(buf, t + Math.max(0, lead), kind === "main" ? (over ? 1 : 0.5) : kind === "results" ? 0.3 : 0.02, kind === "main", EVENTS[SONG[kind]].volume ?? SONG_VOL, from); song = token; // no fade-in on the outro: it opens with its big hit
    } catch {}
  };

  return {
    ...extra,
    get enabled() { return enabled; },
    get volume() { return volume; },
    get ready() { return ui !== null; },
    // Call from a genuine user gesture (pointerdown / keydown). Creates the one shared AudioContext + player the first time
    // (so remounts never make a second one) and resumes the context every time. Never called on page load.
    unlock() {
      if (!AudioContextCtor || !createUISFX) return false;
      if (!ui) {
        try {
          ctx = new AudioContextCtor();
          ui = createUISFX({ pack: PACK, volume, enabled, context: ctx });
        } catch { // no usable audio: close any half-made context, stay silent, and let a later gesture try again
          try { ctx?.close?.()?.catch?.(() => {}); } catch {}
          ui = ctx = null;
          return false;
        }
        loadFiles(ctx).catch(() => {});
      }
      try { ctx.resume?.(); ui.unlock?.(); } catch {}
      return true;
    },
    // Plays an event. Silent (returns null) before the first gesture or while muted, so nothing stale is queued.
    // Returns "file" or "cue" for what actually played.
    play(event, extra) { // extra: uisfx play options, e.g. { playbackRate: 2 } for an octave up
      const e = EVENTS[event];
      if (!e || !ui || !enabled) return null;
      const f = e.file && playFile(e.file, e.volume, e.fade, extra?.playbackRate);
      if (f) { playing.set(event, f); return "file"; }
      if (e.tone) return beep(e.tone, e.volume) ? "tone" : null;
      const o = { ...(e.volume === undefined ? {} : { volume: e.volume }), ...extra };
      return ui.play(e.cue, Object.keys(o).length ? o : undefined) ? "cue" : null; // play() can return null
    },
    // Fades out an event's own sound file over `secs`, if it is still sounding.
    stop(event, secs = 0.6) {
      const f = playing.get(event); playing.delete(event);
      try { f?.g.gain.setTargetAtTime(0, ctx.currentTime, secs / 4); f?.s.stop(ctx.currentTime + secs); } catch {}
    },
    setEnabled(on) {
      on = !!on;
      if (!on) { // stop everything first so muting is immediate
        ui?.stopAll();
        for (const s of active) { try { s.stop(); } catch {} }
        active.clear(); song = null; tracks = [];
      }
      enabled = on; ui?.setEnabled(on); save();
      if (on) this.play("soundOn");
    },
    setVolume(v) { volume = clamp(v); ui?.setVolume(volume); save(); },
    // Final teardown: destroy the player first, then close the context we created.
    async destroy() {
      const u = ui, c = ctx;
      ui = null; ctx = null; files.clear(); active.clear();
      try { await u?.destroy(); } finally { try { await c?.close?.(); } catch {} } // always close the context, even if the player throws
    },
  };
}
