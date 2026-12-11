import type { AgentRun } from "./agent-run";

export interface Env {
  // Bindings
  DB: D1Database;
  FILES: R2Bucket;
  VECTORS: VectorizeIndex;
  AI: Ai;
  JOBS: Queue<Job>;
  AGENT_RUN: DurableObjectNamespace<AgentRun>;

  // Vars
  PUBLIC_URL: string;
  MODEL_ASK: string;
  MODEL_FAST: string;
  MODEL_DEEP: string;
  MONTHLY_CREDIT_USD: string;
  CREDIT_CYCLE_DAY: string;
  SESSION_MAX_MINUTES: string;
  SESSION_DELETE_MINUTES: string;
  SESSION_BUDGET_USD: string;

  // Secrets. In the web setup, everything except APP_SECRET is saved in D1 instead (see lib/settings.ts).
  /** Password chosen at deploy time: unlocks the web setup and encrypts saved settings. */
  APP_SECRET?: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  OWNER_TELEGRAM_ID: string;
  ANTHROPIC_API_KEY: string;
  KB_MCP_SECRET: string;
  AGENT_ID: string;
  ENVIRONMENT_ID: string;
  VAULT_ID: string;
  AGENT_STATE?: string;
  CLAIM_TOKEN_HASH?: string;
  CLAIM_EXPIRES?: string;
  LINEAR_API_KEY?: string;
  SENTRY_TOKEN?: string;
  GITHUB_TOKEN?: string;
  GITLAB_TOKEN?: string;
  GITLAB_HOST?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
}

/** Messages on the JOBS queue. */
export type Job = { type: "update"; updateId: number; clientSlug?: string } | { type: "index"; itemId: number };
