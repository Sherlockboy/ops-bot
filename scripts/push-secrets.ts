// Uploads every non-empty value in .dev.vars as a Worker secret.
import { ok, readVars, wrangler } from "./lib";

const vars = readVars();
wrangler(["secret", "bulk"], JSON.stringify(vars));
ok(`Uploaded ${Object.keys(vars).length} secrets: ${Object.keys(vars).join(", ")}`);
