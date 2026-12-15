import { describe, expect, it } from "vitest";
import { SseParser, StreamDecoder } from "../../src/lib/sse";
import { extractJson, partialField } from "../../src/lib/json";
import { costOf, priceFor } from "../../src/lib/pricing";

function decode(api: "openai" | "anthropic" | "gemini", raw: string, chunk = 7) {
  const p = new SseParser();
  const d = new StreamDecoder(api);
  for (let i = 0; i < raw.length; i += chunk) for (const ev of p.push(raw.slice(i, i + chunk))) d.feed(ev);
  for (const ev of p.flush()) d.feed(ev);
  return d;
}

describe("SSE", () => {
  it("parses events split across chunks, CRLF and comments", () => {
    const p = new SseParser();
    const evs = [...p.push(": ping\r\nevent: a\r\ndata: {\"x\"\r\n"), ...p.push("data: :1}\r\n\r\ndata: 2\n\n")];
    expect(evs).toEqual([
      { event: "a", data: '{"x"\n:1}' },
      { event: "message", data: "2" },
    ]);
  });

  it("decodes OpenAI chat completion chunks with usage", () => {
    const raw =
      'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"lo"},"finish_reason":"stop"}]}\n\n' +
      'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":3}}\n\n' +
      "data: [DONE]\n\n";
    const d = decode("openai", raw);
    expect(d).toMatchObject({ text: "Hello", stop: "stop", usage: { input: 12, output: 3 }, done: true });
  });

  it("decodes Anthropic message events, skipping thinking", () => {
    const raw = [
      'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":20,"cache_read_input_tokens":5,"output_tokens":1}}}',
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"hmm"}}',
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi "}}',
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"there"}}',
      'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":9}}',
      'event: message_stop\ndata: {"type":"message_stop"}',
    ].join("\n\n");
    const d = decode("anthropic", raw + "\n\n", 11);
    expect(d).toMatchObject({ text: "Hi there", stop: "end_turn", usage: { input: 25, output: 9 } });
  });

  it("reports an Anthropic in-stream error", () => {
    const d = decode("anthropic", 'event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n');
    expect(d.error).toBe("Overloaded");
  });

  it("decodes Gemini SSE with cumulative usage", () => {
    const raw =
      'data: {"candidates":[{"content":{"parts":[{"text":"A"}]}}],"usageMetadata":{"promptTokenCount":4,"candidatesTokenCount":1}}\n\n' +
      'data: {"candidates":[{"content":{"parts":[{"text":"B"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":4,"candidatesTokenCount":2,"thoughtsTokenCount":5}}\n\n';
    expect(decode("gemini", raw)).toMatchObject({ text: "AB", stop: "STOP", usage: { input: 4, output: 7 } });
  });

  it("reads a whole JSON body from a server that ignored stream:true", () => {
    const d = new StreamDecoder("openai");
    d.feedWholeBody('{"choices":[{"message":{"content":"plain"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1}}');
    expect(d.text).toBe("plain");
  });
});

describe("JSON helpers", () => {
  it("extracts the first object despite chatter and braces after it", () => {
    expect(extractJson('Sure! {"a":"x}y","b":1} hope that helps {not json}')).toEqual({ a: "x}y", b: 1 });
  });
  it("keeps code fences that are inside JSON strings", () => {
    const j = extractJson('```json\n{"answer":"Run:\n```bash\nmake\n```"}\n```');
    expect(j.answer).toBe("Run:\n```bash\nmake\n```");
  });
  it("reads a string field while it is still streaming", () => {
    expect(partialField('{"answer": "Line one\\nLine \\"two', "answer")).toBe('Line one\nLine "two');
    expect(partialField('{"reasoning": [', "answer")).toBeNull();
    expect(partialField('{"answer":"caf\\u00e9"}', "answer")).toBe("café");
  });
});

describe("pricing", () => {
  it("prices Claude models and local servers, not unknown ones", () => {
    expect(priceFor("anthropic", "claude-opus-5-5")).toEqual({ in: 4, out: 20 });
    expect(priceFor("anthropic", "claude-sonnet-4-6")).toEqual({ in: 3, out: 15 });
    expect(priceFor("anthropic", "claude-haiku-5-5")).toEqual({ in: 0.1, out: 0.5 });
    expect(priceFor("ollama", "llama3")).toEqual({ in: 0, out: 0 });
    expect(priceFor("openai", "gpt-x")).toBeNull();
    expect(priceFor("openai", "gpt-x", { in: 1, out: 2 })).toEqual({ in: 1, out: 2 });
    expect(costOf({ input: 1_000_000, output: 500_000 }, { in: 4, out: 20 })).toBe(14);
  });
});
