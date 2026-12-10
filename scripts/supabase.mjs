import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const executable = resolve(
  projectRoot,
  "node_modules",
  "supabase",
  "dist",
  "supabase.js",
);

const result = spawnSync(process.execPath, [executable, ...process.argv.slice(2)], {
  cwd: projectRoot,
  env: {
    ...process.env,
    SUPABASE_HOME: resolve(projectRoot, ".supabase-cli-home"),
  },
  stdio: "inherit",
});

if (result.error) {
  console.error(result.error.message);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
