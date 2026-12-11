// The agent's prompt and skill, bundled into the Worker as text (see "rules" in wrangler.jsonc)
// so the web setup can create the agent without the repo on disk.
import skill from "../../agents/investigator/skills/investigation-report/SKILL.md";
import system from "../../agents/investigator/system.md";

export const AGENT_SYSTEM: string = system;
export const AGENT_SKILL_FILES = [{ path: "SKILL.md", content: skill as string }];
