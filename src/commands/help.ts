import type { Composer } from "grammy";
import { reply, type BotContext } from "../context";
import { formatUsage, usageSummary } from "../lib/usage";

export const COMMANDS = [
  { command: "case", description: "Show the open case · new [title] · list · close · purge" },
  { command: "investigate", description: "Run the investigator on the open case · deep [hint]" },
  { command: "ask", description: "Answer a question from the KB, tickets, errors and code" },
  { command: "note", description: "Save a note to the knowledge base · personal <text>" },
  { command: "kb", description: "Search the knowledge base" },
  { command: "status", description: "Running investigations" },
  { command: "stop", description: "Stop this client's running investigation" },
  { command: "client", description: "Manage clients · list · add · set · topics" },
  { command: "usage", description: "API credit spent this cycle" },
  { command: "help", description: "How this bot works" },
];

const HELP = `Each client has its own topic. Anything you post there (text, forwards, voice notes, screenshots, files) is added to that client's open case.

When the case has enough detail, send /investigate. An agent checks tickets, errors, the knowledge base and the code, then sends back report.md.

Outside a client topic, add #slug to a message to route it.

${COMMANDS.map((c) => `/${c.command} — ${c.description}`).join("\n")}`;

export function helpCommands(bot: Composer<BotContext>) {
  bot.command(["start", "help"], (ctx) => reply(ctx, HELP));
  bot.command("usage", async (ctx) => reply(ctx, formatUsage(await usageSummary(ctx.env))));
}
