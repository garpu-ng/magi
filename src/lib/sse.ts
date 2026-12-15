/*
 * Streaming decoders, shared by the browser and desktop transports.
 * SseParser turns raw response text into server-sent events; StreamDecoder turns
 * a provider's events into text + token usage. Pure functions, unit-tested.
 */
import type { Api } from "./providers";

export interface SseEvent {
  event: string;
  data: string;
}

export class SseParser {
  private buf = "";

  /** Feed a chunk of response text; returns the events completed by it. */
  push(chunk: string): SseEvent[] {
    this.buf += chunk.replace(/\r\n?/g, "\n");
    const out: SseEvent[] = [];
    let i: number;
    while ((i = this.buf.indexOf("\n\n")) >= 0) {
      const block = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + 2);
      const ev = parseBlock(block);
      if (ev) out.push(ev);
    }
    return out;
  }

  /** Whatever is left when the stream ends (a last event with no blank line after it). */
  flush(): SseEvent[] {
    const rest = this.buf;
    this.buf = "";
    const ev = parseBlock(rest);
    return ev ? [ev] : [];
  }

  /** Raw text not yet consumed; used to detect servers that ignored `stream: true`. */
  get pending() {
    return this.buf;
  }
}

function parseBlock(block: string): SseEvent | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const c = line.indexOf(":");
    const field = c < 0 ? line : line.slice(0, c);
    let value = c < 0 ? "" : line.slice(c + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  return data.length ? { event, data: data.join("\n") } : null;
}

export interface Usage {
  input: number;
  output: number;
}

export class StreamDecoder {
  text = "";
  usage: Usage = { input: 0, output: 0 };
  stop = "";
  error = "";
  done = false;
  events = 0;

  constructor(private api: Exclude<Api, "cli">) {}

  feed(ev: SseEvent) {
    if (ev.data === "[DONE]") {
      this.done = true;
      return;
    }
    let j: any;
    try {
      j = JSON.parse(ev.data);
    } catch {
      return;
    }
    this.events++;
    if (j?.error) {
      this.error = typeof j.error === "string" ? j.error : (j.error.message ?? JSON.stringify(j.error));
      return;
    }
    if (this.api === "openai") {
      const ch = j.choices?.[0];
      const d = ch?.delta?.content ?? ch?.message?.content;
      if (typeof d === "string") this.text += d;
      if (ch?.finish_reason) this.stop = ch.finish_reason;
      if (j.usage) {
        this.usage = { input: j.usage.prompt_tokens ?? 0, output: j.usage.completion_tokens ?? 0 };
      }
    } else if (this.api === "anthropic") {
      switch (j.type) {
        case "message_start": {
          const u = j.message?.usage ?? {};
          this.usage.input = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
          this.usage.output = u.output_tokens ?? 0;
          break;
        }
        case "content_block_delta":
          if (j.delta?.type === "text_delta") this.text += j.delta.text ?? "";
          break;
        case "message_delta":
          if (j.usage?.output_tokens != null) this.usage.output = j.usage.output_tokens;
          if (j.delta?.stop_reason) this.stop = j.delta.stop_reason;
          break;
        case "message_stop":
          this.done = true;
          break;
      }
    } else if (this.api === "gemini") {
      const c = j.candidates?.[0];
      for (const p of c?.content?.parts ?? []) if (typeof p.text === "string" && !p.thought) this.text += p.text;
      if (c?.finishReason) this.stop = c.finishReason;
      const u = j.usageMetadata;
      if (u) {
        this.usage = {
          input: u.promptTokenCount ?? 0,
          output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
        };
      }
    }
  }

  /** A server that ignored `stream: true` answers with one JSON body: read it the same way. */
  feedWholeBody(body: string) {
    let j: any;
    try {
      j = JSON.parse(body);
    } catch {
      return false;
    }
    if (j?.error) {
      this.error = typeof j.error === "string" ? j.error : (j.error.message ?? JSON.stringify(j.error));
      return true;
    }
    if (this.api === "openai") {
      this.text = j.choices?.[0]?.message?.content ?? "";
      this.stop = j.choices?.[0]?.finish_reason ?? "";
      if (j.usage) this.usage = { input: j.usage.prompt_tokens ?? 0, output: j.usage.completion_tokens ?? 0 };
    } else if (this.api === "anthropic") {
      this.text = (j.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
      this.stop = j.stop_reason ?? "";
      if (j.usage) this.usage = { input: j.usage.input_tokens ?? 0, output: j.usage.output_tokens ?? 0 };
    } else {
      this.feed({ event: "message", data: body });
    }
    this.done = true;
    return true;
  }
}
