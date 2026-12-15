// Fake OpenAI-compatible model server for end-to-end tests and demos without real keys.
// Streams SSE like the real API. Each unit is recognised from its persona in the system prompt.
//   node tests/mock-llm.mjs [mode] [port]
//   modes: ok | dead (two units fail) | veto (CASPER vetoes) | flaky (first call of each unit gets 429) | split (no majority)
import http from "node:http";

const mode = process.argv[2] || "ok";
const port = Number(process.argv[3] || 8787);
const seen = new Set();
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const ANSWERS = {
  M: "**Ship on Tuesday** after the load test passes.\n\n- Failure rate in staging is under 0.1%\n- Rollback takes 4 minutes\n\n```bash\nmake deploy ENV=prod\n```",
  B: "Ship on Tuesday, but tell the on-call team first and keep a rollback ready.",
  C: "Wait a week. It doesn't feel ready, and nobody wants a Friday fire.",
};

function reply(who, user) {
  const round = user.match(/\[MAGI ROUND: (\w+)\]/)?.[1] ?? (user.includes("Status check") ? "PING" : "ANSWER");
  if (round === "PING") return "OK";
  if (round === "ANSWER" && user.includes("ATTACHED FILES")) {
    const seen = [...user.matchAll(/^--- (\S+)/gm)].map((m) => m[1]).join(", ");
    const pdf = /Quarterly revenue was (\d+) million/.exec(user);
    return JSON.stringify({ answer: `I read ${seen}.${pdf ? ` Revenue: ${pdf[1]} million.` : ""} Ship on Tuesday.`, reasoning: ["Read files"], confidence: 0.8 });
  }
  if (round === "ANSWER") return JSON.stringify({ answer: ANSWERS[who], reasoning: ["Parse proposal", "Weigh risk vs value", "Check reversibility"], confidence: who === "C" ? 0.55 : 0.85 });
  if (round === "CRITIQUE") {
    const letters = [...user.matchAll(/^\[([ABC])\]$/gm)].map((m) => m[1]);
    return JSON.stringify({ critiques: Object.fromEntries(letters.map((l) => [l, `Answer ${l} should state the rollback owner.`])) });
  }
  if (round === "REVISE") {
    const better = who === "B" ? "Ship on Tuesday after the load test. Tell on-call first; Dana owns the rollback." : ANSWERS[who];
    return JSON.stringify({ answer: better, reasoning: ["Read critiques", "Name rollback owner"], confidence: 0.9, changed: who === "B", response: who === "B" ? "Added the rollback owner." : "Kept my answer." });
  }
  if (round === "VOTE") {
    const cands = [...user.matchAll(/\[([ABC])\]\n([^\n]+)/g)].map((m) => ({ l: m[1], t: m[2] }));
    const tuesday = cands.find((c) => c.t.includes("Ship on Tuesday after the load test. Tell")) ?? cands.find((c) => c.t.includes("Tuesday")) ?? cands[0];
    const own = cands.find((c) => c.t.includes(ANSWERS[who].split("\n")[0].slice(0, 30))) ?? cands[0];
    if (mode === "split") return JSON.stringify({ endorse: own.l, reason: "Mine is best." });
    const veto = mode === "veto" && who === "C" ? "Shipping before the freeze risks customer data." : null;
    return JSON.stringify({ endorse: who === "C" ? own.l : tuesday.l, reason: who === "C" ? "Still too early." : "Grounded and reversible.", veto });
  }
  return "## Resolution\n\nShip on **Tuesday** after the load test passes.\n\n1. Tell the on-call team first.\n2. Dana owns the rollback (4 minutes).\n\n| Check | Status |\n|---|---|\n| Load test | required |\n| Rollback | ready |";
}

http
  .createServer(async (req, res) => {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "*");
    if (req.method === "OPTIONS") return res.end();
    if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: [{ id: "mock-small" }, { id: "mock-large" }] }));
    let b = "";
    for await (const c of req) b += c;
    const j = JSON.parse(b || "{}");
    const sys = j.messages?.[0]?.content || "";
    const user = j.messages?.[j.messages.length - 1]?.content || "";
    // The shared MAGI prompt names all three brains; the first line says which one this is.
    const me = (sys.match(/^YOU ARE (\w+)/) ?? sys.match(/You are (\w+)/))?.[1]?.toUpperCase() ?? "";
    const who = me.startsWith("MELCHIOR") ? "M" : me.startsWith("BALTHASAR") ? "B" : "C";
    await delay(300 + Math.random() * 700);
    if (mode === "dead" && who !== "M") {
      res.statusCode = 500;
      return res.end(JSON.stringify({ error: { message: "mock overload" } }));
    }
    if (mode === "flaky" && !seen.has(who)) {
      seen.add(who);
      res.statusCode = 429;
      res.setHeader("retry-after", "1");
      return res.end(JSON.stringify({ error: { message: "rate limited" } }));
    }
    const content = reply(who, user);
    if (!j.stream) {
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 900, completion_tokens: 150 } }));
    }
    res.setHeader("content-type", "text/event-stream");
    const parts = content.match(/[\s\S]{1,12}/g) ?? [""];
    for (const p of parts) {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`);
      await delay(15);
    }
    res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`);
    if (j.stream_options?.include_usage) res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 900, completion_tokens: 150 } })}\n\n`);
    res.end("data: [DONE]\n\n");
  })
  .listen(port, () => console.log(`mock on ${port} (${mode})`));
