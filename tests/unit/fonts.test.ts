import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Every kanji in the UI must be in the subset display font, or it renders in the fallback face. */
describe("display font subset", () => {
  const root = join(__dirname, "../../src");
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(svelte|ts|css)$/.test(f)) files.push(p);
    }
  };
  walk(root);

  it("covers every kanji used in src/ (run scripts/subset-display-font.py if not)", () => {
    const have = new Set(readFileSync(join(root, "assets/fonts/shippori-subset.txt"), "utf8").trim());
    const missing = new Set<string>();
    for (const f of files)
      for (const ch of readFileSync(f, "utf8")) {
        const o = ch.codePointAt(0)!;
        if (o >= 0x3400 && o <= 0x9fff && !have.has(ch)) missing.add(ch);
      }
    expect([...missing].join("")).toBe("");
  });
});
