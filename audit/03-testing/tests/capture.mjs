// Plays a complete two-player duel in two separate Edge sessions, clicking and typing like players, and saves a screenshot of every stage with timings.
//   node audit/03-testing/tests/capture.mjs before|after      (APP_DIR=<folder> to play another copy of the game)
import fs from "node:fs";
import path from "node:path";
import { ROOT, APP_DIR, startServer, startBrowser, passQuiz, answerFor, wrongFor, guess, sleep } from "./harness.mjs";

const tag = process.argv[2] || "after", EV = path.join(ROOT, "audit/evidence");
const server = await startServer(), browser = await startBrowser();
const t0 = Date.now(), timeline = [], clicks = { host: 0, guest: 0 }, timing = {};
const A = await browser.player("host"), B = await browser.player("guest");
const click = async (P, sel) => { await P.click(sel); clicks[P.label]++; };
const type = async (P, sel, text) => { await P.type(sel, text); clicks[P.label]++; };
let n = 0;
async function step(name, P, note) { // one frame of the gameplay record
  const file = `${String(++n).padStart(2, "0")}-${P.label}-${name}.jpg`; await P.shot(path.join(EV, "gameplay-" + tag, file));
  timeline.push({ file, at: +((Date.now() - t0) / 1000).toFixed(1), player: P.label, note });
}
const screen = (P, name) => P.shot(path.join(EV, tag, name + ".jpg"));
const tiles = () => sleep(2500); // satellite tiles

