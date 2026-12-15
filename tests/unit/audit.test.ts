import { describe, expect, it } from "vitest";
import { toCsv, type AuditLine } from "../../src/lib/audit";

describe("audit CSV", () => {
  it("escapes commas, quotes and newlines", () => {
    const l: AuditLine = { t: "2026-12-15T00:00:00Z", session: "s1", code: 7, council: "GENERAL", unit: "casper", stage: "vote", provider: "openai", model: "m", in: 1, out: 2, cost: null, ms: 3, ok: false, error: 'HTTP 500: "bad", retry\nlater' };
    const csv = toCsv([l]).split("\n");
    expect(csv[0]).toBe("t,session,code,council,unit,stage,provider,model,in,out,cost,ms,ok,error");
    expect(csv.slice(1).join("\n")).toBe('2026-12-15T00:00:00Z,s1,7,GENERAL,casper,vote,openai,m,1,2,,3,false,"HTTP 500: ""bad"", retry\nlater"');
  });
});
