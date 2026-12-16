import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// `wrangler deployments list --json` prints a banner before the JSON, so only the
// outermost array is parsed.
export function parseDeployments(text) {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end < start) throw new Error("Deployment list is not JSON.");
  const value = JSON.parse(text.slice(start, end + 1));
  if (!Array.isArray(value)) throw new Error("Deployment list is not an array.");
  return value;
}

// The version that serves most traffic in the newest deployment.
export function currentVersionId(deployments) {
  const newest = [...deployments]
    .filter(item => item && Array.isArray(item.versions) && item.versions.length > 0)
    .sort((a, b) => Date.parse(b.created_on ?? 0) - Date.parse(a.created_on ?? 0))[0];
  if (!newest) return null;
  const main = [...newest.versions].sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0))[0];
  return typeof main.version_id === "string" && main.version_id ? main.version_id : null;
}

function wrangler(args) {
  const result = spawnSync("npx", ["--no-install", "wrangler", ...args], {
    encoding: "utf8",
    env: process.env,
    timeout: 120_000,
  });
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function liveVersion(name, run) {
  const result = run(["deployments", "list", "--name", name, "--json"]);
  if (result.status !== 0) return { error: (result.stderr || result.stdout).trim().split("\n").pop() };
  try {
    return { versionId: currentVersionId(parseDeployments(result.stdout)) };
  } catch (error) {
    return { error: error.message };
  }
}

// Record the live version of each Worker before publishing. A missing record never
// blocks a deployment; it only means that Worker cannot be restored.
export function snapshot(names, run = wrangler, log = console) {
  return names.map(name => {
    const live = liveVersion(name, run);
    if (live.versionId) {
      log.log(`${name}: current version ${live.versionId}`);
      return { name, versionId: live.versionId };
    }
    log.log(`::warning::${name}: no previous version recorded (${live.error ?? "no deployment yet"}); it cannot be rolled back.`);
    return { name, versionId: null };
  });
}

// Put every recorded Worker back on its previous version. Returns false when any
// restore failed, so the job stays red.
export function restore(records, sha, run = wrangler, log = console) {
  let ok = true;
  for (const { name, versionId } of records) {
    if (!versionId) {
      log.log(`::warning::${name}: nothing to roll back to.`);
      continue;
    }
    const live = liveVersion(name, run);
    if (live.versionId === versionId) {
      log.log(`${name}: still on ${versionId}; no rollback needed.`);
      continue;
    }
    const result = run(["rollback", versionId, "--name", name, "--yes", "--message", `Automatic rollback after failed deployment of ${sha}`]);
    if (result.status === 0) {
      log.log(`${name}: rolled back to ${versionId}.`);
    } else {
      ok = false;
      log.log(`::error::${name}: rollback to ${versionId} failed. Roll it back manually in Cloudflare.`);
    }
  }
  return ok;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, file, ...rest] = process.argv.slice(2);
  if (command === "snapshot" && file && rest.length) {
    await writeFile(file, JSON.stringify(snapshot(rest)));
  } else if (command === "restore" && file && rest.length === 1) {
    const records = JSON.parse(await readFile(file, "utf8"));
    if (!restore(records, rest[0])) process.exitCode = 1;
  } else {
    console.error("Usage: cloudflare-rollback.mjs snapshot <file> <worker...> | restore <file> <sha>");
    process.exitCode = 2;
  }
}
