import assert from "node:assert/strict";
import test from "node:test";
import { currentVersionId, parseDeployments, restore, snapshot } from "./cloudflare-rollback.mjs";

const silent = { log() {} };
const deployments = [
  { id: "d1", created_on: "2026-12-16T01:00:00Z", versions: [{ version_id: "v1", percentage: 100 }] },
  { id: "d2", created_on: "2026-12-16T03:00:00Z", versions: [{ version_id: "v2", percentage: 100 }] },
  { id: "d0", created_on: "2026-12-15T01:00:00Z", versions: [{ version_id: "v0", percentage: 100 }] },
];

test("parses JSON that follows a wrangler banner", () => {
  const text = `\n ⛅️ wrangler 4.173.1\n─────\n${JSON.stringify(deployments)}\n`;
  assert.equal(parseDeployments(text).length, 3);
  assert.throws(() => parseDeployments("Authentication error"), /not JSON/);
});

test("uses the newest deployment regardless of order", () => {
  assert.equal(currentVersionId(deployments), "v2");
  assert.equal(currentVersionId([...deployments].reverse()), "v2");
});

test("uses the version with the most traffic in a gradual deployment", () => {
  const gradual = [{ created_on: "2026-12-16T03:00:00Z", versions: [{ version_id: "new", percentage: 10 }, { version_id: "old", percentage: 90 }] }];
  assert.equal(currentVersionId(gradual), "old");
});

test("returns null when there is no usable deployment", () => {
  assert.equal(currentVersionId([]), null);
  assert.equal(currentVersionId([{ created_on: "2026-12-16T03:00:00Z", versions: [] }]), null);
});

test("snapshot records versions and tolerates a Worker that does not exist yet", () => {
  const run = args => args.includes("api")
    ? { status: 0, stdout: JSON.stringify(deployments), stderr: "" }
    : { status: 1, stdout: "", stderr: "Worker not found." };
  assert.deepEqual(snapshot(["api", "web"], run, silent), [
    { name: "api", versionId: "v2" },
    { name: "web", versionId: null },
  ]);
});

test("restore rolls back only Workers whose live version changed", () => {
  const calls = [];
  const live = { api: "v9", web: "v1" };
  const run = args => {
    calls.push(args);
    if (args[0] === "deployments") {
      const name = args[args.indexOf("--name") + 1];
      return { status: 0, stdout: JSON.stringify([{ created_on: "2026-12-16T03:00:00Z", versions: [{ version_id: live[name], percentage: 100 }] }]), stderr: "" };
    }
    return { status: 0, stdout: "", stderr: "" };
  };
  const ok = restore([{ name: "api", versionId: "v1" }, { name: "web", versionId: "v1" }, { name: "new", versionId: null }], "abc123", run, silent);
  assert.equal(ok, true);
  const rollbacks = calls.filter(args => args[0] === "rollback");
  assert.equal(rollbacks.length, 1);
  assert.deepEqual(rollbacks[0].slice(0, 4), ["rollback", "v1", "--name", "api"]);
  assert.ok(rollbacks[0].includes("--yes"));
  assert.match(rollbacks[0].at(-1), /abc123/);
});

test("restore reports failure and still tries the other Worker", () => {
  const calls = [];
  const run = args => {
    calls.push(args);
    if (args[0] === "deployments") return { status: 0, stdout: JSON.stringify([{ created_on: "2026-12-16T03:00:00Z", versions: [{ version_id: "bad", percentage: 100 }] }]), stderr: "" };
    return args.includes("api") ? { status: 1, stdout: "", stderr: "denied" } : { status: 0, stdout: "", stderr: "" };
  };
  const ok = restore([{ name: "api", versionId: "v1" }, { name: "web", versionId: "v1" }], "abc123", run, silent);
  assert.equal(ok, false);
  assert.equal(calls.filter(args => args[0] === "rollback").length, 2);
});