try {
  await A.goto(server.base + "/"); await sleep(3500); // the logo intro
  await screen(A, "01-landing-desktop"); await step("landing", A, "Main menu");
  const tCreate = Date.now();
  await click(A, "#duelBtn"); await sleep(300); await screen(A, "02-create-dialog"); await step("create-dialog", A, "Name dialog");
  await type(A, "#vsName", "Hana"); await click(A, "#vsCreate");
  const code = await A.until("DUD&&DUD.phase=='wait'&&DUD.code"); timing.createLobbyMs = Date.now() - tCreate;
  await sleep(800); await screen(A, "03-lobby-waiting-alone"); await step("lobby-alone", A, "Waiting alone, code " + code);

  await B.goto(server.base + "/"); await screen(B, "04-join-entry");
  const tJoin = Date.now();
  await type(B, "#vsCode", code); await click(B, "#vsJoin"); await sleep(300); await screen(B, "05-join-dialog"); await step("join-dialog", B, "Join dialog");
  await type(B, "#askName", "Gus"); await click(B, "#askJoin"); await B.until("DUD&&DUD.code"); timing.joinMs = Date.now() - tJoin;
  await A.until("DUD.players.length==2"); await sleep(1200);
  await screen(A, "06-lobby-ready-host"); await screen(B, "07-lobby-ready-guest"); await step("lobby-both", A, "Two players, host can start"); await step("lobby-both", B, "Guest waits for the host");

  const tStart = Date.now();
  await click(A, "#duStart"); await A.until("DUD.phase=='quiz'", 4000); await passQuiz(A); await passQuiz(B); await A.until("DUD.phase=='cd'", 45000); await sleep(600); await screen(A, "08-countdown"); await step("countdown", A, "3 second countdown");
  await A.until("DUD.phase=='round'", 8000); await B.until("DUD.phase=='round'", 8000); timing.startToRoundMs = Date.now() - tStart; timing.createToPlayMs = Date.now() - tCreate;
  const tGame = Date.now();
  for (let round = 1; ; round++) {
    await A.until(`DUD.phase=='round'&&DUD.n==${round}`, 15000); await B.until(`DUD.phase=='round'&&DUD.n==${round}`, 15000);
    const code5 = answerFor(await A.eval("DUD.round"));
    if (round === 1) {
      await tiles(); await screen(A, "09-round-host"); await screen(B, "10-round-guest"); await step("round1", A, "Round 1 begins"); await step("round1", B, "Round 1 begins");
      const tg = Date.now(); await guess(B, wrongFor(code5)); clicks.guest += 2;
      await B.until("DUD.players.find(p=>p.me).guesses.length==1"); timing.guessEchoOwnMs = Date.now() - tg;
      await A.until("DUD.players.find(p=>!p.me).guesses.length==1"); timing.guessSeenByOpponentMs = Date.now() - tg;
      await sleep(250); await screen(B, "11-wrong-answer-own"); await screen(A, "12-opponent-guessed"); await step("wrong-guess", B, "Own wrong guess"); await step("opponent-guess", A, "Opponent's guess appears");
      await type(B, "#duG", wrongFor(code5, 1)); await B.key("Enter", "Enter", 13); await sleep(200); await screen(B, "13-cooldown-lock"); await step("locked", B, "Second try within 1.5 s");
      await sleep(3200);
    }
    await sleep(round === 1 ? 0 : 1200);
    await guess(A, code5); clicks.host += 2; await A.until("DUD.phase!='round'||DUD.me.solved!=null");
    if (round === 1) { await sleep(500); await screen(A, "14-solved-waiting"); await screen(B, "15-opponent-solved"); await step("solved", A, "Host solved"); await step("opponent-solved", B, "Guest sees host solved"); await sleep(3100); }
    await sleep(900);
    await guess(B, round % 2 ? code5 : wrongFor(code5, 2)); clicks.guest += 2;
    if (round % 2 === 0) await A.until("DUD.phase=='pause'", 70000);
    await A.until("DUD.phase=='pause'||DUD.phase=='over'", 70000);
    if (round === 1) { await sleep(700); await screen(A, "16-round-reveal"); await step("reveal", A, "Answer and points"); }
    console.log("round", round, "done");
    if (round === 5) break;
  }
  await A.until("DUD.phase=='over'", 15000); await B.until("DUD.phase=='over'", 15000); timing.gameMs = Date.now() - tGame;
  await sleep(3200); await screen(A, "17-final-standings-host"); await screen(B, "18-final-standings-guest"); await step("results", A, "Final standings"); await step("results", B, "Final standings");
  const tRe = Date.now(); await click(A, "#duAgain"); await click(A, "#duStart"); await B.until("DUD.phase=='quiz'", 8000); timing.rematchMs = Date.now() - tRe;
  await sleep(500); await screen(B, "19-rematch-countdown"); await step("rematch", B, "Rematch starts for both");
  await A.until("DUD.phase=='round'", 40000); await B.until("DUD.phase=='round'", 8000);

  // error and disconnected states
  await B.network({ offline: true }); await sleep(5000); await screen(B, "20-guest-offline"); await step("offline", B, "Guest loses the network for 5 s");
  await B.network({}); await sleep(2000);
  await server.stop(); await sleep(4000); await screen(A, "21-server-down"); await step("server-down", A, "Server stopped for 4 s");
  await server.restart(); await sleep(3000); await screen(A, "22-after-server-restart"); await step("server-restarted", A, "Server back (games are in memory)");
  const C = await browser.player("stranger");
  await C.goto(server.base + "/"); await C.type("#vsCode", "ZZZZ"); await C.click("#vsJoin"); await C.type("#askName", "Sam"); await C.click("#askJoin"); await sleep(900); await screen(C, "23-invalid-code");

  // phones, tablets and narrow windows
  const M = await browser.player("phone", { width: 390, height: 844, mobile: true });
  await M.goto(server.base + "/"); await sleep(800); await screen(M, "24-phone-landing");
  const code2 = await (async () => { await C.goto(server.base + "/"); await C.click("#duelBtn"); await C.click("#vsCreate"); return C.until("DUD&&DUD.code"); })();
  await M.goto(server.base + "/?join=" + code2); await sleep(800); await screen(M, "25-phone-invite-link");
  const W = await browser.player("narrow", { width: 700, height: 900 });
  await W.goto(server.base + "/?join=" + code2); await W.until("$('ask').open"); await W.click("#askJoin"); await W.until("DUD&&DUD.code"); await sleep(600); await screen(W, "26-narrow-lobby");
  await C.click("#duStart"); await W.until("DUD.phase=='round'", 10000); await tiles(); await screen(W, "27-narrow-round");

  const errors = Object.fromEntries([A, B, C, M, W].map(p => [p.label, p.errors]));
  fs.writeFileSync(path.join(EV, "gameplay-" + tag, "timeline.json"), JSON.stringify({ browser: browser.version, app: APP_DIR === ROOT ? "repository" : "baseline copy", timing, interactions: clicks, errors, serverErrors: server.log.filter(l => /uncaught|unhandled|failed/.test(l)), timeline }, null, 1));
  console.log(JSON.stringify({ timing, clicks, errors }));
} finally { await browser.close(); await server.stop(); server.cleanup(); }
