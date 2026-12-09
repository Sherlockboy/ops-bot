// USD per million tokens. Source: https://platform.claude.com/docs/en/about-claude/pricing
// Used only to estimate /ask cost; Managed Agents sessions report their own cost.
const PRICES: Record<string, { input: number; output: number; cacheWrite: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
};

export interface TokenUsage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

export function estimateCost(model: string, usage: TokenUsage): number {
  const p = PRICES[model];
  if (!p) return 0;
  const m = 1_000_000;
  return (
    ((usage.input_tokens ?? 0) * p.input +
      (usage.output_tokens ?? 0) * p.output +
      (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite +
      (usage.cache_read_input_tokens ?? 0) * p.cacheRead) /
    m
  );
}

/** Converts an API money amount ("2500" = $25.00) to dollars. */
export function centsToUsd(amount: string | undefined | null): number {
  return amount ? Number(amount) / 100 : 0;
}
