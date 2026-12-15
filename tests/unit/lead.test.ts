import { describe, it, expect } from "vitest";
import { splitLead } from "../../src/lib/lead";

describe("splitLead", () => {
  it("takes the bold first line as the lead", () => {
    const r = splitLead("**Ja, kündigen, aber erst mit gesicherter Anschlusslösung.**\n\nAnhaltende Abneigung ist ein Grund.\n\n- Erst kündigen, wenn …");
    expect(r.lead).toBe("Ja, kündigen, aber erst mit gesicherter Anschlusslösung.");
    expect(r.rest).toMatch(/^Anhaltende/);
  });
  it("works without a blank line", () => {
    expect(splitLead("**We approve.**\nDetails here.")).toEqual({ lead: "We approve.", rest: "Details here." });
  });
  it("skips a heading on top", () => {
    expect(splitLead("# Resolution\n\nWe ship Thursday.\n\nDetails.")).toEqual({ lead: "We ship Thursday.", rest: "Details." });
  });
  it("a one-sentence answer has no rest", () => {
    expect(splitLead("We select option B.")).toEqual({ lead: "We select option B.", rest: "" });
  });
  it("cuts a long first paragraph after its first sentence", () => {
    const long = "We approve the plan with one condition attached to it. " + "More detail follows here. ".repeat(10);
    const r = splitLead(long);
    expect(r.lead).toBe("We approve the plan with one condition attached to it.");
    expect(r.rest).toMatch(/^More detail/);
  });
});
