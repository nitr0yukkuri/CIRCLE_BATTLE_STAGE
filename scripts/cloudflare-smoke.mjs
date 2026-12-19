import { pathToFileURL } from "node:url";

function publicOrigin(value, name) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${name} must be an HTTPS URL.`); }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`${name} must be an HTTPS origin.`);
  }
  return url.origin;
}

export class CloudflareQuotaError extends Error {}

// Record a pre-existing API failure so a quota outage does not roll back a
// deployment that is intended to reduce database usage.
export async function apiWasDegraded(api, fetcher = fetch) {
  const backend = publicOrigin(api, "NEXT_PUBLIC_API_URL");
  try {
    const health = await fetcher(`${backend}/health`, { signal: AbortSignal.timeout(15000) });
    if (!health.ok || (await health.json()).status !== "ok") return false;
    const ideas = await fetcher(`${backend}/api/ideas?limit=1&sort=new`, { signal: AbortSignal.timeout(15000) });
    return ideas.status >= 500;
  } catch {
    return false;
  }
}

export async function checkCloudflare(frontend, api, fetcher = fetch) {
  const web = publicOrigin(frontend, "WAKU_FRONTEND_URL");
  const backend = publicOrigin(api, "NEXT_PUBLIC_API_URL");
  async function request(url, options = {}) {
    const response = await fetcher(url, { ...options, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`${new URL(url).pathname} returned HTTP ${response.status}.`);
    return response;
  }
  const page = await request(web);
  if (!page.headers.get("content-type")?.includes("text/html")) throw new Error("Frontend did not return HTML.");
  const health = await request(`${backend}/health`);
  if ((await health.json()).status !== "ok") throw new Error("API health is not ok.");
  const ideas = await fetcher(`${backend}/api/ideas?limit=1&sort=new`, {
    headers: { Origin: web }, signal: AbortSignal.timeout(15000),
  });
  if (ideas.headers.get("access-control-allow-origin") !== web) throw new Error("API GET CORS origin is missing.");
  const ideasBody = await ideas.json().catch(() => null);
  if (!ideas.ok && !(ideas.status === 503 && ideasBody?.error?.code === "database_quota_exceeded")) {
    throw new Error(`/api/ideas returned HTTP ${ideas.status}.`);
  }
  if (ideas.ok && !Array.isArray(ideasBody?.items)) throw new Error("API ideas response is invalid.");
  const preflight = await request(`${backend}/api/ideas`, {
    method: "OPTIONS",
    headers: { Origin: web, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" },
  });
  if (preflight.headers.get("access-control-allow-origin") !== web ||
      !preflight.headers.get("access-control-allow-methods")?.includes("GET")) {
    throw new Error("API CORS preflight is invalid.");
  }
  if (!ideas.ok) throw new CloudflareQuotaError("Database daily quota exhausted; retry after the UTC reset.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "--baseline") {
    console.log(`degraded=${await apiWasDegraded(process.env.NEXT_PUBLIC_API_URL)}`);
    process.exit(0);
  }
  const attempts = 6;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await checkCloudflare(process.env.WAKU_FRONTEND_URL, process.env.NEXT_PUBLIC_API_URL);
      console.log("Waku frontend, API health, ideas and CORS checks passed.");
      break;
    } catch (error) {
      console.error(`Smoke check ${attempt}/${attempts}: ${error.message}`);
      if (error instanceof CloudflareQuotaError) {
        process.exitCode = 2;
        break;
      }
      if (attempt === attempts) process.exitCode = 1;
      else await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}
