/*
 * Splits a resolution into its lead (the first, self-contained sentence the synthesis is asked
 * to put alone on the first line) and the details below it.
 */
export function splitLead(final: string): { lead: string; rest: string } {
  // a heading on top is a title, not the answer: the lead is the first real paragraph
  const text = final.trim().replace(/^(#{1,6}[^\n]*\n+)+/, "").trim();
  if (!text) return { lead: final.trim().replace(/^#+\s*/, ""), rest: "" };
  // first paragraph, or the first line if there is no blank line
  let cut = text.search(/\n\s*\n/);
  if (cut < 0) cut = text.indexOf("\n");
  let lead = cut < 0 ? text : text.slice(0, cut);
  let rest = cut < 0 ? "" : text.slice(cut).trim();
  // a long first paragraph: keep only its first sentence as the lead
  if (lead.length > 220) {
    const m = lead.match(/^(.{20,}?[.!?。！？])(\*\*)?\s+(.*)$/s);
    if (m) {
      lead = m[1] + (m[2] ?? "");
      rest = `${m[3]}${rest ? `\n\n${rest}` : ""}`.trim();
    }
  }
  // drop markdown emphasis and list/heading markers from the lead
  lead = lead.replace(/^#+\s*|^[-*]\s+/, "").replace(/\*\*|__/g, "").trim();
  return { lead, rest };
}
