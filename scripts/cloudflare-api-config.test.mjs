import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderWorkerConfig } from "./cloudflare-api-config.mjs";

const template = await readFile(new URL("../backend/wrangler.jsonc", import.meta.url), "utf8");
const production = {
  SPARK_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  SPARK_WORKER_NAME: "spark-api-yrlq",
  SPARK_HYPERDRIVE_ID: "1234567890abcdef1234567890abcdef",
};

test("staged configuration points at the copied entrypoint and production resources", () => {
  const config = renderWorkerConfig(template, production, { production: true });
  assert.match(config, /"main"\s*:\s*"src\/worker\.py"/);
  assert.match(config, /"name"\s*:\s*"spark-api-yrlq"/);
  assert.ok(config.includes(production.SPARK_SUPABASE_URL));
  assert.ok(config.includes(production.SPARK_HYPERDRIVE_ID));
  assert.ok(!config.includes("0".repeat(32)));
});

test("worker name overrides apply to the current template", () => {
  assert.match(renderWorkerConfig(template, { SPARK_WORKER_NAME: "another-worker" }), /"name"\s*:\s*"another-worker"/);
});

test("production rejects missing or invalid connection settings", () => {
  assert.throws(() => renderWorkerConfig(template, {}, { production: true }), /SPARK_SUPABASE_URL/);
  assert.throws(() => renderWorkerConfig(template, { ...production, SPARK_HYPERDRIVE_ID: "0".repeat(32) }, { production: true }), /SPARK_HYPERDRIVE_ID/);
  assert.throws(() => renderWorkerConfig(template, { ...production, SPARK_SUPABASE_URL: "http://example.com" }, { production: true }), /SPARK_SUPABASE_URL/);
  assert.throws(() => renderWorkerConfig(template, { ...production, SPARK_WORKER_NAME: "Invalid Name" }), /SPARK_WORKER_NAME/);
});

test("unexpected template changes fail before deployment", () => {
  assert.throws(() => renderWorkerConfig(template.replace('"worker.py"', '"missing.py"'), production), /entrypoint/);
  assert.throws(() => renderWorkerConfig(template.replace("0".repeat(32), "1".repeat(32)), production), /placeholder/);
});
