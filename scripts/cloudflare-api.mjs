import { cp, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "backend");
const project = join(source, ".wrangler", "api");
const [command, ...args] = process.argv.slice(2);
const commands = new Set(["prepare", "sync", "dev", "dry-run", "deploy"]);
if (!commands.has(command)) {
  console.error("Usage: node scripts/cloudflare-api.mjs <prepare|sync|dev|dry-run|deploy>");
  process.exit(2);
}

await mkdir(project, { recursive: true });
const stagedSource = join(project, "src");
await mkdir(stagedSource, { recursive: true });
const stagedApp = join(stagedSource, "app");
const resolvedProject = await realpath(project);
if (resolvedProject !== project) throw new Error("Use a local, non-linked Worker staging directory.");
if (await realpath(stagedSource) !== stagedSource) throw new Error("Worker staging source path is linked.");
try {
  if (await realpath(stagedApp) !== stagedApp) throw new Error("Worker staging app path is linked.");
  await rm(stagedApp, { recursive: true });
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
await cp(join(source, "app"), stagedApp, {
  recursive: true,
  filter: sourcePath => !["__pycache__", ".env", ".dev.vars"].includes(basename(sourcePath))
    && !basename(sourcePath).startsWith(".env.") && !basename(sourcePath).endsWith(".pyc"),
});
await cp(join(source, "worker.py"), join(stagedSource, "worker.py"));
await cp(join(source, "cloudflare", "pyproject.toml"), join(project, "pyproject.toml"));
await cp(join(source, "cloudflare", "uv.lock"), join(project, "uv.lock"));

let template = await readFile(join(source, "wrangler.jsonc"), "utf8");
const supabaseUrl = process.env.SPARK_SUPABASE_URL?.trim();
if (supabaseUrl) {
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(supabaseUrl)) {
    throw new Error("SPARK_SUPABASE_URL must be a Supabase project HTTPS URL.");
  }
  template = template.replace('"vars": {', `"vars": {\n    "SUPABASE_URL": "${supabaseUrl}",`);
}
const workerName = process.env.SPARK_WORKER_NAME?.trim();
if (workerName) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(workerName)) {
    throw new Error("SPARK_WORKER_NAME must be a valid Worker name.");
  }
  template = template.replace('"name": "circle-battle-stage-api"', `"name": "${workerName}"`);
}
const bindingId = process.env.SPARK_HYPERDRIVE_ID?.trim();
const isValidId = /^[0-9a-f]{32}$/i.test(bindingId ?? "") && !/^0+$/.test(bindingId);
if (bindingId && !isValidId) {
  console.error("SPARK_HYPERDRIVE_ID must be the ID of a Hyperdrive configuration.");
  process.exit(2);
}
if (command === "deploy" && !isValidId) {
  console.error("Set SPARK_HYPERDRIVE_ID to the cache-disabled production Hyperdrive configuration.");
  process.exit(2);
}
await writeFile(join(project, "wrangler.jsonc"), template.replace("0".repeat(32), bindingId ?? "0".repeat(32)));

if (command === "prepare") {
  console.log(project);
  process.exit(0);
}
const options = command === "dry-run" ? ["deploy", "--dry-run"] : [command];
const run = spawnSync("uv", ["run", "--locked", "pywrangler", ...options, ...args], {
  cwd: project,
  stdio: "inherit",
});
if (run.error) console.error(run.error.message);
process.exit(run.status ?? 1);
