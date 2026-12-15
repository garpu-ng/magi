import { describe, expect, it } from "vitest";
import { deliberate, DEFAULT_RULES } from "../../src/lib/engine";
import { ApiError, completion, modelsList, parseChat, streamTail } from "../../src/lib/apiproto";
import type { Council } from "../../src/lib/councils.svelte";
import { ballot, letterOf, pos, unit } from "./helpers";

const C = (id: string): Council => ({
  id,
  name: id.toUpperCase(),
  jp: "",
  blurb: "",
  rules: { ...DEFAULT_RULES },
  personas: { melchior: "m", balthasar: "b", casper: "c" },
});
const general = C("general");
const legal = C("legal");
const all = [general, legal];
const ask = (body: unknown) => parseChat(body, all, general);
const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("parseChat", () => {
  it("takes the last user message as the question and system messages as context", () => {
    const j = ask({ model: "magi", messages: [{ role: "system", content: "Be brief." }, { role: "user", content: "Ship Friday?" }] });
    expect(j).toMatchObject({ proposal: "Ship Friday?", context: "Be brief.", council: general, model: "magi", stream: false, history: [] });
  });
  it("turns earlier user/assistant pairs into history", () => {
    const j = ask({
      messages: [
        { role: "user", content: "Q1" },
        { role: "assistant", content: "A1" },
        { role: "user", content: "Q2" },
      ],
    });
    expect(j.history).toEqual([{ proposal: "Q1", answer: "A1" }]);
    expect(j.proposal).toBe("Q2");
  });
  it("picks a named council and applies per-request rule overrides", () => {
    const j = ask({ model: "magi:legal", stream: true, magi: { protocol: "deep", rule: "unanimous", veto: false, budget_usd: 0.5 }, messages: [{ role: "user", content: "x" }] });
    expect(j.council).toBe(legal);
    expect(j.model).toBe("magi:legal");
    expect(j.stream).toBe(true);
    expect(j.rules).toMatchObject({ protocol: "deep", rule: "unanimous", veto: false, budgetUsd: 0.5 });
    expect(legal.rules.protocol).toBe("debate"); // the council itself is untouched
  });
  it("reads text and data-URL image parts", () => {
    const j = ask({ messages: [{ role: "user", content: [{ type: "text", text: "What is this?" }, { type: "image_url", image_url: { url: PNG } }] }] });
    expect(j.proposal).toBe("What is this?");
    expect(j.images).toEqual([{ mime: "image/png", data: "iVBORw0KGgo=" }]);
  });
  it("rejects bad requests with clear errors", () => {
    const bad = (body: unknown, status: number, re: RegExp) => {
      try {
        ask(body);
        throw new Error("no error");
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        expect((e as ApiError).status).toBe(status);
        expect((e as ApiError).message).toMatch(re);
      }
    };
    bad(null, 400, /JSON object/);
    bad({ messages: [] }, 400, /non-empty/);
    bad({ messages: [{ role: "assistant", content: "hi" }] }, 400, /last message/);
    bad({ messages: [{ role: "user", content: "  " }] }, 400, /empty/);
    bad({ model: "magi:nope", messages: [{ role: "user", content: "x" }] }, 404, /no council "nope"/);
    bad({ magi: { protocol: "forever" }, messages: [{ role: "user", content: "x" }] }, 400, /protocol/);
    bad({ messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://x/y.png" } }] }] }, 400, /data: URLs/);
  });
});

describe("responses", () => {
  async function record(answers: Record<string, string>, votes: Record<string, string | null>) {
    const mk = (id: "melchior" | "balthasar" | "casper") =>
      unit(id, (kind, prompt) => {
        if (kind === "ANSWER") return pos(answers[id]);
        if (kind === "VOTE") return ballot(votes[id] ? letterOf(prompt, votes[id]!) : null, "ok");
        return "unused";
      }).u;
    return deliberate({
      proposal: "Q",
      units: [mk("melchior"), mk("balthasar"), mk("casper")],
      rules: { ...DEFAULT_RULES, protocol: "quick", synthesis: false, veto: false },
    });
  }
  const job = ask({ messages: [{ role: "user", content: "Q" }] });

  it("returns the agreed answer in chat.completion shape with the magi summary", async () => {
    const rec = await record({ melchior: "Yes", balthasar: "No", casper: "Maybe" }, { melchior: "Yes", balthasar: "Yes", casper: "Maybe" });
    const c = completion(rec, job, "id1", 1);
    expect(c.object).toBe("chat.completion");
    expect(c.choices[0].message).toEqual({ role: "assistant", content: "Yes" });
    expect(c.magi).toMatchObject({ verdict: "approve", tally: "2–1", winner: "melchior" });
    expect(c.magi.record?.outcome.final).toBe("Yes");
    expect(c.usage.total_tokens).toBe(c.usage.prompt_tokens + c.usage.completion_tokens);
  });
  it("says DEADLOCK in the content when the council can't agree, and streams a valid SSE tail", async () => {
    const rec = await record({ melchior: "A", balthasar: "B", casper: "C" }, { melchior: "A", balthasar: "B", casper: "C" });
    const tail = streamTail(rec, { ...job, includeRecord: false }, "id2", 1);
    const events = tail.trim().split("\n\n");
    expect(events.pop()).toBe("data: [DONE]");
    const parsed = events.map((e) => JSON.parse(e.replace(/^data: /, "")));
    expect(parsed[0].choices[0].delta.content).toMatch(/^MAGI DEADLOCK/);
    expect(parsed[1].choices[0].finish_reason).toBe("stop");
    expect(parsed[1].magi.verdict).toBe("deadlock");
    expect(parsed[1].magi.record).toBeUndefined();
  });
  it("lists councils as models", () => {
    expect(modelsList(all, 1).data.map((m) => m.id)).toEqual(["magi", "magi:general", "magi:legal"]);
  });
});

describe("answer length over the API", () => {
  it("uses the app default and accepts a per-request override", () => {
    expect(parseChat({ messages: [{ role: "user", content: "x" }] }, all, general, "standard").rules.length).toBe("standard");
    expect(ask({ magi: { length: "detailed" }, messages: [{ role: "user", content: "x" }] }).rules.length).toBe("detailed");
    expect(() => ask({ magi: { length: "epic" }, messages: [{ role: "user", content: "x" }] })).toThrow(/magi.length/);
  });
});
