// Render the configuration for the isolated Python Worker build directory.
export function renderWorkerConfig(template, env = {}, { production = false } = {}) {
  const supabaseUrl = env.SPARK_SUPABASE_URL?.trim();
  const workerName = env.SPARK_WORKER_NAME?.trim();
  const bindingId = env.SPARK_HYPERDRIVE_ID?.trim();

  if (production && !supabaseUrl) {
    throw new Error("Set SPARK_SUPABASE_URL before deploying.");
  }
  if (supabaseUrl && !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(supabaseUrl)) {
    throw new Error("SPARK_SUPABASE_URL must be a Supabase project HTTPS URL.");
  }
  if (workerName && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(workerName)) {
    throw new Error("SPARK_WORKER_NAME must be a valid Worker name.");
  }
  const validBinding = /^[0-9a-f]{32}$/i.test(bindingId ?? "") && !/^0+$/.test(bindingId);
  if ((bindingId && !validBinding) || (production && !validBinding)) {
    throw new Error("Set SPARK_HYPERDRIVE_ID to the cache-disabled production Hyperdrive ID.");
  }

  // The source config runs from backend/, while the staged entrypoint lives in src/.
  if (!/"main"\s*:\s*"worker\.py"/.test(template)) {
    throw new Error("Unexpected Worker entrypoint in backend/wrangler.jsonc.");
  }
  let result = template.replace(/("main"\s*:\s*)"worker\.py"/, '$1"src/worker.py"');
  if (workerName) {
    if (!/^(\s*"name"\s*:\s*)"[^"]+"/m.test(result)) {
      throw new Error("Missing Worker name in backend/wrangler.jsonc.");
    }
    result = result.replace(/^(\s*"name"\s*:\s*)"[^"]+"/m, `$1"${workerName}"`);
  }
  if (supabaseUrl) {
    if (!/"vars"\s*:\s*\{/.test(result)) throw new Error("Missing Worker vars block.");
    result = result.replace(/("vars"\s*:\s*\{)/, `$1\n    "SUPABASE_URL": "${supabaseUrl}",`);
  }
  if (!result.includes("0".repeat(32))) throw new Error("Missing Hyperdrive ID placeholder.");
  return result.replace("0".repeat(32), bindingId || "0".repeat(32));
}
