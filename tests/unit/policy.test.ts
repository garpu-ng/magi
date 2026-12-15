import { describe, expect, it } from "vitest";
import { applyRules, connectionBlocked, councilAllowed, parsePolicy } from "../../src/lib/policy";
import { DEFAULT_RULES } from "../../src/lib/engine";

describe("parsePolicy", () => {
  it("fills defaults for an empty policy", () => {
    const { policy } = parsePolicy({});
    expect(policy).toMatchObject({ providers: null, hosts: null, requireVeto: false, customCouncils: true, localApi: true, retentionDays: null });
  });
  it("lists every problem at once and warns about unknown fields", () => {
    expect(() => parsePolicy({ providers: "anthropic", protocols: ["slow"], maxBudgetUsd: -1, localApi: "no" })).toThrow(
      /"providers" must be a list.*"protocols" has unknown value "slow".*"maxBudgetUsd" must be a positive number.*"localApi" must be true or false/,
    );
    expect(() => parsePolicy({ rules: [] })).toThrow(/nothing would be allowed/);
    expect(() => parsePolicy([1])).toThrow(/JSON object/);
    expect(parsePolicy({ colour: "red" }).warnings).toEqual(['unknown field "colour" ignored']);
  });
});

describe("applyRules", () => {
  const p = (x: object) => parsePolicy(x).policy;
  it("leaves rules alone without a policy", () => {
    expect(applyRules(DEFAULT_RULES, null)).toEqual({ rules: DEFAULT_RULES, changed: [] });
  });
  it("moves to the next more thorough allowed protocol, forces veto and caps budget", () => {
    const q = { ...DEFAULT_RULES, protocol: "quick" as const, veto: false, budgetUsd: 10 };
    const r = applyRules(q, p({ protocols: ["debate", "deep"], rules: ["unanimous"], requireVeto: true, maxBudgetUsd: 2 }));
    expect(r.rules).toMatchObject({ protocol: "debate", rule: "unanimous", veto: true, budgetUsd: 2 });
    expect(r.changed).toHaveLength(4);
  });
  it("falls back to a less thorough protocol only if nothing more thorough is allowed", () => {
    expect(applyRules({ ...DEFAULT_RULES, protocol: "deep" }, p({ protocols: ["quick"] })).rules.protocol).toBe("quick");
  });
  it("adds a budget cap where there was none", () => {
    expect(applyRules({ ...DEFAULT_RULES, budgetUsd: null }, p({ maxBudgetUsd: 1 })).rules.budgetUsd).toBe(1);
  });
});

describe("connections and councils", () => {
  const p = parsePolicy({ providers: ["anthropic", "custom", "claude-cli"], hosts: ["api.anthropic.com", "*.azure.com"], councils: ["general"], customCouncils: false }).policy;
  it("blocks providers and hosts like the Rust side", () => {
    expect(connectionBlocked({ provider: "anthropic", api: "anthropic", baseUrl: "https://api.anthropic.com/v1" }, p)).toBeNull();
    expect(connectionBlocked({ provider: "openai", api: "openai", baseUrl: "https://api.openai.com/v1" }, p)).toMatch(/PROVIDER "OPENAI"/);
    expect(connectionBlocked({ provider: "custom", api: "openai", baseUrl: "https://x.azure.com/v1" }, p)).toBeNull();
    expect(connectionBlocked({ provider: "custom", api: "openai", baseUrl: "https://azure.com.evil.io/v1" }, p)).toMatch(/HOST/);
    expect(connectionBlocked({ provider: "claude-cli", api: "cli", baseUrl: "claude" }, p)).toBeNull();
  });
  it("narrows councils", () => {
    expect(councilAllowed({ id: "general", preset: true }, p)).toBe(true);
    expect(councilAllowed({ id: "legal", preset: true }, p)).toBe(false);
    expect(councilAllowed({ id: "general" }, p)).toBe(false); // a custom one, and custom councils are off
    expect(councilAllowed({ id: "legal", preset: true }, null)).toBe(true);
  });
});
