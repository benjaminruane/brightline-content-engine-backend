/**
 * B728. Rewrite the approved R-8FEA PDF text snapshot and print the plain diff.
 * verify:ship never runs this command.
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const result = spawnSync(
  process.execPath,
  [join(ROOT, "node_modules/vitest/vitest.mjs"), "run", "test/b728-export-snapshot.test.mjs"],
  {
    cwd: ROOT,
    env: { ...process.env, B728_UPDATE: "1" },
    stdio: "inherit",
  },
);
process.exit(result.status == null ? 1 : result.status);
