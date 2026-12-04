// One more comparison pair: a missed guess in a solo game in a 700 px window.   node audit/03-testing/tests/extra.mjs before|after
import path from "node:path";
import { ROOT, startServer, startBrowser, wrongFor, sleep } from "./harness.mjs";

const tag = process.argv[2] || "after", server = await startServer(), browser = await startBrowser();
try {
  const A = await browser.player("solo", { width: 700, height: 900 });
  await A.goto(server.base + "/"); await A.click("#menu button[data-m=easy]"); await A.until("!$('game').hidden&&today&&today.length", 10000); await sleep(12000);
  const code = await A.eval("today[0][0]");
  await A.type("#g", wrongFor(code)); await A.key("Enter", "Enter", 13); await sleep(12000);
  await A.shot(path.join(ROOT, "audit/evidence", tag, "28-narrow-solo-miss.jpg"));
} finally { await browser.close(); await server.stop(); server.cleanup(); }
