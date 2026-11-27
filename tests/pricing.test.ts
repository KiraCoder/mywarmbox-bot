import { describe, expect, it } from "vitest";
import { costUsd } from "@/lib/bot/pricing";

describe("costUsd", () => {
  it("prices Opus 5.5 input, cache and output tokens", () => {
    // 10k fresh input ($0.04) + 2k cache write ($0.01) + 4k cache read ($0.0008) + 1k output ($0.02)
    expect(costUsd("claude-opus-5-5", { input: 10_000, cacheWrite: 2_000, cacheRead: 4_000, output: 1_000 })).toBeCloseTo(0.0708, 4);
  });
  it("falls back to Opus 5.5 prices for unknown models", () => {
    expect(costUsd("unknown", { input: 1_000_000, cacheWrite: 0, cacheRead: 0, output: 0 })).toBe(4);
  });
});
